// deezer-ctl <playpause|next|previous>
//
// Aciona Tocar/Pausar, Próxima ou Anterior no Deezer sem nada aparecer na tela.
//
// O Deezer ignora cliques de Acessibilidade nesses três itens do menu Play: o
// handler deles só roda quando o evento não veio de um atalho, e o Electron marca
// todo clique que não é de mouse como atalho. Então este utilitário:
//   1. manda SIGUSR1 para o processo principal do Deezer, que liga o depurador
//      do Node em 127.0.0.1:9229 (o Deezer permite isso: fuse NodeCliInspect);
//   2. avalia, numa única chamada, um trecho que acha o item pelo atalho
//      (Space, Shift+Right, Shift+Left) e o aciona como clique de mouse;
//   3. no mesmo trecho, agenda o desligamento do depurador para 400 ms depois.
//
// Dois cuidados, os dois aprendidos com o Deezer fechando:
//   - Qualquer erro não capturado no processo principal encerra o Deezer (o
//     Sentry/Raven dele chama process.exit(1)), então todo o trecho avaliado fica
//     dentro de try/catch.
//   - Desligar o depurador enquanto ainda há uma conexão aberta pode derrubar o
//     Deezer (SIGSEGV na thread do depurador durante o inspector.close()). Por
//     isso o desligamento espera o utilitário já ter se desconectado, as
//     execuções são uma de cada vez (trava em arquivo), a porta é verificada
//     pela tabela de sockets do Deezer em vez de por conexão, e a próxima
//     execução espera a porta fechar antes de mandar um novo sinal.
//
// Códigos de saída: 0 ok, 2 uso, 10 Deezer fechado, 13 item não achado,
// 14 item desativado, 15 falha ao acionar, 16 porta ocupada por outro processo,
// 17 o depurador não abriu, 18 outra execução travada.
// Com DEEZER_CTL_DEBUG=1, mostra o que está fazendo em stderr.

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
// Só no build de teste: "ping" abre e fecha o depurador sem tocar no menu, e
// TARGET_PID aponta para outro processo (ex.: o binário do Deezer rodando como Node).
let actions = ["ping": "", "playpause": "^space$", "next": "^shift\\+right$", "previous": "^shift\\+left$"]
#else
let actions = ["playpause": "^space$", "next": "^shift\\+right$", "previous": "^shift\\+left$"]
#endif

guard CommandLine.arguments.count == 2, let pattern = actions[CommandLine.arguments[1]] else {
    FileHandle.standardError.write("uso: deezer-ctl <playpause|next|previous>\n".data(using: .utf8)!)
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

// MARK: Uma execução por vez

let lockPath = (NSTemporaryDirectory() as NSString).appendingPathComponent("deezer-ctl.lock")
let lockFD = open(lockPath, O_CREAT | O_RDWR, 0o600)
if lockFD >= 0 {
    var locked = false
    for _ in 0..<120 {  // até 6 s
        if flock(lockFD, LOCK_EX | LOCK_NB) == 0 { locked = true; break }
        usleep(50_000)
    }
    if !locked { fail(18, "busy") }
    // A trava é liberada sozinha quando o processo termina.
}

// MARK: Porta do depurador, vista pela tabela de sockets do Deezer (sem conectar)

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

// MARK: HTTP e WebSocket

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

// Uma execução anterior ainda desligando o depurador: espera fechar.
if deezerIsListening() {
    log("depurador ainda aberto, esperando fechar")
    _ = waitUntil(1_500) { !deezerIsListening() }
}

if deezerIsListening() {
    // Sobrou aberto (ex.: uma execução morreu no meio). Reaproveita: o trecho
    // confere o pid e agenda o desligamento.
    log("reaproveitando depurador já aberto")
} else {
    log("SIGUSR1 -> \(pid)")
    guard kill(pid, SIGUSR1) == 0 else { fail(17, "signal-failed") }
    guard waitUntil(3_000, deezerIsListening) else { fail(17, "debugger-did-not-open") }
}

guard let wsURL = debuggerURL() else { fail(16, "no-debugger-on-port") }
log("conectando em \(wsURL)")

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
// Desconecta já: o depurador só desliga depois, sem nenhuma conexão aberta.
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
