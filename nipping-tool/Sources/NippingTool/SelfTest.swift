import AppKit
import AVFoundation
import ImageIO
import ScreenCaptureKit

/// `NippingTool --selftest` runs headless checks and exits 0 (pass) or 1 (fail).
/// Capture and recording checks only run when Screen Recording permission is already granted
/// (they never trigger the permission prompt); otherwise they're reported as skipped.
@MainActor
enum SelfTest {
    private static var failures = 0

    private static func check(_ name: String, _ ok: Bool, _ detail: String = "") {
        print(ok ? "PASS" : "FAIL", name, detail.isEmpty ? "" : "— \(detail)")
        if !ok { failures += 1 }
    }

    static func run() async -> Bool {
        Prefs.registerDefaults()
        let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("nipping-selftest-\(UUID().uuidString)")
        try? FileManager.default.createDirectory(at: tmp, withIntermediateDirectories: true)
        UserDefaults.standard.set(tmp.path, forKey: Prefs.Key.saveFolder)
        defer { UserDefaults.standard.removeObject(forKey: Prefs.Key.saveFolder) }

        // 1. File naming
        let a = Prefs.newFileURL(prefix: "Nip", ext: "png")
        FileManager.default.createFile(atPath: a.path, contents: Data())
        let b = Prefs.newFileURL(prefix: "Nip", ext: "png")
        check("file names are unique", a != b, b.lastPathComponent)
        check("file names have no colons or slashes",
              !a.lastPathComponent.contains(":") && !a.lastPathComponent.contains("/"))

        // 2. Markup rendering on a synthetic 2x image (200x100 points = 400x200 px, white)
        let img = makeImage(width: 400, height: 200, gray: 1)
        let marks = [
            Mark(tool: .redact, color: CGColor(red: 1, green: 0, blue: 0, alpha: 1), width: 4,
                 points: [CGPoint(x: 10, y: 10), CGPoint(x: 60, y: 60)]),
            Mark(tool: .arrow, color: CGColor(red: 1, green: 0, blue: 0, alpha: 1), width: 4,
                 points: [CGPoint(x: 100, y: 80), CGPoint(x: 180, y: 20)]),
        ]
        if let out = renderMarked(img, marks: marks, scale: 2) {
            check("markup keeps full resolution", out.width == 400 && out.height == 200, "\(out.width)x\(out.height)")
            // point (30,30) top-left in points → pixel (60,60) from the top
            let p = pixel(out, x: 60, y: 60)
            check("redact box is black", p.r < 10 && p.g < 10 && p.b < 10, "\(p)")
            let q = pixel(out, x: 390, y: 190)
            check("untouched area stays white", q.r > 245 && q.g > 245 && q.b > 245, "\(q)")
        } else {
            check("markup render", false, "renderMarked returned nil")
        }

        // 3. PNG writing with Retina DPI
        let png = tmp.appendingPathComponent("test.png")
        do {
            try Capture.writePNG(img, scale: 2, to: png)
            let src = CGImageSourceCreateWithURL(png as CFURL, nil)
            let props = src.flatMap { CGImageSourceCopyPropertiesAtIndex($0, 0, nil) } as? [CFString: Any]
            let w = props?[kCGImagePropertyPixelWidth] as? Int
            let dpi = props?[kCGImagePropertyDPIWidth] as? Double
            check("PNG written at full size", w == 400, "width \(w.map(String.init) ?? "nil")")
            check("PNG has 144 DPI", dpi.map { abs($0 - 144) < 0.5 } ?? false, "dpi \(dpi.map { "\($0)" } ?? "nil")")
        } catch {
            check("PNG write", false, error.localizedDescription)
        }

        // 4. Clipboard
        Capture.copyToPasteboard(img, scale: 2)
        check("image lands on clipboard", NSPasteboard.general.data(forType: .png) != nil)

        // 5. Window list for the picker
        let wins = AreaPicker.onScreenWindows()
        print("INFO on-screen windows found:", wins.count)

        // 6. Real capture + recording (only with permission already granted)
        if CGPreflightScreenCaptureAccess() {
            do {
                let screen = NSScreen.screens[0]
                let t = try await Capture.target(for: .screen(screen))
                let shot = try await Capture.image(of: t, showsCursor: false)
                check("full-screen capture", shot.width > 0 && shot.height > 0, "\(shot.width)x\(shot.height)")

                let region = CGRect(x: 0, y: 0, width: 300, height: 200)
                let rt = try await Capture.target(for: .region(screen, region))
                let rshot = try await Capture.image(of: rt, showsCursor: false)
                check("region capture size", rshot.width == Int(300 * rt.scale), "\(rshot.width)x\(rshot.height)")

                let rec = Recorder()
                var finishedURL: URL?
                var finishedError: Error?
                rec.onFinish = { url, err in finishedURL = url; finishedError = err }
                let movie = tmp.appendingPathComponent("test.mov")
                UserDefaults.standard.set(false, forKey: Prefs.Key.recordMic)
                try await rec.start(rt, to: movie)
                try await Task.sleep(for: .seconds(2))
                await rec.stop()
                for _ in 0..<20 where finishedURL == nil && finishedError == nil {
                    try await Task.sleep(for: .milliseconds(200))
                }
                if let url = finishedURL {
                    let dur = try await AVURLAsset(url: url).load(.duration).seconds
                    check("recording saved", dur > 1, String(format: "%.1fs", dur))
                } else {
                    check("recording saved", false, finishedError?.localizedDescription ?? "no file")
                }
            } catch {
                check("capture/recording", false, error.localizedDescription)
            }
        } else {
            print("SKIP capture/recording — Screen Recording permission not granted to this process")
        }

        try? FileManager.default.removeItem(at: tmp)
        print(failures == 0 ? "ALL PASSED" : "\(failures) FAILED")
        return failures == 0
    }

    private static func makeImage(width: Int, height: Int, gray: CGFloat) -> CGImage {
        let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!,
                            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
        ctx.setFillColor(CGColor(gray: gray, alpha: 1))
        ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        return ctx.makeImage()!
    }

    /// Reads one pixel, y measured from the top.
    private static func pixel(_ image: CGImage, x: Int, y: Int) -> (r: Int, g: Int, b: Int) {
        var buf = [UInt8](repeating: 0, count: 4)
        let ctx = CGContext(data: &buf, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!,
                            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.draw(image, in: CGRect(x: -x, y: -(image.height - 1 - y), width: image.width, height: image.height))
        return (Int(buf[0]), Int(buf[1]), Int(buf[2]))
    }
}
