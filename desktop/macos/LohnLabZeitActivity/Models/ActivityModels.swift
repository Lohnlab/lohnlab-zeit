import Foundation

enum TrackerState: String, Codable, Sendable {
    case setup
    case paused
    case unfocused
    case idle
    case locked
    case tracking
    case ignored
    case focus
    case error
    case syncing
}

enum FocusTrackingMode: String, CaseIterable, Identifiable, Sendable {
    case mark
    case pause

    var id: String { rawValue }

    var label: String {
        switch self {
        case .mark: return "Nur markieren"
        case .pause: return "Erfassung pausieren"
        }
    }
}

struct FinishedSegment: Codable, Identifiable, Sendable, Equatable {
    var id: String { clientSegmentId }
    var clientSegmentId: String
    var startedAt: Date
    var endedAt: Date
    var host: String
    var title: String
    var url: String?
    var client: String
    /// Localized app name at capture time. Optional for older session.json rows.
    var appName: String?
    /// Merge key from ActivityContextExtractor. Optional for older rows.
    var contextKey: String?

    var durationSeconds: TimeInterval {
        endedAt.timeIntervalSince(startedAt)
    }
}

struct OpenSegment: Codable, Sendable, Equatable {
    var clientSegmentId: String
    var startedAt: Date
    var host: String
    var title: String
    var url: String?
    var appName: String?
    var contextKey: String?
}

struct FrontmostSnapshot: Equatable, Sendable {
    var bundleId: String
    var appName: String
    var pid: pid_t
    var title: String
    var url: String?
    var isBrowser: Bool
    var outlookTo: String? = nil
    var outlookSubject: String? = nil
    /// Selected / open message while reading (not compose).
    var outlookReadingSubject: String? = nil
    var outlookReadingFrom: String? = nil
}

enum ActivityDefaults {
    static let idleSeconds: TimeInterval = 5 * 60
    static let minSegmentSeconds: TimeInterval = 15
    static let switchToleranceSeconds: TimeInterval = 10
    static let sleepGapSeconds: TimeInterval = 5 * 60
    static let pollIntervalNanoseconds: UInt64 = 1_000_000_000
    static let titleMax = 300
    static let clientMac = "desktop-macos"
    static let browserBundleIds: Set<String> = [
        "com.google.Chrome",
        "com.google.Chrome.beta",
        "com.google.Chrome.canary",
        "com.brave.Browser",
        "company.thebrowser.Browser",
        "com.microsoft.edgemac",
        "org.mozilla.firefox",
        "org.mozilla.firefoxdeveloperedition",
        "com.apple.Safari",
        "com.operasoftware.Opera",
        "com.vivaldi.Vivaldi",
        "com.apple.SafariTechnologyPreview",
    ]
}

func truncateTitle(_ raw: String) -> String {
    let t = raw.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
        .trimmingCharacters(in: .whitespacesAndNewlines)
    if t.count <= ActivityDefaults.titleMax { return t }
    return String(t.prefix(ActivityDefaults.titleMax))
}
