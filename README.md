# FactLot Core — The Open Commercial Real Estate (CRE) Standard

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

**FactLot Core** is Layer 1 of the FactLot open-core CRE architecture: the permanently permissive **Apache 2.0** standard for AI-agent-native Commercial Real Estate.

## Packages

| Package | Purpose | License |
| --- | --- | --- |
| `@factlot/id` | Canonical, collision-free CRE identifiers (`fl:parcel:*`, `fl:lease:*`, `fl:deal:*`, `fl:pkg:*`) | Apache 2.0 |
| `@factlot/schema` | Institutional CRE JSON schemas (leases, rent rolls, parcels, estoppels, CAM, tax protests) | Apache 2.0 |
| `@factlot/calc` | Deterministic CRE underwriting calculators (Debt Sizing, NER, CAM Gross-Up, WALT, Direct Cap, TX §41.43/§42.26 Unequal Appraisal) | Apache 2.0 |
| `@factlot/tools` | Complete deterministic CRE tool catalog + RFC 6962 Merkle Custody proofs + native specs for Claude, OpenAI, Gemini, Bedrock, and MCP | Apache 2.0 |
| `@factlot/reports` | Deterministic zero-LLM `.pdf`, `.xlsx`, and `.ics` client deliverable generator with SHA-256 receipts | Apache 2.0 |
| `@factlot/mcp` | Official Model Context Protocol (MCP) server (stdio + Streamable HTTP) for Claude Desktop, Cursor, Windsurf & autonomous agents | Apache 2.0 |

## Quickstart

```bash
pnpm install
pnpm build
pnpm test

# Run the local MCP server (stdio)
npx -y @factlot/mcp

# Or Streamable HTTP
npx -y @factlot/mcp --http --port 3333
```

## Related Repositories

- **Layer 2 (`factlot-os`, FSL 1.1-Apache-2.0):** Full 10-stakeholder Broker Deal OS, Owner Executive Hub, Brokerage Website CMS, and PostgreSQL 17 RLS engine — https://github.com/9mp96ygnbk-alt/factlot-os
- **Layer 3 (FactLot Cloud):** Managed multi-tenant SaaS, verified public-record ingestion backbone, and institutional brokerage transformations — https://factlot.com
