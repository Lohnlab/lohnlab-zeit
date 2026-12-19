import AppKit
import SwiftUI

struct TodayDashboardView: View {
    @Bindable var tracker: ActivityTracker
    @Bindable var settings: AppSettings
    var compact: Bool = false
    var showsWindowChrome: Bool = false
    var onOpenSettings: (() -> Void)?
    var onCloseWindow: (() -> Void)?

    @State private var showConnection = false
    @State private var showSyncAlert = false
    @State private var showZwischenstand = false
    @Bindable private var calendar = CalendarContext.shared
    @Bindable private var favicons = FaviconStore.shared

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !compact {
                toolbar
                Divider()
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if compact {
                        compactHeader
                    }
                    if settings.calendarContextEnabled, let event = calendar.nextEvent {
                        calendarRow(event)
                    }
                    metrics
                    nowCard
                    if let err = tracker.lastError, tracker.state == .error {
                        errorBanner(err)
                    }
                    todaySection
                    if !tracker.accessibilityOK {
                        accessibilityHint
                    }
                    primaryActions
                }
                .padding(compact ? 14 : 20)
            }
        }
        .background(Color(nsColor: .windowBackgroundColor))
        .sheet(isPresented: $showConnection) {
            ConnectionSheet(settings: settings)
        }
        .sheet(isPresented: $showZwischenstand) {
            ZwischenstandSheet(tracker: tracker, settings: settings) {
                showZwischenstand = false
            }
        }
        .alert("Übertragung fehlgeschlagen", isPresented: $showSyncAlert) {
            Button("Verbindung bearbeiten") { showConnection = true }
            Button("OK", role: .cancel) {}
        } message: {
            Text(tracker.lastError ?? "Unbekannter Fehler.")
        }
        .onChange(of: tracker.lastError) { _, new in
            if new != nil, tracker.state == .error, tracker.queueCount > 0 {
                // keep inline; alert on manual sync failure only via button
            }
        }
    }

    private var toolbar: some View {
        HStack(spacing: 12) {
            BrandMark(size: 26)
            BrandWordmark(height: 22)
            Spacer(minLength: 8)
            statusPill
            Button {
                tracker.togglePause()
            } label: {
                Image(systemName: settings.trackingEnabled ? "pause.fill" : "play.fill")
            }
            .help(settings.trackingEnabled ? "Pause" : "Fortsetzen")
            .keyboardShortcut("p", modifiers: [.command])

            Button {
                settings.statusCompact = true
            } label: {
                Image(systemName: "arrow.down.right.and.arrow.up.left")
            }
            .help("Kompaktansicht")

            Menu {
                moreMenuItems
            } label: {
                Image(systemName: "ellipsis.circle")
            }
            .menuIndicator(.hidden)
            .help("Mehr")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(.bar)
    }

    private var compactHeader: some View {
        HStack(spacing: 10) {
            BrandMark(size: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text("LohnLab Zeit")
                    .font(.headline)
                statusPill
            }
            Spacer()
            Button {
                tracker.togglePause()
            } label: {
                Image(systemName: settings.trackingEnabled ? "pause.fill" : "play.fill")
            }
            .buttonStyle(.bordered)
            Menu {
                moreMenuItems
            } label: {
                Image(systemName: "ellipsis.circle")
            }
        }
    }

    @ViewBuilder
    private var moreMenuItems: some View {
        if let onOpenSettings {
            Button("Einstellungen …") { onOpenSettings() }
                .keyboardShortcut(",", modifiers: [.command])
        } else {
            Button("Einstellungen …") {
                NotificationCenter.default.post(name: .lohnlabOpenSettings, object: nil)
            }
        }
        Button("Verbindung bearbeiten …") { showConnection = true }
        Button("Zwischenstand …") { showZwischenstand = true }
        Button("Jetzt übertragen") {
            tracker.syncNow()
            if tracker.lastError != nil { showSyncAlert = true }
        }
        .disabled(!settings.isConfigured || tracker.queueCount == 0)
        Button("Kompaktansicht") {
            settings.statusCompact = true
        }
        Divider()
        if showsWindowChrome {
            Button("Fenster schließen") { onCloseWindow?() }
        }
        Button("Beenden", role: .destructive) {
            NSApplication.shared.terminate(nil)
        }
    }

    private var statusPill: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(statusColor)
                .frame(width: 8, height: 8)
            Text(statusLabel)
                .font(.subheadline.weight(.semibold))
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 4)
        .background(statusColor.opacity(0.15), in: Capsule())
    }

    private func calendarRow(_ event: UpcomingEvent) -> some View {
        HStack(spacing: 10) {
            Image(systemName: "calendar")
                .foregroundStyle(Brand.blue)
            VStack(alignment: .leading, spacing: 2) {
                Text("Als Nächstes")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text(event.title)
                    .font(.subheadline.weight(.medium))
                    .lineLimit(1)
                Text("\(TimeFormat.clock(event.start)) bis \(TimeFormat.clock(event.end))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
        }
        .padding(12)
        .background(.quaternary.opacity(0.4), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private var metrics: some View {
        let minutes = Int(tracker.today.reduce(0) { $0 + $1.durationSeconds } / 60)
        return HStack(spacing: 12) {
            metricTile(title: "Heute", value: "\(minutes)", unit: "Min")
            metricTile(title: "Einträge", value: "\(tracker.today.count)", unit: "")
            metricTile(
                title: "Warteschlange",
                value: "\(tracker.queueCount)",
                unit: tracker.queueCount == 1 ? "Segment" : "Segmente"
            )
        }
    }

    private func metricTile(title: String, value: String, unit: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(value)
                    .font(.title2.weight(.semibold).monospacedDigit())
                if !unit.isEmpty {
                    Text(unit)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(.quaternary.opacity(0.35), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private var nowCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Jetzt")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
            if tracker.state == .tracking || tracker.state == .focus || tracker.state == .syncing,
               let open = tracker.open
            {
                let name = AppDisplay.displayName(bundleId: open.host, storedName: open.appName ?? tracker.liveAppName)
                let title = tracker.liveTitle.isEmpty ? open.title : tracker.liveTitle
                let context = tracker.liveContextLabel.isEmpty
                    ? ActivityPresentation.humanSubtitle(
                        appName: name,
                        title: title,
                        url: tracker.liveURL ?? open.url,
                        bundleId: open.host
                    )
                    : tracker.liveContextLabel
                let headline = (context?.isEmpty == false) ? context! : name
                let subline: String? = {
                    if headline.caseInsensitiveCompare(name) == .orderedSame { return nil }
                    return name
                }()
                let badge = ActivityPresentation.badge(forTitle: title)
                HStack(alignment: .top, spacing: 12) {
                    appIconView(bundleId: open.host, url: tracker.liveURL ?? open.url, size: 40)
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 8) {
                            Text(headline)
                                .font(.title3.weight(.semibold))
                                .lineLimit(1)
                            if let badge {
                                Text(badge.label)
                                    .font(.caption2.weight(.bold))
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 2)
                                    .background(Brand.blue.opacity(0.15), in: Capsule())
                                    .foregroundStyle(Brand.blue)
                            }
                        }
                        if let subline {
                            Text(subline)
                                .font(.callout)
                                .foregroundStyle(.secondary)
                                .lineLimit(2)
                        }
                        Text(TimeFormat.elapsed(since: open.startedAt))
                            .font(.callout.monospacedDigit())
                            .foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                }
            } else {
                Text(statusHint)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .strokeBorder(Brand.teal.opacity(0.35), lineWidth: tracker.state == .tracking ? 1.5 : 0)
        )
    }

    private var todaySection: some View {
        let spans = ActivityPresentation.mergeForDisplay(tracker.today)
        let visible = compact ? Array(spans.prefix(6)) : spans
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Heute")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                Spacer()
                if spans.count < tracker.today.count {
                    Text("Zusammengefasst")
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                }
            }
            if visible.isEmpty {
                Text("Noch keine Einträge. Sobald du in anderen Apps arbeitest, erscheinen sie hier.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            } else {
                ForEach(visible) { span in
                    spanRow(span)
                }
            }
        }
    }

    private func spanRow(_ span: DisplaySpan) -> some View {
        let name = AppDisplay.displayName(bundleId: span.host, storedName: span.appName)
        let context = ActivityPresentation.humanSubtitle(
            appName: name,
            title: span.title,
            url: span.url,
            bundleId: span.host
        )
        let headline = (context?.isEmpty == false) ? context! : name
        let badge = ActivityPresentation.badge(forTitle: span.title)
        let isBrowser = ActivityDefaults.browserBundleIds.contains(span.host)
        let category = AppDisplay.category(for: span.host, isBrowser: isBrowser)
        return HStack(alignment: .center, spacing: 10) {
            appIconView(bundleId: span.host, url: span.url, size: 28)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(headline)
                        .font(.subheadline.weight(.medium))
                        .lineLimit(1)
                    if let badge {
                        Text(badge.label)
                            .font(.caption2.weight(.semibold))
                            .padding(.horizontal, 5)
                            .padding(.vertical, 1)
                            .background(Color.secondary.opacity(0.15), in: Capsule())
                    }
                }
                if headline.caseInsensitiveCompare(name) != .orderedSame {
                    Text(name)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                } else {
                    Text(category.label)
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                }
                HStack(spacing: 6) {
                    Text(TimeFormat.clock(span.startedAt))
                    if span.pieceCount > 1 {
                        Text("·")
                        Text("\(span.pieceCount) Abschnitte")
                    }
                }
                .font(.caption2)
                .foregroundStyle(.tertiary)
            }
            Spacer(minLength: 8)
            Text(TimeFormat.minutesLabel(span.durationSeconds))
                .font(.subheadline.monospacedDigit())
                .foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
    }

    private var primaryActions: some View {
        VStack(spacing: 10) {
            Button {
                showZwischenstand = true
            } label: {
                Text("Zwischenstand")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .controlSize(.large)

            if let url = settings.reviewURL {
                Link(destination: url) {
                    Text("In der Web-App zuordnen")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(Brand.teal)
                .foregroundStyle(Brand.accentInk)
                .controlSize(.large)
            } else {
                Text("Workspace-Slug in der Verbindung setzen, um die Review zu öffnen.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if compact {
                Button {
                    tracker.togglePause()
                } label: {
                    Text(settings.trackingEnabled ? "Pause" : "Fortsetzen")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)
            }
        }
        .padding(.top, 4)
    }

    private var accessibilityHint: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "hand.raised.fill")
                .foregroundStyle(.orange)
            VStack(alignment: .leading, spacing: 6) {
                Text("Fenstertitel brauchen Bedienungshilfen")
                    .font(.subheadline.weight(.semibold))
                Text("App-Namen werden trotzdem erfasst. Für detaillierte Titel in den Systemeinstellungen freigeben.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Button("Systemeinstellungen öffnen") {
                    tracker.openAccessibilitySettings()
                }
                .buttonStyle(.link)
            }
        }
        .padding(12)
        .background(Color.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private func errorBanner(_ message: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(.red)
            VStack(alignment: .leading, spacing: 6) {
                Text("Übertragung")
                    .font(.subheadline.weight(.semibold))
                Text(message)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Button("Verbindung bearbeiten …") { showConnection = true }
                    .buttonStyle(.link)
            }
        }
        .padding(12)
        .background(Color.red.opacity(0.1), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private func appIconView(bundleId: String, url: String?, size: CGFloat) -> some View {
        let _ = favicons.images.count
        let isBrowser = ActivityDefaults.browserBundleIds.contains(bundleId)
        let appIcon = AppDisplay.icon(forBundleId: bundleId, size: size)
        let fav = favicons.image(for: url)
        let corner = size * 0.22
        let badge = size * 0.42
        return ZStack(alignment: .bottomTrailing) {
            if isBrowser, let fav {
                Image(nsImage: fav)
                    .resizable()
                    .interpolation(.high)
                    .frame(width: size, height: size)
                    .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
                Image(nsImage: appIcon)
                    .resizable()
                    .interpolation(.high)
                    .frame(width: badge, height: badge)
                    .clipShape(RoundedRectangle(cornerRadius: 3, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .strokeBorder(Color(nsColor: .windowBackgroundColor), lineWidth: 1)
                    )
                    .offset(x: 2, y: 2)
            } else {
                Image(nsImage: appIcon)
                    .resizable()
                    .interpolation(.high)
                    .frame(width: size, height: size)
                    .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
            }
        }
        .frame(width: size + 2, height: size + 2)
    }

    private var statusLabel: String {
        switch tracker.state {
        case .setup: return "Einrichtung"
        case .paused: return "Pause"
        case .unfocused: return "Kein Fenster"
        case .idle: return "Inaktiv"
        case .locked: return "Mac gesperrt"
        case .tracking: return "Läuft"
        case .ignored: return "Übersprungen"
        case .focus: return "Fokus"
        case .error: return "Fehler"
        case .syncing: return "Übertragung"
        }
    }

    private var statusHint: String {
        switch tracker.state {
        case .setup: return "Verbindung zur Web-App einrichten."
        case .paused: return "Erfassung pausiert."
        case .idle: return "Pause wegen Inaktivität."
        case .locked: return "Mac ist gesperrt. Die Erfassung wartet."
        case .focus: return settings.focusMode == .pause
            ? "Fokusmodus: Erfassung pausiert."
            : "Fokusmodus aktiv. Erfassung läuft weiter."
        case .ignored: return settings.browserViaExtension
            ? "Browser wird von der Chrome-Extension erfasst."
            : "Diese App ist auf der Ausschlussliste."
        case .unfocused: return "Kein Vordergrund-Fenster."
        case .error: return tracker.lastError ?? "Etwas ist schiefgelaufen."
        case .syncing: return "Segmente werden übertragen…"
        default: return tracker.accessibilityOK
            ? "Warte auf Aktivität…"
            : "App-Namen werden erfasst. Für Fenstertitel Bedienungshilfen erlauben."
        }
    }

    private var statusColor: Color {
        switch tracker.state {
        case .tracking: return .green
        case .syncing: return Brand.blue
        case .focus: return Brand.teal
        case .paused, .idle, .ignored, .unfocused, .locked: return .orange
        case .error: return .red
        case .setup: return .secondary
        }
    }
}
