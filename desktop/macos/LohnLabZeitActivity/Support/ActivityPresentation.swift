import Foundation

/// One row in the Heute list after merging fragmented same-context spans.
struct DisplaySpan: Identifiable, Equatable {
    var id: String
    var host: String
    var appName: String?
    var title: String
    var url: String?
    var contextKey: String
    var startedAt: Date
    var endedAt: Date
    var pieceCount: Int

    var durationSeconds: TimeInterval {
        endedAt.timeIntervalSince(startedAt)
    }
}

enum ActivityPresentation {
    static let mergeGapSeconds: TimeInterval = 120

    static func contextKey(for seg: FinishedSegment) -> String {
        if let key = seg.contextKey, !key.isEmpty { return key }
        let ctx = ActivityContextExtractor.extract(
            bundleId: seg.host,
            appName: seg.appName ?? seg.host,
            title: seg.title,
            url: seg.url
        )
        return ctx.contextKey
    }

    static func mergeForDisplay(_ segments: [FinishedSegment], gapSeconds: TimeInterval = mergeGapSeconds) -> [DisplaySpan] {
        let chronological = segments.sorted { $0.startedAt < $1.startedAt }
        var spans: [DisplaySpan] = []
        for seg in chronological {
            let key = contextKey(for: seg)
            if var last = spans.last,
               last.contextKey == key,
               seg.startedAt.timeIntervalSince(last.endedAt) <= gapSeconds
            {
                last.endedAt = max(last.endedAt, seg.endedAt)
                last.pieceCount += 1
                if seg.title.count > last.title.count { last.title = seg.title }
                if let url = seg.url, !url.isEmpty { last.url = url }
                if last.appName == nil { last.appName = seg.appName }
                spans[spans.count - 1] = last
            } else {
                spans.append(
                    DisplaySpan(
                        id: seg.clientSegmentId,
                        host: seg.host,
                        appName: seg.appName,
                        title: seg.title,
                        url: seg.url,
                        contextKey: key,
                        startedAt: seg.startedAt,
                        endedAt: seg.endedAt,
                        pieceCount: 1
                    )
                )
            }
        }
        return spans.reversed()
    }

    /// Secondary line: prefer stored/enriched title, never raw editor file paths when we have a project.
    static func humanSubtitle(appName: String, title: String, url: String? = nil, bundleId: String = "") -> String? {
        let ctx = ActivityContextExtractor.extract(
            bundleId: bundleId.isEmpty ? "unknown" : bundleId,
            appName: appName,
            title: title,
            url: url
        )
        let label = ctx.displayLabel.trimmingCharacters(in: .whitespacesAndNewlines)
        if !label.isEmpty, label.caseInsensitiveCompare(appName) != .orderedSame {
            return label
        }
        let storage = ctx.storageTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        if !storage.isEmpty, storage.caseInsensitiveCompare(appName) != .orderedSame {
            return storage
        }
        return nil
    }

    static func badge(forTitle title: String) -> FileKindBadge? {
        let lower = title.lowercased()
        let patterns: [(FileKindBadge, [String])] = [
            (.spreadsheet, [".xlsx", ".xls", ".csv", ".numbers"]),
            (.pdf, [".pdf"]),
            (.presentation, [".pptx", ".ppt", ".key"]),
            (.document, [".docx", ".doc", ".pages", ".rtf", ".odt"]),
            (.image, [".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic"]),
        ]
        for (kind, exts) in patterns {
            if exts.contains(where: { lower.contains($0) }) { return kind }
        }
        return nil
    }
}
