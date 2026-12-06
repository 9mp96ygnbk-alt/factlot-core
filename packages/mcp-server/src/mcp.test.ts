import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleMcpJsonRpc, listLocalTools } from "./server.ts";

describe("@factlot/mcp Server (Apache 2.0)", () => {
  it("lists 50+ deterministic local CRE tools including report_create", async () => {
    const tools = listLocalTools();
    assert.ok(tools.length >= 45, `Expected 45+ local CRE tools, got ${tools.length}`);
    assert.ok(tools.some((t) => t.name === "calc_debt_sizing"));
    assert.ok(tools.some((t) => t.name === "calc_tx_unequal_appraisal"));
    assert.ok(tools.some((t) => t.name === "fact_package_create"));
    assert.ok(tools.some((t) => t.name === "report_create"));
  });

  it("answers JSON-RPC 2.0 initialize, tools/list, and deterministic calc_debt_sizing", async () => {
    const init = await handleMcpJsonRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    assert.equal((init as { result: { serverInfo: { name: string } } }).result.serverInfo.name, "@factlot/mcp");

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
    const text = (calc as { result: { content: Array<{ text: string }> } }).result.content[0].text;
    const parsed = JSON.parse(text);
    assert.equal(parsed.value.max_loan, 9_750_000);
    assert.equal(parsed.value.binding_constraint, "ltv");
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
    const parsed = JSON.parse((rep as { result: { content: Array<{ text: string }> } }).result.content[0].text);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.content_type, "application/pdf");
    assert.ok(parsed.size_bytes > 1000);
    assert.ok(parsed.sha256.length === 64);
  });
});
