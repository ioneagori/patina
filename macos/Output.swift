import Cocoa
import ScreenCaptureKit
import CoreMedia
import AudioToolbox
import Accelerate
import WebKit

// Only attach an audio output. Do not request video frames, send audio
// samples to JavaScript or create a recording.
final class OutputMeter {
    private var revision = 0
    private var active: SCStream?
    private var receiver: AudioBins?
    private var denied = false
    @MainActor func route(_ command: String, _ web: WKWebView) {
        revision += 1
        let token = revision
        let previous = active
        active = nil
        receiver = nil
        let external = command == "computer"
        if external {
            let prompt = NSAlert()
            prompt.messageText = "Analyze audio from other apps?"
            prompt.informativeText = "Sound stays on this Mac. Click Computer Audio again to stop."
            prompt.addButton(withTitle: "Continue")
            prompt.addButton(withTitle: "Cancel")
            if prompt.runModal() != .alertFirstButtonReturn {
                previous?.stopCapture(completionHandler: nil)
                web.evaluateJavaScript("window.patinaMeter?.({error:'cancelled'})")
                return
            }
        }
        Task { @MainActor [weak self, weak web] in
            if let previous = previous { try? await previous.stopCapture() }
            guard let self = self, let web = web, self.revision == token, command != "stop" else { return }
            do {
                if self.denied && !external && !CGPreflightScreenCaptureAccess() { throw CaptureFailure.noAccess }
                let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: false)
                guard token == self.revision else { return }
                let own = content.applications.filter { $0.processID == ProcessInfo.processInfo.processIdentifier }
                guard let display = content.displays.first, !own.isEmpty else { throw CaptureFailure.noAccess }
                let filter = external
                    ? SCContentFilter(display: display, excludingApplications: own, exceptingWindows: [])
                    : SCContentFilter(display: display, including: own, exceptingWindows: [])
                let cfg = SCStreamConfiguration()
                cfg.capturesAudio = true
                cfg.excludesCurrentProcessAudio = external
                cfg.sampleRate = 48000
                cfg.channelCount = 1
                cfg.width = 8
                cfg.height = 8
                cfg.showsCursor = false
                cfg.minimumFrameInterval = CMTime(value: 1, timescale: 1)
                let sink = AudioBins { [weak self, weak web] json in
                    guard self?.revision == token, let web = web else { return }
                    web.evaluateJavaScript("window.patinaMeter?.(" + json + ")")
                }
                let stream = SCStream(filter: filter, configuration: cfg, delegate: sink)
                try stream.addStreamOutput(sink, type: .audio, sampleHandlerQueue: sink.queue)
                self.receiver = sink
                self.active = stream
                try await stream.startCapture()
                if token != self.revision { try? await stream.stopCapture() }
                else { self.denied = false }
            } catch {
                guard self.revision == token else { return }
                self.denied = true
                self.receiver = nil
                self.active = nil
                web.evaluateJavaScript("window.patinaMeter?.({error:'unavailable'})", completionHandler: nil)
            }
        }
    }
    enum CaptureFailure: Error { case noAccess }
}

final class AudioBins: NSObject, SCStreamOutput, SCStreamDelegate {
    let queue = DispatchQueue(label: "Patina.spectrum", qos: .userInitiated)
    let send: (String) -> Void
    let fft = vDSP_DFT_zop_CreateSetup(nil, 2048, .FORWARD)
    var ring = [Float](repeating: 0, count: 2048)
    var window = [Float](repeating: 0, count: 2048)
    var input = [Float](repeating: 0, count: 2048)
    var zeros = [Float](repeating: 0, count: 2048)
    var real = [Float](repeating: 0, count: 2048)
    var imag = [Float](repeating: 0, count: 2048)
    var cursor = 0, fresh = 0
    let slot = DispatchSemaphore(value: 1)
    init(send: @escaping (String) -> Void) {
        self.send = send
        super.init()
        vDSP_hann_window(&window, 2048, Int32(vDSP_HANN_NORM))
    }
    deinit { if let fft = fft { vDSP_DFT_DestroySetup(fft) } }
    func stream(_ stream: SCStream, didStopWithError error: Error) {
        DispatchQueue.main.async { self.send("{error:'stopped'}") }
    }
    func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .audio, let fft = fft, sampleBuffer.isValid,
              let format = sampleBuffer.formatDescription,
              let desc = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee,
              desc.mBitsPerChannel == 32, desc.mFormatFlags & kAudioFormatFlagIsFloat != 0,
              let buffer = CMSampleBufferGetDataBuffer(sampleBuffer) else { return }
        var p: UnsafeMutablePointer<Int8>?
        var length = 0
        guard CMBlockBufferGetDataPointer(buffer, atOffset: 0, lengthAtOffsetOut: &length, totalLengthOut: nil, dataPointerOut: &p) == noErr,
              let ptr = p else { return }
        let count = min(sampleBuffer.numSamples, length / 4)
        ptr.withMemoryRebound(to: Float.self, capacity: count) { samples in
            for i in 0..<count {
                ring[cursor] = samples[i]
                cursor = (cursor+1) & 2047
            }
        }
        fresh += count
        guard fresh >= 960, slot.wait(timeout: .now()) == .success else { return }
        fresh = 0
        var sum: Float = 0
        for i in 0..<2048 {
            let v = ring[(i+cursor) & 2047]
            input[i] = v * window[i]
            sum += v*v
        }
        let rms = sqrt(sum/2048)
        vDSP_DFT_Execute(fft, input, zeros, &real, &imag)
        var bins = [UInt8](repeating: 0, count: 513)
        var line = [UInt8](repeating: 0, count: 64)
        for i in bins.indices {
            let power = (real[i]*real[i]+imag[i]*imag[i])/4194304
            let db = 10*log10f(power+1e-12)
            bins[i] = UInt8(max(0,min(255,(db+95)*3.4)))
        }
        var start = 512
        for i in 512..<1408 where ring[(cursor+i) & 2047] <= 0 && ring[(cursor+i+1) & 2047] > 0 {
            start = i
            break
        }
        for i in line.indices {
            var total: Float = 0
            for j in 0..<8 { total += ring[(cursor+start+i*8+j) & 2047] }
            line[i] = UInt8(128+127*tanhf(total/max(0.001,rms*17.2)))
        }
        let json = "{rms:" + String(rms) + ",bins:'" + Data(bins).base64EncodedString() + "',line:'" + Data(line).base64EncodedString() + "'}"
        DispatchQueue.main.async { self.send(json); self.slot.signal() }
    }
}
