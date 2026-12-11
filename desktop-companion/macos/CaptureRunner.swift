import Foundation
import Darwin

/// Owns one user-requested capture process and removes its private temporary files.
@MainActor
final class CaptureRunner {
    enum Failure: Error { case busy, timedOut, commandFailed }
    private var process: Process?
    private var deadline: Task<Void, Never>?
    private var canceled = false
    private var timedOut = false

    func cancel() {
        canceled = true
        guard let child = process else { return }
        deadline?.cancel()
        child.terminate()
        deadline = Task { @MainActor in
            do { try await Task.sleep(nanoseconds: 2_000_000_000) }
            catch { return }
            if process === child, child.isRunning { kill(child.processIdentifier, SIGKILL) }
        }
    }

    func run(
        executable: URL = URL(fileURLWithPath: "/usr/sbin/screencapture"),
        timeout: Double = 120,
        temporaryRoot: URL = FileManager.default.temporaryDirectory,
        arguments: (URL) -> [String] = { ["-i", "-s", "-x", $0.path] }
    ) async throws -> Data? {
        guard process == nil else { throw Failure.busy }
        let directory = temporaryRoot.appendingPathComponent("unimate-capture-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false,
                                               attributes: [.posixPermissions: 0o700])
        let imageURL = directory.appendingPathComponent("capture.png")
        let child = Process()
        child.executableURL = executable
        child.arguments = arguments(imageURL)
        child.standardOutput = FileHandle.nullDevice
        child.standardError = FileHandle.nullDevice
        canceled = false
        timedOut = false
        process = child

        return try await withCheckedThrowingContinuation { continuation in
            child.terminationHandler = { [self] finished in
                Task { @MainActor in
                    deadline?.cancel()
                    deadline = nil
                    process = nil
                    finished.terminationHandler = nil
                    defer { try? FileManager.default.removeItem(at: directory) }
                    if timedOut {
                        continuation.resume(throwing: Failure.timedOut)
                    } else if canceled {
                        continuation.resume(returning: nil)
                    } else if finished.terminationStatus != 0 {
                        continuation.resume(throwing: Failure.commandFailed)
                    } else if !FileManager.default.fileExists(atPath: imageURL.path) {
                        continuation.resume(returning: nil)
                    } else {
                        do { continuation.resume(returning: try Data(contentsOf: imageURL)) }
                        catch { continuation.resume(throwing: error) }
                    }
                }
            }
            do {
                try child.run()
                deadline = Task { @MainActor in
                    do { try await Task.sleep(nanoseconds: UInt64(max(0.01, timeout) * 1_000_000_000)) }
                    catch { return }
                    guard process === child, child.isRunning else { return }
                    timedOut = true
                    child.terminate()
                    do { try await Task.sleep(nanoseconds: 2_000_000_000) }
                    catch { return }
                    if process === child, child.isRunning { kill(child.processIdentifier, SIGKILL) }
                }
            } catch {
                child.terminationHandler = nil
                process = nil
                try? FileManager.default.removeItem(at: directory)
                continuation.resume(throwing: error)
            }
        }
    }
}
