# `@factlot/mcp` Distribution & Launch Kit

All manifests (`package.json`, `server.json`, `smithery.yaml`, `cursor-directory.json`) are pre-built, validated, and committed in `packages/mcp-server/`.

---

## 1. Publish `@factlot/mcp` to npm (2 minutes)

```bash
cd packages/mcp-server
npm login
pnpm publish --access public --no-git-checks
```

Or add `NPM_TOKEN` to GitHub Repository Secrets (`Settings → Secrets → Actions`) and push tag `v1.0.0` to trigger `.github/workflows/ci-publish.yml`.

---

## 2. Publish to Official Anthropic MCP Registry (`registry.modelcontextprotocol.io`)

`packages/mcp-server/server.json` and `"mcpName": "com.factlot/factlot"` are already configured and schema-compliant. Once `@factlot/mcp` is live on npm:

```bash
brew install mcp-publisher
mcp-publisher login github
cd packages/mcp-server
mcp-publisher publish
```

---

## 3. List on Smithery (`smithery.ai`)

1. Open https://smithery.ai/new
2. Connect GitHub repo `factlot/factlot-core` and select base directory `packages/mcp-server` (`smithery.yaml` is auto-detected).

---

## 4. List on Cursor Directory (`cursor.directory`)

Submit `packages/mcp-server/cursor-directory.json` at https://cursor.directory/mcp/new — includes the pre-encoded 1-click Cursor install deeplink:

```text
cursor://anysphere.cursor-deeplink/mcp/install?name=factlot&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBmYWN0bG90L21jcCJdfQ==
```

---

## 5. Hacker News — Ready-to-Post Show HN

**Title:**
> Show HN: Open-Core AI-Agent-Native CRE Platform & MCP Server

**URL:**
> https://github.com/factlot/factlot-core

**Opening Comment (paste immediately after posting):**
> Hi HN — I built FactLot, an open-core Commercial Real Estate (CRE) fact layer, operating system, and Model Context Protocol (MCP) server designed from day one for AI agents alongside human brokers, owners, property managers, tenants, lenders, and tax consultants.
>
> Commercial real estate runs on fragmented legacy spreadsheets, PDFs, and closed databases — and standard LLMs hallucinate basic CRE underwriting math (LTV/DSCR binding constraints, 95% occupancy CAM gross-ups, Texas Tax Code §41.43/§42.26 unequal appraisal equity).
>
> So we structured FactLot into clean open-core layers under `github.com/factlot`:
> - **factlot & factlot-core (Apache 2.0 / MIT):** Canonical `fl:*` CRE identifiers, 26 deterministic underwriting & tax calculators with audit trails, RFC 6962 Merkle-rooted custody proofs, local document verification, and `@factlot/mcp` (`npx -y @factlot/mcp`). Runs completely offline with zero API key.
> - **factlot-os (FSL 1.1-Apache-2.0):** Source-available multi-tenant PostgreSQL 17 RLS Broker Deal OS, Owner Executive Hub, 10-stakeholder interconnected workflows, and AI-native brokerage public sites (`llms.txt`, `facts.json`, Schema.org JSON-LD, Google A2A `agent.json`).
>
> You can try the deterministic MCP server locally in 30 seconds (`npx -y @factlot/mcp`) or test the free hosted API (`https://api.factlot.com/mcp`, 1,099,275 cited commercial parcels across 87 US counties) and live Houston CRE OS at https://factlot.com. Would love technical feedback on the RFC 6962 custody model, PostgreSQL 17 FORCE RLS design, and deterministic tool schemas!
