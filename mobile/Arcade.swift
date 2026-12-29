import Foundation

// Private session cookie jar is shared by the REST client and the socket only.
final class ArcadeModule: NSObject, StingNativeModule, URLSessionTaskDelegate {
    let name = "Arcade"
    let version = "1.0.0"
    private let origin = "__NGG_ORIGIN__"
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 15
        config.urlCache = nil
        return URLSession(configuration: config, delegate: self, delegateQueue: .main)
    }()
    private var socket: URLSessionWebSocketTask?
    private var sink: StingNativeModuleEventEmitter?

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
    func setEventEnabled(event: String, enabled: Bool, emit: @escaping StingNativeModuleEventEmitter) throws {
        sink = enabled ? emit : nil
    }
    func callSync(method: String, arguments: [Any]) throws -> Any? {
        throw StingNativeModuleError(code: "E_ASYNC", message: "Use the asynchronous arcade client")
    }
    func applicationLifecycleDidChange(_ event: StingApplicationLifecycleEvent) {
        if event == .runtimeDisposing {
            socket?.cancel()
            session.invalidateAndCancel()
            sink = nil
        }
    }
    private func read(_ task: URLSessionWebSocketTask, _ path: String) {
        task.receive { [weak self] result in
            guard let self, self.socket === task else { return }
            switch result {
            case .success(.string(let message)):
                self.sink?(self.frame(path, message))
                self.read(task, path)
            default:
                self.sink?(self.frame(path, ""))
            }
        }
    }
    private func frame(_ path: String, _ body: String) -> String {
        let value = try? JSONSerialization.data(withJSONObject: ["path": path, "body": body])
        return value.flatMap { String(data: $0, encoding: .utf8) } ?? ""
    }
    func callAsync(method: String, arguments: [Any], completion: @escaping StingNativeModuleCompletion) {
        if method == "close" {
            socket?.cancel()
            socket = nil
            completion(.success(nil)); return
        }
        guard let path = arguments.first as? String,
            path.range(of: "^/api/arcade/(guest|auth/(request|verify|logout)|rooms(/[0-9a-f]{32}(/(entry|join|move|rematch|socket))?)?)$", options: .regularExpression) != nil,
            let url = URL(string: origin + path) else {
            completion(.failure(StingNativeModuleError(code:"E_PATH", message:"Invalid game path"))); return
        }
        var request = URLRequest(url: url)
        request.setValue(origin, forHTTPHeaderField: "Origin")
        if method == "watch" {
            socket?.cancel()
            let cookies = session.configuration.httpCookieStorage?.cookies(for: url) ?? []
            request.setValue(HTTPCookie.requestHeaderFields(with: cookies)["Cookie"], forHTTPHeaderField:"Cookie")
            request.url = URL(string: origin.replacingOccurrences(of:"https://", with:"wss://") + path)
            let ws = session.webSocketTask(with:request)
            socket = ws
            ws.resume()
            read(ws,path)
            completion(.success(nil)); return
        }
        if arguments.count > 1, let body = arguments[1] as? String, !body.isEmpty {
            request.httpMethod = "POST"
            request.httpBody = Data(body.utf8)
            request.setValue("application/json", forHTTPHeaderField:"Content-Type")
        }
        session.dataTask(with: request) { data, _, failure in
            if let data, let body = String(data:data, encoding:.utf8) { completion(.success(body)) }
            else { completion(.failure(failure ?? StingNativeModuleError(code:"E_NET",message:"Disconnected"))) }
        }.resume()
    }
}
