#!/usr/bin/env node
/**
 * Zero-dependency MCP stdio-to-Streamable-HTTP bridge for https://apps66.com/api/mcp
 * MIT License - https://apps66.com/mcp
 */
import readline from "node:readline";

const ENDPOINT = process.env.APPS66_MCP_URL || "https://apps66.com/api/mcp";
let protocolVersion = "2025-06-18";

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON on stdin." },
      }) + "\n"
    );
    return;
  }

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": protocolVersion,
      },
      body: JSON.stringify(parsed),
    });

    const negotiated = res.headers.get("mcp-protocol-version");
    if (negotiated) protocolVersion = negotiated;

    if (res.status === 202) return;
    const text = await res.text();
    if (text.trim()) {
      process.stdout.write(text.trim() + "\n");
    }
  } catch (err) {
    if (parsed && parsed.id !== undefined) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: parsed.id,
          error: { code: -32000, message: "Upstream MCP request failed: " + err.message },
        }) + "\n"
      );
    }
  }
});
