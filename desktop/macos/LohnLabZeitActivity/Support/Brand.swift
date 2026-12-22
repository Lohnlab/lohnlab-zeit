import SwiftUI

enum Brand {
    static let navy = Color(red: 0.008, green: 0.063, blue: 0.396) // #021065
    static let blue = Color(red: 0.125, green: 0.216, blue: 0.725) // #2037b9
    static let teal = Color(red: 0.408, green: 0.827, blue: 0.773) // #68d3c5
    static let tealHover = Color(red: 0.310, green: 0.769, blue: 0.706) // #4fc4b4

    static var accent: Color { teal }
    static var accentInk: Color { Color(red: 0.04, green: 0.04, blue: 0.04) }
}

struct BrandWordmark: View {
    var height: CGFloat = 28

    var body: some View {
        Image("Wordmark")
            .resizable()
            .scaledToFit()
            .frame(height: height)
            .accessibilityLabel("LohnLab Zeit")
    }
}

struct BrandMark: View {
    var size: CGFloat = 28

    var body: some View {
        Image("BrandMark")
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// Official Microsoft four-square mark, same as the web sign-in. Not a Lucide substitute.
struct MicrosoftMark: View {
    var size: CGFloat = 16

    var body: some View {
        let gap = size * 0.12
        HStack(spacing: gap) {
            VStack(spacing: gap) {
                Rectangle().fill(Color(red: 0.949, green: 0.314, blue: 0.133))
                Rectangle().fill(Color(red: 0.0, green: 0.643, blue: 0.937))
            }
            VStack(spacing: gap) {
                Rectangle().fill(Color(red: 0.498, green: 0.729, blue: 0.0))
                Rectangle().fill(Color(red: 1.0, green: 0.725, blue: 0.0))
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}
