# Implementation Plan: Release Journey Closure
**Branch**: `fix/017-launch-blockers` | **Date**: 2026-10-13 | **Spec**: [spec.md](spec.md)

## Summary
Frontier Phase A compiles this package and closes the current scoped review with REQUEST CHANGES. Fast Phase B repairs proven gaps and reconciles every captured historical obligation. Frontier Phase C independently reviews the final candidate, including PARKED rulings. Fast Phase D runs V5 whole-app acceptance after owner Publish. No broad implementation in Phase A; no automatic model switching.

## Technical Context
- Language/platform: TypeScript, React 19, TanStack Start/Router/Query v5, Cloudflare Workers, Supabase/Postgres RLS, Tailwind, Capacitor.
- Existing payment rail: HitPay sandbox plus manual DuitNow. Never enable live payment through this plan.
- Tests: installed Vitest `unit` project, happy-dom, Testing Library, Playwright; memory-heavy PGlite suites run serially. Managed Node: `C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`.
- Source checkpoint: `921ec5a97ef7f5344c61b45d837656de2e6edb72`, 13 ahead/0 behind CACHED main; October 13 live observation recorded `fc74cde16b855ef996cfb65f1156ef6b1442ef59`; it is historical, not a fresh October 14 check. Fresh remote fetch and published identity remain release prerequisites.
- Dirty recovery: `src/test/support-chat-attribution.test.tsx` has executing React tests from interrupted worker; production SupportChat unchanged. No trustworthy RED/GREEN output retained. Recover, do not discard. Public JSON/reports/routeTree and unrelated untracked evidence remain untouched.
- Scope: 204 unchecked source rows captured in open-ledger.json, not 204 verified missing features. Numbered specs 001–019 plus ancillary ledgers; spec 017 and several ancillary directories lack tasks.md and require a document-level requirement inventory, not a fabricated zero-open declaration.
- Constraints: one writer, read-only reviews, serial tests, no local builds; owner gates for production DDL/catalog writes/publication/bulk messaging; never secrets or row PII in evidence; no destructive git commands.

## Constitution Check
PASS at design level: one pricing/fulfilment authority, RLS/column grants preserved, owner-gated mutations, no fabrication, source/live separation, truthful customer states, no unrelated redesign. Runtime failures remain implementation gates, not constitution violations concealed by a checkbox. Existing no-local-build law controls generic build instructions; require off-machine build evidence. No unjustified exceptions.

## Project Structure
`specs/020-release-journey-closure/`: spec.md, plan.md, research.md, data-model.md, tasks.md, open-ledger.json, legacy-task-cards.md, checklists/, contracts/, quickstart.md, phase-b-prompt.md, phase-c-review.md, phase-d-v5-prompt.md, analyze.md.
Owning app surfaces remain `src/lib`, `src/components`, `src/routes`, `src/test`; forward-only migrations in `supabase/migrations` only if a verified obligation needs schema changes. No scaffolding/framework replacement.

## Bounded Repair Design (Phase B)
### I1 — projection parity, not a copied predicate
`src/lib/cart.functions.ts:20–30,77,102–106` resolves all capability columns. `src/lib/commerce-quote.server.ts:115` omits them before `resolveProductCapabilities`; gift projection at ~246 does too. Include the existing five atom columns in the authoritative product projections (prove schema through existing migration/types and live catalog metadata where available). Make preview consume the same full-row resolver with preorder semantics rather than a second hand-built interpretation. Do not rewrite immutable historical quotes or relax refused capability combinations. Preserve physical/free override, stock gates, inventory projection and guest power-up refusal.
Tests must execute `getCart` and `resolveCommerceQuote` with projection-aware boundary fakes: fields not selected must actually be omitted. Assert shipping and delivery parity for digital default, physical default, physical valid none override, preorder, mixed, absent legacy fields, rejected atom and gift line. Extend existing cart/quote suites; remove reliance on locally copied allDigital as proof.

### I2 — generated support context versus authored draft
`src/components/support/SupportChat.tsx` seeds only during bootstrap; contact route can change `order/topic` without remount. Separate context lifecycle from thread bootstrap. Track generated suggestion ownership explicitly: untouched generated text can update/remove when context changes; any user edit (even restoring same text) is authored. Clear/send must not reseed on realtime events; existing typed drafts survive rerenders. Fresh empty thread retains existing first-message prefix contract. Thread/account changes must not leak draft/context from another identity. Use recovered executing tests, no source regex-only proof.

### I3 — attribution follows the sender set
Load unknown colleague sender names when messages change, ADMIN view only. Stable unique colleague IDs, batch lookup, bounded caching/no repeated query loops, cancel stale results on thread/identity/role changes. Failed lookup must not invent a name; log a fixed safe diagnostic without ID/address/body and keep a safe generic label. Customer path never queries staff profiles or renders personal names. Alignment remains sender_id, not role. Tests cover initial/realtime colleagues, multiple colleagues, self/user messages, failures, stale responses and customer privacy.

### T3b — receipt lifetime
Use the already-passed Workers fetch `ctx.waitUntil`, not the unset global `__cfCtx`. Research.md documents official request-lifetime semantics. Preferred integration: a small server-only request-scoped context helper using supported `node:async_hooks` AsyncLocalStorage; wrap the existing fetch handling in its scope, keeping retries/error paths inside and preserving `env/ctx`. Free-claim registers the existing caught send promise before racing the 3-second budget. Context-less local runtime explicitly reports unsupported continuation while retaining bounded response; never silently call it durable. No new dependency or broad global mutation. Gate this with executing concurrent-request isolation and wrapper tests plus off-machine build; if installed runtime cannot support it, stop that slice with concrete evidence and escalate a design delta to Phase C instead of guessing imports. Official global import alternative remains unverified and is not the chosen design.
`17753a8c1` already fixes admin free-guest resend account copy: verify, do not redo. Keep paid-guest snapshot byte-identical. Fix no-link guest heading/body contradiction only if executing template proof confirms it.

### Suppression diagnostics
`src/lib/email-templates/send-email.ts` already returns `{sent:false,reason:'recipient_suppressed'}`. `src/lib/email/send.server.ts:190–197` discards that reason from `email_send_log.error_message`. Persist a bounded safe reason from the verified result shape; do not infer bounce versus unsubscribe unless supplied by authoritative data. Keep return compatibility or change it with all consumers covered. No suppression-list clearing, no unsolicited resend. Test suppressed/sent/failed/provider-retry paths and QA recipient guard.

## All-Obligation Closure Strategy
1. `open-ledger.json` is the frozen exact source inventory; legacy-task-cards.md gives per-row objective/provenance/routing and execution disposition.
2. For each row, verify current owning code/evidence at the named scope. Classify VERIFIED_COMPLETE / DUPLICATE / SUPERSEDED / SOURCE_GAP / RUNTIME_GAP / OWNER_BLOCKED / PRODUCT_DECISION / FUTURE_NON_LAUNCH.
3. Code changes only for a proven SOURCE_GAP with an execution card containing exact files, RED reproduction, minimal repair, negative tests, security boundary and proof. Original spec/plan/contracts remain authority. This is implementation triage, not permission to rewrite specs or invent product decisions.
4. Missing-ledger folders and checked Phase E/safety-critical requirements get coverage review too: source-only ticks are not readiness. Future reveal-code/link, product-block authoring or pricing policies need original spec/product authority; if absent record a product gate instead of quietly building new product types.
5. Duplicate fixes reused by multiple rows share one evidence record. Reconcile old baseline pins and migration filenames through actual source/live objects, not rerunning old SQL or branch creation.

## Dependencies and Phase Ownership
- Phase A outputs are planning-ready only.
- B: recover → RED/GREEN I1 → I2/I3 → T3b/mail → ledger closure batches → local gates/converge → feature checkpoints.
- C: final whole-branch review and security/data review; max five fix loops, fast model fixes, frontier reviews only deltas. No more implementation dispatched before manual switch.
- Ship: fresh fetch + no divergent main, preview-auth A-B-A guard, required pre-push guard, remote SHA readback. Main push only after C approval. Owner applies specifically approved before-Publish DDL and publishes; after-Publish jobs follow runbook order.
- D: fast testing role consumes phase-d-v5-prompt.md, no code/SQL mutations while testing; findings return to B, then scoped C, Publish and re-run affected D cases.

## Quality and Usage Gates
- Read only current task package, owning files and relevant cited memory. Load 1–3 relevant skills plus expert, not 900 skills. Read-only breadth can use lite; correctness/security review uses frontier. No parallel writers/tests.
- Current baseline 31 failures/17 files is historical and must be reproduced or evidence-bound. Full suite and typecheck not yet proven on current candidate. OOM/partial shard is NOT_RUN/UNVERIFIED, never PASS. Owner frees memory; agent must not close apps/WSL without approval.
- UI: 320/375/414/768/1440 widths where relevant; mobile controls nominal 44×44, named keyboard actions, restrained obsidian/graphite/emerald/gold, 7 locales and ar/ur RTL. No fake trust signals or manipulative conversion promises.
- Expert/skill routing is in tasks.md and verified against disk; uninstalled workflows get an explicit senior-engineer fallback rather than fictitious invocation.

## Complexity Tracking
No new abstraction except the bounded request-local continuation seam needed to avoid cross-request globals. No generic job/event framework, new schema or dependencies by default. Production build is deliberately off-machine under owner law, not omitted from release verification.
