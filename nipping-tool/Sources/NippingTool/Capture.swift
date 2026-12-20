import AppKit
import ScreenCaptureKit
import UniformTypeIdentifiers

enum CaptureError: LocalizedError {
    case displayNotFound, windowNotFound, writeFailed

    var errorDescription: String? {
        switch self {
        case .displayNotFound: return "Couldn't find that display."
        case .windowNotFound: return "That window is no longer available."
        case .writeFailed: return "Couldn't write the image file."
        }
    }
}

/// Everything needed to capture or record one selection.
struct CaptureTarget {
    let filter: SCContentFilter
    let sourceRect: CGRect?       // display-local points, top-left origin (regions only)
    let pointSize: CGSize
    let scale: CGFloat
    let outlineRect: CGRect?      // global AppKit rect, for the recording outline
}

@MainActor
enum Capture {
    static func target(for selection: Selection) async throws -> CaptureTarget {
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        // Leave our own overlays, HUDs and markup windows out of every capture.
        let me = content.applications.filter { $0.processID == ProcessInfo.processInfo.processIdentifier }

        func display(for screen: NSScreen) throws -> SCDisplay {
            guard let id = screen.displayID,
                  let d = content.displays.first(where: { $0.displayID == id }) else {
                throw CaptureError.displayNotFound
            }
            return d
        }

        switch selection {
        case .screen(let screen):
            let filter = SCContentFilter(display: try display(for: screen),
                                         excludingApplications: me, exceptingWindows: [])
            return CaptureTarget(filter: filter, sourceRect: nil, pointSize: screen.frame.size,
                                 scale: screen.backingScaleFactor, outlineRect: nil)

        case .region(let screen, let rect):
            let filter = SCContentFilter(display: try display(for: screen),
                                         excludingApplications: me, exceptingWindows: [])
            return CaptureTarget(filter: filter, sourceRect: rect, pointSize: rect.size,
                                 scale: screen.backingScaleFactor,
                                 outlineRect: screen.globalRect(fromLocalTopLeft: rect))

        case .window(let id):
            guard let w = content.windows.first(where: { $0.windowID == id }) else {
                throw CaptureError.windowNotFound
            }
            let filter = SCContentFilter(desktopIndependentWindow: w)
            return CaptureTarget(filter: filter, sourceRect: nil, pointSize: filter.contentRect.size,
                                 scale: CGFloat(filter.pointPixelScale), outlineRect: nil)
        }
    }

    static func image(of t: CaptureTarget, showsCursor: Bool) async throws -> CGImage {
        let cfg = SCStreamConfiguration()
        if let r = t.sourceRect { cfg.sourceRect = r }
        cfg.width = max(1, Int((t.pointSize.width * t.scale).rounded()))
        cfg.height = max(1, Int((t.pointSize.height * t.scale).rounded()))
        cfg.showsCursor = showsCursor
        cfg.captureResolution = .best
        return try await SCScreenshotManager.captureImage(contentFilter: t.filter, configuration: cfg)
    }

    /// Writes a PNG with DPI metadata so Retina shots open at the right size.
    static func writePNG(_ image: CGImage, scale: CGFloat, to url: URL) throws {
        guard let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)
        else { throw CaptureError.writeFailed }
        let props: [CFString: Any] = [
            kCGImagePropertyDPIWidth: 72 * scale,
            kCGImagePropertyDPIHeight: 72 * scale,
        ]
        CGImageDestinationAddImage(dest, image, props as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { throw CaptureError.writeFailed }
    }

    static func copyToPasteboard(_ image: CGImage, scale: CGFloat) {
        let rep = NSBitmapImageRep(cgImage: image)
        rep.size = NSSize(width: CGFloat(image.width) / scale, height: CGFloat(image.height) / scale)
        let pb = NSPasteboard.general
        pb.clearContents()
        if let png = rep.representation(using: .png, properties: [:]) { pb.setData(png, forType: .png) }
        if let tiff = rep.tiffRepresentation { pb.setData(tiff, forType: .tiff) }
    }
}
