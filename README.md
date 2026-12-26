# apps66-mcp (`io.github.PeakProductivity/apps66-tools`)

Zero-dependency **Model Context Protocol (MCP)** stdio-to-Streamable-HTTP bridge and registry manifest for the read-only remote MCP server at `https://apps66.com/api/mcp`.

- **Remote Streamable HTTP Endpoint:** `https://apps66.com/api/mcp`
- **SEP-1649 Server Card:** `https://apps66.com/.well-known/mcp/server-card.json`
- **Well-Known Discovery Manifest:** `https://apps66.com/.well-known/mcp.json`
- **Documentation & Schema Reference:** https://apps66.com/mcp
- **Protocol Versions:** `2025-06-18`, `2025-03-26`, `2024-11-05`
- **No API Key Required:** Requests are forwarded to the stateless remote endpoint over HTTPS (inputs are not stored; anonymized operational telemetry logs only method/tool metadata and a weekly-salted caller hash). On the companion web tools, the 512 KiB Game Audio Header X-Ray and browser-local utilities run locally; full Pro unlocks are available via a $4.99 7-Day Pass, a $79 1-Year Studio Pass (one-time, auto-expires, zero renewal), or $9/mo / $79/yr Pro.

## Included Tools (5, All Read-Only)

| Tool | What It Does | Companion Web Tool |
|---|---|---|
| `inspect_game_audio_header` | Parses binary magic bytes and header metadata from the first 64 KB of game audio containers (FMOD `FSB5`/`FSB4`/`.bank`, Wwise `.wem`/`.bnk`, Nintendo `BFSTM`/`BCSTM`/`BRSTM`/`BWAV`/`NUS3AUDIO`/`IDSP`/`KTSS`, CRIWARE `HCA`/`ADX`/`AFS2` `.awb`/`.acb`, Xbox `XWB`, PlayStation `VAG`/`MSF`, plus explicit Valve Source `.vpk` archive rejection). | [Game Audio Converter](https://apps66.com/game-audio-converter) |
| `validate_subtitles` | Validates SRT and WebVTT cues against Netflix (20 CPS / 42 CPL / 833-7000ms), BBC (17 CPS / 37 CPL / 1000-7000ms), or YouTube (21 CPS heuristic) QC rules, flagging malformed blocks, overlaps, and reading-speed errors. | [Subtitle Validator](https://apps66.com/subtitle-validator) |
| `check_audio_loudness_compliance` | Evaluates Integrated LUFS, True Peak (dBTP), and LRA against Spotify (-14), YouTube (-14, no turn-up), Apple Music (-16), EBU R128 (-23), ATSC A/85 (-24), Netflix (-27), and Game Audio targets. | [Audio Loudness Meter](https://apps66.com/audio-loudness-meter) |
| `preflight_amazon_flat_file` | Checks Amazon Seller Central CSV/TSV flat-file rows for GTIN/UPC/EAN Mod-10 check digits, Excel scientific-notation corruption (`1.23E+11`), stripped leading zeros, duplicate SKUs, and parent/child variation orphans. | [Amazon Flat File Checker](https://apps66.com/amazon-flat-file-checker) |
| `recommend_apps66_tool` | Routes file-utility tasks to the matching Apps66 tool URL with execution-model notes (browser-local vs server-side). | [Apps66 Tools Directory](https://apps66.com/tools) |

## Quick Connect

### Native Streamable HTTP (Claude Code)
```bash
claude mcp add --transport http apps66-tools https://apps66.com/api/mcp
```

### Cursor / Antigravity (`mcp.json`)
```json
{
  "mcpServers": {
    "apps66-tools": {
      "url": "https://apps66.com/api/mcp"
    }
  }
}
```

### VS Code (`.vscode/mcp.json`)
```json
{
  "servers": {
    "apps66-tools": {
      "type": "http",
      "url": "https://apps66.com/api/mcp"
    }
  }
}
```

### Local stdio Bridge via `npx` (Node.js 18+)
For MCP clients that require a `stdio` command (such as Claude Desktop):

```bash
npx -y apps66-mcp
```

```json
{
  "mcpServers": {
    "apps66-tools": {
      "command": "npx",
      "args": ["-y", "apps66-mcp"]
    }
  }
}
```

Environment variables:
- `APPS66_MCP_URL` (optional): Override upstream MCP endpoint (default `https://apps66.com/api/mcp`).
- `APPS66_MCP_TIMEOUT_MS` (optional): Upstream request timeout in ms (default `30000`, clamped `1000`-`120000`).

## Running Tests

```bash
npm test
```

## Glama MCP Server Listing

[![PeakProductivity/apps66-mcp MCP server](https://glama.ai/mcp/servers/PeakProductivity/apps66-mcp/badges/score.svg)](https://glama.ai/mcp/servers/PeakProductivity/apps66-mcp)

Browse the server's tool definitions, view the quality score, or test the endpoint interactively using [MCP Inspector](https://glama.ai/mcp/inspector) on the [Glama MCP Server Listing](https://glama.ai/mcp/servers/PeakProductivity/apps66-mcp).

## License

[MIT](./LICENSE)
