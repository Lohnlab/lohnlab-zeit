import AppKit
import SwiftUI

/// Compact status window: status + app, elapsed time, Pause, Beenden.
struct MiniTrackerView: View {
    @Bindable var tracker: ActivityTracker
    @Bindable var settings: AppSettings
    var onExpand: () -> Void

    @State private var now = Date()
    @State private var showZwischenstand = false
    @Bindable private var favicons = FaviconStore.shared

    private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        let _ = favicons.images.count
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 10) {
                miniLeadingIcon
                    .frame(width: 28, height: 28)

                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Circle()
                            .fill(statusColor)
                            .frame(width: 7, height: 7)
                        Text(statusLabel)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                        Text("·")
                            .foregroundStyle(.tertiary)
                        Text(appNameShort)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                    Text(contextOrAppLabel)
                        .font(.headline)
                        .lineLimit(1)
                }

                Spacer(minLength: 4)

                Button {
                    onExpand()
                } label: {
                    Image(systemName: "arrow.up.left.and.arrow.down.right")
                }
                .help("Fenster vergrößern")
                .buttonStyle(.borderless)
            }

            VStack(alignment: .leading, spacing: 2) {
                Text(TimeFormat.duration(elapsedSeconds))
                    .font(.system(size: 34, weight: .semibold, design: .rounded).monospacedDigit())
                    .foregroundStyle(settings.trackingEnabled ? Color.primary : Color.secondary)
                Text(elapsedCaption)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            HStack(spacing: 8) {
                Button {
                    tracker.togglePause()
                } label: {
                    Label(
                        settings.trackingEnabled ? "Pause" : "Fortsetzen",
                        systemImage: settings.trackingEnabled ? "pause.fill" : "play.fill"
                    )
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .tint(Brand.teal)
                .controlSize(.regular)
                .keyboardShortcut("p", modifiers: [.command])

                Button {
                    showZwischenstand = true
                } label: {
                    Text("Stand")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.regular)
                .help("Zwischenstand")
            }

            Button {
                NSApplication.shared.terminate(nil)
            } label: {
                Text("Beenden")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .controlSize(.regular)
        }
        .padding(14)
        .frame(minWidth: 260, idealWidth: 280, maxWidth: 320)
        .background(Color(nsColor: .windowBackgroundColor))
        .onReceive(tick) { now = $0 }
        .sheet(isPresented: $showZwischenstand) {
            ZwischenstandSheet(tracker: tracker, settings: settings) {
                showZwischenstand = false
            }
        }
    }

    private var currentBundleId: String? {
        if let open = tracker.open { return open.host }
        if !tracker.liveHost.isEmpty { return tracker.liveHost }
        return nil
    }

    @ViewBuilder
    private var miniLeadingIcon: some View {
        let url = tracker.liveURL ?? tracker.open?.url
        let bundleId = currentBundleId
        let isBrowser = bundleId.map { ActivityDefaults.browserBundleIds.contains($0) } ?? false
        let fav = FaviconStore.shared.image(for: url)
        if isBrowser, let fav, let bundleId {
            ZStack(alignment: .bottomTrailing) {
                Image(nsImage: fav)
                    .resizable()
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                Image(nsImage: AppDisplay.icon(forBundleId: bundleId, size: 28))
                    .resizable()
                    .frame(width: 12, height: 12)
                    .clipShape(RoundedRectangle(cornerRadius: 2, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 2, style: .continuous)
                            .strokeBorder(Color(nsColor: .windowBackgroundColor), lineWidth: 1)
                    )
                    .offset(x: 1, y: 1)
            }
        } else if let bundleId {
            Image(nsImage: AppDisplay.icon(forBundleId: bundleId, size: 28))
                .resizable()
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
        } else {
            Circle()
                .fill(statusColor)
                .frame(width: 10, height: 10)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private var appNameShort: String {
        if let open = tracker.open {
            return AppDisplay.displayName(
                bundleId: open.host,
                storedName: open.appName ?? tracker.liveAppName
            )
        }
        if !tracker.liveAppName.isEmpty { return tracker.liveAppName }
        return "Zeit"
    }

    private var contextOrAppLabel: String {
        if !settings.trackingEnabled { return "Pausiert" }
        switch tracker.state {
        case .locked: return "Mac gesperrt"
        case .idle: return "Inaktiv"
        case .setup: return "Nicht verbunden"
        case .error: return "Fehler"
        default: break
        }
        if !tracker.liveContextLabel.isEmpty {
            return tracker.liveContextLabel
        }
        if !tracker.liveTitle.isEmpty, tracker.liveTitle != appNameShort {
            return tracker.liveTitle
        }
        return appNameShort
    }

    private var elapsedSeconds: TimeInterval {
        guard settings.trackingEnabled, let session = tracker.sessionStartedAt else { return 0 }
        return max(0, now.timeIntervalSince(session))
    }

    private var elapsedCaption: String {
        settings.trackingEnabled ? "Seit Start der Aufnahme" : "Aufnahme pausiert"
    }

    private var statusLabel: String {
        switch tracker.state {
        case .tracking: return "Läuft"
        case .paused: return "Pause"
        case .idle: return "Inaktiv"
        case .locked: return "Gesperrt"
        case .focus: return "Fokus"
        case .syncing: return "Übertragung"
        case .error: return "Fehler"
        case .setup: return "Einrichtung"
        default: return settings.trackingEnabled ? "Läuft" : "Pause"
        }
    }

    private var statusColor: Color {
        switch tracker.state {
        case .tracking: return .green
        case .syncing: return Brand.blue
        case .focus: return Brand.teal
        case .paused, .idle, .locked, .ignored, .unfocused: return .orange
        case .error: return .red
        case .setup: return .secondary
        }
    }
}
