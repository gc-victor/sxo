/**
 * Subprocess integration tests for real signal semantics: spawned Node
 * processes receive real SIGINT/SIGTERM and assert exit codes.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const signalHandlerUrl = pathToFileURL(path.join(moduleDir, "signal-handler.js")).href;

/** Wait for a process to exit, failing the test if it does not exit in time. */
function waitForExit(child, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`process did not exit within ${ms}ms`)), ms);
        child.once("exit", (code, signal) => {
            clearTimeout(timer);
            resolve({ code, signal });
        });
    });
}

/** Wait until the spawned process confirms its signal handlers are installed. */
function waitForReady(child, ms = 5000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`process did not signal readiness within ${ms}ms`)), ms);
        const cleanup = () => {
            clearTimeout(timer);
            child.stdout.off("data", onData);
            child.off("exit", onExit);
        };
        const onData = (chunk) => {
            if (String(chunk).includes("ready")) {
                cleanup();
                resolve();
            }
        };
        const onExit = () => {
            cleanup();
            reject(new Error("process exited before signaling readiness"));
        };
        child.stdout.on("data", onData);
        child.once("exit", onExit);
    });
}

/** Run a script with --input-type=module and top-level await support. */
function runModule(script) {
    return spawn(process.execPath, ["--input-type=module", "-e", script], { stdio: ["ignore", "pipe", "pipe"] });
}

const CHILDLESS_SCRIPT = `
const { shutdownHandler } = await import(${JSON.stringify(signalHandlerUrl)});
shutdownHandler();
console.log("ready");
setInterval(() => {}, 1000);
`;

const PARENT_SCRIPT = `
const { spawn } = await import("node:child_process");
const { forwardSignals, shutdownHandler, terminate } = await import(${JSON.stringify(signalHandlerUrl)});
shutdownHandler();
// The grandchild prints "ready" once its own SIGINT handler is installed;
// its stdout is inherited, so the test can wait for the whole chain.
const child = spawn(
    process.execPath,
    ["-e", "process.on('SIGINT', () => process.exit(57)); console.log('ready'); setInterval(() => {}, 1000);"],
    { stdio: "inherit" },
);
forwardSignals(child, (sig, timeout) => terminate(child, sig, timeout), 5000);
child.once("exit", (code) => process.exit(code ?? 0));
`;

describe("signal subprocess integration", () => {
    it("a child-less command terminates with exit code 130 on real SIGINT", { timeout: 15000 }, async (t) => {
        if (process.platform === "win32") return t.skip("signal semantics differ on Windows");

        const child = runModule(CHILDLESS_SCRIPT);
        await waitForReady(child);
        child.kill("SIGINT");

        const { code, signal } = await waitForExit(child, 5000);
        assert.equal(signal, null, "process should exit cleanly, not die by signal");
        assert.equal(code, 130, "process should exit with the SIGINT convention code");
    });

    it("a child-less command terminates with exit code 143 on real SIGTERM", { timeout: 15000 }, async (t) => {
        if (process.platform === "win32") return t.skip("signal semantics differ on Windows");

        const child = runModule(CHILDLESS_SCRIPT);
        await waitForReady(child);
        child.kill("SIGTERM");

        const { code, signal } = await waitForExit(child, 5000);
        assert.equal(signal, null, "process should exit cleanly, not die by signal");
        assert.equal(code, 143, "process should exit with the SIGTERM convention code");
    });

    it("a child-owning command forwards SIGINT to the child and exits through the child path", { timeout: 15000 }, async (t) => {
        if (process.platform === "win32") return t.skip("signal semantics differ on Windows");

        const parent = runModule(PARENT_SCRIPT);
        await waitForReady(parent);
        parent.kill("SIGINT");

        // The parent must defer: it only exits once the child exits (57),
        // proving the signal was forwarded instead of preempting the child.
        const { code } = await waitForExit(parent, 8000);
        assert.equal(code, 57, "parent should exit with the child's exit code after forwarding");
    });
});
