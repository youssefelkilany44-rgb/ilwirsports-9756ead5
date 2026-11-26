# Implementation plan — continuation, not Phase A restart
Preserve existing TanStack Start, React, Supabase/PostgreSQL, Cloudflare, Lovable architecture. Use existing service boundaries. See master sections 4, 7–14; existing shared bus STATE.md and ACCEPTANCE_MATRIX.md; Spec 036/037 ledgers unchanged.
## Detailed Implementation Plan
- Batch 1 (FR-01/05): integrate Agent01 real SDK foundation; resolve shared preview-auth regression; independently run focused SDK, registry, permission, race and required guard checks. No schema dependency for this independent batch. Modify src/lib/mcp/index.ts, _telemetry.ts and existing preview auth; new domain registry and guidance tools from Agent01; test actual registered handlers.
- Batch 2 (FR-02): Agent02 canonical commerce changes; verify exact replay concurrency with two independent native PG sessions, RLS/grants, old client compatibility. Do not apply SQL until reviewed.
- Batch 3 (FR-03): Agent03 domain module, media and theme drafts/publish/restore; use existing authorized services, approved isolated QA.
- Batch 4 (FR-02): checkout and digital entitlement vertical journeys; sandbox and immutable totals.
- Batch 5 (FR-04): Agent04 idempotent product event, automation, SEO and report flows, safe production migration after isolated tests and object preflight.
- Batch 6: all remaining named and behavioral requirements; convergence cycles per agent. Agent01 owns registry and shared auth. Agent05 owns integration-only corrections, release gates, SQL apply, QA.
No local production builds. Serialize heavy tests. Current shared integration branch; each safe batch independently reviewed. No main push without full PRE-PUSH GUARD: OK. No Lovable AI editor. Rollback by protected forward revert and compatible schema compensation, no destructive database reset.
