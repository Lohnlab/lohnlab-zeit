import Foundation

/// Persists open segment, finished queue and today's list under Application Support.
actor SegmentStore {
    static let shared = SegmentStore()

    private struct DiskState: Codable {
        var open: OpenSegment?
        var queue: [FinishedSegment]
        var today: [FinishedSegment]
        var todayKey: String
        var lastPollAt: Date?
    }

    private var state: DiskState
    private let fileURL: URL
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    private init() {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
            .appendingPathComponent("LohnLabZeitActivity", isDirectory: true)
        try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        fileURL = support.appendingPathComponent("session.json")
        encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        if let data = try? Data(contentsOf: fileURL),
           let loaded = try? decoder.decode(DiskState.self, from: data)
        {
            state = loaded
        } else {
            state = DiskState(open: nil, queue: [], today: [], todayKey: Self.localDayKey(), lastPollAt: nil)
        }
        rotateTodayIfNeeded()
    }

    private static func localDayKey(now: Date = Date()) -> String {
        let f = DateFormatter()
        f.calendar = Calendar.current
        f.locale = Locale(identifier: "en_CA")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: now)
    }

    private func rotateTodayIfNeeded(now: Date = Date()) {
        let key = Self.localDayKey(now: now)
        if state.todayKey != key {
            state.today = []
            state.todayKey = key
        }
    }

    func snapshot() -> (open: OpenSegment?, queue: [FinishedSegment], today: [FinishedSegment], lastPollAt: Date?) {
        rotateTodayIfNeeded()
        return (state.open, state.queue, state.today, state.lastPollAt)
    }

    func setLastPoll(_ date: Date) {
        state.lastPollAt = date
        persist()
    }

    func setOpen(_ open: OpenSegment?) {
        state.open = open
        persist()
    }

    func commitOpen(endedAt: Date, minSeconds: TimeInterval) -> FinishedSegment? {
        guard let open = state.open else { return nil }
        state.open = nil
        let duration = endedAt.timeIntervalSince(open.startedAt)
        defer { persist() }
        rotateTodayIfNeeded(now: endedAt)

        // Short leftover after a context flicker: stitch onto the previous same-key row.
        if duration < minSeconds {
            if let key = open.contextKey, !key.isEmpty,
               var prev = state.today.first,
               prev.contextKey == key,
               open.startedAt.timeIntervalSince(prev.endedAt) <= ActivityDefaults.switchToleranceSeconds
            {
                prev.endedAt = max(prev.endedAt, endedAt)
                if open.title.count > prev.title.count { prev.title = open.title }
                if let url = open.url, !url.isEmpty { prev.url = url }
                state.today[0] = prev
                if let idx = state.queue.firstIndex(where: { $0.clientSegmentId == prev.clientSegmentId }) {
                    state.queue[idx] = prev
                }
            }
            return nil
        }

        let finished = FinishedSegment(
            clientSegmentId: open.clientSegmentId,
            startedAt: open.startedAt,
            endedAt: endedAt,
            host: open.host,
            title: open.title,
            url: open.url,
            client: ActivityDefaults.clientMac,
            appName: open.appName,
            contextKey: open.contextKey
        )
        state.queue.append(finished)
        state.today.insert(finished, at: 0)
        if state.today.count > 200 {
            state.today = Array(state.today.prefix(200))
        }
        return finished
    }

    func updateOpenMeta(title: String, url: String?, appName: String?, contextKey: String?) {
        guard var open = state.open else { return }
        open.title = truncateTitle(title)
        if let url { open.url = url }
        if let appName, !appName.isEmpty { open.appName = appName }
        if let contextKey, !contextKey.isEmpty { open.contextKey = contextKey }
        state.open = open
        persist()
    }

    func dequeueBatch(limit: Int = 40) -> [FinishedSegment] {
        let batch = Array(state.queue.prefix(limit))
        return batch
    }

    func removeFromQueue(ids: Set<String>) {
        state.queue.removeAll { ids.contains($0.clientSegmentId) }
        persist()
    }

    private func persist() {
        guard let data = try? encoder.encode(state) else { return }
        try? data.write(to: fileURL, options: [.atomic])
    }
}
