import AppKit

if CommandLine.arguments.contains("--selftest") {
    // Headless checks for CI and for verifying an installed copy.
    NSApplication.shared.setActivationPolicy(.prohibited)
    Task { @MainActor in
        let ok = await SelfTest.run()
        exit(ok ? 0 : 1)
    }
    dispatchMain()
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.accessory)   // menu bar only, no Dock icon
    app.run()
}
