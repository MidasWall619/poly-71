import AppKit
import ServiceManagement
import SwiftUI

struct SettingsView: View {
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
        }
        .formStyle(.grouped)
        .frame(width: 460, height: 680)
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
