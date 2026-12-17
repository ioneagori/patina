import Foundation
import Security

struct Updates {
    struct Envelope: Decodable { let signature, payload: Data }
    struct BundleFiles: Decodable { let build: Int; let channel: String; let files: [String: Data] }
    static let url = URL(string: "https://github.com/ioneagori/patina/releases/latest/download/Patina-live-v1.json")!
    static let cache = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("Patina/live-v1.json")
    static let limit = 2_097_152
    static let base = 1029000
    static func verify(_ data: Data) -> BundleFiles? {
        let json = JSONDecoder()
        let attrs: [CFString: Any] = [kSecAttrKeyType: kSecAttrKeyTypeRSA, kSecAttrKeyClass: kSecAttrKeyClassPublic]
        guard data.count <= limit,
            let e = try? json.decode(Envelope.self, from: data),
            let keyURL = Bundle.main.url(forResource: "update-public", withExtension: "txt"),
            let keyData = try? Data(contentsOf: keyURL),
            let der = Data(base64Encoded: keyData, options: .ignoreUnknownCharacters),
            let key = SecKeyCreateWithData(der as CFData, attrs as CFDictionary, nil),
            SecKeyVerifySignature(key, .rsaSignatureMessagePKCS1v15SHA256, e.payload as CFData, e.signature as CFData, nil),
            let p = try? json.decode(BundleFiles.self, from: e.payload),
            p.channel == "patina-ui-1", p.files.count <= 100, p.files["index.html"] != nil, p.files["app.js"] != nil,
            p.files.keys.allSatisfy({ $0.range(of: #"^[a-z0-9-]+\.(html|js|css)$"#, options: .regularExpression) != nil })
        else { return nil }
        return p
    }
    static func load() -> [String:Data]? {
        let current = (try? Data(contentsOf: cache)).flatMap(verify)
        let version = max(current?.build ?? 0, base)
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.timeoutIntervalForResource = 18
        let session = URLSession(configuration: config)
        Task {
            defer { session.finishTasksAndInvalidate() }
            do {
                let (bytes, response) = try await session.bytes(from: url)
                guard response.url?.scheme == "https", response.expectedContentLength <= limit else { return }
                var data = Data()
                for try await byte in bytes {
                    if data.count >= limit { return }
                    data.append(byte)
                }
                guard let next = verify(data), next.build > version else { return }
                try FileManager.default.createDirectory(at: cache.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: cache, options: .atomic)
            } catch {}
        }
        return version > base ? current?.files : nil
    }
}
