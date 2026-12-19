import AppKit
import SwiftUI

struct ZwischenstandSheet: View {
    @Bindable var tracker: ActivityTracker
    @Bindable var settings: AppSettings
    var onClose: () -> Void

    @State private var local: ThemeBriefingResult?
    @State private var remoteSummary: String?
    @State private var remoteSource: String?
    @State private var loadingAI = false
    @State private var aiError: String?
    @Bindable private var favicons = FaviconStore.shared

    var body: some View {
        let _ = favicons.images.count
        return VStack(alignment: .leading, spacing: 0) {
            header
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    summaryBlock
                    themesBlock
                    if let aiError {
                        Text(aiError)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Text(footerHint)
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                }
                .padding(20)
            }
        }
        .frame(minWidth: 420, idealWidth: 460, minHeight: 420, idealHeight: 520)
        .background(Color(nsColor: .windowBackgroundColor))
        .task { await refresh() }
    }

    private var header: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Zwischenstand")
                    .font(.title3.weight(.semibold))
                Text("Heute · Themen aus deiner Aktivität")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            if loadingAI {
                ProgressView()
                    .controlSize(.small)
            }
            Button("Aktualisieren") {
                Task { await refresh() }
            }
            .disabled(loadingAI)
            Button {
                onClose()
            } label: {
                Image(systemName: "xmark.circle.fill")
                    .foregroundStyle(.secondary)
            }
            .buttonStyle(.plain)
            .help("Schließen")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(.bar)
    }

    private var displayThemes: [ThemeSlice] {
        local?.themes ?? []
    }

    private var displaySummary: String {
        ThemeBriefing.preferSummary(local: local?.summary, remote: remoteSummary)
    }

    private var totalMinutes: Int {
        local?.totalMinutes ?? 0
    }

    private var summaryBlock: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Überblick")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                Spacer()
                Text("\(totalMinutes) Min")
                    .font(.caption.weight(.semibold).monospacedDigit())
                    .foregroundStyle(.secondary)
            }
            Text(displaySummary)
                .font(.body)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .strokeBorder(Brand.teal.opacity(0.35), lineWidth: 1)
        )
    }

    private var themesBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Themen")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
            if displayThemes.isEmpty {
                Text("Noch keine Themen. Sobald Segmente länger als ein paar Sekunden sind, erscheinen sie hier.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            } else {
                ForEach(displayThemes) { theme in
                    themeCard(theme)
                }
            }
        }
    }

    private func themeCard(_ theme: ThemeSlice) -> some View {
        HStack(alignment: .center, spacing: 12) {
            themeIcons(theme)
            VStack(alignment: .leading, spacing: 4) {
                Text(theme.title)
                    .font(.headline)
                    .lineLimit(2)
                if let note = theme.evidence.first,
                   note.caseInsensitiveCompare(theme.title) != .orderedSame,
                   ThemeBriefing.isHumanSummary(note) || note.count < 40
                {
                    Text(note)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 8)
            Text("\(theme.minutes) Min")
                .font(.title3.weight(.semibold).monospacedDigit())
                .foregroundStyle(Brand.teal)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.quaternary.opacity(0.35), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    @ViewBuilder
    private func themeIcons(_ theme: ThemeSlice) -> some View {
        let icons = ThemeIconResolver.icons(for: theme)
        HStack(spacing: -6) {
            ForEach(Array(icons.prefix(4).enumerated()), id: \.offset) { index, icon in
                Image(nsImage: icon)
                    .resizable()
                    .interpolation(.high)
                    .frame(width: 28, height: 28)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .strokeBorder(Color(nsColor: .windowBackgroundColor), lineWidth: 1.5)
                    )
                    .zIndex(Double(4 - index))
            }
        }
        .frame(minWidth: 28, alignment: .leading)
    }

    private var footerHint: String {
        let source = remoteSource ?? local?.source ?? "local"
        switch source {
        case "ai":
            return "Kurztext mit Workspace-Kontext. Themen und Logos kommen von deiner lokalen Aktivität."
        case "heuristic":
            return "Themen lokal. Server-KI war nicht verfügbar."
        default:
            return settings.isConfigured
                ? "Themen lokal. KI-Kurztext lädt im Hintergrund."
                : "Themen lokal. Für KI-Kurztext Verbindung und Token setzen."
        }
    }

    @MainActor
    private func refresh() async {
        aiError = nil
        remoteSummary = nil
        remoteSource = nil
        let snap = ThemeBriefing.cluster(today: tracker.today, open: tracker.open)
        local = snap
        guard settings.isConfigured else { return }
        loadingAI = true
        defer { loadingAI = false }
        do {
            let api = ActivityAPI(settings: settings)
            let result = try await api.briefing(segments: tracker.today, open: tracker.open)
            if ThemeBriefing.isHumanSummary(result.summary) {
                remoteSummary = result.summary
                remoteSource = result.source
            } else {
                remoteSource = "local"
            }
        } catch {
            aiError = error.localizedDescription
        }
    }
}

/// Builds NSImages for a theme: favicons for sites, app icons otherwise.
@MainActor
enum ThemeIconResolver {
    static func icons(for theme: ThemeSlice) -> [NSImage] {
        var images: [NSImage] = []
        var seen = Set<String>()

        for url in theme.urls {
            guard let host = URL(string: url)?.host?.lowercased(), !seen.contains("web:\(host)") else { continue }
            if let fav = FaviconStore.shared.image(for: url) {
                images.append(fav)
                seen.insert("web:\(host)")
            }
        }

        for host in theme.hosts {
            if ActivityDefaults.browserBundleIds.contains(host) {
                // Prefer site favicon already added; skip bare Chrome if we have one.
                if theme.urls.contains(where: { URL(string: $0)?.host != nil }) { continue }
            }
            guard !seen.contains("app:\(host)") else { continue }
            images.append(AppDisplay.icon(forBundleId: host, size: 28))
            seen.insert("app:\(host)")
        }

        if images.isEmpty {
            images.append(AppDisplay.icon(forBundleId: "unknown", size: 28))
        }
        return images
    }
}
