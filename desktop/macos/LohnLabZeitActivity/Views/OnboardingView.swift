import AppKit
import SwiftUI

struct OnboardingView: View {
    @Bindable var settings: AppSettings
    @Bindable var tracker: ActivityTracker
    var onFinished: (() -> Void)?

    @State private var email = ""
    @State private var password = ""
    @State private var errorText: String?
    @State private var busy = false
    @State private var passwordAllowed = true
    @State private var workspaces: [DesktopWorkspace] = []
    @State private var pendingAccessToken: String?
    @State private var showPermissions = false
    @State private var trustTick = 0

    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                BrandWordmark(height: 36)
                    .padding(.top, 8)

                VStack(spacing: 6) {
                    Text("Anmelden")
                        .font(.title2.weight(.semibold))
                    Text("Melde dich wie in der Web-App an. Danach erfasst LohnLab Zeit die Arbeit in der Menüleiste.")
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }

                if workspaces.isEmpty {
                    loginCard
                } else {
                    workspaceCard
                }

                DisclosureGroup("Berechtigungen", isExpanded: $showPermissions) {
                    permissionsBlock
                }
                .font(.callout)

                if let errorText {
                    Text(errorText)
                        .font(.callout)
                        .foregroundStyle(.red)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(28)
            .frame(maxWidth: 400)
            .frame(maxWidth: .infinity)
        }
        .background(Color(nsColor: .windowBackgroundColor))
        .frame(minWidth: 460, idealWidth: 500, maxWidth: .infinity, minHeight: 520, maxHeight: .infinity)
        .onAppear {
            if settings.baseURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                settings.baseURL = AppOrigin.fallback
            }
            tracker.start()
            tracker.refreshPermissions(prompt: false)
            Task { await loadConfig() }
        }
        .onReceive(Timer.publish(every: 2, on: .main, in: .common).autoconnect()) { _ in
            tracker.refreshPermissions(prompt: false)
            trustTick += 1
        }
    }

    private var loginCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            Button {
                Task { await signInMicrosoft() }
            } label: {
                HStack(spacing: 8) {
                    MicrosoftMark()
                    Text(busy ? "Microsoft wird geöffnet …" : "Mit Microsoft anmelden")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
            .disabled(busy)
            .accessibilityLabel("Mit Microsoft anmelden")

            if passwordAllowed {
                HStack {
                    Rectangle().fill(Color(nsColor: .separatorColor)).frame(height: 1)
                    Text("oder")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Rectangle().fill(Color(nsColor: .separatorColor)).frame(height: 1)
                }
                TextField("E-Mail", text: $email)
                    .textFieldStyle(.roundedBorder)
                    .textContentType(.username)
                SecureField("Passwort", text: $password)
                    .textFieldStyle(.roundedBorder)
                    .textContentType(.password)
                HStack {
                    Button("Passwort vergessen") { openForgotPassword() }
                        .buttonStyle(.link)
                    Spacer()
                    Button("Anmelden") {
                        Task { await signInPassword() }
                    }
                    .keyboardShortcut(.defaultAction)
                    .disabled(busy)
                }
            }
        }
        .padding(18)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
        )
    }

    private var workspaceCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Mehrere Arbeitsbereiche. Bitte einen wählen.")
                .font(.callout)
            ForEach(workspaces) { ws in
                Button(ws.name) {
                    Task { await finishConnect(slug: ws.slug) }
                }
                .disabled(busy)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var permissionsBlock: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Bedienungshilfen")
                Spacer()
                Text(tracker.accessibilityOK ? "Erlaubt" : "Noch nicht erkannt")
                    .foregroundStyle(tracker.accessibilityOK ? .green : .orange)
                    .id(trustTick)
            }
            Text("App-Namen und Icons funktionieren ohne Extra-Recht. Fenstertitel brauchen Bedienungshilfen.")
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            HStack {
                Button("Systemeinstellungen öffnen …") {
                    tracker.openAccessibilitySettings()
                }
                Button("Erneut prüfen") {
                    tracker.refreshPermissions(prompt: false)
                    trustTick += 1
                }
            }
        }
        .padding(.top, 6)
    }

    private func loadConfig() async {
        do {
            let config = try await DesktopAuth.shared.loadConfig(baseURL: DesktopAuth.shared.resolvedBaseURL(settings: settings))
            passwordAllowed = config.passwordSignIn
            if settings.baseURL.isEmpty { settings.baseURL = config.appUrl }
        } catch {
            errorText = "Die Web-App ist gerade nicht erreichbar. Läuft der Server unter \(DesktopAuth.shared.resolvedBaseURL(settings: settings))?"
        }
    }

    private func signInPassword() async {
        busy = true
        errorText = nil
        defer { busy = false }
        do {
            let base = DesktopAuth.shared.resolvedBaseURL(settings: settings)
            let config = try await DesktopAuth.shared.loadConfig(baseURL: base)
            passwordAllowed = config.passwordSignIn
            let fields = nativeLoginFields()
            let loginEmail = fields.email.isEmpty ? email : fields.email
            let loginPassword = fields.password.isEmpty ? password : fields.password
            let access = try await DesktopAuth.shared.signInWithPassword(config: config, email: loginEmail, password: loginPassword)
            pendingAccessToken = access
            await finishConnect(slug: nil)
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func signInMicrosoft() async {
        busy = true
        errorText = nil
        defer { busy = false }
        do {
            let base = DesktopAuth.shared.resolvedBaseURL(settings: settings)
            let ok = try await DesktopAuth.shared.signInWithWebConnect(baseURL: base)
            applyConnect(ok)
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func finishConnect(slug: String?) async {
        guard let access = pendingAccessToken else { return }
        busy = true
        defer { busy = false }
        do {
            let base = DesktopAuth.shared.resolvedBaseURL(settings: settings)
            switch try await DesktopAuth.shared.connect(baseURL: base, accessToken: access, workspaceSlug: slug) {
            case .success(let ok):
                applyConnect(ok)
            case .failure(let fail):
                if fail.error == "choose_workspace", let list = fail.workspaces, !list.isEmpty {
                    workspaces = list
                    errorText = nil
                    return
                }
                errorText = fail.message ?? "Die Verbindung konnte nicht hergestellt werden."
            }
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func applyConnect(_ ok: DesktopConnectOK) {
        if let err = settings.applyDesktopConnect(token: ok.token, accountId: ok.accountId, slug: ok.slug, appUrl: ok.appUrl) {
            errorText = err
            return
        }
        settings.onboardingDone = true
        errorText = nil
        workspaces = []
        pendingAccessToken = nil
        password = ""
        AppLog.info("desktop login connected slug=\(ok.slug)")
        onFinished?()
    }

    private func openForgotPassword() {
        let base = DesktopAuth.shared.resolvedBaseURL(settings: settings)
        if let url = URL(string: "\(base)/sign-in") {
            NSWorkspace.shared.open(url)
        }
    }

    /// SwiftUI-Bindings bleiben leer, wenn macOS die Felder per AutoFill oder Accessibility setzt.
    private func nativeLoginFields() -> (email: String, password: String) {
        var foundEmail = ""
        var foundPassword = ""
        for window in NSApp.windows {
            guard let root = window.contentView else { continue }
            collectLoginFields(in: root, email: &foundEmail, password: &foundPassword)
        }
        return (foundEmail, foundPassword)
    }

    private func collectLoginFields(in view: NSView, email: inout String, password: inout String) {
        if let secure = view as? NSSecureTextField, secure.isEditable {
            let value = secure.stringValue
            if !value.isEmpty { password = value }
        } else if let field = view as? NSTextField, field.isEditable {
            let value = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if !value.isEmpty, value.contains("@") || field.placeholderString == "E-Mail" {
                email = value
            }
        }
        for child in view.subviews {
            collectLoginFields(in: child, email: &email, password: &password)
        }
    }
}
