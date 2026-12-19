import CoreGraphics
import Foundation

enum IdleMonitor {
    /// Seconds since last keyboard or mouse event (combined).
    static func secondsSinceLastInput() -> TimeInterval {
        // ~0 means “any event” (common CoreGraphics pattern for idle detection).
        let anyType = CGEventType(rawValue: ~0)!
        let any = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: anyType)
        let mouseMove = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .mouseMoved)
        let keyDown = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .keyDown)
        let leftDown = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .leftMouseDown)
        let values = [any, mouseMove, keyDown, leftDown].filter { $0.isFinite && $0 >= 0 }
        return values.min() ?? 0
    }

    static func isIdle(threshold: TimeInterval) -> Bool {
        secondsSinceLastInput() >= threshold
    }
}
