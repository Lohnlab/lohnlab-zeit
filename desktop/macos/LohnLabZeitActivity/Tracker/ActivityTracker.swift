import AppKit
import Foundation
import Observation

@MainActor
@Observable
final class ActivityTracker {
    static let shared = ActivityTracker()

    private(set) var state: TrackerState = .setup
    private(set) var open: OpenSegment?
    private(set) var liveAppName: String = ""
    private(set) var liveHost: String = ""
    private(set) var liveTitle: String = ""
    private(set) var liveURL: String?
    private(set) var liveContextLabel: String = ""
    private(set) var liveContextKey: String = ""
    private(set) var today: [FinishedSegment] = []
    private(set) var queueCount: Int = 0
    private(set) var lastError: String?
    private(set) var syncing: Bool = false
    private(set) var accessibilityOK: Bool = false
    private(set) var screenLocked: Bool = false
    private(set) var focusActive: Bool = false
    private(set) var sessionStartedAt: Date?

    private let settings = AppSettings.shared
    private let store = SegmentStore.shared
    private let api = ActivityAPI()
    private var loopTask: Task<Void, Never>?
    private var tickCount: Int = 0
    /// Last good browser URL per bundle, so brief AX misses do not restart segments.
    private var stickyBrowserURL: [String: String] = [:]
    private var stickyOutlookSubject: String?
    private var stickyOutlookFrom: String?

    private init() {}

    func start() {
        guard loopTask == nil else {
            AppLog.info("tracker already running")
            return
        }
        AppLog.info("tracker start")
        settings.applySideEffectsOnLaunch()
        if settings.trackingEnabled, sessionStartedAt == nil {
            sessionStartedAt = Date()
        }
        loopTask = Task { [weak self] in
            while let self, !Task.isCancelled {
                await self.tick()
                try? await Task.sleep(nanoseconds: ActivityDefaults.pollIntervalNanoseconds)
            }
        }
        Task { await refreshFromStore() }
    }

    func stop() {
        loopTask?.cancel()
        loopTask = nil
    }

    func togglePause() {
        settings.trackingEnabled.toggle()
        if settings.trackingEnabled {
            sessionStartedAt = Date()
        }
        Task { await evaluate() }
    }

    func syncNow() {
        Task { await flushQueue() }
    }

    func refreshPermissions(prompt: Bool = false) {
        accessibilityOK = FrontmostProbe.accessibilityTrusted
        if prompt, !accessibilityOK {
            accessibilityOK = FrontmostProbe.requestAccessibilityPrompt()
        }
    }

    func openAccessibilitySettings() {
        FrontmostProbe.openAccessibilitySettings()
    }

    private func tick() async {
        accessibilityOK = FrontmostProbe.accessibilityTrusted
        screenLocked = SessionLockMonitor.isLocked
        tickCount += 1
        if settings.focusTrackingEnabled, tickCount % 5 == 0 {
            FocusStatusMonitor.shared.refresh()
        }
        focusActive = settings.focusTrackingEnabled && FocusStatusMonitor.shared.isFocused
        await evaluate()
        if queueCount > 0, settings.isConfigured {
            await flushQueue()
        }
    }

    private func evaluate() async {
        let snap = await store.snapshot()
        open = snap.open
        today = snap.today
        queueCount = snap.queue.count
        let now = Date()

        if !settings.isConfigured {
            await closeOpen(at: now, reason: .setup)
            state = .setup
            clearLive()
            return
        }
        if !settings.trackingEnabled {
            await closeOpen(at: now, reason: .paused)
            state = .paused
            clearLive()
            return
        }

        if screenLocked {
            await closeOpen(at: now, reason: .locked)
            state = .locked
            clearLive()
            return
        }

        if focusActive, settings.focusMode == .pause {
            await closeOpen(at: now, reason: .focus)
            state = .focus
            clearLive()
            return
        }

        if let last = snap.lastPollAt, now.timeIntervalSince(last) > ActivityDefaults.sleepGapSeconds {
            await store.setOpen(nil)
            open = nil
        }
        await store.setLastPoll(now)

        if IdleMonitor.isIdle(threshold: settings.idleSeconds) {
            await closeOpen(at: now, reason: .idle)
            state = lastError == nil ? .idle : .error
            clearLive()
            return
        }

        let deepOutlook = settings.outlookDeepContext && tickCount % 3 == 0
        let readingOutlook = tickCount % 2 == 0
        guard let front = FrontmostProbe.snapshot(
            outlookReadingContext: readingOutlook,
            outlookDeepContext: deepOutlook
        ) else {
            await closeOpen(at: now, reason: .unfocused)
            state = .unfocused
            clearLive()
            return
        }

        let resolvedURL = resolvedBrowserURL(for: front)
        let (readingSubject, readingFrom) = resolvedOutlookReading(for: front)
        let ctx = ActivityContextExtractor.extract(
            bundleId: front.bundleId,
            appName: front.appName,
            title: front.title,
            url: resolvedURL,
            composeTo: front.outlookTo,
            composeSubject: front.outlookSubject,
            readingSubject: readingSubject,
            readingFrom: readingFrom
        )

        liveAppName = front.appName
        liveHost = front.bundleId
        liveTitle = ctx.storageTitle
        liveURL = resolvedURL
        liveContextLabel = ctx.displayLabel
        liveContextKey = ctx.contextKey

        let deny = Set(settings.denyHosts.map { $0.lowercased() })
        if deny.contains(front.bundleId.lowercased()) || deny.contains(front.appName.lowercased()) {
            await closeOpen(at: now, reason: .ignored)
            state = .ignored
            return
        }

        if settings.browserViaExtension, front.isBrowser {
            await closeOpen(at: now, reason: .ignored)
            state = .ignored
            return
        }

        let currentKey = open?.contextKey ?? open.map { "app:\($0.host)" }
        if let current = open, shouldContinue(open: current, currentKey: currentKey, newKey: ctx.contextKey, bundleId: front.bundleId) {
            let keepKey = currentKey ?? ctx.contextKey
            let titleForStore = ctx.contextKey.hasSuffix(":unknown") ? current.title : ctx.storageTitle
            let urlForStore = resolvedURL ?? current.url
            if titleForStore != current.title || urlForStore != current.url || current.appName != front.appName
                || current.contextKey != keepKey
            {
                await store.updateOpenMeta(
                    title: titleForStore,
                    url: urlForStore,
                    appName: front.appName,
                    contextKey: keepKey
                )
                open = await store.snapshot().open
            }
            if focusActive, settings.focusMode == .mark {
                state = .focus
            } else {
                state = syncing ? .syncing : (lastError == nil ? .tracking : .error)
            }
            return
        }

        if open != nil {
            await closeOpen(at: now, reason: .tracking)
        }

        let newOpen = OpenSegment(
            clientSegmentId: UUID().uuidString,
            startedAt: now,
            host: front.bundleId,
            title: ctx.storageTitle.isEmpty ? front.appName : ctx.storageTitle,
            url: resolvedURL,
            appName: front.appName,
            contextKey: ctx.contextKey
        )
        await store.setOpen(newOpen)
        open = newOpen
        state = focusActive && settings.focusMode == .mark ? .focus : .tracking
        await refreshFromStore()
    }

    private func resolvedBrowserURL(for front: FrontmostSnapshot) -> String? {
        guard front.isBrowser else {
            stickyBrowserURL.removeValue(forKey: front.bundleId)
            return front.url
        }
        if let url = front.url, !url.isEmpty {
            stickyBrowserURL[front.bundleId] = url
            return url
        }
        return stickyBrowserURL[front.bundleId] ?? open?.url
    }

    private func resolvedOutlookReading(for front: FrontmostSnapshot) -> (String?, String?) {
        let isOutlook = front.bundleId == "com.microsoft.Outlook"
            || front.bundleId.lowercased().contains("outlook")
        guard isOutlook else {
            stickyOutlookSubject = nil
            stickyOutlookFrom = nil
            return (nil, nil)
        }
        if let subject = front.outlookReadingSubject, !subject.isEmpty {
            stickyOutlookSubject = subject
            stickyOutlookFrom = front.outlookReadingFrom
            return (subject, front.outlookReadingFrom)
        }
        return (stickyOutlookSubject, stickyOutlookFrom)
    }

    private func shouldContinue(open: OpenSegment, currentKey: String?, newKey: String, bundleId: String) -> Bool {
        if currentKey == newKey { return true }
        // Brief AX miss: same browser, unknown key, keep the open site segment.
        if ActivityDefaults.browserBundleIds.contains(bundleId),
           open.host == bundleId,
           newKey.hasSuffix(":unknown"),
           !(currentKey ?? "").hasSuffix(":unknown")
        {
            return true
        }
        return false
    }

    private func clearLive() {
        liveAppName = ""
        liveHost = ""
        liveTitle = ""
        liveURL = nil
        liveContextLabel = ""
        liveContextKey = ""
    }

    private func closeOpen(at now: Date, reason: TrackerState) async {
        let host = open?.host
        let minSeconds: TimeInterval = {
            if let host, ActivityDefaults.browserBundleIds.contains(host) {
                return min(settings.minSegmentSeconds, 3)
            }
            return settings.minSegmentSeconds
        }()
        _ = await store.commitOpen(endedAt: now, minSeconds: minSeconds)
        open = await store.snapshot().open
        await refreshFromStore()
        _ = reason
    }

    private func refreshFromStore() async {
        let snap = await store.snapshot()
        open = snap.open
        today = Array(snap.today.prefix(40))
        queueCount = snap.queue.count
    }

    private func flushQueue() async {
        let batch = await store.dequeueBatch(limit: 40)
        guard !batch.isEmpty else { return }
        syncing = true
        state = .syncing
        defer { syncing = false }
        do {
            try await api.upload(segments: batch)
            await store.removeFromQueue(ids: Set(batch.map(\.clientSegmentId)))
            lastError = nil
            await refreshFromStore()
            state = settings.trackingEnabled ? .tracking : .paused
        } catch {
            lastError = error.localizedDescription
            state = .error
            await refreshFromStore()
        }
    }
}
