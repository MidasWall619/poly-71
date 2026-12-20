import AppKit

/// All user settings, backed by UserDefaults (SettingsView binds to the same keys).
enum Prefs {
    enum Key {
        static let saveFolder = "saveFolder"
        static let copyToClipboard = "copyToClipboard"
        static let showPreview = "showPreview"
        static let delaySeconds = "delaySeconds"
        static let showCursor = "showCursor"
        static let recordCursor = "recordCursor"
        static let recordMic = "recordMic"
        static let recordSystemAudio = "recordSystemAudio"
        static let fps = "fps"
        static let playSound = "playSound"
        static let revealRecordings = "revealRecordings"
        static let showInDock = "showInDock"
    }

    private static var d: UserDefaults { .standard }

    static let defaultFolder = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Pictures/Nipping Tool", isDirectory: true)

    static func registerDefaults() {
        d.register(defaults: [
            Key.saveFolder: defaultFolder.path,
            Key.copyToClipboard: true,
            Key.showPreview: true,
            Key.delaySeconds: 0,
            Key.showCursor: false,
            Key.recordCursor: true,
            Key.recordMic: false,
            Key.recordSystemAudio: true,
            Key.fps: 60,
            Key.playSound: true,
            Key.revealRecordings: true,
            Key.showInDock: true,
        ])
    }

    static var saveFolder: URL {
        let path = d.string(forKey: Key.saveFolder) ?? defaultFolder.path
        let url = URL(fileURLWithPath: (path as NSString).expandingTildeInPath, isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static var copyToClipboard: Bool { d.bool(forKey: Key.copyToClipboard) }
    static var showPreview: Bool { d.bool(forKey: Key.showPreview) }
    static var showCursor: Bool { d.bool(forKey: Key.showCursor) }
    static var recordCursor: Bool { d.bool(forKey: Key.recordCursor) }
    static var recordMic: Bool { d.bool(forKey: Key.recordMic) }
    static var recordSystemAudio: Bool { d.bool(forKey: Key.recordSystemAudio) }
    static var playSound: Bool { d.bool(forKey: Key.playSound) }
    static var revealRecordings: Bool { d.bool(forKey: Key.revealRecordings) }
    static var showInDock: Bool { d.bool(forKey: Key.showInDock) }
    static let dockChanged = Notification.Name("NippingDockChanged")
    static var fps: Int { max(1, d.integer(forKey: Key.fps)) }
    static var delaySeconds: Int {
        get { d.integer(forKey: Key.delaySeconds) }
        set { d.set(newValue, forKey: Key.delaySeconds) }
    }

    /// "Nip 2026-12-19 at 14.03.22.png" — never overwrites an existing file.
    static func newFileURL(prefix: String, ext: String) -> URL {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd 'at' HH.mm.ss"
        let stamp = f.string(from: Date())
        let folder = saveFolder
        var url = folder.appendingPathComponent("\(prefix) \(stamp).\(ext)")
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = folder.appendingPathComponent("\(prefix) \(stamp) \(n).\(ext)")
            n += 1
        }
        return url
    }
}

extension NSScreen {
    static var underMouse: NSScreen {
        let p = NSEvent.mouseLocation
        return NSScreen.screens.first { NSMouseInRect(p, $0.frame, false) }
            ?? NSScreen.main ?? NSScreen.screens[0]
    }

    var displayID: CGDirectDisplayID? {
        (deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value
    }

    /// Converts a rect in this screen's local, top-left-origin points into global AppKit coordinates.
    func globalRect(fromLocalTopLeft r: CGRect) -> CGRect {
        CGRect(x: frame.minX + r.minX, y: frame.maxY - r.maxY, width: r.width, height: r.height)
    }
}
