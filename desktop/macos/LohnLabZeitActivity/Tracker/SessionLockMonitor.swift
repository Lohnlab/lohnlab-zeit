import CoreGraphics
import Foundation

enum SessionLockMonitor {
    /// True when the Mac login session screen is locked.
    static var isLocked: Bool {
        guard let dict = CGSessionCopyCurrentDictionary() as? [String: Any] else {
            return false
        }
        if let locked = dict["CGSSessionScreenIsLocked"] as? Bool {
            return locked
        }
        if let locked = dict["CGSSessionScreenIsLocked"] as? Int {
            return locked != 0
        }
        return false
    }
}
