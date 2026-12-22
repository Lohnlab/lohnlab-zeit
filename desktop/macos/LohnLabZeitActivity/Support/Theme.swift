import AppKit
import SwiftUI

/// LohnLab elevation for Dark Mode, same hex values as Cockpit and Verwaltung.
/// Light keeps the system window colors so the Mac app stays native there.
enum Theme {
    static let canvasNSColor = NSColor.dynamic(light: .windowBackgroundColor, dark: hex(0x000000))
    static let canvas = Color(nsColor: canvasNSColor)
    static let raised = Color(nsColor: .dynamic(light: .controlBackgroundColor, dark: hex(0x121212)))
    static let overlay = Color(nsColor: .dynamic(light: .controlBackgroundColor, dark: hex(0x1C1C1E)))
    static let float = Color(nsColor: .dynamic(light: .windowBackgroundColor, dark: hex(0x2C2C2E)))
    static let active = Color(nsColor: .dynamic(light: .selectedControlColor, dark: hex(0x3A3A3C)))
    static let separator = Color(nsColor: .dynamic(light: .separatorColor, dark: NSColor.white.withAlphaComponent(0.12)))
    static let label = Color(nsColor: .dynamic(light: .labelColor, dark: NSColor.white.withAlphaComponent(0.92)))
    static let labelSecondary = Color(nsColor: .dynamic(light: .secondaryLabelColor, dark: NSColor.white.withAlphaComponent(0.62)))
    static let brandFill = Color(nsColor: .dynamic(light: hex(0x2037B9), dark: hex(0x8FA8F0)))
    static let brandFg = Color(nsColor: .dynamic(light: hex(0x2037B9), dark: hex(0xC5D4FA)))
    static let onAccent = Color(nsColor: .dynamic(light: .white, dark: hex(0x0A0A0A)))

    private static func hex(_ value: UInt32) -> NSColor {
        NSColor(
            srgbRed: CGFloat((value >> 16) & 0xFF) / 255,
            green: CGFloat((value >> 8) & 0xFF) / 255,
            blue: CGFloat(value & 0xFF) / 255,
            alpha: 1
        )
    }
}

extension NSColor {
    static func dynamic(light: NSColor, dark: NSColor) -> NSColor {
        NSColor(name: nil) { appearance in
            appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light
        }
    }
}
