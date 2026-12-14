// deezer-ctl <playpause|next|previous>
//
// Triggers Play/Pause, Next or Previous in Deezer without anything showing on screen.
//
// Deezer ignores Accessibility presses on those three Play menu items: their
// handler only runs when the event didn't come from a shortcut, and Electron flags
// every click that isn't a mouse click as a shortcut. So this helper:
//   1. sends SIGUSR1 to Deezer's main process, which starts the Node debugger on
//      127.0.0.1:9229 (Deezer allows this: the NodeCliInspect fuse);
//   2. evaluates, in a single call, a snippet that finds the item by its shortcut
//      (Space, Shift+Right, Shift+Left) and triggers it as a mouse click;
//   3. in the same snippet, schedules the debugger shutdown for 400 ms later.
//
// Two safeguards, both learned from Deezer quitting:
//   - Any uncaught exception in the main process makes Deezer exit (its
//     Sentry/Raven handler calls process.exit(1)), so the whole evaluated snippet
//     is wrapped in try/catch.
//   - Shutting the debugger down while a connection is still open can crash
//     Deezer (SIGSEGV on the debugger thread during inspector.close()). That's
//     why the shutdown waits until this helper has disconnected, runs are
//     serialized (lock file), the port is checked through Deezer's socket table
//     instead of by connecting, and the next run waits for the port to close
//     before sending a new signal.
//
// Exit codes: 0 ok, 2 usage, 10 Deezer not running, 13 item not found,
// 14 item disabled, 15 trigger failed, 16 port taken by another process,
// 17 the debugger didn't start, 18 another run holds the lock.
// With DEEZER_CTL_DEBUG=1, it describes what it's doing on stderr.

import AppKit
import Darwin
import Foundation

let port: UInt16 = 9229
let bundleID = "com.deezer.deezer-desktop"
let closeDelayMs = 400
let debug = ProcessInfo.processInfo.environment["DEEZER_CTL_DEBUG"] != nil

func log(_ message: String) {
    if debug { FileHandle.standardError.write("deezer-ctl: \(message)\n".data(using: .utf8)!) }
}

func fail(_ code: Int32, _ message: String) -> Never {
    log(message)
    print("{\"ok\":false,\"error\":\"\(message)\"}")
    exit(code)
}

#if TESTING
// Test build only: "ping" starts and stops the debugger without touching the menu,
// and TARGET_PID points at another process (e.g. Deezer's binary running as Node).
let actions = ["ping": "", "playpause": "^space$", "next": "^shift\\+right$", "previous": "^shift\\+left$"]
#else
let actions = ["playpause": "^space$", "next": "^shift\\+right$", "previous": "^shift\\+left$"]
#endif

guard CommandLine.arguments.count == 2, let pattern = actions[CommandLine.arguments[1]] else {
    FileHandle.standardError.write("usage: deezer-ctl <playpause|next|previous>\n".data(using: .utf8)!)
    exit(2)
}
let action = CommandLine.arguments[1]

func deezerPid() -> pid_t? {
    #if TESTING
    if let raw = ProcessInfo.processInfo.environment["TARGET_PID"] { return pid_t(raw) }
    #endif
    return NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).first?.processIdentifier
}

guard let pid = deezerPid() else { fail(10, "deezer-not-running") }

// MARK: One run at a time

let lockPath = (NSTemporaryDirectory() as NSString).appendingPathComponent("deezer-ctl.lock")
let lockFD = open(lockPath, O_CREAT | O_RDWR, 0o600)
if lockFD >= 0 {
    var locked = false
    for _ in 0..<120 {  // up to 6 s
        if flock(lockFD, LOCK_EX | LOCK_NB) == 0 { locked = true; break }
        usleep(50_000)
    }
    if !locked { fail(18, "busy") }
    // The lock is released automatically when the process exits.
}

// MARK: Debugger port, seen through Deezer's socket table (without connecting)

func deezerIsListening() -> Bool {
    let size = proc_pidinfo(pid, PROC_PIDLISTFDS, 0, nil, 0)
    guard size > 0 else { return false }
    let count = Int(size) / MemoryLayout<proc_fdinfo>.stride
    var fds = [proc_fdinfo](repeating: proc_fdinfo(), count: count + 16)
    let used = fds.withUnsafeMutableBytes { proc_pidinfo(pid, PROC_PIDLISTFDS, 0, $0.baseAddress, Int32($0.count)) }
    guard used > 0 else { return false }
    for fd in fds.prefix(Int(used) / MemoryLayout<proc_fdinfo>.stride) where fd.proc_fdtype == UInt32(PROX_FDTYPE_SOCKET) {
        var info = socket_fdinfo()
        let got = proc_pidfdinfo(pid, fd.proc_fd, PROC_PIDFDSOCKETINFO, &info, Int32(MemoryLayout<socket_fdinfo>.size))
        guard got == Int32(MemoryLayout<socket_fdinfo>.size), info.psi.soi_kind == Int32(SOCKINFO_TCP) else { continue }
        let tcp = info.psi.soi_proto.pri_tcp
        if UInt16(bigEndian: UInt16(truncatingIfNeeded: tcp.tcpsi_ini.insi_lport)) == port, tcp.tcpsi_state == TSI_S_LISTEN {
            return true
        }
    }
    return false
}

func waitUntil(_ timeoutMs: Int, _ condition: () -> Bool) -> Bool {
    let deadline = Date().addingTimeInterval(Double(timeoutMs) / 1000)
    while Date() < deadline {
        if condition() { return true }
        usleep(20_000)
    }
    return condition()
}

// MARK: HTTP and WebSocket

let session: URLSession = {
    let config = URLSessionConfiguration.ephemeral
    config.timeoutIntervalForRequest = 2
    config.connectionProxyDictionary = [:]
    config.httpShouldUsePipelining = false
    return URLSession(configuration: config)
}()

func debuggerURL() -> URL? {
    var request = URLRequest(url: URL(string: "http://127.0.0.1:\(port)/json/list")!)
    request.setValue("close", forHTTPHeaderField: "Connection")
    let done = DispatchSemaphore(value: 0)
    var result: URL?
    session.dataTask(with: request) { data, _, _ in
        defer { done.signal() }
        guard let data,
              let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]],
              let raw = list.first?["webSocketDebuggerUrl"] as? String else { return }
        result = URL(string: raw)
    }.resume()
    _ = done.wait(timeout: .now() + 2.5)
    return result
}

// A previous run is still shutting the debugger down: wait for it to close.
if deezerIsListening() {
    log("debugger still open, waiting for it to close")
    _ = waitUntil(1_500) { !deezerIsListening() }
}

if deezerIsListening() {
    // Left open (e.g. a run died halfway). Reuse it: the snippet checks the
    // pid and schedules the shutdown.
    log("reusing the debugger that is already open")
} else {
    log("SIGUSR1 -> \(pid)")
    guard kill(pid, SIGUSR1) == 0 else { fail(17, "signal-failed") }
    guard waitUntil(3_000, deezerIsListening) else { fail(17, "debugger-did-not-open") }
}

guard let wsURL = debuggerURL() else { fail(16, "no-debugger-on-port") }
log("connecting to \(wsURL)")

let patternJSON = String(data: try! JSONSerialization.data(withJSONObject: pattern, options: .fragmentsAllowed), encoding: .utf8)!
let expression = """
(() => {
  if (process.pid !== \(pid)) return JSON.stringify({ ok: false, error: "wrong-process" });
  let inspector;
  try {
    inspector = require("inspector");
    if (\(action == "ping" ? "true" : "false")) return JSON.stringify({ ok: true, clicked: "ping" });
    const re = new RegExp(\(patternJSON), "i");
    const items = [];
    const walk = (menu) => menu.items.forEach((i) => { items.push(i); if (i.submenu) walk(i.submenu); });
    const appMenu = require("electron").Menu.getApplicationMenu();
    if (!appMenu) return JSON.stringify({ ok: false, error: "no-menu" });
    walk(appMenu);
    const item = items.find((i) => re.test(String(i.accelerator || "")));
    if (!item) return JSON.stringify({ ok: false, error: "item-not-found" });
    if (!item.enabled) return JSON.stringify({ ok: false, error: "disabled" });
    item.click({ triggeredByAccelerator: false });
    return JSON.stringify({ ok: true, clicked: item.label });
  } catch (e) {
    return JSON.stringify({ ok: false, error: String((e && e.message) || e) });
  } finally {
    setTimeout(() => { try { if (inspector) inspector.close(); } catch (e) {} }, \(closeDelayMs));
  }
})()
"""

let request: [String: Any] = [
    "id": 1,
    "method": "Runtime.evaluate",
    "params": ["expression": expression, "includeCommandLineAPI": true, "returnByValue": true],
]
let socket = session.webSocketTask(with: wsURL)
socket.resume()

let replied = DispatchSemaphore(value: 0)
var reply: [String: Any]?
var socketError: Error?

func receiveReply() {
    socket.receive { result in
        switch result {
        case .failure(let error):
            socketError = error
            replied.signal()
        case .success(let message):
            var text: String?
            if case .string(let s) = message { text = s }
            if case .data(let d) = message { text = String(data: d, encoding: .utf8) }
            if let text,
               let obj = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any],
               obj["id"] as? Int == 1 {
                reply = obj
                replied.signal()
            } else {
                receiveReply()
            }
        }
    }
}

let body = String(data: try! JSONSerialization.data(withJSONObject: request), encoding: .utf8)!
socket.send(.string(body)) { error in
    if let error { socketError = error; replied.signal() }
}
receiveReply()

let waited = replied.wait(timeout: .now() + 3)
// Disconnect now: the debugger shuts down later, with no connection open.
socket.cancel(with: .normalClosure, reason: nil)
session.invalidateAndCancel()
usleep(30_000)

if waited == .timedOut { fail(15, "no-reply") }
if let socketError { fail(15, "socket: \(socketError.localizedDescription)") }

guard let result = (reply?["result"] as? [String: Any])?["result"] as? [String: Any],
      let value = result["value"] as? String,
      let outcome = (try? JSONSerialization.jsonObject(with: Data(value.utf8))) as? [String: Any] else {
    fail(15, "unexpected-reply")
}

print(value)
if outcome["ok"] as? Bool == true { exit(0) }
switch outcome["error"] as? String {
case "wrong-process": exit(16)
case "item-not-found", "no-menu": exit(13)
case "disabled": exit(14)
default: exit(15)
}
