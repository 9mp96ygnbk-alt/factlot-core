# `@factlot/mcp` — Commercial Real Estate (CRE) MCP Server

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

Deterministic Commercial Real Estate tools for **Claude Desktop, Cursor, Windsurf, Claude Code, ChatGPT, and autonomous CRE agents**.

- **Zero LLM Math Hallucinations:** Every underwriting model (LTV/DSCR debt sizing, Net Effective Rent, 95% gross-up CAM reconciliation, WALT, direct cap, Texas Tax Code §41.43/§42.26 unequal appraisal equity, 0058 commission splits) runs deterministically in integer cents and audited formulas.
- **RFC 6962 Cryptographic Custody Packages:** Mint and independently verify Merkle-rooted rent rolls, estoppels, and closing packages.
- **Zero-LLM Client Reports:** Generate audit-grade `.pdf`, `.xlsx`, and `.ics` deliverables with SHA-256 verification receipts via `report_create`.
- **Optional FactLot Cloud Bridge (63+ Live Tools):** Connect to `https://api.factlot.com/mcp` (free tier needs no API key; Pro & Team keys at [factlot.com/pricing](https://factlot.com/pricing/)) to query 1,099,275 cited commercial parcels across 87 US counties (including 87,717 Harris County HCAD parcels), or connect `https://record.factlot.com/mcp` for 10-stakeholder OS workflows.

## 60-Second Install

### Claude Desktop / Cursor (`mcp.json`)

```json
{
  "mcpServers": {
    "factlot": {
      "command": "npx",
      "args": ["-y", "@factlot/mcp"]
    }
  }
}
```

### Streamable HTTP Mode

```bash
npx -y @factlot/mcp --http --port 3333
# Endpoint: http://localhost:3333/mcp
```

## License

Apache License 2.0. See [LICENSE](../../LICENSE).
