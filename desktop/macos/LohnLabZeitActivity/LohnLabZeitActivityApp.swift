import SwiftUI

@main
struct LohnLabZeitActivityApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var tracker = ActivityTracker.shared
    @State private var settings = AppSettings.shared

    var body: some Scene {
        MenuBarExtra {
            MenuBarRoot(tracker: tracker, settings: settings)
        } label: {
            // Visible even without SF Symbol color: short text in the menu bar.
            Text(menuTitle)
        }
        .menuBarExtraStyle(.window)

        Settings {
            SettingsView(settings: settings, tracker: tracker)
                .background(Theme.canvas)
        }
    }

    private var menuTitle: String {
        switch tracker.state {
        case .tracking: return "Zeit"
        case .error: return "Zeit!"
        case .paused: return "Zeit ‖"
        case .idle, .locked: return "Zeit"
        case .focus: return "Zeit ·"
        case .syncing: return "Zeit…"
        case .setup: return "Zeit?"
        default: return "Zeit"
        }
    }

    init() {
        AppLog.info("App.init")
        ActivityTracker.shared.start()
    }
}

private struct MenuBarRoot: View {
    @Bindable var tracker: ActivityTracker
    @Bindable var settings: AppSettings
    @Environment(\.openSettings) private var openSettings

    var body: some View {
        MenuBarView(
            tracker: tracker,
            settings: settings,
            onOpenSettings: { openSettings() }
        )
        .frame(minWidth: 300, idealWidth: 340)
        .onAppear {
            tracker.start()
        }
        .onReceive(NotificationCenter.default.publisher(for: .lohnlabOpenSettings)) { _ in
            openSettings()
        }
    }
}
