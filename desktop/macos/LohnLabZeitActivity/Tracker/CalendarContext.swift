import EventKit
import Foundation
import Observation

struct UpcomingEvent: Equatable, Sendable {
    var title: String
    var start: Date
    var end: Date
}

@MainActor
@Observable
final class CalendarContext {
    static let shared = CalendarContext()

    private let store = EKEventStore()
    private(set) var authorizationDenied = false
    private(set) var nextEvent: UpcomingEvent?
    private var refreshTask: Task<Void, Never>?

    private init() {}

    func setEnabled(_ enabled: Bool) {
        refreshTask?.cancel()
        refreshTask = nil
        if !enabled {
            nextEvent = nil
            authorizationDenied = false
            return
        }
        refreshTask = Task { [weak self] in
            while let self, !Task.isCancelled {
                await self.refresh()
                try? await Task.sleep(nanoseconds: 60_000_000_000)
            }
        }
        Task { await refresh() }
    }

    func refresh() async {
        let ok = await requestAccess()
        guard ok else {
            nextEvent = nil
            return
        }
        let cal = Calendar.current
        let start = Date()
        let end = cal.date(byAdding: .day, value: 1, to: start) ?? start.addingTimeInterval(86_400)
        let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
        let events = store.events(matching: predicate)
            .filter { !$0.isAllDay && $0.startDate >= start.addingTimeInterval(-15 * 60) }
            .sorted { $0.startDate < $1.startDate }
        if let first = events.first {
            nextEvent = UpcomingEvent(
                title: first.title ?? "Termin",
                start: first.startDate,
                end: first.endDate
            )
        } else {
            nextEvent = nil
        }
    }

    private func requestAccess() async -> Bool {
        if #available(macOS 14.0, *) {
            do {
                let granted = try await store.requestFullAccessToEvents()
                authorizationDenied = !granted
                return granted
            } catch {
                authorizationDenied = true
                return false
            }
        } else {
            return await withCheckedContinuation { cont in
                store.requestAccess(to: .event) { granted, _ in
                    Task { @MainActor in
                        self.authorizationDenied = !granted
                        cont.resume(returning: granted)
                    }
                }
            }
        }
    }
}
