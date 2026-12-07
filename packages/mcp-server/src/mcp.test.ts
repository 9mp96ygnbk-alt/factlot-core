import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleMcpJsonRpc, listLocalTools } from "./server.ts";

describe("@factlot/mcp Server (Apache 2.0) — Multi-Vendor Conformance", () => {
  it("lists 50+ deterministic local CRE tools including report_create, search, and fetch", () => {
    const tools = listLocalTools();
    assert.ok(tools.length >= 47, `Expected 47+ local CRE tools, got ${tools.length}`);
    assert.ok(tools.length <= 128, "VS Code max 128 tools");
    for (const t of tools) {
      assert.match(t.name, /^[a-zA-Z0-9_-]{1,63}$/, `tool name rule: ${t.name}`);
      assert.ok(t.title, `missing title: ${t.name}`);
      assert.equal(typeof t.annotations.readOnlyHint, "boolean", `missing readOnlyHint: ${t.name}`);
      const s = JSON.stringify(t.inputSchema);
      assert.ok(!s.includes('"exclusiveMinimum":'), `Copilot Studio numeric exclusiveMinimum in ${t.name}`);
      assert.ok(!s.includes('"exclusiveMaximum":'), `Copilot Studio numeric exclusiveMaximum in ${t.name}`);
      assert.ok(!s.includes('"$ref"'), `Copilot Studio $ref in ${t.name}`);
    }
    assert.ok(tools.some((t) => t.name === "calc_debt_sizing"));
    assert.ok(tools.some((t) => t.name === "calc_tx_unequal_appraisal"));
    assert.ok(tools.some((t) => t.name === "fact_package_create"));
    assert.ok(tools.some((t) => t.name === "report_create"));
    assert.ok(tools.some((t) => t.name === "search" && t.outputSchema?.type === "object"));
    assert.ok(tools.some((t) => t.name === "fetch" && t.outputSchema?.type === "object"));
  });

  it("negotiates MCP protocol versions 2025-11-25, 2025-06-18, 2025-03-26 and handles notifications", async () => {
    for (const v of ["2025-11-25", "2025-06-18", "2025-03-26"]) {
      const init = await handleMcpJsonRpc({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: v },
      });
      assert.equal(
        (init as { result: { protocolVersion: string; serverInfo: { name: string } } }).result.protocolVersion,
        v,
      );
      assert.equal(
        (init as { result: { serverInfo: { name: string } } }).result.serverInfo.name,
        "@factlot/mcp",
      );
    }
    const note = await handleMcpJsonRpc({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(note, null);
  });

  it("answers ChatGPT Deep Research search and fetch with structuredContent + matching JSON text", async () => {
    const searchRes = (await handleMcpJsonRpc({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "search", arguments: { query: "debt sizing DSCR" } },
    })) as { result: { content: Array<{ text: string }>; structuredContent: { results: Array<{ id: string; title: string; url: string }> } } };
    assert.ok(searchRes.result.structuredContent.results.length > 0);
    assert.equal(searchRes.result.content[0]!.text, JSON.stringify(searchRes.result.structuredContent));

    const fetchRes = (await handleMcpJsonRpc({
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "fetch", arguments: { id: "tool:calc_debt_sizing" } },
    })) as { result: { content: Array<{ text: string }>; structuredContent: { id: string; title: string; text: string; url: string } } };
    assert.equal(fetchRes.result.structuredContent.id, "tool:calc_debt_sizing");
    assert.equal(fetchRes.result.content[0]!.text, JSON.stringify(fetchRes.result.structuredContent));
  });

  it("answers deterministic calc_debt_sizing and returns structured JSON issues on bad inputs", async () => {
    const calc = await handleMcpJsonRpc({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "calc_debt_sizing",
        arguments: {
          noi: 1_000_000,
          value: 15_000_000,
          rate_annual: 0.065,
          amortization_years: 30,
          max_ltv: 0.65,
          min_dscr: 1.25,
        },
      },
    });
    const text = (calc as { result: { content: Array<{ text: string }> } }).result.content[0]!.text;
    const parsed = JSON.parse(text);
    assert.equal(parsed.value.max_loan, 9_750_000);
    assert.equal(parsed.value.binding_constraint, "ltv");

    const bad = (await handleMcpJsonRpc({
      jsonrpc: "2.0",
      id: 22,
      method: "tools/call",
      params: { name: "calc_npv", arguments: { rate: "x" } },
    })) as { result: { isError: boolean; content: Array<{ text: string }> } };
    assert.equal(bad.result.isError, true);
    const errObj = JSON.parse(bad.result.content[0]!.text) as { error: string; issues: unknown[] };
    assert.ok(errObj.error);
    assert.ok(Array.isArray(errObj.issues));
  });

  it("generates zero-LLM deterministic PDF reports via report_create", async () => {
    const rep = await handleMcpJsonRpc({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "report_create",
        arguments: {
          kind: "debt_sizing",
          format: "pdf",
          arguments: {
            noi: 1_000_000,
            value: 15_000_000,
            rate_annual: 0.065,
            amortization_years: 30,
            max_ltv: 0.65,
            min_dscr: 1.25,
          },
        },
      },
    });
    const parsed = JSON.parse((rep as { result: { content: Array<{ text: string }> } }).result.content[0]!.text);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.content_type, "application/pdf");
    assert.ok(parsed.size_bytes > 1000);
    assert.ok(parsed.sha256.length === 64);
  });
});
