import Foundation
import Intents
import Observation

@MainActor
@Observable
final class FocusStatusMonitor {
    static let shared = FocusStatusMonitor()

    private(set) var isFocused: Bool = false
    private(set) var authorization: INFocusStatusAuthorizationStatus = .notDetermined

    private init() {
        refresh()
    }

    func refresh() {
        let center = INFocusStatusCenter.default
        authorization = center.authorizationStatus
        if authorization == .authorized {
            isFocused = center.focusStatus.isFocused ?? false
        } else {
            isFocused = false
        }
    }

    func requestAccessIfNeeded() {
        let center = INFocusStatusCenter.default
        authorization = center.authorizationStatus
        guard authorization == .notDetermined else {
            refresh()
            return
        }
        center.requestAuthorization { [weak self] _ in
            Task { @MainActor in
                self?.refresh()
            }
        }
    }
}
