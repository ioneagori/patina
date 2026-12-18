import Cocoa
import WebKit
import Network
import UniformTypeIdentifiers

// Keep a stable local origin for IndexedDB, microphone prompts and ES modules.
// Serve only bundled or signature-verified files on the local origin.
final class LocalSite {
    let port: UInt16 = 48716
    let listener: NWListener
    let queue = DispatchQueue(label: "Patina.resources")
    var root: URL { URL(string: "http://127.0.0.1:\(port)/")! }

    init(test: Bool) throws {
        let params = NWParameters.tcp
        params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
        listener = try NWListener(using: params)
        let dir = Bundle.main.resourceURL!.appendingPathComponent("web")
        let types = ["html":"text/html", "css":"text/css", "js":"text/javascript"]
        var files = [String: Data]()
        let patch = test ? nil : Updates.load()
        let urls = try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)
        let paths = patch?.keys.map { dir.appendingPathComponent($0) } ?? urls
        for url in paths {
            guard let mime = types[url.pathExtension] else { continue }
            let file = try patch?[url.lastPathComponent] ?? Data(contentsOf: url)
            var response = Data("HTTP/1.1 200 OK\r\nContent-Type: \(mime); charset=utf-8\r\nContent-Length: \(file.count)\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\n\r\n".utf8)
            response.append(file)
            files["/" + url.lastPathComponent] = response
        }
        files["/"] = files["/index.html"]
        let resources = files
        listener.newConnectionHandler = { [weak self] connection in
            guard let self = self else { connection.cancel(); return }
            connection.start(queue: self.queue)
            self.queue.asyncAfter(deadline: .now() + 8) { [weak connection] in connection?.cancel() }
            self.read(connection, Data(), resources)
        }
    }

    private func read(_ c: NWConnection, _ buffer: Data, _ resources: [String: Data]) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 16384) { data, _, ended, error in
            guard error == nil, let data = data else { c.cancel(); return }
            let bytes = buffer + data
            guard bytes.count <= 16384 else { c.cancel(); return }
            let header = String(decoding: bytes, as: UTF8.self)
            guard header.contains("\r\n\r\n") else {
                if ended { c.cancel() } else { self.read(c, bytes, resources) }
                return
            }
            let lines = header.components(separatedBy: "\r\n\r\n")[0].components(separatedBy: "\r\n")
            let request = lines[0].components(separatedBy: " ")
            guard request.count == 3, request[0] == "GET",
                  lines.contains(where: { $0.lowercased() == "host: 127.0.0.1:\(self.port)" }) else {
                c.cancel(); return
            }
            let path = request[1].components(separatedBy: "?")[0]
            let response = resources[path] ?? Data("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n".utf8)
            c.send(content: response, completion: .contentProcessed { _ in c.cancel() })
        }
    }
}

final class Player: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler, NSWindowDelegate {
    private let meter = OutputMeter()
    private var displayActivity: NSObjectProtocol?
    private var displayRequested = false
    private func updateDisplay(_ requested: Bool) {
        displayRequested = requested
        if requested && !window.isMiniaturized {
            if displayActivity == nil {
                displayActivity = ProcessInfo.processInfo.beginActivity(
                    options: [.idleDisplaySleepDisabled], reason: "Showing Patina music visuals")
            }
        } else if let activity = displayActivity {
            ProcessInfo.processInfo.endActivity(activity)
            displayActivity = nil
        }
    }
    func windowDidMiniaturize(_ notification: Notification) { updateDisplay(displayRequested) }
    func windowDidDeminiaturize(_ notification: Notification) { updateDisplay(displayRequested) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { updateDisplay(false) }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { updateDisplay(false) }
    private var window: NSWindow!
    private var web: WKWebView!
    private var site: LocalSite!
    private let test = CommandLine.arguments.contains("--smoke-test")
    func applicationDidFinishLaunching(_ notification: Notification) {
        let bar = NSMenu()
        let app = NSMenu(title: "Patina")
        app.addItem(withTitle: "Quit Patina", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        bar.addItem(withTitle: "Patina", action: nil, keyEquivalent: "").submenu = app
        let edit = NSMenu(title: "Edit")
        for (name, key) in [("Cut","x"),("Copy","c"),("Paste","v"),("Select All","a")] {
            edit.addItem(withTitle: name, action: NSSelectorFromString(key == "a" ? "selectAll:" : name.lowercased() + ":"), keyEquivalent: key)
        }
        bar.addItem(withTitle: "Edit", action: nil, keyEquivalent: "").submenu = edit
        let windows = NSMenu(title: "Window")
        windows.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        bar.addItem(withTitle: "Window", action: nil, keyEquivalent: "").submenu = windows
        NSApp.mainMenu = bar
        let cfg = WKWebViewConfiguration()
        if test {
            let watch = """
                window.__errors = []
                window.addEventListener('error', e => __errors.push([e.message, e.filename, e.lineno, e.target?.src]), true)
                window.addEventListener('unhandledrejection', e => __errors.push(String(e.reason)))
                """
            cfg.userContentController.addUserScript(WKUserScript(source: watch, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        cfg.userContentController.addUserScript(WKUserScript(source: "window.patinaDisplayControl = true",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController.add(self, name: "patina")
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.preferences.isElementFullscreenEnabled = true
        web = WKWebView(frame: .zero, configuration: cfg)
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSMakeRect(0,0,1160,740), styleMask: [.titled,.closable,.resizable,.miniaturizable], backing: .buffered, defer: false)
        window.title = "Patina"
        window.delegate = self
        window.contentMinSize = NSMakeSize(600,465)
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        do {
            site = try LocalSite(test: test)
            site.listener.stateUpdateHandler = { state in
                DispatchQueue.main.async {
                    switch state {
                    case .ready: self.web.load(URLRequest(url: self.site.root))
                    case .failed(_), .waiting(_): self.fail()
                    default: break
                    }
                }
            }
            site.listener.start(queue: site.queue)
        } catch { fail() }
        if test { DispatchQueue.main.asyncAfter(deadline: .now() + 35) { exit(2) } }
    }
    private func fail() {
        if test { exit(3) }
        let alert = NSAlert()
        alert.messageText = "Patina could not start."
        alert.informativeText = "Check that local port 48716 is available and reopen Patina."
        alert.runModal()
        NSApp.terminate(nil)
    }
    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let local = action.request.url?.absoluteString.hasPrefix(site.root.absoluteString) == true
        let embed = action.targetFrame?.isMainFrame == false && ["https","about"].contains(action.request.url?.scheme ?? "")
        decisionHandler(local || embed ? .allow : .cancel)
    }
    func webView(_ view: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard frame.isMainFrame else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowedContentTypes = [.audio, .image]
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    func webView(_ view: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(frame.isMainFrame && origin.host == "127.0.0.1" && type == .microphone ? .prompt : .deny)
    }
    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        guard test else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
        let probe = """
        (() => {
          const canvas = document.getElementById('art');
          if (!window.patinaDisplayControl || !canvas.width || !canvas.height || window.__errors.length ||
              document.querySelectorAll('#patterns button').length !== 15 ||
              !document.getElementById('syncAudio') || !document.getElementById('play').onclick ||
              document.getElementById('upload') || !document.getElementById('search')) return false;
          const gl = canvas.getContext('webgl2');
          if (gl) return gl.getError() === gl.NO_ERROR && !gl.isContextLost() ? 'WebGL2' : false;
          return canvas.getContext('2d') ? 'Canvas 2D' : false;
        })()
        """
        view.evaluateJavaScript(probe) { result, error in
            if let renderer = result as? String { print("Patina WKWebView loaded 15 patterns and the search form with",renderer); exit(0) }
            view.evaluateJavaScript("JSON.stringify([document.title, document.readyState, document.querySelectorAll('#patterns button').length, window.__errors, performance.getEntriesByType('resource').map(e=>[e.name,e.transferSize])])") { stats,_ in
                print("::error::WebKit startup", stats ?? "failed")
                exit(4)
            }
        }
        }
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.absoluteString.hasPrefix(site.root.absoluteString) == true,
              let command = message.body as? String else { return }
        if command == "display:on" || command == "display:off" {
            updateDisplay(command == "display:on")
            return
        }
        guard !test, ["computer","play","stop"].contains(command) else { return }
        meter.route(command, web)
    }
    func applicationWillTerminate(_ notification: Notification) {
        updateDisplay(false)
        meter.route("stop", web)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}
let app = NSApplication.shared
let player = Player()
app.setActivationPolicy(.regular)
app.delegate = player
app.run()
