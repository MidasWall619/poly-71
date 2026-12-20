import AppKit
import ServiceManagement
import SwiftUI

struct PanelActions {
    var captureRegion: () -> Void = {}
    var captureWindow: () -> Void = {}
    var captureScreen: () -> Void = {}
    var recordRegion: () -> Void = {}
    var recordWindow: () -> Void = {}
    var recordScreen: () -> Void = {}
    var openFolder: () -> Void = {}
    var quit: () -> Void = {}
}

/// The main window: capture buttons on top, settings below.
struct SettingsView: View {
    var actions: PanelActions

    init(actions: PanelActions = PanelActions()) { self.actions = actions }

    @AppStorage(Prefs.Key.showInDock) private var showInDock = true
    @AppStorage(Prefs.Key.saveFolder) private var saveFolder = Prefs.defaultFolder.path
    @AppStorage(Prefs.Key.copyToClipboard) private var copyToClipboard = true
    @AppStorage(Prefs.Key.showPreview) private var showPreview = true
    @AppStorage(Prefs.Key.showCursor) private var showCursor = false
    @AppStorage(Prefs.Key.playSound) private var playSound = true
    @AppStorage(Prefs.Key.recordCursor) private var recordCursor = true
    @AppStorage(Prefs.Key.recordSystemAudio) private var recordSystemAudio = true
    @AppStorage(Prefs.Key.recordMic) private var recordMic = false
    @AppStorage(Prefs.Key.fps) private var fps = 60
    @AppStorage(Prefs.Key.revealRecordings) private var revealRecordings = true
    @AppStorage(Prefs.Key.delaySeconds) private var delay = 0
    @State private var launchAtLogin = SMAppService.mainApp.status == .enabled

    var body: some View {
        Form {
            Section {
                HStack(spacing: 8) {
                    bigButton("Region", "crop", actions.captureRegion)
                    bigButton("Window", "macwindow", actions.captureWindow)
                    bigButton("Full Screen", "display", actions.captureScreen)
                }
                HStack(spacing: 8) {
                    bigButton("Record Region", "record.circle", actions.recordRegion)
                    bigButton("Record Window", "record.circle", actions.recordWindow)
                    bigButton("Record Screen", "record.circle", actions.recordScreen)
                }
            } header: {
                Text("New capture")
            } footer: {
                Text("Nipping Tool also lives in the menu bar as a ✂︎ icon. On MacBooks with a notch it can be hidden when the menu bar is full; the shortcuts below always work.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Section("Screenshots") {
                Toggle("Copy to clipboard", isOn: $copyToClipboard)
                Toggle("Open markup window after capture", isOn: $showPreview)
                Toggle("Include mouse pointer", isOn: $showCursor)
                Toggle("Play sound", isOn: $playSound)
            }
            Section("Recording") {
                Toggle("Show mouse pointer", isOn: $recordCursor)
                Toggle("Record system audio", isOn: $recordSystemAudio)
                Toggle("Record microphone", isOn: $recordMic)
                Picker("Frame rate", selection: $fps) {
                    Text("30 fps").tag(30)
                    Text("60 fps").tag(60)
                }
                Toggle("Show in Finder when finished", isOn: $revealRecordings)
            }
            Section("General") {
                Picker("Delay", selection: $delay) {
                    Text("None").tag(0)
                    Text("3 seconds").tag(3)
                    Text("5 seconds").tag(5)
                    Text("10 seconds").tag(10)
                }
                LabeledContent("Save to") {
                    HStack {
                        Text((saveFolder as NSString).abbreviatingWithTildeInPath)
                            .lineLimit(1)
                            .truncationMode(.middle)
                            .foregroundStyle(.secondary)
                        Button("Choose…", action: chooseFolder)
                    }
                }
                Toggle("Show in Dock", isOn: $showInDock)
                    .onChange(of: showInDock) { _, _ in
                        NotificationCenter.default.post(name: Prefs.dockChanged, object: nil)
                    }
                Toggle("Launch at login", isOn: $launchAtLogin)
                    .onChange(of: launchAtLogin) { _, on in
                        let enabled = SMAppService.mainApp.status == .enabled
                        guard on != enabled else { return }
                        do {
                            if on { try SMAppService.mainApp.register() }
                            else { try SMAppService.mainApp.unregister() }
                        } catch {
                            launchAtLogin = enabled
                        }
                    }
            }
            Section("Shortcuts (Control-Option + key)") {
                shortcut("Capture region", "⌃⌥1")
                shortcut("Capture window", "⌃⌥2")
                shortcut("Capture full screen", "⌃⌥3")
                shortcut("Record region", "⌃⌥5")
                shortcut("Record window", "⌃⌥6")
                shortcut("Record full screen", "⌃⌥7")
                shortcut("Stop recording", "⌃⌥0")
            }
            Section {
                HStack {
                    Button("Open Captures Folder", action: actions.openFolder)
                    Spacer()
                    Button("Quit Nipping Tool", role: .destructive, action: actions.quit)
                }
            }
        }
        .formStyle(.grouped)
        .frame(width: 480, height: 760)
    }

    private func bigButton(_ title: String, _ symbol: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: symbol).font(.title2)
                Text(title).font(.caption)
            }
            .frame(maxWidth: .infinity, minHeight: 48)
        }
        .buttonStyle(.bordered)
    }

    private func shortcut(_ name: String, _ keys: String) -> some View {
        LabeledContent(name) { Text(keys).font(.body.monospaced()).foregroundStyle(.secondary) }
    }

    private func chooseFolder() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        panel.directoryURL = URL(fileURLWithPath: saveFolder)
        if panel.runModal() == .OK, let url = panel.url { saveFolder = url.path }
    }
}
