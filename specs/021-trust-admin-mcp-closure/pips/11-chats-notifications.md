# PIP 11 — Chats, Notifications, Email, Push, Ask ILWIR & Connect
Pairs with prds-v2/11-chats-notifications.md · Version 2.0 · 2026-10-17
Plan only; no messages, push tests, email sends, connector mutations, app edits or production writes performed.
Root: D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Pin facts/roles/delivery layers | MSG-FR-01..16 | 021 planning | Source/runtime contradictions and exact seams recorded | QA access |
| P1 | Recipient parity and existing reliability proof | MSG-FR-01..07/14/16 | 021 recipient fix; broader next 024 | Union/dedupe test, actor isolation, truthful delivery | Club migration + approved sends |
| P2 | Canonical Ask-open setup and role task guides | MSG-FR-10..13 | next 024 | Fresh-navigation guide, consent/read/revoke, user/staff separation | Scope and real connector test |
| P3 | Responsive actual companion and safe snapshot | MSG-FR-08/09/15 | next 024 | Real pending/result/readback, no worship data | Provider/product decision |
| P4 | Independent delivery/browser/device acceptance | MSG-FR-01..16 | 021 scoped; next 024 broader | Measured screens and independently labeled delivery evidence | Publish + device/inbox |
- Owner C1/C2/D2/D4/K1/K2 each has a named work item and proof; none is “covered” solely by generic chat requirements.
- Store MCP G1–G10 implementation is owned elsewhere; this plan consumes its typed audited authority and existing importer.

## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
- Read PRD 11 sections 10/12/18 and preserve separate in-app/provider/reception states.
- Pin HEAD/dirty baseline; no reset, broad staging or modification of another writer's app work.
- Inspect current Chats/Requests hub source; do not implement old Sessions/Host/DM top tabs without reconciling category semantics.
- Inspect session_chat_messages/session_chat_reads and actual RLS, not only historical session_messages names.
- Probe admin recipient variants .eq(role,admin) and .in(role,[admin,super_admin]); this helper already unions both roles in source.
- Search ai_coach_snapshots plus coachSnapshot/coach_snapshot before claiming snapshot backing exists or is absent; current source search finds types only.
- Read actual runAskActionFn and registry execution; Ask pill has real action calls and must not be replaced with a fake conversational mock.
- Read ReminderCompanionCard separately; a local personality preview is not server-backed snapshot generation or delivered personality evidence.
- Verify callback/consent ownership under PRD 01 and store import authority before adding setup guidance.
- Approved accounts: QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3; Pro remains BLOCKED.
- Owner must approve real send/test recipient/device and connector authorization/revocation tests; no password/secret is included in artifacts.
- No external AI model or paid voice entitlement is assumed; any provider-backed expansion requires scope/privacy approval.

## 2. Phases (ordered; each phase)
### Phase P0 — Separate source, delivery and capability claims
- Goal: establish honest baseline before edits; FRs MSG-FR-01..16; Release 021 planning.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 0.1 | Inventory delivery and role seams | src/lib/notify.server.ts; src/lib/notify-admins.server.ts; src/lib/push-test.functions.ts | Record enqueue/provider/reception distinctions and current union helper | Proposed src/test/021-notification-role-baseline.test.ts; npx vitest run src/test/021-notification-role-baseline.test.ts | search-first; security-review |
| 0.2 | Inventory assistant implementations | src/components/ask-ilwir/FloatingAskPill.tsx; src/components/profile/ReminderCompanionCard.tsx; src/lib/ask-ilwir/actions.functions.ts | Distinguish actual registry execution, marketing and missing snapshot consumers | Proposed src/test/024-companion-boundaries.test.ts; npx vitest run src/test/024-companion-boundaries.test.ts | testing-reality-checker; engineering-backend-architect |
- Data/migration: no production query/write required for baseline source inventory; later catalog probes need approved read-only scope.
- Exit: no blanket “Ask absent” or “delivery guaranteed” statement; exact owner lineage attached to proposed test cases.
- Rollback: none beyond scoped documentation/test patch; preserve all unrelated work.
- Risk: regex-only tool-count/snapshot checks cannot prove execution; behavioral tests and live proof remain necessary.
### Phase P1 — Recipient correctness and reliability regression
- Goal: close 021 admin parity and verify existing boundaries; FRs MSG-FR-01..07/14/16; Release 021 only for MSG-FR-07, broader next 024.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 1.1 | Verify union/dedupe at every changed fan-out | src/lib/notify-admins.server.ts; src/lib/notify.server.ts | Preserve existing union, update only remaining proven literal-role recipients through canonical helper | Proposed src/test/021-admin-recipient-parity.test.ts; npx vitest run src/test/021-admin-recipient-parity.test.ts | security-review; react-testing |
| 1.2 | Exercise actor-scoped full inbox and cursor | src/lib/chat-inbox-pages.ts; src/lib/chats-unread-snapshot.ts; src/hooks/use-visible-chat-read.ts | More than page limit, actor switch and monotonic read controls; no capped history total | Proposed src/test/024-chat-actor-unread.test.ts; npx vitest run src/test/024-chat-actor-unread.test.ts | postgres-patterns; react-testing |
| 1.3 | Preserve registration and timestamp truth | src/components/notifications/PushSubscribeCard.tsx; src/lib/push-test.functions.ts; src/lib/fcm.ts | Persisted token before enabled; provider-accepted copy distinct from device reception; preserve platform/stamp guards | Proposed src/test/024-push-truth.test.tsx; npx vitest run src/test/024-push-truth.test.tsx | testing-api-tester; better-writing |
| 1.4 | Prove domain event/channel independence | src/lib/notify.server.ts; src/lib/email/send.server.ts; src/routes/api.public.push-dispatch.ts | Use actual registered dispatch path after verifying filename; stable event/recipient/channel idempotency, no settlement rollback | Proposed src/test/024-delivery-isolation.test.ts; npx vitest run src/test/024-delivery-isolation.test.ts | engineering-backend-architect; security-review |
| 1.5 | Preserve SupportChat scoped draft/name lifecycle | src/components/support/SupportChat.tsx; src/routes/settings.support.contact.tsx; src/routes/_tabs.chats_.admin-support.tsx | Retain authored/cleared draft, correct sender attribution and scope-generation guard | Proposed src/test/024-support-lifecycle.test.tsx; npx vitest run src/test/024-support-lifecycle.test.tsx | react-testing; testing-reality-checker |
- Exact dispatch file must be confirmed against route tree before edits; do not create a parallel endpoint when filename differs.
- Club-chat schema is owner-gated: inspect supabase/migrations/20260904120000_club_chat_schema.sql and actual target catalog before claiming live readiness.
- Data/migration: changes only if behavioral/catalog evidence requires them; forward-only/idempotent, lock_timeout≤8s, owner applies.
- Exit 021: admin-only and super_admin-only recipients work; dual-role user gets one logical notice; scoped staff does not gain global authority.
- Exit next 024: actor/unread, timestamp, push and SupportChat tests plus permitted runtime evidence; preserve historical unverified cases.
- Negative control: remove super_admin from recipient fixture or regress cursor update; tests must fail before intended code restored.
- Rollback: revert scoped recipient patch without changing role hierarchy; pause broken dispatch channel rather than roll back settled payments.
- Risk: in-app success or provider message ID is not actual inbox/device receipt; label layers explicitly.
### Phase P2 — Ask-open setup and safe user/staff guides
- Goal: fulfill D2/D4/K1/K2 with reachable actual behavior; FRs MSG-FR-10..13; Release next 024-companion-messaging.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 2.1 | Route Connections into fresh Ask-open state | src/routes/settings.account.connections.tsx; src/routes/ask-ilwir.tsx; src/components/ask-ilwir/FloatingAskPill.tsx | Strict chat=open/setup=assistant search opens conversation/setup from cold and mounted navigation | Proposed src/test/024-ask-open-navigation.test.tsx; npx vitest run src/test/024-ask-open-navigation.test.tsx | frontend-patterns; react-testing |
| 2.2 | Consolidate guided setup/legacy entries | src/routes/connect.tsx; src/routes/ask-ilwir.connect.tsx; proposed src/lib/ask-ilwir/connect-guide.ts | One guide model with platform step, copy/manual fallback, external browser and consent/read/revoke state | Proposed src/test/024-connect-guidance.test.tsx; npx vitest run src/test/024-connect-guidance.test.tsx | design-ux-architect; accessibility |
| 2.3 | Make status identity-safe and verifiable | src/lib/mcp-connect.functions.ts; src/lib/mcp-connection.functions.ts; src/routes/ask-ilwir.tsx | User/client scoped cache and unknown/error state; correlate fresh successful own-account safe read | Proposed src/test/024-connect-status-isolation.test.ts; npx vitest run src/test/024-connect-status-isolation.test.ts | security-review; mcp-server-patterns |
| 2.4 | Add separate user/staff task recipes | src/lib/ask-ilwir/registry.ts; src/lib/ask-ilwir/actions.functions.ts; src/routes/ask-ilwir.connect.tsx | User-safe profile/sessions/checklist, staff draft/import guides; execution independently authorizes | Proposed src/test/024-role-guides.test.ts; npx vitest run src/test/024-role-guides.test.ts | agent-mcp-builder; security-review |
| 2.5 | Reuse importer/photo-brand draft workflow | src/lib/mcp/tools/store-import-marketplace-product.ts; src/lib/product-import.functions.ts; src/lib/import-draft.server.ts | Guide existing extract/normalize/draft flow; missing source facts stay unknown; media reviewed and no auto-publish | Proposed src/test/024-import-guide-contract.test.ts; npx vitest run src/test/024-import-guide-contract.test.ts | api-design; testing-api-tester |
- D2 acceptance is an already-open conversation/setup, not merely redirecting to an informational Ask marketing page.
- D4 automatic means progressive verifiable guidance, not installing/authorizing external connectors or bypassing consent.
- K1 covers users and staff separately; guide visibility never serves as authorization authority.
- K2 reuses importer backend; generated product photos cannot assert actual packaging, stock, material or brand authenticity.
- Recheck provider plan/UI documentation at implementation date; guidance must admit unsupported plans without promising permanent menu paths.
- Data/migration: prefer existing consent/tool audits; a new attempt correlation field/table requires explicit next-spec review and owner application.
- Exit: cold and SPA navigation tests pass; copy failure/plan restriction/consent failure/safe-read success/revoke all truthful; nonstaff mutation denied.
- Rollback: restore old reachable guide link without losing revocation; never preserve an incorrect connected badge for appearance.
- Risk: lastToolCallAt alone may represent a failed call; require fresh success/account/client correlation before “Working”.
### Phase P3 — Functional companion, no fake intelligence
- Goal: fulfill C1/C2 and OL L132; FRs MSG-FR-08/09/15; Release next 024.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 3.1 | Bind UI pending/result to actual registry actions | src/components/ask-ilwir/FloatingAskPill.tsx; src/lib/ask-ilwir/actions.functions.ts; src/lib/ask-ilwir/registry.ts | Real async state, retry/cancel, typed result/deep link and confirm/readback; no artificial thinking timer | Proposed src/test/024-ask-functional-state.test.tsx; npx vitest run src/test/024-ask-functional-state.test.tsx | react-patterns; react-testing |
| 3.2 | Add self-only validated sporting snapshot read | Proposed src/lib/companion.functions.ts; src/components/profile/ReminderCompanionCard.tsx | Read user_id/payload/generated_at, versioned allowlist; missing/stale/error useful fallback; no unapproved model call | Proposed src/test/024-companion-snapshot.test.ts; npx vitest run src/test/024-companion-snapshot.test.ts | security-review; engineering-backend-architect |
| 3.3 | Exclude worship context end to end | src/components/ask-ilwir/FloatingAskPill.tsx; src/lib/ask-ilwir/walkthrough-telemetry.ts; src/lib/analytics.ts | No Deen route/prompt/action telemetry, no worship fields in snapshot, no data enrichment from prayer state | Proposed src/test/024-companion-worship-boundary.test.ts; npx vitest run src/test/024-companion-worship-boundary.test.ts | security-appsec-engineer; testing-reality-checker |
| 3.4 | Verify voice/locale fallback and denied location | src/lib/ask-ilwir/voice-locale.ts; src/components/ask-ilwir/FloatingAskPill.tsx | Explicit microphone opt-in, typed fallback, stop old speech on locale change, manual city when denied | Proposed src/test/024-companion-locale-access.test.tsx; npx vitest run src/test/024-companion-locale-access.test.tsx | engineering-i18n-engineer; accessibility |
- Snapshot generator remains blocked until owner approves actual provider and data scope; table existence alone does not ship generation.
- Any snapshot RLS/schema hardening is forward-only/idempotent, lock_timeout≤8s; owner applies after self/nonself/anon probes.
- Exit: actual action data/failure is visible, safe mutations need preview/confirm, unavailable snapshot does not blank Profile and zero worship payload/telemetry.
- Negative control: inject prayer_logs/Deen route into proposed payload/telemetry fixture; boundary must reject/drop before any dispatch/buffer/log.
- Rollback: remove newly approved snapshot read/generation and retain honest deterministic navigation, never revive fake local “AI” claims.
- Risk: “human” owner language means responsiveness/tone, not impersonating a human or inventing capabilities/results.
### Phase P4 — Independent acceptance evidence
- Goal: prove all layers honestly; FRs MSG-FR-01..16; Release scoped 021, broader next 024.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 4.1 | Capture messaging/connect acceptance | Proposed e2e/024-messaging-connect.spec.ts; proposed specs/021-trust-admin-mcp-closure/evidence/messaging-connect.md | M01–M20 states, own-account role matrix, provider receipts and actual device/inbox evidence separated | Proposed src/test/024-messaging-evidence-manifest.test.ts; npx vitest run src/test/024-messaging-evidence-manifest.test.ts | browser-qa; testing-evidence-collector |
- Exit: one approved real push received while backgrounded, its deep link works, one approved email arrives, and owner setup/read/revoke works on matched build.
- If device/inbox unavailable, mark those individual gates BLOCKED; never upgrade registration or DNS to receipt.
- Rollback: owner-controlled deploy and dispatch pause if needed; no production delete, bulk email or account reset.
- Risk: QA actions affect shared data; authorize exact accounts/recipients and avoid notifying real players.

## 3. Dependency graph (which phases/areas block which; mermaid allowed)
- P0 → P1 021 recipient verification → P4 scoped acceptance.
- PIP 01 locale provider → P2/P3 translated state acceptance; P2 guide entry → P3 functional full Ask navigation.
- Existing typed store/import authority → P2 K1/K2 guide; G1–G10 backend closure remains its own owner.
- PRD 12 global no-tracking contract → P3 companion telemetry guards and notification privacy.
- Owner club migration/device/inbox/QA/Publish → P4 corresponding evidence, not permission to skip local controls.

## 4. Verification plan (unit → contract → live Phase D lane; which QA account: QA_ADMIN/QA_ADMIN2/QA_PLUS/QA_FREE/QA_FREE2/QA_FREE3; Pro = BLOCKED)
- Unit: actor parser/cursor/total, server timestamp trust, dedupe key, quiet-hour named timezone, typed action and setup route search.
- Contract: actual registry/handlers behind controlled DB/provider boundary, no constant successful bot response or mocked translator hiding failures.
- DB: authorized/unauthorized thread/RLS, self-only tokens/consents/snapshots, club schema presence and stable created_at rejection test.
- Browser: M01–M20 at 375x812 and ≥1024px, light/dark, ar/ur and seven-locale string smoke; keyboard and 200% zoom.
- Role lane: QA_FREE/QA_FREE2/QA_FREE3 for two-party threads, identity switch and forbidden staff calls; QA_PLUS for actual membership seam; QA_ADMIN/QA_ADMIN2 for union/staff behavior.
- Pro is BLOCKED; an admin account does not substitute for Pro tier proof.
- Device lane: explicit owner-approved self-test, background/locked device reception plus deep link; provider message ID is recorded separately.
- Email lane: actual authorized inbox receipt, source settlement and delivery job/provider attempt correlated with secrets redacted.
- Companion lane: slow request, real result, no results, denied auth/location, snapshot stale/malformed, duplicate confirm and zero Deen telemetry.
- Run one Vitest file at a time and node_modules/.bin/tsc --noEmit; no npm run typecheck/build or vite build locally.
- Stage explicit authorized paths only; never src/routeTree.gen.ts or public/version.json; no git stage/commit in this task.

## 5. Owner gates & decisions needed before each phase
- P1 live sends require exact approved QA recipient/device; club-chat target migration applied by owner with lock_timeout≤8s.
- P2 real consent/revoke and staff draft-import tests require scope approval; no real product publication or purchase for setup verification.
- P3 provider-backed generation, retention/data scope and companion launch scope require explicit owner decision; no worship data collection is negotiable here.
- P4 owner Publish, matched deployment, approved session exports and inbox/device access; native push remains separate product gate.
- No Lovable-agent message, mass campaign, production migration apply or provider credential change is authorized.

## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
- 0.1 M, 0.2 M; 1.1 M, 1.2 L, 1.3 M, 1.4 L, 1.5 M; 2.1 M, 2.2 L, 2.3 L, 2.4 M, 2.5 M; 3.1 L, 3.2 L, 3.3 M, 3.4 M; 4.1 L.
- Sequence trustworthy identity/action boundaries before animated polish and before model-backed generation.
- RICE next setup guidance: Reach UNVERIFIED, Impact medium, Confidence explicit repeat owner request, Effort L; no invented score.
- RICE next snapshot companion: Reach UNVERIFIED, Impact hypothesis, Confidence source gap plus owner ask, Effort L; provider/retention decision remains prerequisite.
- Planned skills are implementation recommendations, not authoring-time invocation claims.
- Completion report must name DID/EVIDENCE/NOT DONE/NEXT and independently label source, DB, browser, provider accepted, device received and inbox received.
