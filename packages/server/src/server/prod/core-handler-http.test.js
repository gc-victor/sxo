/**
 * @fileoverview Real-HTTP regression tests for URL decoding in the prod core handler.
 *
 * Spins up a Node HTTP server around createProdHandler using the shared
 * web-standard adapters and issues real socket-level requests against the
 * single-decode routing contract.
 *
 * @module server/prod/core-handler-http.test
 */

import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { fromWebResponse, toWebRequest } from "../shared/http-adapters.js";
import { createProdHandler } from "./core-handler.js";

describe("prod core handler over real HTTP (single URL decode)", () => {
    const routes = [
        { path: "", filename: "index.html", jsx: "src/pages/index.jsx", assets: { css: [], js: [] } },
        {
            path: "blog/[slug]",
            filename: "blog/[slug]/index.html",
            jsx: "src/pages/blog/[slug]/index.jsx",
            assets: { css: [], js: [] },
        },
    ];
    const modules = {
        "src/pages/index.jsx": {
            default: async () => "<html><body>Home</body></html>",
        },
        "src/pages/blog/[slug]/index.jsx": {
            default: async (params) => `<html><body>Post: ${params.slug}</body></html>`,
        },
    };

    const handler = createProdHandler({
        getRoutes: () => routes,
        modules,
        publicPath: "/",
        getMiddleware: () => [],
    });

    let server;
    let baseUrl;

    before(async () => {
        server = http.createServer(async (req, res) => {
            const webRequest = toWebRequest(req, 3000);
            const result = await handler.handleRequest(webRequest);
            const response = result.type === "response" ? result.response : null;
            await fromWebResponse(response, req, res);
        });
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    it("rejects a doubly-encoded dot segment over the wire with 400", async () => {
        const response = await fetch(`${baseUrl}/blog/%252e%252e`);

        assert.equal(response.status, 400);
        await response.arrayBuffer();
    });

    it("decodes a normally encoded slug exactly once over the wire", async () => {
        const response = await fetch(`${baseUrl}/blog/hello%2Dworld`);

        assert.equal(response.status, 200);
        const body = await response.text();
        assert.ok(body.includes("Post: hello-world"), "decoded slug should reach the page");
    });
});
