import * as fs from "node:fs";
import path from "node:path";

const { realpath } = fs.promises;

async function validateProjectDirectory(directory, field, cwd) {
    const resolvedDirectory = path.resolve(cwd, directory);
    let realDirectory;
    try {
        realDirectory = await realpath(resolvedDirectory);
    } catch (_err) {
        // Path doesn't exist yet, fall back to resolved path
        realDirectory = resolvedDirectory;
    }

    const projectRoot = path.resolve(cwd) + path.sep;
    const directoryWithSep = realDirectory.endsWith(path.sep) ? realDirectory : realDirectory + path.sep;
    if (!directoryWithSep.startsWith(projectRoot)) {
        throw new Error(
            `Invalid ${field}: "${directory}" attempts to escape project directory. Path must be within "${cwd}". Resolved to ${realDirectory}`,
        );
    }
}

async function resolveRealPath(target) {
    let current = target;
    const missing = [];
    for (;;) {
        try {
            return path.join(await realpath(current), ...missing);
        } catch (_err) {
            missing.unshift(path.basename(current));
            const parent = path.dirname(current);
            if (parent === current) return path.join(current, ...missing);
            current = parent;
        }
    }
}

async function validateOutDir(outDir, cwd) {
    if (typeof outDir !== "string" || !path.isAbsolute(outDir)) throw new Error(`Invalid outDir: ${outDir}. Expected an absolute path.`);

    const resolvedOutDir = path.resolve(outDir);
    const normalizedProjectRoot = path.resolve(cwd);
    if (!resolvedOutDir.startsWith(normalizedProjectRoot)) {
        throw new Error(`Invalid outDir: "${outDir}" attempts to escape project directory. Path must be within "${cwd}".`);
    }

    // Realpath the deepest existing ancestor so symlinks cannot smuggle the
    // output directory in or out of the project.
    const realOutDir = await resolveRealPath(resolvedOutDir);
    const realProjectRoot = await resolveRealPath(normalizedProjectRoot);

    const relative = path.relative(realProjectRoot, realOutDir);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
        throw new Error(`Invalid outDir: "${outDir}" attempts to escape project directory. Path must be within "${cwd}".`);
    }

    // path.resolve and realpath never yield a trailing separator, so these
    // comparisons need no normalization.
    const candidates = new Set([resolvedOutDir, realOutDir]);
    for (const root of [normalizedProjectRoot, realProjectRoot]) {
        for (const dangerous of [root, path.join(root, "src"), path.join(root, "node_modules")]) {
            if (candidates.has(dangerous)) {
                throw new Error(
                    `Invalid outDir: "${outDir}" targets a protected directory. Use a dedicated output directory like "dist" or "build".`,
                );
            }
        }
    }
}

function validateSecurityHeaders(securityHeaders) {
    if (
        securityHeaders !== undefined &&
        securityHeaders !== null &&
        (typeof securityHeaders !== "object" || Array.isArray(securityHeaders))
    ) {
        throw new Error(`Invalid securityHeaders: ${JSON.stringify(securityHeaders)}. Expected an object or null.`);
    }

    if (securityHeaders && typeof securityHeaders === "object") {
        const invalidValues = Object.entries(securityHeaders).filter(([, value]) => typeof value !== "string");
        if (invalidValues.length > 0) {
            const examples = invalidValues.map(([key, value]) => `${key}: ${typeof value}`).join(", ");
            throw new Error(`Invalid securityHeaders values: ${examples}. All values must be strings.`);
        }
    }
}

/**
 * Validate resolved configuration values.
 *
 * Throws errors for invalid configuration values.
 *
 * @param {any} merged - Resolved configuration object
 * @param {string} cwd - Current working directory
 * @throws {Error} If configuration is invalid
 */
export async function validateConfig(merged, cwd) {
    if (!Number.isInteger(merged.port) || merged.port < 1 || merged.port > 65535)
        throw new Error(`Invalid port: ${merged.port}. Expected an integer between 1 and 65535.`);

    if (typeof merged.pagesDir !== "string" || merged.pagesDir.length === 0)
        throw new Error(`Invalid pagesDir: ${merged.pagesDir}. Expected a non-empty string path.`);
    await validateProjectDirectory(merged.pagesDir, "pagesDir", cwd);

    await validateOutDir(merged.outDir, cwd);

    if (
        typeof merged.clientDir !== "string" ||
        merged.clientDir.length === 0 ||
        merged.clientDir.includes("/") ||
        merged.clientDir.includes("\\")
    )
        throw new Error(`Invalid clientDir: ${merged.clientDir}. Expected a non-empty single-segment folder name (e.g., "client").`);

    if (typeof merged.componentsDir !== "string" || merged.componentsDir.length === 0)
        throw new Error(`Invalid componentsDir: ${merged.componentsDir}. Expected a non-empty string path.`);
    await validateProjectDirectory(merged.componentsDir, "componentsDir", cwd);

    validateSecurityHeaders(merged.securityHeaders);
}
