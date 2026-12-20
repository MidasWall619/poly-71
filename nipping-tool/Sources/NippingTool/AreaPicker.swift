import AppKit

/// What the user picked.
enum Selection {
    case region(NSScreen, CGRect)   // rect in that screen's local points, top-left origin
    case window(CGWindowID)
    case screen(NSScreen)
}

enum PickMode { case region, window }

struct WindowInfo {
    let id: CGWindowID
    let frame: CGRect            // global Quartz coords (top-left of primary display = 0,0)
}

/// Full-screen dimmed overlay on every display. Drag to pick a region,
/// or hover/click to pick a window. Esc / right-click cancels, Space/Return = whole screen.
@MainActor
final class AreaPicker {
    private var windows: [NSWindow] = []
    private var continuation: CheckedContinuation<Selection?, Never>?

    func run(_ mode: PickMode) async -> Selection? {
        let infos = mode == .window ? Self.onScreenWindows() : []
        return await withCheckedContinuation { cont in
            continuation = cont
            let mouse = NSEvent.mouseLocation
            for screen in NSScreen.screens {
                let win = OverlayWindow(contentRect: screen.frame, styleMask: .borderless,
                                        backing: .buffered, defer: false)
                win.setFrame(screen.frame, display: false)
                win.level = .screenSaver
                win.isOpaque = false
                win.backgroundColor = .clear
                win.hasShadow = false
                win.acceptsMouseMovedEvents = true
                win.isReleasedWhenClosed = false
                win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]

                let view = SelectionView(frame: NSRect(origin: .zero, size: screen.frame.size),
                                         mode: mode, screen: screen, windows: infos)
                view.onFinish = { [weak self] sel in self?.finish(sel) }
                win.contentView = view
                win.orderFrontRegardless()
                if NSMouseInRect(mouse, screen.frame, false) {
                    win.makeKey()
                    win.makeFirstResponder(view)
                }
                windows.append(win)
            }
            NSApp.activate()
        }
    }

    private func finish(_ sel: Selection?) {
        guard let c = continuation else { return }
        continuation = nil
        windows.forEach { $0.orderOut(nil) }
        windows.removeAll()
        c.resume(returning: sel)
    }

    /// Normal app windows, front-to-back, excluding our own.
    static func onScreenWindows() -> [WindowInfo] {
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                    kCGNullWindowID) as? [[String: Any]] else { return [] }
        let me = ProcessInfo.processInfo.processIdentifier
        return list.compactMap { info in
            guard let layer = info[kCGWindowLayer as String] as? Int, layer == 0,
                  let pid = info[kCGWindowOwnerPID as String] as? Int32, pid != me,
                  let num = info[kCGWindowNumber as String] as? UInt32,
                  let boundsDict = info[kCGWindowBounds as String] as? NSDictionary,
                  let rect = CGRect(dictionaryRepresentation: boundsDict as CFDictionary),
                  rect.width > 40, rect.height > 40 else { return nil }
            if let alpha = info[kCGWindowAlpha as String] as? Double, alpha < 0.05 { return nil }
            return WindowInfo(id: num, frame: rect)
        }
    }
}

final class OverlayWindow: NSWindow {
    override var canBecomeKey: Bool { true }
}

final class SelectionView: NSView {
    var onFinish: ((Selection?) -> Void)?

    private let mode: PickMode
    private let screen: NSScreen
    private let localWindows: [(info: WindowInfo, rect: CGRect)]
    private var dragStart: CGPoint?
    private var dragRect: CGRect?
    private var hovered: (info: WindowInfo, rect: CGRect)?
    private var tracking: NSTrackingArea?

    init(frame: NSRect, mode: PickMode, screen: NSScreen, windows: [WindowInfo]) {
        self.mode = mode
        self.screen = screen
        // Quartz global coords → this screen's local top-left coords
        let mainHeight = NSScreen.screens.first?.frame.height ?? screen.frame.height
        let origin = CGPoint(x: screen.frame.minX, y: mainHeight - screen.frame.maxY)
        localWindows = windows.map { ($0, $0.frame.offsetBy(dx: -origin.x, dy: -origin.y)) }
        super.init(frame: frame)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override var isFlipped: Bool { true }
    override var acceptsFirstResponder: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func resetCursorRects() {
        addCursorRect(bounds, cursor: mode == .region ? .crosshair : .pointingHand)
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let t = NSTrackingArea(rect: bounds,
                               options: [.mouseMoved, .mouseEnteredAndExited, .activeAlways, .inVisibleRect],
                               owner: self, userInfo: nil)
        addTrackingArea(t)
        tracking = t
    }

    private func point(_ e: NSEvent) -> CGPoint { convert(e.locationInWindow, from: nil) }

    private func windowAt(_ p: CGPoint) -> (info: WindowInfo, rect: CGRect)? {
        localWindows.first { $0.rect.contains(p) }
    }

    // MARK: Mouse

    override func mouseMoved(with e: NSEvent) {
        guard mode == .window else { return }
        let hit = windowAt(point(e))
        if hit?.info.id != hovered?.info.id {
            hovered = hit
            needsDisplay = true
        }
    }

    override func mouseExited(with e: NSEvent) {
        guard mode == .window else { return }
        hovered = nil
        needsDisplay = true
    }

    override func mouseDown(with e: NSEvent) {
        switch mode {
        case .region:
            dragStart = point(e)
            dragRect = nil
            needsDisplay = true
        case .window:
            if let hit = windowAt(point(e)) { onFinish?(.window(hit.info.id)) }
        }
    }

    override func mouseDragged(with e: NSEvent) {
        guard mode == .region, let s = dragStart else { return }
        let p = point(e)
        var w = abs(p.x - s.x), h = abs(p.y - s.y)
        if e.modifierFlags.contains(.shift) { let m = max(w, h); w = m; h = m }  // Shift = square
        let x = p.x < s.x ? s.x - w : s.x
        let y = p.y < s.y ? s.y - h : s.y
        dragRect = CGRect(x: x, y: y, width: w, height: h).intersection(bounds)
        needsDisplay = true
    }

    override func mouseUp(with e: NSEvent) {
        guard mode == .region else { return }
        dragStart = nil
        guard let r = dragRect?.integral, r.width >= 4, r.height >= 4 else {
            dragRect = nil
            needsDisplay = true
            return
        }
        onFinish?(.region(screen, r))
    }

    override func rightMouseDown(with e: NSEvent) { onFinish?(nil) }

    override func keyDown(with e: NSEvent) {
        switch e.keyCode {
        case 53: onFinish?(nil)                                   // Esc
        case 36, 76, 49: onFinish?(.screen(NSScreen.underMouse))  // Return, Enter, Space
        default: super.keyDown(with: e)
        }
    }

    // MARK: Drawing

    override func draw(_ dirtyRect: NSRect) {
        let hole: CGRect? = mode == .region ? dragRect : hovered?.rect.intersection(bounds)

        let shade = NSBezierPath(rect: bounds)
        if let hole {
            shade.append(NSBezierPath(rect: hole))
            shade.windingRule = .evenOdd
        }
        NSColor.black.withAlphaComponent(0.4).setFill()
        shade.fill()

        if let hole {
            let border = NSBezierPath(rect: hole.insetBy(dx: -1, dy: -1))
            border.lineWidth = 2
            if mode == .region {
                border.setLineDash([6, 4], count: 2, phase: 0)
                NSColor.white.setStroke()
            } else {
                NSColor.systemBlue.setStroke()
            }
            border.stroke()
            if mode == .region {
                pill("\(Int(hole.width)) × \(Int(hole.height))",
                     at: CGPoint(x: hole.minX, y: hole.maxY + 6), centered: false)
            }
        } else if dragStart == nil {
            let hint = mode == .region
                ? "Drag to select  ·  Shift for square  ·  Space for full screen  ·  Esc to cancel"
                : "Click a window  ·  Space for full screen  ·  Esc to cancel"
            pill(hint, at: CGPoint(x: bounds.midX, y: bounds.midY), centered: true)
        }
    }

    private func pill(_ text: String, at p: CGPoint, centered: Bool) {
        let attrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .medium),
            .foregroundColor: NSColor.white,
        ]
        let str = NSAttributedString(string: text, attributes: attrs)
        let size = str.size()
        var box = CGRect(x: p.x, y: p.y, width: size.width + 16, height: size.height + 8)
        if centered { box.origin.x -= box.width / 2; box.origin.y -= box.height / 2 }
        box.origin.x = min(max(box.minX, 4), bounds.maxX - box.width - 4)
        box.origin.y = min(max(box.minY, 4), bounds.maxY - box.height - 4)
        NSColor.black.withAlphaComponent(0.75).setFill()
        NSBezierPath(roundedRect: box, xRadius: 6, yRadius: 6).fill()
        str.draw(at: CGPoint(x: box.minX + 8, y: box.minY + 4))
    }
}
