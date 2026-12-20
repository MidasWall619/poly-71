import AppKit
import Carbon.HIToolbox
import SwiftUI

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var statusItem: NSStatusItem!
    private let menu = NSMenu()
    private let recorder = Recorder()
    private var busy = false
    private var timer: Timer?
    private var outlineWindow: NSWindow?
    private var settingsWindow: NSWindow?
    private var markupWindows: [MarkupWindow] = []

    func applicationDidFinishLaunching(_ notification: Notification) {
        Prefs.registerDefaults()
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        menu.delegate = self
        setIdleState()
        recorder.onFinish = { [weak self] url, error in self?.recordingFinished(url, error) }
        registerHotKeys()
        buildMainMenu()
        applyDockPreference()
        NotificationCenter.default.addObserver(forName: Prefs.dockChanged, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.applyDockPreference() }
        }
        // Always show the window when opened by hand, so it's obvious the app is running.
        openSettings()
    }

    /// Double-clicking the app (or its Dock icon) again brings the window back.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        openSettings()
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    private func applyDockPreference() {
        NSApp.setActivationPolicy(Prefs.showInDock ? .regular : .accessory)
    }

    private func buildMainMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem()
        main.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Settings…", action: #selector(openSettings), keyEquivalent: ",").target = self
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Nipping Tool", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let fileItem = NSMenuItem()
        main.addItem(fileItem)
        let fileMenu = NSMenu(title: "File")
        fileMenu.addItem(item("Capture Region", "1", #selector(captureRegion), "crop"))
        fileMenu.addItem(item("Capture Window", "2", #selector(captureWindow), "macwindow"))
        fileMenu.addItem(item("Capture Full Screen", "3", #selector(captureScreen), "display"))
        fileMenu.addItem(.separator())
        fileMenu.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        fileItem.submenu = fileMenu
        NSApp.mainMenu = main
    }

    /// Hides our main window while the user picks an area, then brings it back.
    private func withPanelHidden<T>(_ body: () async -> T) async -> T {
        let panel = settingsWindow?.isVisible == true ? settingsWindow : nil
        panel?.orderOut(nil)
        let result = await body()
        panel?.orderFront(nil)
        return result
    }

    // MARK: Menu

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        menu.addItem(item("Capture Region", "1", #selector(captureRegion), "crop"))
        menu.addItem(item("Capture Window", "2", #selector(captureWindow), "macwindow"))
        menu.addItem(item("Capture Full Screen", "3", #selector(captureScreen), "display"))
        menu.addItem(.separator())
        menu.addItem(item("Record Region", "5", #selector(recordRegion), "record.circle"))
        menu.addItem(item("Record Window", "6", #selector(recordWindow), "record.circle"))
        menu.addItem(item("Record Full Screen", "7", #selector(recordScreen), "record.circle"))
        menu.addItem(.separator())

        let delayItem = NSMenuItem(title: "Delay", action: nil, keyEquivalent: "")
        delayItem.image = NSImage(systemSymbolName: "timer", accessibilityDescription: nil)
        let sub = NSMenu()
        for s in [0, 3, 5, 10] {
            let i = NSMenuItem(title: s == 0 ? "None" : "\(s) seconds", action: #selector(setDelay(_:)), keyEquivalent: "")
            i.tag = s
            i.target = self
            i.state = Prefs.delaySeconds == s ? .on : .off
            sub.addItem(i)
        }
        delayItem.submenu = sub
        menu.addItem(delayItem)

        menu.addItem(item("Open Captures Folder", "", #selector(openFolder), "folder"))
        menu.addItem(item("Settings…", "", #selector(openSettings), "gearshape"))
        menu.addItem(.separator())
        let quit = NSMenuItem(title: "Quit Nipping Tool", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.addItem(quit)
    }

    private func item(_ title: String, _ key: String, _ action: Selector, _ symbol: String) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        if !key.isEmpty { i.keyEquivalentModifierMask = [.control, .option] }
        i.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
        i.target = self
        return i
    }

    // MARK: Hotkeys  (⌃⌥ + number — avoids macOS's own ⌘⇧3/4/5)

    private func registerHotKeys() {
        let mods = UInt32(controlKey | optionKey)
        let hk = HotKeys.shared
        hk.register(kVK_ANSI_1, mods) { [weak self] in self?.captureRegion() }
        hk.register(kVK_ANSI_2, mods) { [weak self] in self?.captureWindow() }
        hk.register(kVK_ANSI_3, mods) { [weak self] in self?.captureScreen() }
        hk.register(kVK_ANSI_5, mods) { [weak self] in self?.recordRegion() }
        hk.register(kVK_ANSI_6, mods) { [weak self] in self?.recordWindow() }
        hk.register(kVK_ANSI_7, mods) { [weak self] in self?.recordScreen() }
        hk.register(kVK_ANSI_0, mods) { [weak self] in self?.stopRecording() }
    }

    // MARK: Actions

    @objc func captureRegion() { Task { await screenshot(.region) } }
    @objc func captureWindow() { Task { await screenshot(.window) } }
    @objc func captureScreen() { Task { await screenshot(nil) } }
    @objc func recordRegion() { Task { await record(.region) } }
    @objc func recordWindow() { Task { await record(.window) } }
    @objc func recordScreen() { Task { await record(nil) } }

    @objc func stopRecording() {
        guard recorder.isRecording else { return }
        timer?.invalidate()
        statusItem.button?.title = " Saving…"
        Task { await recorder.stop() }
    }

    @objc func setDelay(_ sender: NSMenuItem) { Prefs.delaySeconds = sender.tag }

    @objc func openFolder() { NSWorkspace.shared.open(Prefs.saveFolder) }

    @objc func openSettings() {
        if settingsWindow == nil {
            let actions = PanelActions(
                captureRegion: { [weak self] in self?.captureRegion() },
                captureWindow: { [weak self] in self?.captureWindow() },
                captureScreen: { [weak self] in self?.captureScreen() },
                recordRegion: { [weak self] in self?.recordRegion() },
                recordWindow: { [weak self] in self?.recordWindow() },
                recordScreen: { [weak self] in self?.recordScreen() },
                openFolder: { [weak self] in self?.openFolder() },
                quit: { NSApp.terminate(nil) })
            let w = NSWindow(contentViewController: NSHostingController(rootView: SettingsView(actions: actions)))
            w.title = "Nipping Tool"
            w.styleMask = [.titled, .closable, .miniaturizable]
            w.isReleasedWhenClosed = false
            w.center()
            settingsWindow = w
        }
        settingsWindow?.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    // MARK: Screenshot

    private func pick(_ mode: PickMode?) async -> Selection? {
        guard let mode else { return .screen(NSScreen.underMouse) }
        return await AreaPicker().run(mode)
    }

    private func screenshot(_ mode: PickMode?) async {
        guard !busy, !recorder.isRecording else { return }
        busy = true
        defer { busy = false }

        let shot: (CaptureTarget, CGImage)? = await withPanelHidden {
            guard let selection = await pick(mode) else { return nil }
            await countdown()
            try? await Task.sleep(for: .milliseconds(150))   // let the overlay leave the screen
            do {
                let t = try await Capture.target(for: selection)
                return (t, try await Capture.image(of: t, showsCursor: Prefs.showCursor))
            } catch {
                showError(error)
                return nil
            }
        }
        guard let shot else { return }
        let (t, image) = shot
        do {
            let url = Prefs.newFileURL(prefix: "Nip", ext: "png")
            try Capture.writePNG(image, scale: t.scale, to: url)
            if Prefs.copyToClipboard { Capture.copyToPasteboard(image, scale: t.scale) }
            if Prefs.playSound { NSSound(named: "Pop")?.play() }
            if Prefs.showPreview { openMarkup(image, scale: t.scale, url: url) }
        } catch {
            showError(error)
        }
    }

    private func openMarkup(_ image: CGImage, scale: CGFloat, url: URL) {
        let mw = MarkupWindow(image: image, scale: scale, url: url)
        mw.onClose = { [weak self, weak mw] in
            self?.markupWindows.removeAll { $0 === mw }
        }
        markupWindows.append(mw)
    }

    // MARK: Recording

    private func record(_ mode: PickMode?) async {
        guard !busy, !recorder.isRecording else { return }
        busy = true
        defer { busy = false }

        guard let selection = await withPanelHidden({ await pick(mode) }) else { return }
        settingsWindow?.miniaturize(nil)   // keep the panel out of the way while recording
        do {
            let t = try await Capture.target(for: selection)
            if let r = t.outlineRect { showOutline(r) }
            await countdown()
            let url = Prefs.newFileURL(prefix: "Nip Recording", ext: "mov")
            try await recorder.start(t, to: url)
            setRecordingState()
        } catch {
            hideOutline()
            showError(error)
        }
    }

    private func recordingFinished(_ url: URL?, _ error: Error?) {
        hideOutline()
        setIdleState()
        if let url {
            if Prefs.playSound { NSSound(named: "Glass")?.play() }
            if Prefs.revealRecordings { NSWorkspace.shared.activateFileViewerSelecting([url]) }
        } else if let error {
            showError(error)
        }
    }

    // MARK: Status item states

    private func setIdleState() {
        timer?.invalidate()
        timer = nil
        guard let b = statusItem.button else { return }
        let img = NSImage(systemSymbolName: "scissors", accessibilityDescription: "Nipping Tool")
        img?.isTemplate = true
        b.image = img
        b.contentTintColor = nil
        b.title = ""
        b.target = nil
        b.action = nil
        statusItem.menu = menu
    }

    /// While recording, the menu bar shows a red dot + timer; one click stops.
    private func setRecordingState() {
        guard let b = statusItem.button else { return }
        statusItem.menu = nil
        b.image = NSImage(systemSymbolName: "record.circle.fill", accessibilityDescription: "Stop recording")
        b.contentTintColor = .systemRed
        b.imagePosition = .imageLeading
        b.font = .monospacedDigitSystemFont(ofSize: NSFont.systemFontSize, weight: .regular)
        b.target = self
        b.action = #selector(stopRecording)
        b.title = " 0:00"
        timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self, let start = self.recorder.startedAt else { return }
                let s = Int(Date().timeIntervalSince(start))
                self.statusItem.button?.title = String(format: " %d:%02d", s / 60, s % 60)
            }
        }
    }

    // MARK: Overlays

    private func countdown() async {
        let secs = Prefs.delaySeconds
        guard secs > 0 else { return }
        let screen = NSScreen.underMouse
        let size: CGFloat = 130
        let panel = NSPanel(contentRect: NSRect(x: screen.frame.midX - size / 2, y: screen.frame.midY - size / 2,
                                                width: size, height: size),
                            styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.level = .screenSaver
        panel.ignoresMouseEvents = true
        panel.hasShadow = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

        let bg = NSView(frame: NSRect(x: 0, y: 0, width: size, height: size))
        bg.wantsLayer = true
        bg.layer?.backgroundColor = NSColor.black.withAlphaComponent(0.7).cgColor
        bg.layer?.cornerRadius = 28
        let label = NSTextField(labelWithString: "")
        label.font = .monospacedDigitSystemFont(ofSize: 64, weight: .bold)
        label.textColor = .white
        label.alignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        bg.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: bg.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: bg.centerYAnchor),
        ])
        panel.contentView = bg
        panel.orderFrontRegardless()

        for n in stride(from: secs, to: 0, by: -1) {
            label.stringValue = "\(n)"
            try? await Task.sleep(for: .seconds(1))
        }
        panel.orderOut(nil)
    }

    private func showOutline(_ rect: CGRect) {
        let frame = rect.insetBy(dx: -4, dy: -4)
        let w = NSWindow(contentRect: frame, styleMask: .borderless, backing: .buffered, defer: false)
        w.setFrame(frame, display: false)
        w.isOpaque = false
        w.backgroundColor = .clear
        w.ignoresMouseEvents = true
        w.hasShadow = false
        w.level = .statusBar
        w.isReleasedWhenClosed = false
        w.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        w.contentView = OutlineView(frame: NSRect(origin: .zero, size: frame.size))
        w.orderFrontRegardless()
        outlineWindow = w
    }

    private func hideOutline() {
        outlineWindow?.orderOut(nil)
        outlineWindow = nil
    }

    // MARK: Errors

    private func showError(_ error: Error) {
        NSApp.activate()
        let a = NSAlert()
        a.messageText = "Nipping Tool couldn't capture"
        a.informativeText = error.localizedDescription + """


            If this is the first run, allow Nipping Tool under System Settings → Privacy & Security → \
            Screen & System Audio Recording, then quit and reopen it.
            """
        a.addButton(withTitle: "Open Privacy Settings")
        a.addButton(withTitle: "OK")
        if a.runModal() == .alertFirstButtonReturn,
           let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture") {
            NSWorkspace.shared.open(url)
        }
    }
}

/// Red dashed frame shown around a region while it's being recorded (not captured itself).
final class OutlineView: NSView {
    override func draw(_ dirtyRect: NSRect) {
        let path = NSBezierPath(rect: bounds.insetBy(dx: 1.5, dy: 1.5))
        path.lineWidth = 3
        path.setLineDash([8, 5], count: 2, phase: 0)
        NSColor.systemRed.setStroke()
        path.stroke()
    }
}
