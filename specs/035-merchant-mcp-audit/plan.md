# Spec 035 — Technical plan

## Phase A: enumerate and clarify
- Read connected tool metadata, GitHub Spec Kit and OpenAI/OWASP MCP guidance.
- Review all 157 tools, role descriptions, schemas, markers, side-effect warnings and intended actor. Produce per-tool table, not an assertion that every call succeeded.
- Reproduce real catalog and shipping inconsistencies via read-only MCP, not ad hoc production SQL mutation.

## Phase B: design safe commerce changes
- Role-checked MCP-only tools, strict Zod inputs and curated price update schema. No generic service-role arbitrary UPDATE.
- Review SQL transactions executed only through service-role RPC, with actor has_role guard, row locks, exact expected snapshot, unique audit idempotency key, rollback on any exception, and safe errors.
- Price snapshot: product, 3 packages, 30 variants, matching code and UUIDs. Price inputs in cents and sale discounts unaffected.
- Shipping snapshot: all six existing rates (and new supported region rows). Outcome for current owner request: only MY=0/no threshold; preserve remaining rates. Later edit SG/ID/TH/BN/INTL independently via the same preview/confirm tool, with optional free-above threshold and server-authoritative quote. No hardcoded MY-only guard.
- Check product/cart/quote consistency, digital-only exceptions, existing order FKs, historical shipping orders, per-region server rates and country dropdown filtering before confirmation.
- Treat screenshots/HTML as evidence, not authoritative price or auth source.

## Phase C: implementation
- Existing MCP store_set_variants preview/confirm already applied owner prices to 30 variant rows. Audit 4ba7e113-67ff-4c80-8429-77e76707d420.
- New SQL migration for merchant-kit and independent per-region shipping-rate RPCs (DDL only), new MCP handlers, registration, checkout country options, unit and disposable PostgreSQL tests.
- New tools become callable from ChatGPT only after GitHub push, Lovable deployment, database migration and client registry refresh.
- Keep unrelated edits and untracked QA scripts untouched. Run sessions-core, TypeScript and full protected main push guard; no local production build.

## Phase D: release and verification
- On deployment, confirm exact source SHA, migration installed (both callable RPCs) and refreshed MCP tool schema.
- Use kit tool preview then confirm through ILWIR MCP with exact owner targets; read back product+packages+variants and frontend size/price for 375/493/desktop.
- Use shipping MCP preview then confirm only MY=0/no threshold; read back all rate rows (foreign unchanged), verify zero shipping at RM35 and RM110, configured SG/ID/TH/INTL quotes and digital-only behavior.
- Test URL import to draft (dry_run), media list and safe add preview with owner-held image rights, five-pillar copy draft, SEO feed diagnosis, preview then publish only when authorized.
- Only isolated QA handles payment/refund/order/lineup/WhatsApp mutations; otherwise safe reads and screenshots.
- For every MCP tool record NOT_TESTED / PASS / FAIL and build targeted non-destructive, mocked or disposable integration coverage.
- Do not claim always-online; monitor endpoint, auth, error rates, latency and reconnect flow.
