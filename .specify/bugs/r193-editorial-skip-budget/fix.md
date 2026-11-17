# R193 implementation and handoff

- Owner file: `specs/036-storefront-admin-confidence/tasks.md`.
- Budget: `src/lib/article-agent-budget.server.ts` only reclaims legacy product `status=skipped` AND `detail=no_sourced_product_candidate`. Every other consumed or failed AI attempt counts toward durable daily cap.
- Hub generation: `src/lib/article-editorial-autopilot.server.ts` defaults to five daily **attempts**, optional env max ten; does not alter source/quality gates or manually authored bodies.
- Restore `src/integrations/supabase/previewAuthStorage.ts` trusted A->B->A guard from baseline R192, because newest Lovable bot removed it again.
- Tests: `036-article-agent-memory-weekly.test.ts`, `036-article-autopilot-lifecycle.test.ts`, `036-r186-editorial-autopilot.test.ts`; 21/21 initial focused passing. Additional A->B->A and protected compile/security pending.
- Long-term demand and international role/factual evidence integration: `docs/agents/ILWIR_AUTOPILOT_SEO_AEO_GEO.md`.
- Must retain actual production per-hour `article_agent_runs` receipts, no manual content writes, no extra publication claims.
