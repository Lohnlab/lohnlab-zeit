import SwiftUI

struct MenuBarView: View {
    @Bindable var tracker: ActivityTracker
    @Bindable var settings: AppSettings
    var showsWindowChromeActions: Bool = false
    var onOpenSettings: (() -> Void)?
    var onCloseWindow: (() -> Void)?

    var body: some View {
        TodayDashboardView(
            tracker: tracker,
            settings: settings,
            compact: true,
            showsWindowChrome: showsWindowChromeActions,
            onOpenSettings: onOpenSettings,
            onCloseWindow: onCloseWindow
        )
        .frame(minWidth: 340, idealWidth: 360, maxWidth: 400)
        .frame(maxHeight: 520)
    }
}
