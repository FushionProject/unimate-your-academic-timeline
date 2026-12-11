import Foundation

/// Synthetic child processes only. This executable never requests screen access.
@main
struct CaptureRunnerTests {
    @MainActor
    static func main() async throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: root) }
        let shell = URL(fileURLWithPath: "/bin/sh")
        let runner = CaptureRunner()
        func clean() throws {
            let remaining = try FileManager.default.contentsOfDirectory(atPath: root.path)
            precondition(remaining.isEmpty)
        }
        let data = try await runner.run(executable: shell, temporaryRoot: root) {
            ["-c", "printf fixture > \"$1\"", "fixture", $0.path]
        }
        precondition(data == Data("fixture".utf8))
        try clean()

        let canceled = try await runner.run(executable: shell, temporaryRoot: root) { _ in ["-c", "exit 0"] }
        precondition(canceled == nil)
        try clean()

        do {
            _ = try await runner.run(executable: shell, temporaryRoot: root) {
                ["-c", "printf partial > \"$1\"; exit 2", "fixture", $0.path]
            }
            preconditionFailure("A failed command must not deliver a partial image")
        } catch CaptureRunner.Failure.commandFailed { }
        try clean()

        do {
            _ = try await runner.run(executable: shell, timeout: 0.05, temporaryRoot: root) { _ in
                ["-c", "exec /bin/sleep 10"]
            }
            preconditionFailure("A stalled capture must time out")
        } catch CaptureRunner.Failure.timedOut { }
        try clean()

        do {
            _ = try await runner.run(executable: shell, timeout: 0.05, temporaryRoot: root) { _ in
                ["-c", "trap '' TERM; exec /bin/sleep 10"]
            }
            preconditionFailure("A child ignoring termination must still be stopped")
        } catch CaptureRunner.Failure.timedOut { }
        try clean()

        let pending = Task { @MainActor in
            try await runner.run(executable: shell, temporaryRoot: root) { _ in ["-c", "exec /bin/sleep 10"] }
        }
        try await Task.sleep(nanoseconds: 50_000_000)
        do {
            _ = try await runner.run(executable: shell, temporaryRoot: root) { _ in ["-c", "exit 0"] }
            preconditionFailure("Concurrent captures must be rejected")
        } catch CaptureRunner.Failure.busy { }
        runner.cancel()
        let result = try await pending.value
        precondition(result == nil)
        try clean()

        do {
            _ = try await runner.run(executable: root.appendingPathComponent("missing"), temporaryRoot: root)
            preconditionFailure("A missing executable must fail")
        } catch { }
        try clean()
        print("PASS: success, cancellation, failure, timeout, concurrency, launch failure, and temporary-file cleanup")
    }
}
