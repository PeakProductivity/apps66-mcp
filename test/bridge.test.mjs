import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_PATH = path.resolve(__dirname, "../bin/apps66-mcp.mjs");

function runBridge(lines, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN_PATH], {
      env: { ...process.env, ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({
        code,
        stdout,
        stderr,
        lines: stdout.trim() ? stdout.trim().split(/\r?\n/) : [],
      });
    });
    for (const line of lines) {
      child.stdin.write(line + "\n");
    }
    child.stdin.end();
  });
}

function startServer(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}/api/mcp`,
        close: () => new Promise((r) => srv.close(r)),
      });
    });
  });
}

test("bin/apps66-mcp.mjs uses LF line endings and valid node shebang", () => {
  const raw = readFileSync(BIN_PATH);
  assert.ok(raw.subarray(0, 20).toString("utf8").startsWith("#!/usr/bin/env node\n"), "Must start with LF shebang");
  assert.equal(raw.includes(0x0d), false, "bin/apps66-mcp.mjs must not contain CR bytes");
});

test("--help and --version exit 0 without waiting on stdin", async () => {
  for (const flag of ["--help", "--version"]) {
    const res = await new Promise((resolve, reject) => {
      const c = spawn(process.execPath, [BIN_PATH, flag], { stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      c.stdout.on("data", (d) => (out += d.toString()));
      c.on("error", reject);
      c.on("close", (code) => resolve({ code, out }));
    });
    assert.equal(res.code, 0);
    assert.ok(res.out.trim().length > 0);
  }
});

test("propagates Mcp-Session-Id, collapses pretty JSON to single lines, and drains pipelined burst on EOF", async () => {
  const seenSessions = [];
  const srv = await startServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = JSON.parse(body);
      seenSessions.push(req.headers["mcp-session-id"] || null);
      if (msg.method === "notifications/initialized") {
        res.writeHead(202);
        res.end();
        return;
      }
      const headers = { "Content-Type": "application/json", "MCP-Protocol-Version": "2025-06-18" };
      if (msg.method === "initialize") {
        headers["Mcp-Session-Id"] = "sess-abc-123";
      }
      // Intentionally return multi-line pretty JSON to prove bridge collapses to 1 line
      res.writeHead(200, headers);
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { echo: msg.method } }, null, 2));
    });
  });

  try {
    const input = [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" }),
      JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
      JSON.stringify({ jsonrpc: "2.0", id: 4, method: "ping" }),
      JSON.stringify({ jsonrpc: "2.0", id: 5, method: "ping" }),
    ];
    const res = await runBridge(input, { APPS66_MCP_URL: srv.url });
    assert.equal(res.code, 0);
    assert.equal(res.lines.length, 5, "All 5 request IDs must complete before EOF exit (202 produces 0 lines)");
    const parsed = res.lines.map((l) => JSON.parse(l));
    assert.deepEqual(parsed.map((p) => p.id), [1, 2, 3, 4, 5]);
    assert.deepEqual(seenSessions, [null, "sess-abc-123", "sess-abc-123", "sess-abc-123", "sess-abc-123", "sess-abc-123"]);
  } finally {
    await srv.close();
  }
});

test("wraps HTTP 502 HTML responses as single-line JSON-RPC -32000 error and never leaks HTML to stdout", async () => {
  const srv = await startServer((_req, res) => {
    res.writeHead(502, { "Content-Type": "text/html" });
    res.end("<html><body><h1>502 Bad Gateway</h1></body></html>");
  });
  try {
    const res = await runBridge([JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" })], { APPS66_MCP_URL: srv.url });
    assert.equal(res.code, 0);
    assert.equal(res.lines.length, 1);
    assert.equal(res.stdout.includes("<html"), false);
    const msg = JSON.parse(res.lines[0]);
    assert.equal(msg.id, 9);
    assert.equal(msg.error.code, -32000);
    assert.match(msg.error.message, /HTTP 502/);
  } finally {
    await srv.close();
  }
});

test("parses text/event-stream SSE frames into clean single-line JSON-RPC stdout", async () => {
  const srv = await startServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end(
      "event: message\n" +
        'data: {"jsonrpc":"2.0","id":7,\n' +
        'data: "result":{"ok":true}}\n\n'
    );
  });
  try {
    const res = await runBridge([JSON.stringify({ jsonrpc: "2.0", id: 7, method: "ping" })], { APPS66_MCP_URL: srv.url });
    assert.equal(res.code, 0);
    assert.equal(res.lines.length, 1);
    assert.equal(res.stdout.includes("event:"), false);
    assert.equal(res.stdout.includes("data:"), false);
    const msg = JSON.parse(res.lines[0]);
    assert.deepEqual(msg, { jsonrpc: "2.0", id: 7, result: { ok: true } });
  } finally {
    await srv.close();
  }
});

test("aborts stalled upstream requests after APPS66_MCP_TIMEOUT_MS and handles malformed stdin JSON", async () => {
  const srv = await startServer((_req, _res) => {
    // Intentionally never respond
  });
  try {
    const res = await runBridge(
      ["{broken json", JSON.stringify({ jsonrpc: "2.0", id: 42, method: "ping" })],
      { APPS66_MCP_URL: srv.url, APPS66_MCP_TIMEOUT_MS: "1000" }
    );
    assert.equal(res.code, 0);
    assert.equal(res.lines.length, 2);
    assert.equal(JSON.parse(res.lines[0]).error.code, -32700);
    const timeoutErr = JSON.parse(res.lines[1]);
    assert.equal(timeoutErr.id, 42);
    assert.equal(timeoutErr.error.code, -32000);
    assert.match(timeoutErr.error.message, /timed out/i);
  } finally {
    await srv.close();
  }
});

test("streams keep-open SSE reply immediately without waiting for HTTP EOF or timeout", async () => {
  const openRes = [];
  const srv = await startServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    res.write('event: message\ndata: {"jsonrpc":"2.0","id":11,"result":{"streamed":true}}\n\n');
    // Intentionally keep HTTP response open without calling res.end()!
    openRes.push(res);
  });
  try {
    const start = Date.now();
    const res = await runBridge(
      [JSON.stringify({ jsonrpc: "2.0", id: 11, method: "ping" })],
      { APPS66_MCP_URL: srv.url, APPS66_MCP_TIMEOUT_MS: "5000" }
    );
    const elapsed = Date.now() - start;
    assert.equal(res.code, 0);
    assert.equal(res.lines.length, 1);
    assert.deepEqual(JSON.parse(res.lines[0]), { jsonrpc: "2.0", id: 11, result: { streamed: true } });
    assert.ok(elapsed < 2500, `Expected immediate SSE completion before 5s timeout, took ${elapsed}ms`);
  } finally {
    for (const r of openRes) {
      try { r.destroy(); } catch {}
    }
    await srv.close();
  }
});

test("captures negotiated protocolVersion from initialize result body and recovers cleanly after HTTP 404 expired session", async () => {
  const observed = [];
  let reqNum = 0;
  const srv = await startServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      reqNum += 1;
      const msg = JSON.parse(body);
      observed.push({
        method: msg.method,
        proto: req.headers["mcp-protocol-version"] || null,
        session: req.headers["mcp-session-id"] || null,
      });
      if (reqNum === 1) {
        // Negotiate 2025-03-26 strictly inside JSON result body (no MCP-Protocol-Version response header)
        res.writeHead(200, { "Content-Type": "application/json", "Mcp-Session-Id": "expired-sess-1" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-03-26", capabilities: {} } }));
        return;
      }
      if (reqNum === 2) {
        // Expire session with HTTP 404
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("");
        return;
      }
      // Fresh re-initialize must NOT attach expired-sess-1!
      if (req.headers["mcp-session-id"]) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json", "Mcp-Session-Id": "fresh-sess-2" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-03-26", reinitialized: true } }));
    });
  });

  try {
    const res = await runBridge(
      [
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
        JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" }),
        JSON.stringify({ jsonrpc: "2.0", id: 3, method: "initialize", params: {} }),
      ],
      { APPS66_MCP_URL: srv.url }
    );
    assert.equal(res.code, 0);
    assert.equal(res.lines.length, 3);
    assert.equal(observed[1].proto, "2025-03-26", "Subsequent request must send protocolVersion negotiated in initialize result");
    assert.equal(observed[1].session, "expired-sess-1");
    assert.equal(observed[2].session, null, "Re-initialize after 404 must omit expired Mcp-Session-Id");
    assert.equal(JSON.parse(res.lines[2]).result.reinitialized, true);
  } finally {
    await srv.close();
  }
});

test("preserves CRLF split across separate SSE TCP chunks without creating a false event boundary", async () => {
  const srv = await startServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    // Chunk 1 ends on bare \r; Chunk 2 starts with \n so combined \r\n is a single newline (not \n\n!)
    res.write('event: message\r\ndata: {"jsonrpc":"2.0","id":19,\r');
    setTimeout(() => {
      res.write('\ndata: "result":{"splitCrlf":true}}\r\n\r\n');
      res.end();
    }, 30);
  });
  try {
    const res = await runBridge(
      [JSON.stringify({ jsonrpc: "2.0", id: 19, method: "ping" })],
      { APPS66_MCP_URL: srv.url }
    );
    assert.equal(res.code, 0);
    assert.equal(res.lines.length, 1);
    assert.deepEqual(JSON.parse(res.lines[0]), { jsonrpc: "2.0", id: 19, result: { splitCrlf: true } });
  } finally {
    await srv.close();
  }
});
