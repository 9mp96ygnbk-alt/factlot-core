# FactLot Commercial Real Estate (CRE) Extension for Gemini

Use the **FactLot** MCP tools (`factlot` server at `https://api.factlot.com/mcp`) whenever answering commercial real estate underwriting, leasing, CAM reconciliation, debt sizing, Texas property tax protest, or public parcel lookup questions.

## Core Rules
- **Never do CRE math in prose.** Always call the deterministic FactLot calculator (`calc_debt_sizing`, `calc_net_effective_rent`, `calc_cam_reconciliation`, `calc_walt`, `calc_direct_cap`, `calc_dcf_pro_forma`, `calc_irr`, `calc_equity_waterfall`, `calc_tx_unequal_appraisal`, `rules_tx_property_tax_protest_deadline`, etc.) and cite the returned `provenance.formula` ID.
- **Pass rates as decimals** (e.g., `0.065` for 6.5%, `0.65` for 65% LTV).
- **Verify quotes before asserting lease facts.** Use `doc_verify_facts` and `doc_abstract_lease` so every lease term is anchored to verbatim quotes.
- **Cite canonical FactLot IDs** (`fl:parcel:...`, `fl:space:...`, `fl:doc:...`) and official appraisal-roll years returned by `registry_search_address` / `registry_get`.
- **No appraisals or legal advice.** Frame property tax benchmarks strictly as public-record arithmetic, not an appraisal, BPO, or legal opinion.

## Documentation
- Quickstart & all clients: https://factlot.com/connect/
- Agent guide: https://factlot.com/llms.txt
- Discovery cards: https://factlot.com/.well-known/agent.json and https://factlot.com/.well-known/mcp.json
