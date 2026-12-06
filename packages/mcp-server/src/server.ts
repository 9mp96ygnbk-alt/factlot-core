/**
 * @factlot/mcp — Official Open-Source Commercial Real Estate (CRE) MCP Server (Apache 2.0).
 *
 * Exposes all 50+ deterministic local CRE tools (calculators, statutory tax rules,
 * canonical fl:* IDs, document verifiers, RFC 6962 Merkle custody proofs, and zero-LLM
 * PDF/XLSX/ICS report generation) over MCP JSON-RPC 2.0 (stdio OR Streamable HTTP).
 *
 * When FACTLOT_API_KEY is configured, seamlessly bridges live hosted FactLot Cloud tools
 * (2.08M public parcels, same-county comps, 10-stakeholder CRM/Owner/Custody/Alerts).
 */
import { createHash } from "node:crypto";
import http from "node:http";
import {
  anthropicTools,
  runToolAsync,
  tools as factlotTools,
  type ToolSpec,
} from "@factlot/tools";
import { prepareReport, renderReport, ReportInputError, reportRequestJsonSchema } from "@factlot/reports";

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const LOCAL_TOOL_SPECS: readonly ToolSpec[] = factlotTools.filter(
  (t) => !t.name.startsWith("registry_"),
);

const REPORT_TOOL: McpToolDef = {
  name: "report_create",
  description:
    "Generate a deterministic, client-ready XLSX, PDF, or ICS report from a FactLot calculator or Texas tax-protest tool (recomputed deterministically with zero LLM involvement; returns base64 + SHA-256).",
  inputSchema: reportRequestJsonSchema() as unknown as Record<string, unknown>,
};

export function listLocalTools(): McpToolDef[] {
  const coreSchemas = anthropicTools((t) => !t.name.startsWith("registry_")) as Array<{
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
  }>;
  return [
    ...coreSchemas.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.input_schema,
    })),
    REPORT_TOOL,
  ];
}

export interface FactLotMcpConfig {
  cloudUrl?: string;
  apiKey?: string;
}

export async function listAllMcpTools(cfg: FactLotMcpConfig = {}): Promise<McpToolDef[]> {
  const local = listLocalTools();
  const cloudUrl = (cfg.cloudUrl ?? process.env.FACTLOT_CLOUD_URL ?? "").trim();
  const apiKey = (cfg.apiKey ?? process.env.FACTLOT_API_KEY ?? "").trim();
  if (!cloudUrl || !apiKey) return local;

  try {
    const r = await fetch(cloudUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-factlot-api-key": apiKey,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: "list", method: "tools/list", params: {} }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) return local;
    const j = (await r.json()) as { result?: { tools?: McpToolDef[] } };
    const remote = j.result?.tools ?? [];
    const seen = new Set(local.map((t) => t.name));
    return [...local, ...remote.filter((t) => !seen.has(t.name))];
  } catch {
    return local;
  }
}

export async function executeMcpTool(
  name: string,
  args: Record<string, unknown>,
  cfg: FactLotMcpConfig = {},
): Promise<unknown> {
  if (name === "report_create") {
    try {
      const prepared = prepareReport(args);
      const file = await renderReport(prepared, { version: "1.0.0", now: Date.now() });
      const sha256 = createHash("sha256").update(file.bytes).digest("hex");
      return {
        ok: true,
        filename: file.filename,
        content_type: file.content_type,
        sha256,
        size_bytes: file.bytes.byteLength,
        base64: Buffer.from(file.bytes).toString("base64"),
        deterministic: true,
      };
    } catch (err) {
      if (err instanceof ReportInputError) throw new Error(`${err.code}: ${err.message}`);
      throw err;
    }
  }

  const localSpec = LOCAL_TOOL_SPECS.find((t) => t.name === name);
  if (localSpec) {
    const res = await runToolAsync(name, args);
    if (!res.ok) throw new Error(typeof res.error === "string" ? res.error : JSON.stringify(res.error));
    return res.result;
  }

  const cloudUrl = (cfg.cloudUrl ?? process.env.FACTLOT_CLOUD_URL ?? "").trim();
  const apiKey = (cfg.apiKey ?? process.env.FACTLOT_API_KEY ?? "").trim();
  if (cloudUrl && apiKey) {
    const r = await fetch(cloudUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-factlot-api-key": apiKey,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: { name, arguments: args },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const j = (await r.json()) as {
      result?: { content?: Array<{ text?: string }>; isError?: boolean };
      error?: { message?: string };
    };
    if (!r.ok || j.error) {
      throw new Error(j.error?.message || `FactLot Cloud returned HTTP ${r.status}`);
    }
    const text = j.result?.content?.[0]?.text;
    if (text) {
      try {
        return JSON.parse(text);
      } catch {
        return { text };
      }
    }
    return j.result;
  }

  throw new Error(
    `Unknown local tool "${name}". To access hosted FactLot Cloud parcel & 10-stakeholder tools, set FACTLOT_API_KEY and FACTLOT_CLOUD_URL.`,
  );
}

export async function handleMcpJsonRpc(
  req: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> },
  cfg: FactLotMcpConfig = {},
): Promise<Record<string, unknown> | null> {
  if (!req || req.jsonrpc !== "2.0" || !req.method) {
    return {
      jsonrpc: "2.0",
      id: req?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
    };
  }
  const id = req.id ?? null;

  if (req.method === "notifications/initialized" || req.method === "notifications/cancelled") {
    return null;
  }

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "@factlot/mcp",
          version: "1.0.0",
        },
      },
    };
  }

  if (req.method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (req.method === "tools/list") {
    const tools = await listAllMcpTools(cfg);
    return { jsonrpc: "2.0", id, result: { tools } };
  }

  if (req.method === "tools/call") {
    const toolName = String(req.params?.name ?? "");
    const toolArgs = (req.params?.arguments ?? {}) as Record<string, unknown>;
    try {
      const output = await executeMcpTool(toolName, toolArgs, cfg);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
          isError: false,
        },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
          isError: true,
        },
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}

/** Start Streamable HTTP MCP Server (`--http --port 3333`). */
export function startHttpMcpServer(port = 3333, cfg: FactLotMcpConfig = {}): http.Server {
  const srv = http.createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-FactLot-Api-Key");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && (req.url === "/health" || req.url === "/")) {
      const tools = listLocalTools();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, server: "@factlot/mcp", version: "1.0.0", local_tools_count: tools.length }));
      return;
    }

    if (req.method === "POST" && (req.url === "/mcp" || req.url === "/")) {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        const parsed = JSON.parse(raw);
        const headerKey = typeof req.headers["x-factlot-api-key"] === "string" ? req.headers["x-factlot-api-key"] : undefined;
        const reply = await handleMcpJsonRpc(parsed, { ...cfg, apiKey: headerKey || cfg.apiKey });
        res.writeHead(reply ? 200 : 204, { "content-type": "application/json" });
        res.end(reply ? JSON.stringify(reply) : "");
      } catch {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
      }
      return;
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "Not found" }));
  });

  srv.listen(port);
  return srv;
}
