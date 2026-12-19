import Foundation
import Security

enum KeychainStore {
    private static let service = "de.lohnlab.zeit.activity.token"
    private static let tokenAccount = "api-token"
    private static let refreshAccount = "refresh-token"
    /// Fallback if Keychain rejects the item (common during Debug signing quirks).
    private static let tokenDefaultsKey = "apiToken.fallback"
    private static let refreshDefaultsKey = "refreshToken.fallback"

    static func loadToken() -> String? {
        load(account: tokenAccount, defaultsKey: tokenDefaultsKey)
    }

    @discardableResult
    static func saveToken(_ token: String) -> Bool {
        save(token, account: tokenAccount, defaultsKey: tokenDefaultsKey)
    }

    static func deleteToken() {
        delete(account: tokenAccount, defaultsKey: tokenDefaultsKey)
    }

    static func loadRefreshToken() -> String? {
        load(account: refreshAccount, defaultsKey: refreshDefaultsKey)
    }

    @discardableResult
    static func saveRefreshToken(_ token: String) -> Bool {
        save(token, account: refreshAccount, defaultsKey: refreshDefaultsKey)
    }

    static func deleteRefreshToken() {
        delete(account: refreshAccount, defaultsKey: refreshDefaultsKey)
    }

    static func deleteAll() {
        deleteToken()
        deleteRefreshToken()
    }

    private static func load(account: String, defaultsKey: String) -> String? {
        if let fromKeychain = loadFromKeychain(account: account), !fromKeychain.isEmpty {
            return fromKeychain
        }
        let fallback = UserDefaults.standard.string(forKey: defaultsKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return (fallback?.isEmpty == false) ? fallback : nil
    }

    @discardableResult
    private static func save(_ value: String, account: String, defaultsKey: String) -> Bool {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        delete(account: account, defaultsKey: defaultsKey)
        guard !trimmed.isEmpty, let data = trimmed.data(using: .utf8) else {
            return false
        }

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        let status = SecItemAdd(query as CFDictionary, nil)
        if status == errSecSuccess {
            UserDefaults.standard.removeObject(forKey: defaultsKey)
            return true
        }

        UserDefaults.standard.set(trimmed, forKey: defaultsKey)
        NSLog("Keychain save failed (%d), using defaults fallback", status)
        return true
    }

    private static func delete(account: String, defaultsKey: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        UserDefaults.standard.removeObject(forKey: defaultsKey)
    }

    private static func loadFromKeychain(account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
}
