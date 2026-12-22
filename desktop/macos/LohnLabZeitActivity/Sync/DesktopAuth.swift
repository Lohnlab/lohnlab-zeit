import AppKit
import AuthenticationServices
import Foundation

struct DesktopConfig: Decodable {
    var appUrl: String
    var supabaseUrl: String
    var supabaseAnonKey: String
    var passwordSignIn: Bool
}

struct DesktopWorkspace: Decodable, Identifiable, Hashable {
    var slug: String
    var name: String
    var id: String { slug }
}

struct DesktopConnectOK: Decodable {
    var token: String
    var accountId: String
    var slug: String
    var appUrl: String
}

struct DesktopConnectFail: Decodable, Error {
    var error: String?
    var message: String?
    var workspaces: [DesktopWorkspace]?
}

enum DesktopAuthError: LocalizedError {
    case message(String)

    var errorDescription: String? {
        switch self {
        case .message(let text): return text
        }
    }
}

enum AppOrigin {
    static var fallback: String {
        #if DEBUG
        return "http://localhost:3003"
        #else
        if let baked = Bundle.main.object(forInfoDictionaryKey: "LLZeitOrigin") as? String {
            let trimmed = baked.trimmingCharacters(in: .whitespacesAndNewlines)
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if !trimmed.isEmpty { return trimmed }
        }
        return ""
        #endif
    }
}

final class DesktopAuth: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = DesktopAuth()

    private var authSession: ASWebAuthenticationSession?
    private var callbackContinuation: CheckedContinuation<URL, Error>?
    private var callbackSettled = false
    private let session = URLSession.shared

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        NSApp.keyWindow ?? NSApp.windows.first ?? ASPresentationAnchor()
    }

    func resolvedBaseURL(settings: AppSettings = .shared) -> String {
        let saved = settings.baseURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if !saved.isEmpty { return saved }
        return AppOrigin.fallback
    }

    func loadConfig(baseURL: String) async throws -> DesktopConfig {
        let base = baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/api/desktop/config") else {
            throw DesktopAuthError.message("Die App-Adresse ist ungültig.")
        }
        let (data, response) = try await session.data(from: url)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200 ..< 300).contains(code) else {
            throw DesktopAuthError.message("Die App-Konfiguration konnte nicht geladen werden.")
        }
        return try JSONDecoder().decode(DesktopConfig.self, from: data)
    }

    func signInWithPassword(config: DesktopConfig, email: String, password: String) async throws -> String {
        let trimmedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedEmail.isEmpty, !password.isEmpty else {
            throw DesktopAuthError.message("Bitte E-Mail und Passwort eingeben.")
        }
        guard var components = URLComponents(string: "\(config.supabaseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/")))/auth/v1/token") else {
            throw DesktopAuthError.message("Die Anmeldung ist gerade nicht erreichbar.")
        }
        components.queryItems = [URLQueryItem(name: "grant_type", value: "password")]
        guard let url = components.url else {
            throw DesktopAuthError.message("Die Anmeldung ist gerade nicht erreichbar.")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer \(config.supabaseAnonKey)", forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONSerialization.data(withJSONObject: [
            "email": trimmedEmail,
            "password": password,
        ])
        let (data, response) = try await session.data(for: request)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        if code == 400 || code == 401 {
            throw DesktopAuthError.message("E-Mail oder Passwort stimmen nicht.")
        }
        guard (200 ..< 300).contains(code) else {
            throw DesktopAuthError.message("Die Anmeldung ist fehlgeschlagen. Bitte erneut versuchen.")
        }
        return try accessToken(from: data)
    }

    /// Opens the web connect page so an existing browser session can finish the Mac login.
    @MainActor
    func signInWithWebConnect(baseURL: String) async throws -> DesktopConnectOK {
        let base = baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/mac-app/verbinden") else {
            throw DesktopAuthError.message("Die Anmeldung konnte nicht starten.")
        }

        callbackSettled = false
        callbackContinuation = nil
        let callback: URL = try await withCheckedThrowingContinuation { continuation in
            self.callbackContinuation = continuation
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "lohnlabzeit") { [weak self] callbackURL, error in
                DispatchQueue.main.async {
                    if let error {
                        self?.finishCallback(.failure(Self.authError(from: error)))
                        return
                    }
                    guard let callbackURL else {
                        self?.finishCallback(.failure(DesktopAuthError.message("Die Anmeldung wurde abgebrochen.")))
                        return
                    }
                    self?.finishCallback(.success(callbackURL))
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            if !session.start() {
                self.finishCallback(.failure(DesktopAuthError.message("Die Anmeldung konnte nicht starten.")))
            }
        }

        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        if let err = items.first(where: { $0.name == "error_description" || $0.name == "error" })?.value, !err.isEmpty {
            throw DesktopAuthError.message("Die Anmeldung ist fehlgeschlagen.")
        }
        guard let ticket = items.first(where: { $0.name == "ticket" })?.value, !ticket.isEmpty else {
            throw DesktopAuthError.message("Die Anmeldung hat keine Verbindung geliefert.")
        }
        return try await redeem(baseURL: base, ticket: ticket)
    }

    func handleIncomingURL(_ url: URL) {
        guard url.scheme == "lohnlabzeit" else { return }
        DispatchQueue.main.async {
            self.finishCallback(.success(url))
            self.authSession?.cancel()
        }
    }

    func connect(baseURL: String, accessToken: String, workspaceSlug: String?) async throws -> Result<DesktopConnectOK, DesktopConnectFail> {
        let base = baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/api/desktop/connect") else {
            throw DesktopAuthError.message("Die App-Adresse ist ungültig.")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        var payload: [String: String] = [:]
        if let workspaceSlug, !workspaceSlug.isEmpty {
            payload["workspaceSlug"] = workspaceSlug
        }
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)
        let (data, response) = try await session.data(for: request)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        if (200 ..< 300).contains(code) {
            return .success(try JSONDecoder().decode(DesktopConnectOK.self, from: data))
        }
        let fail = (try? JSONDecoder().decode(DesktopConnectFail.self, from: data))
            ?? DesktopConnectFail(error: "server_error", message: "Die Verbindung konnte nicht hergestellt werden.", workspaces: nil)
        return .failure(fail)
    }

    private func redeem(baseURL: String, ticket: String) async throws -> DesktopConnectOK {
        guard let url = URL(string: "\(baseURL)/api/desktop/redeem") else {
            throw DesktopAuthError.message("Die App-Adresse ist ungültig.")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["ticket": ticket])
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if (200 ..< 300).contains(status) {
            return try JSONDecoder().decode(DesktopConnectOK.self, from: data)
        }
        let fail = try? JSONDecoder().decode(DesktopConnectFail.self, from: data)
        throw DesktopAuthError.message(fail?.message ?? "Die Anmeldung konnte nicht abgeschlossen werden.")
    }

    private func finishCallback(_ result: Result<URL, Error>) {
        guard !callbackSettled, let continuation = callbackContinuation else { return }
        callbackSettled = true
        callbackContinuation = nil
        continuation.resume(with: result)
    }

    private static func authError(from error: Error) -> DesktopAuthError {
        let nsError = error as NSError
        if nsError.domain == ASWebAuthenticationSessionErrorDomain,
           nsError.code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
            return DesktopAuthError.message("Die Anmeldung wurde abgebrochen.")
        }
        return DesktopAuthError.message(error.localizedDescription)
    }

    private func accessToken(from data: Data) throws -> String {
        let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        if let refresh = json?["refresh_token"] as? String, !refresh.isEmpty {
            KeychainStore.saveRefreshToken(refresh)
        }
        guard let access = json?["access_token"] as? String, !access.isEmpty else {
            throw DesktopAuthError.message("Die Anmeldung hat keine Sitzung geliefert.")
        }
        return access
    }
}
