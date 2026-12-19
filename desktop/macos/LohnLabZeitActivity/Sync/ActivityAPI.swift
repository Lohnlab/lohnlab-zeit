import Foundation

enum ActivityAPIError: LocalizedError {
    case notConfigured
    case http(Int, String)
    case transport(String)

    var errorDescription: String? {
        switch self {
        case .notConfigured:
            return "Bitte zuerst anmelden."
        case .http(let code, let body):
            let plain = body.trimmingCharacters(in: .whitespacesAndNewlines)
            if code == 401 { return "Token ungültig. Bitte in den Einstellungen prüfen." }
            if code == 403 { return "Token ohne time:write. Neues Token in der Web-App anlegen." }
            if code == 404, plain.localizedCaseInsensitiveContains("No such account") {
                return "Konto-ID passt nicht zum Token. In der Web-App unter Einstellungen → API-Tokens die Account ID kopieren, oder den Workspace-Slug aus der URL (/w/dein-slug/…)."
            }
            return "Server \(code): \(plain.prefix(120))"
        case .transport(let message):
            return message
        }
    }
}

struct ActivityBriefingTheme: Equatable, Sendable {
    var title: String
    var minutes: Int
    var apps: [String]
    var note: String?
}

struct ActivityBriefingResponse: Equatable, Sendable {
    var summary: String
    var themes: [ActivityBriefingTheme]
    var source: String
}

struct ActivityAPI {
    private let settings: AppSettings
    private let session: URLSession

    init(settings: AppSettings = .shared, session: URLSession = .shared) {
        self.settings = settings
        self.session = session
    }

    func briefing(segments: [FinishedSegment], open: OpenSegment?, now: Date = Date()) async throws -> ActivityBriefingResponse {
        guard settings.isConfigured else { throw ActivityAPIError.notConfigured }
        let base = settings.baseURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/api/activity/briefing") else {
            throw ActivityAPIError.notConfigured
        }

        var rows = segments
        if let open {
            rows.append(
                FinishedSegment(
                    clientSegmentId: open.clientSegmentId,
                    startedAt: open.startedAt,
                    endedAt: now,
                    host: open.host,
                    title: open.title,
                    url: open.url,
                    client: ActivityDefaults.clientMac,
                    appName: open.appName,
                    contextKey: open.contextKey
                )
            )
        }
        rows = Array(rows.prefix(100))

        let accountCandidates = accountHeaderCandidates()
        var lastError: Error?
        for account in accountCandidates {
            do {
                return try await briefingOnce(url: url, accountHeader: account, segments: rows)
            } catch let error as ActivityAPIError {
                lastError = error
                if case .http(404, let body) = error,
                   body.localizedCaseInsensitiveContains("No such account"),
                   account != accountCandidates.last
                {
                    continue
                }
                throw error
            }
        }
        if let lastError { throw lastError }
        throw ActivityAPIError.notConfigured
    }

    func upload(segments: [FinishedSegment]) async throws {
        guard settings.isConfigured else { throw ActivityAPIError.notConfigured }
        let base = settings.baseURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/api/activity/segments") else {
            throw ActivityAPIError.notConfigured
        }

        let accountCandidates = accountHeaderCandidates()
        AppLog.info("upload \(segments.count) segments to \(base) accounts=\(accountCandidates.joined(separator: ","))")

        var lastError: Error?
        for (index, account) in accountCandidates.enumerated() {
            do {
                try await uploadOnce(url: url, accountHeader: account, segments: segments)
                if index > 0 {
                    // Remember the working account for next time.
                    settings.accountId = account
                    AppLog.info("upload ok with fallback account=\(account)")
                } else {
                    AppLog.info("upload ok account=\(account)")
                }
                return
            } catch let error as ActivityAPIError {
                lastError = error
                if case .http(404, let body) = error,
                   body.localizedCaseInsensitiveContains("No such account"),
                   index < accountCandidates.count - 1
                {
                    AppLog.error("upload 404 for account=\(account), trying next candidate")
                    continue
                }
                throw error
            } catch {
                throw ActivityAPIError.transport(error.localizedDescription)
            }
        }
        if let lastError { throw lastError }
    }

    private func briefingOnce(url: URL, accountHeader: String, segments: [FinishedSegment]) async throws -> ActivityBriefingResponse {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 45
        request.setValue("Bearer \(settings.apiToken.trimmingCharacters(in: .whitespacesAndNewlines))", forHTTPHeaderField: "Authorization")
        request.setValue(accountHeader, forHTTPHeaderField: "Harvest-Account-Id")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("LohnLab Zeit macOS (https://zeit.lohnlab.de)", forHTTPHeaderField: "User-Agent")

        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let fallback = ISO8601DateFormatter()
        fallback.formatOptions = [.withInternetDateTime]

        func stamp(_ date: Date) -> String {
            let withFrac = iso.string(from: date)
            return withFrac.isEmpty ? fallback.string(from: date) : withFrac
        }

        let payload: [String: Any] = [
            "locale": "de",
            "segments": segments.map { seg -> [String: Any] in
                var row: [String: Any] = [
                    "clientSegmentId": seg.clientSegmentId,
                    "startedAt": stamp(seg.startedAt),
                    "endedAt": stamp(seg.endedAt),
                    "host": seg.host,
                    "title": seg.title,
                    "client": seg.client,
                ]
                if let url = seg.url { row["url"] = url }
                if let appName = seg.appName { row["appName"] = appName }
                if let contextKey = seg.contextKey { row["contextKey"] = contextKey }
                return row
            },
        ]
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw ActivityAPIError.transport(error.localizedDescription)
        }
        guard let http = response as? HTTPURLResponse else {
            throw ActivityAPIError.transport("Keine HTTP-Antwort.")
        }
        guard (200 ..< 300).contains(http.statusCode) else {
            let body = String(data: data, encoding: .utf8) ?? ""
            throw ActivityAPIError.http(http.statusCode, body)
        }
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw ActivityAPIError.transport("Ungültige Briefing-Antwort.")
        }
        let summary = (obj["summary"] as? String) ?? ""
        let source = (obj["source"] as? String) ?? "ai"
        let themeRows = (obj["themes"] as? [[String: Any]]) ?? []
        let themes: [ActivityBriefingTheme] = themeRows.compactMap { row in
            guard let title = row["title"] as? String else { return nil }
            let minutes = (row["minutes"] as? Int)
                ?? (row["minutes"] as? Double).map { Int($0) }
                ?? 0
            let apps = (row["apps"] as? [String]) ?? []
            let note = row["note"] as? String
            return ActivityBriefingTheme(title: title, minutes: max(0, minutes), apps: apps, note: note)
        }
        return ActivityBriefingResponse(summary: summary, themes: themes, source: source)
    }

    private func accountHeaderCandidates() -> [String] {
        var list: [String] = []
        let account = settings.accountId.trimmingCharacters(in: .whitespacesAndNewlines)
        let slug = settings.workspaceSlug.trimmingCharacters(in: .whitespacesAndNewlines)
        if !account.isEmpty { list.append(account) }
        if !slug.isEmpty, slug.lowercased() != account.lowercased() { list.append(slug) }
        return list
    }

    private func uploadOnce(url: URL, accountHeader: String, segments: [FinishedSegment]) async throws {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(settings.apiToken.trimmingCharacters(in: .whitespacesAndNewlines))", forHTTPHeaderField: "Authorization")
        request.setValue(accountHeader, forHTTPHeaderField: "Harvest-Account-Id")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("LohnLab Zeit macOS (https://zeit.lohnlab.de)", forHTTPHeaderField: "User-Agent")

        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let fallback = ISO8601DateFormatter()
        fallback.formatOptions = [.withInternetDateTime]

        func stamp(_ date: Date) -> String {
            let withFrac = iso.string(from: date)
            return withFrac.isEmpty ? fallback.string(from: date) : withFrac
        }

        let payload: [String: Any] = [
            "segments": segments.map { seg -> [String: Any] in
                var row: [String: Any] = [
                    "clientSegmentId": seg.clientSegmentId,
                    "startedAt": stamp(seg.startedAt),
                    "endedAt": stamp(seg.endedAt),
                    "host": seg.host,
                    "title": seg.title,
                    "client": seg.client,
                ]
                if let url = seg.url { row["url"] = url }
                return row
            },
        ]
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw ActivityAPIError.transport(error.localizedDescription)
        }
        guard let http = response as? HTTPURLResponse else {
            throw ActivityAPIError.transport("Keine HTTP-Antwort.")
        }
        guard (200 ..< 300).contains(http.statusCode) else {
            let body = String(data: data, encoding: .utf8) ?? ""
            AppLog.error("upload HTTP \(http.statusCode) account=\(accountHeader) body=\(body.prefix(200))")
            throw ActivityAPIError.http(http.statusCode, body)
        }
    }
}
