import AppKit
import SwiftUI
import UniformTypeIdentifiers

// MARK: - Model

enum MarkTool: String, CaseIterable, Identifiable {
    case pen, highlighter, arrow, box, redact
    var id: String { rawValue }

    var symbol: String {
        switch self {
        case .pen: return "pencil.tip"
        case .highlighter: return "highlighter"
        case .arrow: return "arrow.up.right"
        case .box: return "rectangle"
        case .redact: return "rectangle.fill"
        }
    }

    var label: String {
        switch self {
        case .pen: return "Pen"
        case .highlighter: return "Highlighter"
        case .arrow: return "Arrow"
        case .box: return "Box"
        case .redact: return "Redact (black box)"
        }
    }
}

struct Mark: Identifiable {
    let id = UUID()
    var tool: MarkTool
    var color: CGColor
    var width: CGFloat
    var points: [CGPoint]          // image points, top-left origin

    var lineWidth: CGFloat { tool == .highlighter ? width * 5 : width }
    var strokeColor: CGColor { tool == .highlighter ? (color.copy(alpha: 0.35) ?? color) : color }

    var path: CGPath {
        let p = CGMutablePath()
        guard let first = points.first, let last = points.last else { return p }
        switch tool {
        case .pen, .highlighter:
            p.addLines(between: points)
        case .box, .redact:
            p.addRect(CGRect(x: min(first.x, last.x), y: min(first.y, last.y),
                             width: abs(last.x - first.x), height: abs(last.y - first.y)))
        case .arrow:
            p.move(to: first)
            p.addLine(to: last)
            let angle = atan2(last.y - first.y, last.x - first.x)
            let head = max(12, width * 4)
            for d in [CGFloat.pi * 0.82, -CGFloat.pi * 0.82] {
                p.move(to: last)
                p.addLine(to: CGPoint(x: last.x + head * cos(angle + d), y: last.y + head * sin(angle + d)))
            }
        }
        return p
    }
}

/// Bakes the marks into a new full-resolution image.
func renderMarked(_ image: CGImage, marks: [Mark], scale: CGFloat) -> CGImage? {
    let w = image.width, h = image.height
    let space = image.colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB)!
    let info = CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                              space: space, bitmapInfo: info)
            ?? CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                         space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: info)
    else { return nil }

    ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    // Switch to top-left-origin image points, matching the on-screen canvas.
    ctx.translateBy(x: 0, y: CGFloat(h))
    ctx.scaleBy(x: scale, y: -scale)
    ctx.setLineCap(.round)
    ctx.setLineJoin(.round)
    for m in marks {
        ctx.addPath(m.path)
        if m.tool == .redact {
            ctx.setFillColor(CGColor(gray: 0, alpha: 1))
            ctx.fillPath()
        } else {
            ctx.setStrokeColor(m.strokeColor)
            ctx.setLineWidth(m.lineWidth)
            ctx.strokePath()
        }
    }
    return ctx.makeImage()
}

@MainActor
final class MarkupModel: ObservableObject {
    let original: CGImage
    let scale: CGFloat
    let fileURL: URL

    @Published var marks: [Mark] = []
    @Published var current: Mark?
    @Published var tool: MarkTool = .arrow
    @Published var color: Color = .red
    @Published var width: CGFloat = 4
    @Published var note: String?

    init(image: CGImage, scale: CGFloat, url: URL) {
        original = image
        self.scale = scale
        fileURL = url
    }

    var pointSize: CGSize {
        CGSize(width: CGFloat(original.width) / scale, height: CGFloat(original.height) / scale)
    }

    var cgColor: CGColor {
        NSColor(color).usingColorSpace(.sRGB)?.cgColor ?? CGColor(red: 1, green: 0, blue: 0, alpha: 1)
    }

    func flattened() -> CGImage {
        marks.isEmpty ? original : (renderMarked(original, marks: marks, scale: scale) ?? original)
    }

    func undo() { _ = marks.popLast() }

    func copy() {
        Capture.copyToPasteboard(flattened(), scale: scale)
        flash("Copied")
    }

    func save() {
        do {
            try Capture.writePNG(flattened(), scale: scale, to: fileURL)
            if Prefs.copyToClipboard { Capture.copyToPasteboard(flattened(), scale: scale) }
            flash("Saved")
        } catch {
            flash("Save failed")
        }
    }

    func saveAs() {
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.png]
        panel.nameFieldStringValue = fileURL.lastPathComponent
        panel.directoryURL = fileURL.deletingLastPathComponent()
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            try Capture.writePNG(flattened(), scale: scale, to: url)
            flash("Saved")
        } catch {
            flash("Save failed")
        }
    }

    func reveal() { NSWorkspace.shared.activateFileViewerSelecting([fileURL]) }

    private func flash(_ text: String) {
        note = text
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(2))
            if note == text { note = nil }
        }
    }
}

// MARK: - View

struct MarkupView: View {
    @ObservedObject var model: MarkupModel

    var body: some View {
        VStack(spacing: 0) {
            toolbar
            Divider()
            GeometryReader { geo in
                let size = model.pointSize
                let fit = min(1, min(geo.size.width / size.width, geo.size.height / size.height))
                let shown = CGSize(width: size.width * fit, height: size.height * fit)

                ZStack {
                    Image(decorative: model.original, scale: 1)
                        .resizable()
                        .interpolation(.high)
                    Canvas { ctx, _ in
                        ctx.scaleBy(x: fit, y: fit)
                        for m in model.marks { draw(m, in: ctx) }
                        if let c = model.current { draw(c, in: ctx) }
                    }
                }
                .frame(width: shown.width, height: shown.height)
                .contentShape(Rectangle())
                .gesture(
                    DragGesture(minimumDistance: 0, coordinateSpace: .local)
                        .onChanged { v in
                            let s = CGPoint(x: v.startLocation.x / fit, y: v.startLocation.y / fit)
                            let p = CGPoint(x: v.location.x / fit, y: v.location.y / fit)
                            if model.current == nil {
                                model.current = Mark(tool: model.tool, color: model.cgColor,
                                                     width: model.width, points: [s])
                            }
                            switch model.tool {
                            case .pen, .highlighter: model.current?.points.append(p)
                            default: model.current?.points = [s, p]
                            }
                        }
                        .onEnded { _ in
                            if let c = model.current, c.points.count >= 2 { model.marks.append(c) }
                            model.current = nil
                        }
                )
                .onHover { inside in
                    if inside { NSCursor.crosshair.push() } else { NSCursor.pop() }
                }
                .shadow(color: .black.opacity(0.25), radius: 6, y: 2)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .padding(16)
            .background(Color(nsColor: .underPageBackgroundColor))
        }
    }

    private func draw(_ m: Mark, in ctx: GraphicsContext) {
        let path = Path(m.path)
        if m.tool == .redact {
            ctx.fill(path, with: .color(.black))
        } else {
            ctx.stroke(path, with: .color(Color(cgColor: m.strokeColor)),
                       style: StrokeStyle(lineWidth: m.lineWidth, lineCap: .round, lineJoin: .round))
        }
    }

    private var toolbar: some View {
        HStack(spacing: 10) {
            Picker("Tool", selection: $model.tool) {
                ForEach(MarkTool.allCases) { t in
                    Image(systemName: t.symbol).help(t.label).tag(t)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .frame(width: 220)

            ColorPicker("Color", selection: $model.color).labelsHidden()

            Picker("Size", selection: $model.width) {
                Text("S").tag(CGFloat(2))
                Text("M").tag(CGFloat(4))
                Text("L").tag(CGFloat(8))
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .frame(width: 90)

            Button { model.undo() } label: { Image(systemName: "arrow.uturn.backward") }
                .keyboardShortcut("z")
                .disabled(model.marks.isEmpty)
                .help("Undo")

            Spacer()

            if let note = model.note {
                Text(note).foregroundStyle(.secondary).transition(.opacity)
            }
            Button("Show in Finder") { model.reveal() }
            Button("Copy") { model.copy() }.keyboardShortcut("c")
            Button("Save As…") { model.saveAs() }.keyboardShortcut("s", modifiers: [.command, .shift])
            Button("Save") { model.save() }
                .keyboardShortcut("s")
                .buttonStyle(.borderedProminent)
        }
        .padding(10)
    }
}

// MARK: - Window

@MainActor
final class MarkupWindow: NSObject, NSWindowDelegate {
    let window: NSWindow
    var onClose: (() -> Void)?

    init(image: CGImage, scale: CGFloat, url: URL) {
        let model = MarkupModel(image: image, scale: scale, url: url)
        let host = NSHostingController(rootView: MarkupView(model: model))
        host.sizingOptions = []

        let visible = NSScreen.underMouse.visibleFrame.size
        let pt = model.pointSize
        let w = min(max(pt.width + 32, 720), visible.width * 0.85)
        let h = min(max(pt.height + 32 + 52, 360), visible.height * 0.85)

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: w, height: h),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.contentViewController = host
        window.setContentSize(NSSize(width: w, height: h))
        window.title = url.lastPathComponent
        window.isReleasedWhenClosed = false
        super.init()
        window.delegate = self
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    func windowWillClose(_ notification: Notification) { onClose?() }
}
