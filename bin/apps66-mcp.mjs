#!/usr/bin/env node
/**
 * Zero-dependency MCP stdio-to-Streamable-HTTP bridge for https://apps66.com/api/mcp
 * MIT License - https://apps66.com/mcp
 */
import readline from "node:readline";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  process.stdout.write(
    "apps66-mcp - MCP stdio-to-Streamable-HTTP bridge for https://apps66.com/api/mcp\n" +
      "Usage: npx -y apps66-mcp\n" +
      "Env:   APPS66_MCP_URL (default: https://apps66.com/api/mcp)\n" +
      "       APPS66_MCP_TIMEOUT_MS (default: 30000, range: 1000-120000)\n"
  );
  process.exit(0);
}
if (args.includes("--version") || args.includes("-v")) {
  try {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    process.stdout.write((pkg.version || "1.0.0") + "\n");
  } catch {
    process.stdout.write("1.0.0\n");
  }
  process.exit(0);
}

const ENDPOINT = process.env.APPS66_MCP_URL || "https://apps66.com/api/mcp";
const rawTimeout = Number.parseInt(process.env.APPS66_MCP_TIMEOUT_MS || "30000", 10);
const TIMEOUT_MS = Number.isFinite(rawTimeout) ? Math.min(120000, Math.max(1000, rawTimeout)) : 30000;

let protocolVersion = "2025-06-18";
let sessionId = null;
let shuttingDown = false;
let activeController = null;

function writeJsonLine(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

function exitGracefully(code = 0) {
  process.exitCode = code;
  if (process.stdout.writableLength > 0) {
    process.stdout.once("drain", () => setTimeout(() => process.exit(code), 10).unref());
  } else {
    setTimeout(() => process.exit(code), 25).unref();
  }
}

function writeRpcError(id, code, message) {
  if (id === undefined) {
    process.stderr.write(`[apps66-mcp] ${message}\n`);
    return;
  }
  writeJsonLine({
    jsonrpc: "2.0",
    id,
    error: { code, message },
  });
}

function isValidJsonRpcPayload(val) {
  if (Array.isArray(val)) {
    return val.length > 0 && val.every((item) => item && typeof item === "object" && item.jsonrpc === "2.0");
  }
  return Boolean(val && typeof val === "object" && val.jsonrpc === "2.0");
}

function maybeCaptureNegotiatedVersion(isInit, payload) {
  if (!isInit || !payload || typeof payload !== "object") return;
  const items = Array.isArray(payload) ? payload : [payload];
  for (const item of items) {
    if (
      item &&
      typeof item === "object" &&
      item.result &&
      typeof item.result === "object" &&
      typeof item.result.protocolVersion === "string" &&
      item.result.protocolVersion.trim()
    ) {
      protocolVersion = item.result.protocolVersion.trim();
    }
  }
}

function parseSseBlock(block) {
  const dataLines = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).replace(/^ /, ""));
    }
  }
  if (!dataLines.length) return [];
  const payload = dataLines.join("\n").trim();
  if (!payload || payload === "[DONE]") return [];
  const parsed = JSON.parse(payload);
  return Array.isArray(parsed) ? parsed : [parsed];
}

function matchesRequestId(msg, reqId) {
  return (
    reqId !== undefined &&
    msg &&
    typeof msg === "object" &&
    msg.id === reqId &&
    ("result" in msg || "error" in msg)
  );
}

async function consumeSseStream(res, reqId, isInit) {
  let emittedAny = false;
  let matchedReq = false;

  const emitBlock = (rawBlock) => {
    const trimmedBlock = rawBlock.trim();
    if (!trimmedBlock) return;
    const msgs = parseSseBlock(trimmedBlock);
    for (const msg of msgs) {
      if (isValidJsonRpcPayload(msg)) {
        maybeCaptureNegotiatedVersion(isInit, msg);
        writeJsonLine(msg);
        emittedAny = true;
        if (matchesRequestId(msg, reqId)) {
          matchedReq = true;
        }
      }
    }
  };

  if (!res.body || typeof res.body.getReader !== "function") {
    const text = await res.text();
    const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    for (const block of normalized.split(/\n\n+/)) {
      emitBlock(block);
    }
    return { emittedAny, matchedReq };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let pendingCr = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      let chunkStr = decoder.decode(value, { stream: true });
      if (pendingCr) {
        chunkStr = "\r" + chunkStr;
        pendingCr = false;
      }
      if (chunkStr.endsWith("\r")) {
        pendingCr = true;
        chunkStr = chunkStr.slice(0, -1);
      }
      buffer += chunkStr.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

      let sepIdx;
      while ((sepIdx = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        emitBlock(block);
        if (matchedReq) {
          await reader.cancel().catch(() => {});
          return { emittedAny, matchedReq };
        }
      }
    }

    let tail = decoder.decode();
    if (pendingCr) {
      tail = "\r" + tail;
      pendingCr = false;
    }
    buffer += tail.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (buffer.trim()) {
      for (const block of buffer.split(/\n\n+/)) {
        emitBlock(block);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }

  return { emittedAny, matchedReq };
}

async function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeRpcError(null, -32700, "Parse error: invalid JSON on stdin.");
    return;
  }

  const isSingleObj = Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  const reqId = isSingleObj ? parsed.id : undefined;
  const isInit = isSingleObj && parsed.method === "initialize";

  // MCP Streamable HTTP spec: a new initialize request starts a fresh session
  if (isInit) {
    sessionId = null;
  }

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": protocolVersion,
  };
  const sentSessionId = sessionId;
  if (sentSessionId) {
    headers["Mcp-Session-Id"] = sentSessionId;
  }

  const controller = new AbortController();
  activeController = controller;
  const timer = setTimeout(() => controller.abort(new Error("Upstream MCP request timed out")), TIMEOUT_MS);

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify(parsed),
      signal: controller.signal,
    });

    // Clear expired/unknown session ID on HTTP 404 per MCP session management spec
    if (res.status === 404 && sentSessionId) {
      sessionId = null;
    }

    const negotiatedHeader = res.headers.get("mcp-protocol-version");
    if (negotiatedHeader) protocolVersion = negotiatedHeader.trim();
    const nextSession = res.headers.get("mcp-session-id");
    if (nextSession && res.status !== 404) {
      sessionId = nextSession.trim();
    }

    if (res.status === 202 || res.status === 204) {
      return;
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();

    if (contentType.includes("text/event-stream")) {
      let sseResult;
      try {
        sseResult = await consumeSseStream(res, reqId, isInit);
      } catch {
        writeRpcError(reqId, -32000, `Upstream MCP returned invalid SSE JSON (HTTP ${res.status}).`);
        return;
      }
      if (!sseResult.emittedAny && (!res.ok || reqId !== undefined)) {
        writeRpcError(reqId, -32000, `Upstream MCP stream ended without a JSON-RPC response (HTTP ${res.status}).`);
      }
      return;
    }

    const text = await res.text();
    if (!text.trim()) {
      if (!res.ok) {
        writeRpcError(reqId, -32000, `Upstream MCP HTTP ${res.status}.`);
      }
      return;
    }

    let bodyJson;
    try {
      bodyJson = JSON.parse(text);
    } catch {
      writeRpcError(reqId, -32000, `Upstream MCP returned non-JSON response (HTTP ${res.status}).`);
      return;
    }

    if (isValidJsonRpcPayload(bodyJson)) {
      maybeCaptureNegotiatedVersion(isInit, bodyJson);
      writeJsonLine(bodyJson);
      return;
    }

    const detail =
      bodyJson && typeof bodyJson === "object" && typeof bodyJson.message === "string"
        ? bodyJson.message
        : `Unexpected upstream response (HTTP ${res.status})`;
    writeRpcError(reqId, -32000, detail);
  } catch (err) {
    if (shuttingDown) return;
    const reason =
      err && err.name === "AbortError"
        ? `Upstream MCP request timed out after ${TIMEOUT_MS}ms`
        : (err && err.message) || "Unknown network error";
    writeRpcError(reqId, -32000, `Upstream MCP request failed: ${reason}`);
  } finally {
    clearTimeout(timer);
    if (activeController === controller) {
      activeController = null;
    }
  }
}

const queue = [];
let processing = false;
let stdinClosed = false;

async function drainQueue() {
  if (processing) return;
  processing = true;
  try {
    while (queue.length > 0 && !shuttingDown) {
      const nextLine = queue.shift();
      await handleLine(nextLine);
    }
  } finally {
    processing = false;
    if (stdinClosed && queue.length === 0) {
      exitGracefully(0);
    }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", (line) => {
  queue.push(line);
  void drainQueue();
});

rl.on("close", () => {
  stdinClosed = true;
  if (!processing && queue.length === 0) {
    exitGracefully(0);
  }
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    shuttingDown = true;
    if (activeController) {
      try {
        activeController.abort();
      } catch {}
    }
    rl.close();
    exitGracefully(0);
  });
}
