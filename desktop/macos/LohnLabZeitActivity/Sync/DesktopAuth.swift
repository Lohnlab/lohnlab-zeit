import AppKit
import AuthenticationServices
import CryptoKit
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

    @MainActor
    func signInWithMicrosoft(config: DesktopConfig) async throws -> String {
        let verifier = Self.pkceVerifier()
        let challenge = Self.pkceChallenge(verifier)
        let redirect = "lohnlabzeit://auth/callback"
        var components = URLComponents(string: "\(config.supabaseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/")))/auth/v1/authorize")
        components?.queryItems = [
            URLQueryItem(name: "provider", value: "azure"),
            URLQueryItem(name: "redirect_to", value: redirect),
            URLQueryItem(name: "scopes", value: "email"),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "s256"),
        ]
        guard let url = components?.url else {
            throw DesktopAuthError.message("Die Microsoft-Anmeldung konnte nicht starten.")
        }

        let callback: URL = try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "lohnlabzeit") { callbackURL, error in
                if let error {
                    continuation.resume(throwing: DesktopAuthError.message(error.localizedDescription))
                    return
                }
                guard let callbackURL else {
                    continuation.resume(throwing: DesktopAuthError.message("Die Microsoft-Anmeldung wurde abgebrochen."))
                    return
                }
                continuation.resume(returning: callbackURL)
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            if !session.start() {
                continuation.resume(throwing: DesktopAuthError.message("Die Microsoft-Anmeldung konnte nicht starten."))
            }
        }

        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        if let err = items.first(where: { $0.name == "error_description" || $0.name == "error" })?.value, !err.isEmpty {
            throw DesktopAuthError.message("Die Microsoft-Anmeldung ist fehlgeschlagen.")
        }
        guard let code = items.first(where: { $0.name == "code" })?.value, !code.isEmpty else {
            throw DesktopAuthError.message("Die Microsoft-Anmeldung hat keinen Code geliefert.")
        }
        return try await exchangePKCE(config: config, code: code, verifier: verifier)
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

    private func exchangePKCE(config: DesktopConfig, code: String, verifier: String) async throws -> String {
        guard var components = URLComponents(string: "\(config.supabaseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/")))/auth/v1/token") else {
            throw DesktopAuthError.message("Die Microsoft-Anmeldung konnte nicht abgeschlossen werden.")
        }
        components.queryItems = [URLQueryItem(name: "grant_type", value: "pkce")]
        guard let url = components.url else {
            throw DesktopAuthError.message("Die Microsoft-Anmeldung konnte nicht abgeschlossen werden.")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer \(config.supabaseAnonKey)", forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONSerialization.data(withJSONObject: [
            "auth_code": code,
            "code_verifier": verifier,
        ])
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200 ..< 300).contains(status) else {
            throw DesktopAuthError.message("Die Microsoft-Anmeldung konnte nicht abgeschlossen werden.")
        }
        return try accessToken(from: data)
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

    private static func pkceVerifier() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func pkceChallenge(_ verifier: String) -> String {
        let hash = SHA256.hash(data: Data(verifier.utf8))
        return Data(hash).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
