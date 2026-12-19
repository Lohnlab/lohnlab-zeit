import Foundation
import Observation

@Observable
final class AppSettings {
    static let shared = AppSettings()

    private let defaults = UserDefaults.standard
    private enum Key {
        static let baseURL = "baseURL"
        static let accountId = "accountId"
        static let workspaceSlug = "workspaceSlug"
        static let trackingEnabled = "trackingEnabled"
        static let browserViaExtension = "browserViaExtension"
        static let idleSeconds = "idleSeconds"
        static let minSegmentSeconds = "minSegmentSeconds"
        static let denyHosts = "denyHosts"
        static let onboardingDone = "onboardingDone"
        static let calendarContextEnabled = "calendarContextEnabled"
        static let focusMode = "focusMode"
        static let focusTrackingEnabled = "focusTrackingEnabled"
        static let statusCompact = "statusCompact"
        static let outlookDeepContext = "outlookDeepContext"
    }

    var baseURL: String {
        didSet { defaults.set(baseURL, forKey: Key.baseURL) }
    }

    var accountId: String {
        didSet { defaults.set(accountId, forKey: Key.accountId) }
    }

    var workspaceSlug: String {
        didSet { defaults.set(workspaceSlug, forKey: Key.workspaceSlug) }
    }

    var trackingEnabled: Bool {
        didSet { defaults.set(trackingEnabled, forKey: Key.trackingEnabled) }
    }

    var browserViaExtension: Bool {
        didSet { defaults.set(browserViaExtension, forKey: Key.browserViaExtension) }
    }

    var idleSeconds: Double {
        didSet { defaults.set(idleSeconds, forKey: Key.idleSeconds) }
    }

    var minSegmentSeconds: Double {
        didSet { defaults.set(minSegmentSeconds, forKey: Key.minSegmentSeconds) }
    }

    var denyHosts: [String] {
        didSet { defaults.set(denyHosts, forKey: Key.denyHosts) }
    }

    var onboardingDone: Bool {
        didSet { defaults.set(onboardingDone, forKey: Key.onboardingDone) }
    }

    /// Show next calendar event locally. Requests EventKit only when turned on.
    var calendarContextEnabled: Bool {
        didSet {
            defaults.set(calendarContextEnabled, forKey: Key.calendarContextEnabled)
            Task { @MainActor in
                CalendarContext.shared.setEnabled(calendarContextEnabled)
            }
        }
    }

    /// Observe macOS Focus status.
    var focusTrackingEnabled: Bool {
        didSet {
            defaults.set(focusTrackingEnabled, forKey: Key.focusTrackingEnabled)
            if focusTrackingEnabled {
                Task { @MainActor in
                    FocusStatusMonitor.shared.requestAccessIfNeeded()
                }
            }
        }
    }

    var focusMode: FocusTrackingMode {
        didSet { defaults.set(focusMode.rawValue, forKey: Key.focusMode) }
    }

    /// Statusfenster nur mit Timer, Pause und Beenden.
    var statusCompact: Bool {
        didSet {
            defaults.set(statusCompact, forKey: Key.statusCompact)
            NotificationCenter.default.post(name: .lohnlabStatusCompactChanged, object: nil)
        }
    }

    /// Outlook: An- und Betreff-Felder per Bedienungshilfen lesen (Entwurf).
    var outlookDeepContext: Bool {
        didSet { defaults.set(outlookDeepContext, forKey: Key.outlookDeepContext) }
    }

    var apiToken: String {
        get { KeychainStore.loadToken() ?? "" }
        set { KeychainStore.saveToken(newValue) }
    }

    var isConfigured: Bool {
        !baseURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !accountId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !apiToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var reviewURL: URL? {
        let slug = workspaceSlug.trimmingCharacters(in: .whitespacesAndNewlines)
        let base = baseURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard !slug.isEmpty, !base.isEmpty, let url = URL(string: "\(base)/w/\(slug)/time?activity=1") else {
            return nil
        }
        return url
    }

    @discardableResult
    func saveConnection(baseURL: String, accountId: String, workspaceSlug: String, token: String) -> String? {
        self.baseURL = baseURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        self.accountId = accountId.trimmingCharacters(in: .whitespacesAndNewlines)
        self.workspaceSlug = workspaceSlug.trimmingCharacters(in: .whitespacesAndNewlines)
        let ok = KeychainStore.saveToken(token)
        defaults.synchronize()
        if self.baseURL.isEmpty { return "App-URL fehlt." }
        if self.accountId.isEmpty { return "Konto-ID fehlt." }
        if !ok || apiToken.isEmpty { return "API-Token konnte nicht gespeichert werden." }
        return nil
    }

    func applyDesktopConnect(token: String, accountId: String, slug: String, appUrl: String) -> String? {
        saveConnection(baseURL: appUrl, accountId: accountId, workspaceSlug: slug, token: token)
    }

    func signOut() {
        KeychainStore.deleteAll()
        accountId = ""
        workspaceSlug = ""
        onboardingDone = false
        defaults.synchronize()
    }

    private init() {
        let storedURL = defaults.string(forKey: Key.baseURL) ?? ""
        baseURL = storedURL.isEmpty ? AppOrigin.fallback : storedURL
        accountId = defaults.string(forKey: Key.accountId) ?? ""
        workspaceSlug = defaults.string(forKey: Key.workspaceSlug) ?? ""
        trackingEnabled = defaults.object(forKey: Key.trackingEnabled) as? Bool ?? true
        // Desktop tracks Chrome URLs by default; Extension only when explicitly enabled.
        browserViaExtension = defaults.object(forKey: Key.browserViaExtension) as? Bool ?? false
        idleSeconds = defaults.object(forKey: Key.idleSeconds) as? Double ?? ActivityDefaults.idleSeconds
        minSegmentSeconds = defaults.object(forKey: Key.minSegmentSeconds) as? Double
            ?? ActivityDefaults.minSegmentSeconds
        denyHosts = defaults.stringArray(forKey: Key.denyHosts) ?? []
        onboardingDone = defaults.bool(forKey: Key.onboardingDone)
        calendarContextEnabled = defaults.bool(forKey: Key.calendarContextEnabled)
        focusTrackingEnabled = defaults.object(forKey: Key.focusTrackingEnabled) as? Bool ?? false
        if let raw = defaults.string(forKey: Key.focusMode), let mode = FocusTrackingMode(rawValue: raw) {
            focusMode = mode
        } else {
            focusMode = .mark
        }
        statusCompact = defaults.bool(forKey: Key.statusCompact)
        outlookDeepContext = defaults.bool(forKey: Key.outlookDeepContext)
    }

    @MainActor
    func applySideEffectsOnLaunch() {
        CalendarContext.shared.setEnabled(calendarContextEnabled)
        if focusTrackingEnabled {
            FocusStatusMonitor.shared.requestAccessIfNeeded()
        }
    }
}
