import AppKit
import SwiftUI

struct SettingsView: View {
    @Bindable var settings: AppSettings
    @Bindable var tracker: ActivityTracker
    @State private var tokenField: String = ""
    @State private var denyText: String = ""
    @State private var showAdvanced = false
    @Bindable private var focusMonitor = FocusStatusMonitor.shared
    @Bindable private var calendar = CalendarContext.shared

    var body: some View {
        TabView {
            Form {
                Section {
                    HStack {
                        BrandMark(size: 28)
                        BrandWordmark(height: 22)
                        Spacer()
                    }
                    .listRowBackground(Color.clear)
                }
                Section("Verbindung") {
                    LabeledContent("Status") {
                        Text(settings.isConfigured ? "Angemeldet" : "Nicht angemeldet")
                    }
                    if !settings.workspaceSlug.isEmpty {
                        LabeledContent("Arbeitsbereich") {
                            Text(settings.workspaceSlug)
                        }
                    }
                    Button("Abmelden") {
                        settings.signOut()
                        NotificationCenter.default.post(name: .lohnlabShowSetup, object: nil)
                    }
                    .disabled(!settings.isConfigured)
                    DisclosureGroup("Erweitert", isExpanded: $showAdvanced) {
                        TextField("App-URL", text: $settings.baseURL, prompt: Text("http://localhost:3003"))
                        TextField("Konto-ID", text: $settings.accountId)
                        TextField("Workspace-Slug", text: $settings.workspaceSlug)
                        SecureField("API-Token (time:write)", text: $tokenField)
                            .onAppear { tokenField = settings.apiToken }
                            .onChange(of: tokenField) { _, new in
                                settings.apiToken = new
                            }
                        Text("Nur falls die Anmeldung nicht geht. Im Alltag reichen Microsoft oder E-Mail und Passwort.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .formStyle(.grouped)
            .tabItem { Label("Verbindung", systemImage: "link") }

            Form {
                Section("Erfassung") {
                    Toggle("Tracking aktiv", isOn: $settings.trackingEnabled)
                    Toggle("Browser nur über Chrome-Extension", isOn: $settings.browserViaExtension)
                    Text("Aus: Die Desktop-App erfasst Chrome selbst inkl. URL (empfohlen). An: Browser auslassen, Extension liefert Sites. Nicht beides parallel.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Toggle("Outlook: Empfänger und Betreff lesen", isOn: $settings.outlookDeepContext)
                    Text("Liest in Entwurfsfenstern die Felder An und Betreff über Bedienungshilfen. Bleibt in deinem Workspace. Kann je nach Outlook-Version unvollständig sein.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    LabeledContent("Idle (Sekunden)") {
                        TextField("", value: $settings.idleSeconds, format: .number)
                            .frame(width: 80)
                    }
                    LabeledContent("Min. Segment (Sekunden)") {
                        TextField("", value: $settings.minSegmentSeconds, format: .number)
                            .frame(width: 80)
                    }
                    TextField("Ausschlussliste (Bundle-IDs, kommagetrennt)", text: $denyText, axis: .vertical)
                        .lineLimit(3 ... 6)
                        .onAppear {
                            denyText = settings.denyHosts.joined(separator: ", ")
                        }
                        .onChange(of: denyText) { _, new in
                            settings.denyHosts = new
                                .split(whereSeparator: { ",;\n".contains($0) })
                                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                                .filter { !$0.isEmpty }
                        }
                }
                Section {
                    Toggle("Fokusmodus beachten", isOn: $settings.focusTrackingEnabled)
                    if settings.focusTrackingEnabled {
                        Picker("Wenn Fokus aktiv", selection: $settings.focusMode) {
                            ForEach(FocusTrackingMode.allCases) { mode in
                                Text(mode.label).tag(mode)
                            }
                        }
                        Text(focusStatusText)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                } header: {
                    Text("Fokus")
                } footer: {
                    Text("Bleibt auf diesem Mac. Standard ist „Nur markieren“, die Erfassung läuft weiter.")
                }
                Section {
                    Toggle("Nächsten Kalendertermin zeigen", isOn: $settings.calendarContextEnabled)
                    if settings.calendarContextEnabled {
                        if calendar.authorizationDenied {
                            Text("Kein Kalenderzugriff. In den Systemeinstellungen unter Datenschutz freigeben.")
                                .font(.caption)
                                .foregroundStyle(.orange)
                        } else if let event = calendar.nextEvent {
                            Text("Als Nächstes: \(event.title) um \(TimeFormat.clock(event.start))")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        } else {
                            Text("Kein Termin in den nächsten 24 Stunden.")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                } header: {
                    Text("Kalender")
                } footer: {
                    Text("Nur lesen, nur lokal in der App. Termine werden nicht an den Server gesendet.")
                }
            }
            .formStyle(.grouped)
            .tabItem { Label("Erfassung", systemImage: "timer") }

            Form {
                Section("Berechtigungen") {
                    LabeledContent("Bedienungshilfen") {
                        Text(tracker.accessibilityOK ? "Erlaubt" : "Fehlt")
                            .foregroundStyle(tracker.accessibilityOK ? .green : .orange)
                    }
                    Button("Systemeinstellungen öffnen …") {
                        tracker.openAccessibilitySettings()
                    }
                    Button("Status prüfen") {
                        tracker.refreshPermissions(prompt: false)
                    }
                    Text("App-Namen und Icons brauchen keine Extra-Rechte. Fenstertitel brauchen Bedienungshilfen.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Section("Datenschutz") {
                    Link("lohnlab.de/datenschutz", destination: URL(string: "https://lohnlab.de/datenschutz")!)
                    Text("Nur Bundle-ID, Anzeigename lokal, Fenstertitel, optional URL und Zeiten. Kein Seiteninhalt, kein Keylogging.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .formStyle(.grouped)
            .tabItem { Label("Datenschutz", systemImage: "hand.raised") }
        }
        .frame(minWidth: 500, idealWidth: 540, minHeight: 440, idealHeight: 500)
    }

    private var focusStatusText: String {
        switch focusMonitor.authorization {
        case .authorized:
            return focusMonitor.isFocused ? "Fokus ist gerade aktiv." : "Fokus ist gerade aus."
        case .denied:
            return "Fokus-Status nicht erlaubt. In den Systemeinstellungen freigeben."
        case .restricted:
            return "Fokus-Status eingeschränkt."
        case .notDetermined:
            return "Beim Einschalten fragt macOS nach der Freigabe."
        @unknown default:
            return ""
        }
    }
}
