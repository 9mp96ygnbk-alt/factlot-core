#!/usr/bin/env node
/**
 * @factlot/mcp CLI — Runs FactLot CRE MCP Server over stdio (default) or HTTP (`--http --port 3333`).
 *
 * Usage:
 *   npx -y @factlot/mcp                    # stdio mode (Claude Desktop, Cursor, Windsurf, Claude Code)
 *   npx -y @factlot/mcp --http --port 3333 # Streamable HTTP JSON-RPC endpoint at http://localhost:3333/mcp
 */
import { createInterface } from "node:readline";
import { handleMcpJsonRpc, startHttpMcpServer } from "./server.js";

const argv = process.argv.slice(2);
const isHttp = argv.includes("--http");
const portIdx = argv.indexOf("--port");
const port = portIdx >= 0 && argv[portIdx + 1] ? Number(argv[portIdx + 1]) : Number(process.env.PORT ?? 3333);

if (isHttp) {
  startHttpMcpServer(Number.isFinite(port) ? port : 3333);
  process.stderr.write(`@factlot/mcp listening on http://localhost:${port}/mcp\n`);
} else {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed);
      const reply = await handleMcpJsonRpc(req);
      if (reply) {
        process.stdout.write(`${JSON.stringify(reply)}\n`);
      }
    } catch {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`,
      );
    }
  });
}
