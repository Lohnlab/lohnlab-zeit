import AppKit
import SwiftUI

extension Notification.Name {
    static let lohnlabShowSetup = Notification.Name("lohnlab.showSetup")
    static let lohnlabOpenSettings = Notification.Name("lohnlab.openSettings")
    static let lohnlabShowStatus = Notification.Name("lohnlab.showStatus")
    static let lohnlabStatusCompactChanged = Notification.Name("lohnlab.statusCompactChanged")
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var setupWindow: NSWindow?
    private var statusWindow: NSWindow?

    func applicationDidFinishLaunching(_ notification: Notification) {
        AppLog.info("applicationDidFinishLaunching pid=\(ProcessInfo.processInfo.processIdentifier)")
        AppLog.info("bundle=\(Bundle.main.bundlePath)")
        AppLog.info("logFile=\(AppLog.logFileURL.path)")
        AppLog.info("onboardingDone=\(AppSettings.shared.onboardingDone) configured=\(AppSettings.shared.isConfigured)")

        NotificationCenter.default.addObserver(
            forName: .lohnlabShowSetup,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            AppLog.info("notification showSetup")
            self?.presentSetup(activate: true)
        }
        NotificationCenter.default.addObserver(
            forName: .lohnlabShowStatus,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            AppLog.info("notification showStatus")
            self?.presentStatus(activate: true)
        }
        NotificationCenter.default.addObserver(
            forName: .lohnlabStatusCompactChanged,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.applyStatusWindowSize(animated: true)
        }

        let settings = AppSettings.shared
        if !settings.onboardingDone || !settings.isConfigured {
            if settings.onboardingDone, !settings.isConfigured {
                AppLog.info("onboardingDone but not configured → reset wizard")
                settings.onboardingDone = false
            }
            AppLog.info("need setup → presentSetup")
            presentSetup(activate: true)
        } else {
            AppLog.info("configured → status window (Spotlight/Finder reopen uses same path)")
            Task { @MainActor in
                ActivityTracker.shared.start()
            }
            presentStatus(activate: true)
        }
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        AppLog.info("open urls \(urls.map(\.absoluteString).joined(separator: ","))")
        for url in urls {
            DesktopAuth.shared.handleIncomingURL(url)
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        let settings = AppSettings.shared
        AppLog.info("applicationShouldHandleReopen hasVisibleWindows=\(flag) onboardingDone=\(settings.onboardingDone) configured=\(settings.isConfigured)")
        if !settings.onboardingDone || !settings.isConfigured {
            presentSetup(activate: true)
            return true
        }
        presentStatus(activate: true)
        return true
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        AppLog.info("applicationDidBecomeActive")
    }

    func applicationWillTerminate(_ notification: Notification) {
        AppLog.info("applicationWillTerminate")
        Task { @MainActor in
            ActivityTracker.shared.stop()
        }
    }

    func presentSetup(activate: Bool) {
        AppLog.info("presentSetup activate=\(activate)")
        NSApp.setActivationPolicy(.regular)
        if activate {
            NSApp.activate(ignoringOtherApps: true)
        }

        if let existing = setupWindow {
            existing.makeKeyAndOrderFront(nil)
            return
        }

        let root = OnboardingView(
            settings: AppSettings.shared,
            tracker: ActivityTracker.shared,
            onFinished: { [weak self] in
                self?.setupFinished()
            }
        )
        let hosting = NSHostingController(rootView: root)
        let window = NSWindow(contentViewController: hosting)
        window.title = "LohnLab Zeit"
        window.styleMask = [.titled, .closable, .miniaturizable, .resizable]
        window.backgroundColor = Theme.canvasNSColor
        window.setContentSize(NSSize(width: 520, height: 600))
        window.minSize = NSSize(width: 480, height: 520)
        window.center()
        window.isReleasedWhenClosed = false
        window.makeKeyAndOrderFront(nil)
        setupWindow = window
    }

    func presentStatus(activate: Bool) {
        AppLog.info("presentStatus activate=\(activate)")
        NSApp.setActivationPolicy(.regular)
        if activate {
            NSApp.activate(ignoringOtherApps: true)
        }

        if let existing = statusWindow {
            existing.makeKeyAndOrderFront(nil)
            AppLog.info("statusWindow reused")
            return
        }

        let root = StatusWindowView(
            tracker: ActivityTracker.shared,
            settings: AppSettings.shared,
            onClose: { [weak self] in
                AppLog.info("statusWindow close")
                self?.statusWindow?.orderOut(nil)
                self?.statusWindow = nil
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                    NSApp.setActivationPolicy(.accessory)
                    AppLog.info("activationPolicy → accessory after status close")
                }
            }
        )
        let hosting = NSHostingController(rootView: root)
        let window = NSWindow(contentViewController: hosting)
        window.title = "LohnLab Zeit"
        window.styleMask = [.titled, .closable, .miniaturizable, .resizable]
        window.backgroundColor = Theme.canvasNSColor
        window.isReleasedWhenClosed = false
        statusWindow = window
        applyStatusWindowSize(animated: false)
        if !AppSettings.shared.statusCompact {
            window.center()
        }
        window.makeKeyAndOrderFront(nil)
        AppLog.info("statusWindow created compact=\(AppSettings.shared.statusCompact)")
    }

    private func applyStatusWindowSize(animated: Bool) {
        guard let window = statusWindow else { return }
        let compact = AppSettings.shared.statusCompact
        let size = compact ? NSSize(width: 280, height: 168) : NSSize(width: 600, height: 680)
        let minSize = compact ? NSSize(width: 260, height: 150) : NSSize(width: 520, height: 560)
        window.minSize = minSize
        window.maxSize = compact ? NSSize(width: 340, height: 220) : NSSize(width: 10_000, height: 10_000)
        let apply = {
            window.setContentSize(size)
        }
        if animated {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.2
                apply()
            }
        } else {
            apply()
        }
    }

    private func setupFinished() {
        AppLog.info("setupFinished onboardingDone=\(AppSettings.shared.onboardingDone) configured=\(AppSettings.shared.isConfigured)")
        setupWindow?.orderOut(nil)
        setupWindow = nil
        Task { @MainActor in
            ActivityTracker.shared.start()
        }
        presentStatus(activate: true)
    }
}
