/**
 * @factlot/mcp — Official Open-Source Commercial Real Estate (CRE) MCP Server (Apache 2.0).
 *
 * Exposes all 50+ deterministic local CRE tools (calculators, statutory tax rules,
 * canonical fl:* IDs, document verifiers, RFC 6962 Merkle custody proofs, ChatGPT Deep Research
 * search/fetch, and zero-LLM PDF/XLSX/ICS report generation) over MCP JSON-RPC 2.0
 * (stdio OR Streamable HTTP) with 100% conformance across Anthropic Claude, OpenAI ChatGPT,
 * Google Gemini/A2A, Microsoft Copilot Studio/VS Code, Amazon Bedrock, Cursor, Windsurf,
 * xAI, Mistral, DeepSeek, Groq, and Agent Frameworks.
 *
 * When FACTLOT_API_KEY is configured, seamlessly bridges live hosted FactLot Cloud tools.
 */
import { createHash } from "node:crypto";
import http from "node:http";
import {
  anthropicTools,
  runToolAsync,
  toGeminiSchema,
  tools as factlotTools,
  type ToolSpec,
} from "@factlot/tools";
import { prepareReport, renderReport, ReportInputError, reportRequestJsonSchema } from "@factlot/reports";

type Json = Record<string, unknown>;

export interface McpToolAnnotations {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

export interface McpToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Json;
  outputSchema?: Json;
  annotations: McpToolAnnotations;
}

export const SUPPORTED_MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;
export const DEFAULT_MCP_VERSION = "2025-11-25";

function negotiateVersion(requested: unknown): string {
  if (typeof requested === "string" && (SUPPORTED_MCP_VERSIONS as readonly string[]).includes(requested)) {
    return requested;
  }
  return DEFAULT_MCP_VERSION;
}

function mapSchema(s: unknown, fn: (node: Json) => Json): unknown {
  if (Array.isArray(s)) return s.map((x) => mapSchema(x, fn));
  if (!s || typeof s !== "object") return s;
  const node: Json = {};
  for (const [k, v] of Object.entries(s as Json)) {
    if (k === "properties" && v && typeof v === "object") {
      node[k] = Object.fromEntries(
        Object.entries(v as Json).map(([pk, pv]) => [pk, mapSchema(pv, fn)]),
      );
    } else if (
      k === "items" ||
      k === "anyOf" ||
      k === "oneOf" ||
      k === "allOf" ||
      k === "additionalProperties"
    ) {
      node[k] = mapSchema(v, fn);
    } else {
      node[k] = v;
    }
  }
  return fn(node);
}

/** Copilot Studio / universal MCP-safe schema (no numeric exclusiveMinimum/Maximum, no $ref, single type). */
export function portableInputSchema(schema: unknown): Json {
  return mapSchema(schema, (n) => {
    const out: Json = { ...n };
    delete out.$ref;
    delete out.$defs;
    const notes: string[] = [];
    const integer = out.type === "integer";

    if (Array.isArray(out.type)) {
      const origLen = out.type.length;
      const nonNull = (out.type as string[]).filter((t) => t !== "null");
      out.type = nonNull[0] ?? "string";
      if (nonNull.length < origLen) notes.push("Nullable.");
    }
    if (typeof out.exclusiveMinimum === "number") {
      const bound = out.exclusiveMinimum;
      delete out.exclusiveMinimum;
      const min = integer ? Math.floor(bound) + 1 : bound;
      if (typeof out.minimum !== "number" || out.minimum < min) out.minimum = min;
      if (!integer && out.minimum === bound) notes.push(`Must be greater than ${bound}.`);
    }
    if (typeof out.exclusiveMaximum === "number") {
      const bound = out.exclusiveMaximum;
      delete out.exclusiveMaximum;
      const max = integer ? Math.ceil(bound) - 1 : bound;
      if (typeof out.maximum !== "number" || out.maximum > max) out.maximum = max;
      if (!integer && out.maximum === bound) notes.push(`Must be less than ${bound}.`);
    }
    if (integer && out.maximum === Number.MAX_SAFE_INTEGER) delete out.maximum;
    if (integer && out.minimum === Number.MIN_SAFE_INTEGER) delete out.minimum;
    if (notes.length) {
      const d = typeof out.description === "string" ? out.description : "";
      const missing = notes.filter((s) => !d.includes(s));
      if (missing.length) out.description = [d, ...missing].filter(Boolean).join(" ");
    }
    return out;
  }) as Json;
}

function toOpenApi30Schema(schema: unknown): Json {
  return mapSchema(schema, (n) => {
    const out: Json = { ...n };
    delete out.$schema;
    delete out.propertyNames;
    delete out.$defs;
    delete out.$ref;
    if (typeof out.exclusiveMinimum === "number") {
      out.minimum = out.exclusiveMinimum;
      out.exclusiveMinimum = true;
    }
    if (typeof out.exclusiveMaximum === "number") {
      out.maximum = out.exclusiveMaximum;
      out.exclusiveMaximum = true;
    }
    if ("const" in out) {
      out.enum = [out.const];
      delete out.const;
    }
    if (Array.isArray(out.type)) {
      const types = (out.type as string[]).filter((x) => x !== "null");
      if (types.length !== (out.type as string[]).length) out.nullable = true;
      out.type = types[0] ?? "string";
    }
    if (typeof out.description === "string" && out.description.length > 700) {
      out.description = `${out.description.slice(0, 697)}...`;
    }
    return out;
  }) as Json;
}

function toBedrockSchema(schema: unknown): Json {
  return mapSchema(toOpenApi30Schema(schema), (n) => {
    if (!Array.isArray(n.enum)) return n;
    const out: Json = { ...n };
    const values = (n.enum as unknown[]).map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(", ");
    const note = `One of: ${values}.`;
    const rawDesc = typeof out.description === "string" ? out.description : "";
    if (!rawDesc.includes(note)) {
      const budget = Math.max(0, 700 - note.length - (rawDesc ? 1 : 0));
      const trimmedBase = rawDesc.length > budget ? shorten(rawDesc, budget) : rawDesc;
      out.description = [trimmedBase, note].filter(Boolean).join(" ");
    } else if (rawDesc.length > 700) {
      out.description = shorten(rawDesc, 700);
    }
    delete out.enum;
    return out;
  }) as Json;
}

function shorten(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

class StructuredToolError extends Error {
  readonly payload: { error: string; message: string; issues: Array<{ path: string; message: string }> };

  constructor(payload: { error?: string; message?: string; issues?: Array<{ path: string; message: string }> }) {
    super(payload.message ?? payload.error ?? "Tool error");
    this.payload = {
      error: payload.error ?? "InputError",
      message: payload.message ?? "Invalid tool input",
      issues: Array.isArray(payload.issues)
        ? payload.issues
        : [{ path: "", message: payload.message ?? "Invalid tool input" }],
    };
  }
}

const LOCAL_TOOL_SPECS: readonly ToolSpec[] = factlotTools.filter(
  (t) => !t.name.startsWith("registry_"),
);

const REPORT_TOOL: McpToolDef = {
  name: "report_create",
  title: "Generate Deterministic CRE Report",
  description:
    "Generate a deterministic, client-ready XLSX, PDF, or ICS report from a FactLot calculator or Texas tax-protest tool (recomputed deterministically with zero LLM involvement; returns base64 + SHA-256).",
  inputSchema: portableInputSchema(reportRequestJsonSchema()),
  annotations: {
    title: "Generate Deterministic CRE Report",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
};

const SEARCH_TOOL: McpToolDef = {
  name: "search",
  title: "Search FactLot CRE tools",
  description:
    "Search the FactLot CRE tool catalog (deterministic calculators, canonical fl:* IDs, document verifiers, and Texas tax rules). Returns citable tool IDs for fetch.",
  inputSchema: {
    type: "object",
    required: ["query"],
    properties: {
      query: { type: "string", description: "Search keywords (e.g. 'debt sizing DSCR', 'CAM reconciliation')." },
    },
  },
  outputSchema: {
    type: "object",
    required: ["results"],
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          required: ["id", "title", "url"],
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
          },
        },
      },
    },
  },
  annotations: {
    title: "Search FactLot CRE tools",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

const FETCH_TOOL: McpToolDef = {
  name: "fetch",
  title: "Fetch FactLot CRE tool specification",
  description:
    "Fetch the full specification and portable JSON input schema for a FactLot tool ID returned by search (e.g. 'tool:calc_debt_sizing').",
  inputSchema: {
    type: "object",
    required: ["id"],
    properties: {
      id: { type: "string", description: "Tool identifier returned by search (e.g. 'tool:calc_debt_sizing')." },
    },
  },
  outputSchema: {
    type: "object",
    required: ["id", "title", "text", "url"],
    properties: {
      id: { type: "string" },
      title: { type: "string" },
      text: { type: "string" },
      url: { type: "string" },
      metadata: { type: "object" },
    },
  },
  annotations: {
    title: "Fetch FactLot CRE tool specification",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

export function listLocalTools(): McpToolDef[] {
  const titles = new Map(LOCAL_TOOL_SPECS.map((t) => [t.name, t.title]));
  const coreSchemas = anthropicTools((t) => !t.name.startsWith("registry_")) as Array<{
    name: string;
    description: string;
    input_schema: Json;
  }>;
  return [
    ...coreSchemas.map((t) => {
      const title = titles.get(t.name) ?? t.name;
      return {
        name: t.name,
        title,
        description: t.description,
        inputSchema: portableInputSchema(t.input_schema),
        annotations: {
          title,
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      };
    }),
    REPORT_TOOL,
    SEARCH_TOOL,
    FETCH_TOOL,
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
  if (name === "search") {
    const query = String(args.query ?? "");
    const tokens = query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 1);
    const all = (await listAllMcpTools(cfg)).filter((t) => t.name !== "search" && t.name !== "fetch");
    const scored = all
      .map((t) => {
        const hay = `${t.name} ${t.title} ${t.description}`.toLowerCase();
        let score = 0;
        for (const tok of tokens) {
          if (t.name.toLowerCase().includes(tok)) score += 4;
          if (t.title.toLowerCase().includes(tok)) score += 3;
          if (hay.includes(tok)) score += 1;
        }
        return { t, score };
      })
      .filter((x) => (tokens.length === 0 ? true : x.score > 0))
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
    const chosen = scored.length ? scored.map((s) => s.t) : all.slice(0, 8);
    return {
      results: chosen.map((t) => ({
        id: `tool:${t.name}`,
        title: `${t.title} (${t.name})`,
        url: `https://factlot.com/connect/#${encodeURIComponent(t.name)}`,
      })),
    };
  }

  if (name === "fetch") {
    const rawId = String(args.id ?? "").trim();
    const clean = rawId.replace(/^tool:/, "");
    const found = (await listAllMcpTools(cfg)).find((t) => t.name === clean);
    if (!found) {
      throw new StructuredToolError({
        error: "NotFound",
        message: `No FactLot tool found for id '${rawId}'.`,
        issues: [{ path: "id", message: `Unknown item id: ${rawId}` }],
      });
    }
    return {
      id: `tool:${found.name}`,
      title: `${found.title} (${found.name})`,
      text: `# ${found.title} (${found.name})\n\n${found.description}\n\nInput schema:\n${JSON.stringify(found.inputSchema, null, 2)}`,
      url: `https://factlot.com/connect/#${encodeURIComponent(found.name)}`,
      metadata: { tool: found.name, read_only: found.annotations.readOnlyHint },
    };
  }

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
      if (err instanceof ReportInputError) {
        throw new StructuredToolError({ error: err.code, message: err.message });
      }
      throw err;
    }
  }

  const localSpec = LOCAL_TOOL_SPECS.find((t) => t.name === name);
  if (localSpec) {
    const res = await runToolAsync(name, args);
    if (!res.ok) {
      if (typeof res.error === "object" && res.error !== null) {
        throw new StructuredToolError(
          res.error as { error?: string; message?: string; issues?: Array<{ path: string; message: string }> },
        );
      }
      throw new StructuredToolError({ error: "InputError", message: String(res.error) });
    }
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
      throw new StructuredToolError({ error: "CloudError", message: j.error?.message || `FactLot Cloud HTTP ${r.status}` });
    }
    const text = j.result?.content?.[0]?.text;
    if (j.result?.isError) {
      if (text) {
        try {
          const parsedErr = JSON.parse(text) as { error?: string; message?: string; issues?: Array<{ path: string; message: string }> };
          if (parsedErr && typeof parsedErr === "object") throw new StructuredToolError(parsedErr);
        } catch (err) {
          if (err instanceof StructuredToolError) throw err;
        }
      }
      throw new StructuredToolError({ error: "CloudToolError", message: text || "Remote FactLot Cloud tool returned an error" });
    }
    if (text) {
      try {
        return JSON.parse(text);
      } catch {
        return { text };
      }
    }
    return j.result;
  }

  throw new StructuredToolError({
    error: "UnknownTool",
    message: `Unknown local tool "${name}". To access hosted FactLot Cloud parcel & 10-stakeholder tools, set FACTLOT_API_KEY and FACTLOT_CLOUD_URL.`,
    issues: [{ path: "name", message: `Unknown tool: ${name}` }],
  });
}

export async function handleMcpJsonRpc(
  req: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> },
  cfg: FactLotMcpConfig = {},
): Promise<Record<string, unknown> | null> {
  if (!req || typeof req !== "object" || req.jsonrpc !== "2.0" || typeof req.method !== "string" || !req.method) {
    return {
      jsonrpc: "2.0",
      id: req && typeof req === "object" ? (req.id ?? null) : null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
    };
  }

  if (req.method.startsWith("notifications/") || req.id === undefined) {
    return null;
  }

  const id = req.id;

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: negotiateVersion(req.params?.protocolVersion),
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
      const isObj = output !== null && typeof output === "object" && !Array.isArray(output);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(output) }],
          ...(isObj ? { structuredContent: output } : {}),
          isError: false,
        },
      };
    } catch (err) {
      const payload =
        err instanceof StructuredToolError
          ? err.payload
          : {
              error: "ToolError",
              message: err instanceof Error ? err.message : String(err),
              issues: [{ path: "", message: err instanceof Error ? err.message : String(err) }],
            };
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(payload) }],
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

const CURATED_GPT_ACTIONS = new Set([
  "calc_rent_schedule",
  "calc_net_effective_rent",
  "calc_compare_proposals",
  "calc_percentage_rent",
  "calc_cam_reconciliation",
  "calc_debt_sizing",
  "calc_lease_remeasurement_asc842",
  "calc_walt",
  "calc_npv",
  "calc_irr",
  "calc_renew_vs_relocate",
  "calc_hotel_metrics",
  "calc_dcf_pro_forma",
  "calc_direct_cap",
  "calc_amortization_schedule",
  "calc_equity_waterfall",
  "calc_exchange_1031",
  "calc_multifamily_rent_roll",
  "calc_cam_reconciliation_batch",
  "rules_tx_property_tax_protest_deadline",
  "calc_tx_unequal_appraisal",
  "id_parcel",
  "id_space",
  "id_document",
  "doc_verify_facts",
  "doc_abstract_lease",
  "doc_predicates",
  "fact_package_create",
  "fact_package_verify",
  "report_create",
]);

const CURATED_BEDROCK_AGENTS = new Set([
  "calc_rent_schedule",
  "calc_net_effective_rent",
  "calc_compare_proposals",
  "calc_cam_reconciliation",
  "calc_debt_sizing",
  "calc_dcf_pro_forma",
  "calc_irr",
  "calc_direct_cap",
  "calc_walt",
  "rules_tx_property_tax_protest_deadline",
  "id_parcel",
]);

function buildLocalOpenApi(
  version: "3.0.0" | "3.1.0",
  serverUrl: string,
  profile?: "bedrock",
  operations?: string,
): Json {
  const all = listLocalTools().filter((t) => t.name !== "search" && t.name !== "fetch");
  const isBedrock = version === "3.0.0" && profile === "bedrock";
  const selected =
    operations === "all" || version === "3.1.0"
      ? all
      : isBedrock
        ? all.filter((t) => CURATED_BEDROCK_AGENTS.has(t.name)).slice(0, 11)
        : all.filter((t) => CURATED_GPT_ACTIONS.has(t.name)).slice(0, 30);
  const convert =
    version === "3.0.0" ? (isBedrock ? toBedrockSchema : toOpenApi30Schema) : (s: unknown) => s as Json;
  const paths: Json = {};
  for (const t of selected) {
    paths[`/tools/${t.name}`] = {
      post: {
        operationId: t.name,
        summary: shorten(t.title, 300),
        description: shorten(t.description, 300),
        "x-openai-isConsequential": !t.annotations.readOnlyHint,
        requestBody: {
          required: true,
          content: { "application/json": { schema: convert(t.inputSchema) } },
        },
        responses: {
          "200": {
            description: "Tool result",
            content: { "application/json": { schema: { type: "object", additionalProperties: true } } },
          },
          "400": {
            description: "Invalid input",
            content: {
              "application/json": {
                schema: { type: "object", properties: { error: { type: "string" }, message: { type: "string" } } },
              },
            },
          },
        },
      },
    };
  }
  return {
    openapi: version,
    info: { title: "@factlot/mcp", version: "1.0.0" },
    servers: [{ url: serverUrl }],
    paths,
  };
}

const MAX_BODY_BYTES = 2 * 1024 * 1024;

async function readBodyLimited(req: http.IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > MAX_BODY_BYTES) return null;
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Start Streamable HTTP MCP Server (`--http --port 3333`). */
export function startHttpMcpServer(port = 3333, cfg: FactLotMcpConfig = {}): http.Server {
  const srv = http.createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Last-Event-Id, X-FactLot-Api-Key",
    );
    res.setHeader("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id, MCP-Protocol-Version");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const fwdProto = typeof req.headers["x-forwarded-proto"] === "string" ? req.headers["x-forwarded-proto"].split(",")[0]?.trim() : undefined;
    const hostHeader = typeof req.headers.host === "string" ? req.headers.host : `localhost:${port}`;
    const url = new URL(req.url ?? "/", `${fwdProto || "http"}://${hostHeader}`);
    const pathname = url.pathname;

    if (req.method === "GET" && (pathname === "/health" || pathname === "/")) {
      const tools = listLocalTools();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          server: "@factlot/mcp",
          version: "1.0.0",
          local_tools_count: tools.length,
          protocol_versions: SUPPORTED_MCP_VERSIONS,
        }),
      );
      return;
    }

    if (req.method === "GET" && pathname === "/.well-known/mcp.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          schema_version: "2025-12-11",
          name: "FactLot CRE MCP Server",
          identifier: "@factlot/mcp",
          transports: [{ type: "streamable-http", url: `${url.origin}/mcp` }],
        }),
      );
      return;
    }

    if (req.method === "GET" && pathname === "/openapi.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(buildLocalOpenApi("3.1.0", url.origin)));
      return;
    }

    if (req.method === "GET" && pathname === "/openapi-3.0.json") {
      const profile = url.searchParams.get("profile") === "bedrock" ? "bedrock" : undefined;
      const operations = url.searchParams.get("operations") ?? undefined;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(buildLocalOpenApi("3.0.0", url.origin, profile, operations)));
      return;
    }

    if (req.method === "POST" && pathname.startsWith("/tools/")) {
      const toolName = decodeURIComponent(pathname.slice("/tools/".length));
      const raw = await readBodyLimited(req);
      if (raw === null) {
        res.writeHead(413, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "PayloadTooLarge" }));
        return;
      }
      let args: Record<string, unknown> = {};
      if (raw.trim()) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
        } catch {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "InvalidJSON", message: "Request body must be valid JSON" }));
          return;
        }
      }
      const headerKey =
        typeof req.headers["x-factlot-api-key"] === "string" ? req.headers["x-factlot-api-key"] : undefined;
      try {
        const result = await executeMcpTool(toolName, args, { ...cfg, apiKey: headerKey || cfg.apiKey });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, tool: toolName, result }));
      } catch (err) {
        const payload =
          err instanceof StructuredToolError
            ? err.payload
            : { error: "ToolError", message: err instanceof Error ? err.message : String(err) };
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, tool: toolName, ...payload }));
      }
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/v1/providers/")) {
      const provider = pathname.slice("/v1/providers/".length);
      const callable = listLocalTools().filter((t) => t.name !== "search" && t.name !== "fetch");
      const map: Record<string, unknown> = {
        anthropic: {
          provider: "anthropic",
          tools: callable.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema })),
        },
        "openai-chat": {
          provider: "openai-chat",
          tools: callable.map((t) => ({
            type: "function",
            function: { name: t.name, description: t.description, parameters: t.inputSchema },
          })),
        },
        "openai-responses": {
          provider: "openai-responses",
          tools: callable.map((t) => ({
            type: "function",
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
            strict: false,
          })),
        },
        gemini: {
          provider: "gemini",
          tools: [
            {
              functionDeclarations: callable.map((t) => ({
                name: t.name,
                description: shorten(t.description, 500),
                parameters: toGeminiSchema(t.inputSchema),
              })),
            },
          ],
        },
        "bedrock-converse": {
          provider: "bedrock-converse",
          toolConfig: {
            tools: callable.map((t) => ({
              toolSpec: { name: t.name, description: t.description, inputSchema: { json: t.inputSchema } },
            })),
          },
        },
      };
      if (provider in map) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(map[provider]));
        return;
      }
    }

    if ((req.method === "GET" || req.method === "DELETE") && pathname === "/mcp") {
      res.writeHead(405, { "content-type": "application/json", allow: "POST, OPTIONS" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32000, message: "Method Not Allowed: use POST /mcp" },
        }),
      );
      return;
    }

    if (req.method === "POST" && (pathname === "/mcp" || pathname === "/")) {
      const raw = await readBodyLimited(req);
      if (raw === null) {
        res.writeHead(413, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Payload Too Large" } }));
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
        return;
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" } }));
        return;
      }
      const rpcReq = parsed as {
        jsonrpc?: string;
        id?: string | number | null;
        method?: string;
        params?: Record<string, unknown>;
      };
      if (rpcReq.method === "server/discover" || req.headers["mcp-protocol-version"] === "2026-07-28") {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpcReq.id ?? null,
            error: {
              code: -32000,
              message:
                "Bad Request: Unsupported protocol version: 2026-07-28 (supported versions: 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05)",
            },
          }),
        );
        return;
      }
      try {
        const headerKey =
          typeof req.headers["x-factlot-api-key"] === "string" ? req.headers["x-factlot-api-key"] : undefined;
        const reply = await handleMcpJsonRpc(rpcReq, { ...cfg, apiKey: headerKey || cfg.apiKey });
        if (!reply) {
          res.writeHead(202);
          res.end();
          return;
        }
        const headers: Record<string, string> = { "content-type": "application/json" };
        if (rpcReq.method === "initialize") {
          const proto = (reply.result as { protocolVersion?: string } | undefined)?.protocolVersion;
          if (proto) headers["MCP-Protocol-Version"] = proto;
        }
        res.writeHead(200, headers);
        res.end(JSON.stringify(reply));
      } catch (err) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpcReq.id ?? null,
            error: { code: -32603, message: err instanceof Error ? err.message : "Internal error" },
          }),
        );
      }
      return;
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "Not found" }));
  });

  srv.listen(port);
  return srv;
}
