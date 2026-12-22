import SwiftUI

struct ConnectionSheet: View {
    @Bindable var settings: AppSettings
    var onSaved: (() -> Void)?

    @State private var baseURL: String = ""
    @State private var accountId: String = ""
    @State private var workspaceSlug: String = ""
    @State private var token: String = ""
    @State private var error: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Form {
                Section {
                    TextField("App-URL", text: $baseURL, prompt: Text("http://localhost:3003"))
                    TextField("Konto-ID oder Workspace-Slug", text: $accountId)
                    TextField("Workspace-Slug (für Review-Link)", text: $workspaceSlug)
                    SecureField("API-Token (time:write)", text: $token)
                } header: {
                    Text("Verbindung")
                } footer: {
                    Text("Konto-ID findest du unter Einstellungen → API-Tokens in der Web-App. Bei „No such account“ stimmt die ID nicht zum Token. Du kannst auch den Slug aus /w/… eintragen.")
                }
            }
            .formStyle(.grouped)
            .padding(.top, 8)

            if let error {
                Text(error)
                    .foregroundStyle(.red)
                    .font(.callout)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 8)
            }

            HStack {
                Spacer()
                Button("Abbrechen") { dismiss() }
                    .keyboardShortcut(.cancelAction)
                Button("Speichern") { save() }
                    .keyboardShortcut(.defaultAction)
                    .buttonStyle(.borderedProminent)
                    .tint(Brand.teal)
                    .foregroundStyle(Brand.accentInk)
            }
            .padding(16)
        }
        .frame(minWidth: 440, idealWidth: 480, minHeight: 360)
        .background(Theme.canvas)
        .onAppear {
            baseURL = settings.baseURL
            accountId = settings.accountId
            workspaceSlug = settings.workspaceSlug
            token = settings.apiToken
        }
    }

    private func save() {
        if let err = settings.saveConnection(
            baseURL: baseURL,
            accountId: accountId,
            workspaceSlug: workspaceSlug,
            token: token
        ) {
            error = err
            return
        }
        error = nil
        onSaved?()
        dismiss()
    }
}
