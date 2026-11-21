import process from "node:process";

/** @type {number} Count of children currently receiving forwarded signals. */
let activeChildren = 0;

/**
 * Forward SIGINT and SIGTERM from parent to child with forced kill timeout.
 *
 * Creates handlers that terminate child when signals are received,
 * and cleans up listeners on child exit. Cleanup errors are logged to
 * stderr but do not cause failures (graceful degradation).
 *
 * @param {import('node:child_process').ChildProcess} child - Child process
 * @param {(signal: NodeJS.Signals | number, timeout: number) => void} terminateProcess - Termination function
 * @param {number} forceKillAfterMs - Force SIGKILL timeout in ms
 * @returns {Array<() => void>} Array of cleanup functions
 */
export function forwardSignals(child, terminateProcess, forceKillAfterMs) {
    const cleanups = [];

    /**
     * Create signal handler that terminates child.
     * @param {NodeJS.Signals} sig - Signal name
     * @returns {() => void} Handler function
     */
    const makeHandler = (sig) => {
        return () => {
            terminateProcess(sig, forceKillAfterMs);
        };
    };

    const onSigint = makeHandler("SIGINT");
    const onSigterm = makeHandler("SIGTERM");

    activeChildren++;

    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);

    cleanups.push(() => process.off("SIGINT", onSigint));
    cleanups.push(() => process.off("SIGTERM", onSigterm));

    let released = false;
    const releaseChild = () => {
        if (released) return;
        released = true;
        try {
            process.off("SIGINT", onSigint);
            process.off("SIGTERM", onSigterm);
        } catch (err) {
            process.stderr.write(`Signal cleanup error: ${/** @type {Error} */ (err).message}\n`);
        }
        activeChildren--;
    };

    // Clean these on child exit
    child.once("exit", releaseChild);
    cleanups.push(() => {
        child.off("exit", releaseChild);
        releaseChild();
    });

    return cleanups;
}

/**
 * Attempt graceful termination, then force kill after timeout.
 *
 * Works cross-platform; on Windows, signals are emulated by Node.
 * Logs kill errors to stderr but continues gracefully (cleanup is not critical).
 *
 * @param {import('node:child_process').ChildProcess} child - Child process
 * @param {NodeJS.Signals|number} signal - Signal to send (default: SIGTERM)
 * @param {number} forceAfterMs - Force kill timeout in ms (default: 5000)
 */
export function terminate(child, signal = "SIGTERM", forceAfterMs = 5000) {
    if (!child || child.killed) return;

    try {
        child.kill(signal);
    } catch (err) {
        process.stderr.write(`Failed to kill child process with ${signal}: ${/** @type {Error} */ (err).message}\n`);
    }

    // If process doesn't exit in time, force kill
    const timer = setTimeout(
        () => {
            if (!child.killed) {
                try {
                    child.kill("SIGKILL");
                } catch (err) {
                    process.stderr.write(`Failed to force kill child process with SIGKILL: ${/** @type {Error} */ (err).message}\n`);
                }
            }
        },
        Math.max(0, forceAfterMs),
    );

    // Clear timer when child exits
    child.once("exit", () => clearTimeout(timer));
}

/**
 * Graceful shutdown handler for CLI processes.
 *
 * Registers SIGINT/SIGTERM handlers that:
 * - Clear the current line (^C artifact) from terminal
 *
 * When no child process is active, terminates the CLI with the conventional
 * exit code (130 for SIGINT, 143 for SIGTERM) so child-less commands respond
 * to Ctrl+C. When a child owns the terminal (forwardSignals installed), the
 * existing forwarding/child-exit flow decides the outcome.
 *
 * @param {{ exit?: (code: number) => void }} [options] - Injectable exit function (defaults to process.exit)
 * @returns {() => void} Cleanup function removing the registered handlers
 */
export function shutdownHandler({ exit = (code) => process.exit(code) } = {}) {
    const shutdown = (/** @type {NodeJS.Signals} */ sig) => {
        // Clear the ^C and move cursor to beginning of line
        process.stdout.write("\r\u001b[2K");
        if (activeChildren > 0) return;
        exit(sig === "SIGINT" ? 130 : 143);
    };

    const onSigint = () => shutdown("SIGINT");
    const onSigterm = () => shutdown("SIGTERM");
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);

    return () => {
        process.off("SIGINT", onSigint);
        process.off("SIGTERM", onSigterm);
    };
}
