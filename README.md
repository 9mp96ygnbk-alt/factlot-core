# FactLot Core — The Open Commercial Real Estate (CRE) Standard

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

**FactLot Core** is Layer 1 of the FactLot open-core CRE architecture: the permanently permissive **Apache 2.0** standard for AI-agent-native Commercial Real Estate.

## Packages

| Package | Purpose | License |
| --- | --- | --- |
| `@factlot/id` | Canonical, collision-free CRE identifiers (`fl:parcel:*`, `fl:lease:*`, `fl:deal:*`, `fl:pkg:*`) | Apache 2.0 |
| `@factlot/schema` | Institutional CRE JSON schemas (leases, rent rolls, parcels, estoppels, CAM, tax protests) | Apache 2.0 |
| `@factlot/calc` | 26 deterministic CRE underwriting calculators (Debt Sizing, NER, CAM Gross-Up, WALT, Direct Cap, DCF, Waterfalls, 1031, TX §41.43/§42.26 Unequal Appraisal) | Apache 2.0 |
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

## Multi-Vendor AI Connectors & Provider Schemas

Ready-to-use connectors, guides, and pre-generated tool schemas for every major AI company are bundled in [`connectors/`](./connectors/README.md) and [`spec/schemas/`](./spec/schemas/):

- **Anthropic (Claude):** Remote MCP (`https://api.factlot.com/mcp/signin` OAuth 2.1), Claude Desktop `.mcpb`, Claude Code CLI, and Claude API (`spec/schemas/providers/anthropic.json`)
- **OpenAI (ChatGPT & API):** ChatGPT Apps Developer Mode & Deep Research (`search`/`fetch` + `outputSchema`), Custom GPT Actions (`spec/schemas/openapi-3.0.json`, <=30 ops), Responses API Remote MCP, and Chat Completions (`spec/schemas/providers/openai-chat.json`, `openai-responses.json`)
- **Google (Gemini, Vertex AI & A2A):** Gemini API (`spec/schemas/providers/gemini.json`), Gemini CLI MCP, Vertex AI Agent Engine / ADK, and Google A2A discovery (`/.well-known/agent.json`)
- **Microsoft (Copilot Studio, VS Code & M365):** Copilot Studio Streamable HTTP MCP (zero numeric `exclusiveMinimum`, zero `$ref`), Power Platform Swagger custom connector (`connectors/microsoft/copilot-studio-connector.swagger.yaml`), and VS Code agent mode
- **Amazon (Bedrock):** Bedrock Converse (`spec/schemas/providers/bedrock-converse.json`), Bedrock Agents OpenAPI 3.0.0 no-`enum` profile (`spec/schemas/openapi-3.0-bedrock.json`), and unit-tested Python Lambda executor (`connectors/amazon/bedrock-agent-lambda/`)
- **xAI (Grok), Mistral, Meta Llama, DeepSeek, Groq, Cursor, Windsurf, Cline, Zed & Agent Frameworks:** LangGraph / LangChain, OpenAI Agents SDK, CrewAI, Vercel AI SDK, and MCP Python/TypeScript SDKs (`connectors/frameworks/README.md`)

## Related Repositories

- **Layer 2 (`factlot-os`, FSL 1.1-Apache-2.0):** Full 10-stakeholder Broker Deal OS, Owner Executive Hub, Brokerage Website CMS, and PostgreSQL 17 RLS engine — https://github.com/factlot/factlot-os
- **Reference Monorepo & Hosted API (`factlot`, Apache-2.0 / MIT):** Hosted Cloudflare Worker API (`api.factlot.com`, 1,099,275 commercial parcels across 87 counties), Python SDK, Excel reconciliation workbooks, and `factlot.com` — https://github.com/factlot/factlot
- **Layer 3 (FactLot Cloud):** Managed multi-tenant SaaS, hosted public-record registry, and custom-domain brokerage workspaces — https://factlot.com &middot; https://record.factlot.com
