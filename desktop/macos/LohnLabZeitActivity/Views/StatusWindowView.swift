import SwiftUI

struct StatusWindowView: View {
    @Bindable var tracker: ActivityTracker
    @Bindable var settings: AppSettings
    var onClose: () -> Void

    var body: some View {
        Group {
            if settings.statusCompact {
                MiniTrackerView(tracker: tracker, settings: settings) {
                    settings.statusCompact = false
                }
            } else {
                TodayDashboardView(
                    tracker: tracker,
                    settings: settings,
                    compact: false,
                    showsWindowChrome: true,
                    onOpenSettings: {
                        NotificationCenter.default.post(name: .lohnlabOpenSettings, object: nil)
                    },
                    onCloseWindow: onClose
                )
            }
        }
        .frame(
            minWidth: settings.statusCompact ? 260 : 520,
            idealWidth: settings.statusCompact ? 280 : 600,
            maxWidth: settings.statusCompact ? 320 : .infinity,
            minHeight: settings.statusCompact ? 150 : 560,
            idealHeight: settings.statusCompact ? 168 : 680,
            maxHeight: settings.statusCompact ? 220 : .infinity
        )
        .onAppear {
            AppLog.info("StatusWindow appeared; compact=\(settings.statusCompact) state=\(tracker.state.rawValue)")
            tracker.start()
        }
    }
}
