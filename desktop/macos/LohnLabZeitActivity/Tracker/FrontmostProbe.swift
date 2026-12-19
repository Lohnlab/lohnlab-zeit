import AppKit
import ApplicationServices
import Foundation

struct OutlookComposeFields: Equatable, Sendable {
    var to: String?
    var subject: String?
}

struct OutlookReadingFields: Equatable, Sendable {
    var subject: String?
    var from: String?
}

enum FrontmostProbe {
    /// Frontmost app. Bundle ID and name need no special permission.
    /// Window title uses Accessibility only when trusted (no Screen Recording fallback by default).
    static func snapshot(
        includeWindowTitle: Bool = true,
        outlookReadingContext: Bool = true,
        outlookDeepContext: Bool = false
    ) -> FrontmostSnapshot? {
        guard let app = NSWorkspace.shared.frontmostApplication else { return nil }
        let bundleId = app.bundleIdentifier ?? app.localizedName ?? "unknown"
        let name = app.localizedName ?? bundleId
        let pid = app.processIdentifier
        let trusted = accessibilityTrusted
        var title = ""
        var url: String?
        var compose: OutlookComposeFields?
        var reading: OutlookReadingFields?
        if includeWindowTitle, trusted {
            title = windowTitleViaAccessibility(for: pid) ?? ""
            url = browserURL(for: pid, bundleId: bundleId)
            if isOutlook(bundleId) {
                // Open message subject/from; compose To/Betreff stays behind the privacy flag.
                if outlookReadingContext {
                    reading = outlookReadingFields(for: pid)
                }
                if outlookDeepContext {
                    compose = outlookComposeFields(for: pid)
                }
            }
        }
        let isBrowser = ActivityDefaults.browserBundleIds.contains(bundleId)
        return FrontmostSnapshot(
            bundleId: bundleId,
            appName: name,
            pid: pid,
            title: truncateTitle(title.isEmpty ? name : title),
            url: url,
            isBrowser: isBrowser,
            outlookTo: compose?.to,
            outlookSubject: compose?.subject,
            outlookReadingSubject: reading?.subject,
            outlookReadingFrom: reading?.from
        )
    }

    static var accessibilityTrusted: Bool {
        AXIsProcessTrusted()
    }

    @discardableResult
    static func requestAccessibilityPrompt() -> Bool {
        let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        return AXIsProcessTrustedWithOptions(opts)
    }

    static func openAccessibilitySettings() {
        let urls = [
            "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
            "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility",
        ]
        for s in urls {
            if let url = URL(string: s) {
                NSWorkspace.shared.open(url)
                return
            }
        }
    }

    // MARK: - Title

    private static func windowTitleViaAccessibility(for pid: pid_t) -> String? {
        let appRef = AXUIElementCreateApplication(pid)
        var focused: CFTypeRef?
        let focusStatus = AXUIElementCopyAttributeValue(appRef, kAXFocusedWindowAttribute as CFString, &focused)
        if focusStatus == .success, let focused {
            return axString(focused as! AXUIElement, kAXTitleAttribute as CFString)
        }
        var windows: CFTypeRef?
        guard AXUIElementCopyAttributeValue(appRef, kAXWindowsAttribute as CFString, &windows) == .success,
              let list = windows as? [AXUIElement],
              let first = list.first
        else { return nil }
        return axString(first, kAXTitleAttribute as CFString)
    }

    private static func axString(_ element: AXUIElement, _ attr: CFString) -> String? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, attr, &value) == .success,
              let s = value as? String
        else { return nil }
        return s
    }

    private static func focusedWindow(for pid: pid_t) -> AXUIElement? {
        let appRef = AXUIElementCreateApplication(pid)
        var focused: CFTypeRef?
        if AXUIElementCopyAttributeValue(appRef, kAXFocusedWindowAttribute as CFString, &focused) == .success,
           let focused
        {
            return (focused as! AXUIElement)
        }
        var windows: CFTypeRef?
        guard AXUIElementCopyAttributeValue(appRef, kAXWindowsAttribute as CFString, &windows) == .success,
              let list = windows as? [AXUIElement],
              let first = list.first
        else { return nil }
        return first
    }

    // MARK: - Browser URL

    private static func browserURL(for pid: pid_t, bundleId: String) -> String? {
        guard ActivityDefaults.browserBundleIds.contains(bundleId) else { return nil }
        guard let win = focusedWindow(for: pid) else { return nil }
        if let doc = axString(win, kAXDocumentAttribute as CFString),
           doc.hasPrefix("http://") || doc.hasPrefix("https://")
        {
            return String(doc.prefix(2048))
        }
        if let fromTree = findHTTPString(in: win, depth: 0, maxDepth: 8) {
            return String(fromTree.prefix(2048))
        }
        return nil
    }

    private static func findHTTPString(in element: AXUIElement, depth: Int, maxDepth: Int) -> String? {
        if depth > maxDepth { return nil }
        if let value = axString(element, kAXValueAttribute as CFString),
           value.hasPrefix("http://") || value.hasPrefix("https://")
        {
            return value
        }
        if let value = axString(element, "AXURL" as CFString),
           value.hasPrefix("http://") || value.hasPrefix("https://")
        {
            return value
        }
        var children: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &children) == .success,
              let list = children as? [AXUIElement]
        else { return nil }
        for child in list.prefix(40) {
            if let found = findHTTPString(in: child, depth: depth + 1, maxDepth: maxDepth) {
                return found
            }
        }
        return nil
    }

    // MARK: - Outlook

    private static func isOutlook(_ bundleId: String) -> Bool {
        bundleId == "com.microsoft.Outlook" || bundleId.lowercased().contains("outlook")
    }

    private static func outlookComposeFields(for pid: pid_t) -> OutlookComposeFields? {
        guard let win = focusedWindow(for: pid) else { return nil }
        return scanOutlookComposeFields(in: win)
    }

    private static func outlookReadingFields(for pid: pid_t) -> OutlookReadingFields? {
        guard let win = focusedWindow(for: pid) else { return nil }
        if let fromSelection = selectedMessage(in: win) {
            return fromSelection
        }
        return readingPaneHeuristic(in: win)
    }

    private static func scanOutlookComposeFields(in root: AXUIElement) -> OutlookComposeFields? {
        var to: String?
        var subject: String?
        var labels: [(String, AXUIElement)] = []
        collectLabeledFields(in: root, depth: 0, maxDepth: 12, into: &labels)
        let toKeys = ["an", "to", "empfänger", "recipient"]
        let subjectKeys = ["betreff", "subject"]
        for (label, field) in labels {
            let l = label.lowercased()
            if to == nil, toKeys.contains(where: { l == $0 || l.hasPrefix($0 + ":") || l.hasPrefix($0 + " ") }) {
                to = axString(field, kAXValueAttribute as CFString)
                    ?? axString(field, kAXTitleAttribute as CFString)
            }
            if subject == nil, subjectKeys.contains(where: { l == $0 || l.hasPrefix($0 + ":") }) {
                subject = axString(field, kAXValueAttribute as CFString)
            }
        }
        if to == nil && subject == nil { return nil }
        let cleanedTo = to?
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return OutlookComposeFields(
            to: cleanedTo?.isEmpty == false ? cleanedTo : nil,
            subject: subject?.trimmingCharacters(in: .whitespacesAndNewlines)
        )
    }

    private static func selectedMessage(in root: AXUIElement) -> OutlookReadingFields? {
        var found: OutlookReadingFields?
        walkSelected(in: root, depth: 0, maxDepth: 14) { fields in
            if found == nil { found = fields }
        }
        return found
    }

    private static func walkSelected(
        in element: AXUIElement,
        depth: Int,
        maxDepth: Int,
        onFind: (OutlookReadingFields) -> Void
    ) {
        if depth > maxDepth { return }

        var selectedRows: CFTypeRef?
        if AXUIElementCopyAttributeValue(element, kAXSelectedRowsAttribute as CFString, &selectedRows) == .success,
           let rows = selectedRows as? [AXUIElement],
           let row = rows.first
        {
            if let parsed = parseMessageRow(row) {
                onFind(parsed)
                return
            }
        }

        var selectedChildren: CFTypeRef?
        if AXUIElementCopyAttributeValue(element, kAXSelectedChildrenAttribute as CFString, &selectedChildren) == .success,
           let kids = selectedChildren as? [AXUIElement],
           let first = kids.first
        {
            if let parsed = parseMessageRow(first) {
                onFind(parsed)
                return
            }
            // Sometimes selection is a cell; try parent-less title on the child tree
            if let parsed = parseMessageRowDeep(first) {
                onFind(parsed)
                return
            }
        }

        var children: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &children) == .success,
              let list = children as? [AXUIElement]
        else { return }
        for child in list.prefix(45) {
            walkSelected(in: child, depth: depth + 1, maxDepth: maxDepth, onFind: onFind)
        }
    }

    private static func parseMessageRow(_ row: AXUIElement) -> OutlookReadingFields? {
        let title = axString(row, kAXTitleAttribute as CFString)
            ?? axString(row, kAXDescriptionAttribute as CFString)
            ?? ""
        if let parsed = parseMessageLabel(title) { return parsed }
        return parseMessageRowDeep(row)
    }

    private static func parseMessageRowDeep(_ row: AXUIElement) -> OutlookReadingFields? {
        var parts: [String] = []
        collectTextSnippets(in: row, depth: 0, maxDepth: 4, into: &parts)
        let joined = parts
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty && $0.count > 2 }
        // Typical: [Sender, Subject, Preview…] or [Subject, Sender]
        let candidates = joined.filter { !looksLikeMailboxChrome($0) }
        guard let subject = candidates.first(where: { $0.count >= 4 }) else { return nil }
        let from = candidates.dropFirst().first { $0.contains("@") || looksLikePersonName($0) }
        return OutlookReadingFields(
            subject: String(subject.prefix(160)),
            from: from.map { String($0.prefix(80)) }
        )
    }

    private static func parseMessageLabel(_ raw: String) -> OutlookReadingFields? {
        let cleaned = raw
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard cleaned.count >= 4, !looksLikeMailboxChrome(cleaned) else { return nil }

        // "Subject — From" / "Subject, From" / "From: Subject"
        let separators = [" — ", " – ", " - ", " • ", ", "]
        for sep in separators {
            if let range = cleaned.range(of: sep) {
                let left = String(cleaned[..<range.lowerBound]).trimmingCharacters(in: .whitespaces)
                let right = String(cleaned[range.upperBound...]).trimmingCharacters(in: .whitespaces)
                if left.count >= 3, right.count >= 2 {
                    if looksLikePersonName(left) || left.contains("@") {
                        return OutlookReadingFields(subject: String(right.prefix(160)), from: String(left.prefix(80)))
                    }
                    return OutlookReadingFields(subject: String(left.prefix(160)), from: String(right.prefix(80)))
                }
            }
        }
        return OutlookReadingFields(subject: String(cleaned.prefix(160)), from: nil)
    }

    /// Fallback when selection APIs fail: largest non-chrome static text in the window.
    private static func readingPaneHeuristic(in root: AXUIElement) -> OutlookReadingFields? {
        var snippets: [String] = []
        collectTextSnippets(in: root, depth: 0, maxDepth: 10, into: &snippets)
        let filtered = snippets
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { $0.count >= 8 && $0.count <= 160 && !looksLikeMailboxChrome($0) }
            .filter { !$0.hasPrefix("http") }
        // Prefer medium-length lines (subjects), not huge body paragraphs
        let ranked = filtered.sorted { a, b in
            abs(a.count - 40) < abs(b.count - 40)
        }
        guard let subject = ranked.first else { return nil }
        let from = filtered.first { $0.contains("@") || (looksLikePersonName($0) && $0 != subject) }
        return OutlookReadingFields(subject: subject, from: from)
    }

    private static func collectTextSnippets(
        in element: AXUIElement,
        depth: Int,
        maxDepth: Int,
        into out: inout [String]
    ) {
        if depth > maxDepth || out.count > 80 { return }
        var roleRef: CFTypeRef?
        let role = AXUIElementCopyAttributeValue(element, kAXRoleAttribute as CFString, &roleRef) == .success
            ? (roleRef as? String) : nil
        if role == (kAXStaticTextRole as String) || role == "AXStaticText" || role == "AXHeading" {
            if let t = axString(element, kAXValueAttribute as CFString)
                ?? axString(element, kAXTitleAttribute as CFString)
                ?? axString(element, kAXDescriptionAttribute as CFString),
               !t.isEmpty
            {
                out.append(t)
            }
        }
        var children: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &children) == .success,
              let list = children as? [AXUIElement]
        else { return }
        for child in list.prefix(40) {
            collectTextSnippets(in: child, depth: depth + 1, maxDepth: maxDepth, into: &out)
        }
    }

    private static func looksLikeMailboxChrome(_ text: String) -> Bool {
        let l = text.lowercased()
        let ban = [
            "posteingang", "inbox", "gesendet", "sent", "entwürfe", "drafts", "gelöscht", "deleted",
            "archiv", "archive", "junk", "fokusierte", "focused", "other", "andere",
            "microsoft outlook", "heute", "yesterday", "gestern", "unread", "ungelesen",
            "ordner", "folders", "kalender", "calendar", "aufgaben", "tasks",
        ]
        if ban.contains(where: { l == $0 || l.hasPrefix($0 + " •") || l.hasPrefix($0 + " (") }) { return true }
        if text.contains("@"), text.split(separator: " ").count <= 2, !text.contains(" ") || text.contains("•") {
            // bare mailbox title
            if text.contains("•") { return true }
        }
        return false
    }

    private static func looksLikePersonName(_ text: String) -> Bool {
        let parts = text.split(separator: " ")
        guard parts.count >= 2, parts.count <= 4 else { return text.contains("@") }
        return parts.allSatisfy { $0.first?.isUppercase == true || $0.contains("@") }
    }

    private static func collectLabeledFields(
        in element: AXUIElement,
        depth: Int,
        maxDepth: Int,
        into out: inout [(String, AXUIElement)]
    ) {
        if depth > maxDepth { return }
        var roleRef: CFTypeRef?
        let role = AXUIElementCopyAttributeValue(element, kAXRoleAttribute as CFString, &roleRef) == .success
            ? (roleRef as? String) : nil

        if role == (kAXTextFieldRole as String) || role == (kAXTextAreaRole as String)
            || role == (kAXComboBoxRole as String)
        {
            if let desc = axString(element, kAXDescriptionAttribute as CFString)
                ?? axString(element, kAXTitleAttribute as CFString)
                ?? axString(element, "AXPlaceholderValue" as CFString)
            {
                out.append((desc, element))
            }
        }

        var children: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &children) == .success,
              let list = children as? [AXUIElement]
        else { return }
        for child in list.prefix(50) {
            collectLabeledFields(in: child, depth: depth + 1, maxDepth: maxDepth, into: &out)
        }
    }
}
