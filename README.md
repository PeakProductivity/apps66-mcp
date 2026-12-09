# Apps66 MCP Server (`io.github.PeakProductivity/apps66-tools`)

Free, stateless, read-only **Model Context Protocol (MCP)** remote server (`Streamable HTTP`) powered by [Apps66](https://apps66.com/mcp). Zero API key required.

- **Remote Streamable HTTP Endpoint:** `https://apps66.com/api/mcp`
- **Documentation & Live Playground:** https://apps66.com/mcp
- **Protocol Versions:** `2025-06-18`, `2025-03-26`, `2024-11-05`
- **Privacy:** MCP API requests are processed statelessly in memory on `apps66.com` and are never stored. For full drag-and-drop browser-local file processing without uploads, use the standalone Apps66 web tools directly.

## Included Tools (5, All Read-Only)

| Tool | What It Does | Companion Web Tool |
|---|---|---|
| `inspect_game_audio_header` | Parses binary magic bytes & metadata from the first 64 KB of game audio containers (FMOD `FSB5`/`FSB4`/`.bank`, Wwise `.wem`/`.bnk`, Nintendo `BFSTM`/`BCSTM`/`BRSTM`/`BWAV`/`NUS3AUDIO`/`IDSP`/`KTSS`, CRIWARE `HCA`/`ADX`/`AFS2` `.awb`/`.acb`, Xbox `XWB`, PlayStation `VAG`/`MSF`, plus explicit Valve Source `.vpk` archive rejection). | [Game Audio Converter](https://apps66.com/game-audio-converter) |
| `validate_subtitles` | Validates SRT & WebVTT cues against Netflix (20 CPS / 42 CPL / 833-7000ms), BBC (17 CPS / 37 CPL / 1000-7000ms), or YouTube (Apps66 recommended 21 CPS heuristic) QC rules, flagging malformed blocks, overlaps, and reading-speed errors. | [Subtitle Validator](https://apps66.com/subtitle-validator) |
| `check_audio_loudness_compliance` | Evaluates Integrated LUFS, True Peak (dBTP), and LRA across Spotify (-14), YouTube (-14, no turn-up), Apple Music (-16), EBU R128 (-23), ATSC A/85 (-24), Netflix (-27), and Game Audio targets. | [Audio Loudness Meter](https://apps66.com/audio-loudness-meter) |
| `preflight_amazon_flat_file` | Pre-flights Amazon Seller Central CSV/TSV flat-file rows for GTIN/UPC/EAN Mod-10 check digits, Excel scientific-notation corruption (`1.23E+11`), stripped leading zeros, duplicate SKUs, and parent/child variation orphans. | [Amazon Flat File Checker](https://apps66.com/amazon-flat-file-checker) |
| `recommend_apps66_tool` | Routes file-utility tasks to the right Apps66 tool URL with truthful browser-local vs server-side execution notes and Free/Pro limits. | [Apps66 Tools Directory](https://apps66.com/tools) |

## Quick Connect

### Claude Code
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

### Local stdio Bridge (Optional, Node.js 18+)
For MCP clients that only support `stdio` transports:
```bash
node bin/apps66-mcp.mjs
```

## License

MIT.
