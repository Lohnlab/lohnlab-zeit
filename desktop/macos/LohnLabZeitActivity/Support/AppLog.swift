import Foundation

enum AppLog {
    private static let queue = DispatchQueue(label: "de.lohnlab.zeit.activity.log")
    private static let iso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    static var logFileURL: URL {
        let dir = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first!
            .appendingPathComponent("Logs/LohnLabZeitActivity", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("app.log")
    }

    static func clear() {
        queue.sync {
            try? "".write(to: logFileURL, atomically: true, encoding: .utf8)
        }
    }

    static func info(_ message: String, file: String = #fileID, line: Int = #line) {
        write(level: "INFO", message: message, file: file, line: line)
    }

    static func error(_ message: String, file: String = #fileID, line: Int = #line) {
        write(level: "ERROR", message: message, file: file, line: line)
    }

    private static func write(level: String, message: String, file: String, line: Int) {
        let stamp = iso.string(from: Date())
        let lineOut = "\(stamp) [\(level)] \(file):\(line) \(message)\n"
        queue.async {
            let url = logFileURL
            if !FileManager.default.fileExists(atPath: url.path) {
                FileManager.default.createFile(atPath: url.path, contents: nil)
            }
            guard let handle = try? FileHandle(forWritingTo: url) else { return }
            defer { try? handle.close() }
            _ = try? handle.seekToEnd()
            if let data = lineOut.data(using: .utf8) {
                try? handle.write(contentsOf: data)
            }
            NSLog("%@", lineOut.trimmingCharacters(in: .newlines))
        }
    }
}
