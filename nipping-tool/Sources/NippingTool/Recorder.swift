import AVFoundation
import ScreenCaptureKit

/// Screen recording straight to .mov using SCRecordingOutput (macOS 15+).
@MainActor
final class Recorder: NSObject {
    private(set) var isRecording = false
    private(set) var startedAt: Date?
    var onFinish: ((URL?, Error?) -> Void)?

    private var stream: SCStream?
    private var output: SCRecordingOutput?
    private var fileURL: URL?
    private let sampleQueue = DispatchQueue(label: "nipping.samples")

    func start(_ t: CaptureTarget, to url: URL) async throws {
        let cfg = SCStreamConfiguration()
        if let r = t.sourceRect { cfg.sourceRect = r }
        let w = Self.even(t.pointSize.width * t.scale)
        let h = Self.even(t.pointSize.height * t.scale)
        cfg.width = w
        cfg.height = h
        cfg.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(Prefs.fps))
        cfg.showsCursor = Prefs.recordCursor
        cfg.queueDepth = 6
        cfg.capturesAudio = Prefs.recordSystemAudio
        cfg.excludesCurrentProcessAudio = true
        if Prefs.recordMic {
            cfg.captureMicrophone = await AVCaptureDevice.requestAccess(for: .audio)
        }

        let stream = SCStream(filter: t.filter, configuration: cfg, delegate: self)
        try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: sampleQueue)

        let rc = SCRecordingOutputConfiguration()
        rc.outputURL = url
        rc.outputFileType = .mov
        // H.264 tops out around 4K; use HEVC for bigger captures (e.g. 5K/6K displays).
        rc.videoCodecType = (w <= 4096 && h <= 4096) ? .h264 : .hevc
        let out = SCRecordingOutput(configuration: rc, delegate: self)
        try stream.addRecordingOutput(out)

        self.stream = stream
        self.output = out
        self.fileURL = url
        do {
            try await stream.startCapture()
        } catch {
            self.stream = nil; self.output = nil; self.fileURL = nil
            throw error
        }
        isRecording = true
        startedAt = Date()
    }

    func stop() async {
        guard let s = stream else { return }
        do {
            try await s.stopCapture()
        } catch {
            finish(error, from: s)
            return
        }
        // The recording delegate normally reports completion; this is a fallback.
        try? await Task.sleep(for: .seconds(3))
        finish(nil, from: s)
    }

    private func finish(_ error: Error?, from s: SCStream) {
        guard s === stream else { return }   // already finished, or a newer recording
        let url = fileURL
        stream = nil; output = nil; fileURL = nil
        isRecording = false
        startedAt = nil

        let fileOK = url.map { FileManager.default.fileExists(atPath: $0.path) } ?? false
        onFinish?(fileOK ? url : nil, fileOK ? nil : error)
    }

    private static func even(_ v: CGFloat) -> Int { max(2, Int(v.rounded()) & ~1) }
}

extension Recorder: SCStreamDelegate, SCStreamOutput, SCRecordingOutputDelegate {
    nonisolated func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer,
                            of type: SCStreamOutputType) {
        // Frames go to SCRecordingOutput; nothing to do here.
    }

    nonisolated func stream(_ stream: SCStream, didStopWithError error: Error) {
        Task { @MainActor in self.finish(error, from: stream) }
    }

    nonisolated func recordingOutputDidFinishRecording(_ recordingOutput: SCRecordingOutput) {
        Task { @MainActor in
            if let s = self.stream, recordingOutput === self.output { self.finish(nil, from: s) }
        }
    }

    nonisolated func recordingOutput(_ recordingOutput: SCRecordingOutput, didFailWithError error: Error) {
        Task { @MainActor in
            if let s = self.stream, recordingOutput === self.output { self.finish(error, from: s) }
        }
    }
}
