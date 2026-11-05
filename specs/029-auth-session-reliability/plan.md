# Implementation Plan: Authentication and session reliability

**Branch:** codex/029-auth-session-reliability

**Date:** 2026-11-05

**Input:** spec.md, PRD.md, PIP.md, EVIDENCE.md and existing Spec 028 tasks.

**Review status:** Written directly by the coordinator at the owner's request and independently reviewed by the MAP worker. The reviewer requested three corrections, which were incorporated; the revised plan was approved. Runtime/provider and database evidence remain open.

## Summary

Restore reliable sign-in and safe invitation continuation; make session failures, chat delivery and mobile keyboard behavior truthful and recoverable; verify existing session/store/MCP parity. Reuse current authorities and the unfinished Spec 028 work. Do not infer production success from source or from the Lovable editor SHA.

## Technical Context

- **Stack:** existing TypeScript, React, TanStack Start/Router, Supabase/PostgreSQL, Lovable and Capacitor. No new dependency is assumed.
- **Storage:** existing auth/session and session-chat tables; payment authorities remain server-side. Do not add an invitation credential to analytics or logs.
- **Testing:** focused Vitest regressions, session-core contract script and suite; independent PostgreSQL connections for any required concurrency proof; deployed-browser/provider evidence in Phase D.
- **Targets:** Android Chrome and iOS Safari at 320/375 CSS pixels, plus supported native shells when available. Record inaccessible device checks as blocked.
- **Performance:** retain the Spec 028 realtime acceptance cases; reconcile after reconnect. Do not claim uninterrupted service while offline.
- **Constraints:** HitPay sandbox only; no production build locally; no uncontrolled provider messages, broad cleanup, weakened RLS or unsafe migration replay.
- **Scale:** existing application and real workload; no invented traffic or uptime figures.

## Constitution Check

The design preserves server-side money truth, RLS and grants, QR-backed attendance, role-scoped access, mobile accessibility and separate source/local/live/provider/browser evidence. No intentional exception is proposed. Real provider, device, role and deployed checks remain open until executed; this is not a release gate pass.

## Existing Authorities to Reuse

- Authentication: src/routes/login.tsx, src/routes/auth.callback.tsx, src/lib/redirect-allowlist.ts, src/lib/next-step.ts and the existing Lovable OAuth broker. Spec 028 local commit 2f6493083 restores the preview storage guard.
- Invitations: src/lib/session-access-gate.ts and existing server-side redemption and RLS; preserve safe intent without sending credentials to analytics.
- Session detail: src/routes/sessions.$sessionId.tsx, its existing SessionSectionBoundary and role-scoped query/server functions.
- Chat: src/routes/sessions_.$sessionId.chat.tsx and existing session_chat_messages UUID primary key. Use the same client-generated UUID for retry and reconcile by authorized session/author/id if the final proof confirms the contract. A duplicate-key result alone is not proof of delivery.
- Mobile: src/hooks/use-keyboard-inset.ts, src/components/layout/StickyActionBar.tsx and src/lib/native-bridge.ts. Establish one effective inset owner per runtime after reproducing actual geometry.
- Store/MCP: existing product draft/live-edit/variant/rail handlers and registry. The source-registered rail tool was not exposed in the connected tool list; discover the cause before changing registration or permissions.

## Lane Ownership and Handoffs

| Lane | Exclusive candidate files | Dependency and handoff |
|---|---|---|
| AUTH | src/routes/login.tsx, src/routes/auth.callback.tsx, src/lib/redirect-allowlist.ts and focused auth/privacy tests | Serialize all login edits. Request changes to shared auth boot or completion components from coordinator. |
| PREVIEW | src/integrations/supabase/previewAuthStorage.ts and its existing tests | Reuse 028 commit 2f6493083; verify it survives bot sync, do not create a competing fix. |
| SESSION | src/routes/sessions.$sessionId.tsx, src/lib/session-access-gate.ts and focused session tests | Sole owner of detail route; accepts exact mount requests from MAP and fixes only reproduced failures. |
| CHAT | src/routes/sessions_.$sessionId.chat.tsx, src/components/chat/ChatBubble.tsx if needed, focused chat tests | Existing 028 T070 worker owns this slice; coordinate keyboard-related composer requests. |
| SECURITY | New, reserved forward-only chat-policy migration and its focused role tests | Trace legitimate system-message writers first; coordinate with CHAT, but do not edit its route. Coordinator reviews/applies SQL. |
| MOBILE | src/hooks/use-keyboard-inset.ts, src/components/layout/StickyActionBar.tsx, src/lib/native-bridge.ts and focused tests | Does not edit CHAT or SESSION route; request route-specific changes from their owners. |
| MAP / CAPACITY | Existing 028 worker worktrees and their previously assigned paths | Review and integrate existing WIP, never build duplicates. SESSION owns any shared detail-route mount. |
| MCP | Existing session/store MCP registry, relevant tool handlers and focused parity tests | Inventory first; preserve role checks, preview/confirm and audit. No new capabilities without approval. |
| RELEASE | Coordinator owns integration, shared ledger, SQL rollout, guard, push and Publish | Integrate only reviewed work; serialize all heavy tests and compilers. |

## Data and Migration Decisions

Chat's existing UUID primary key is a candidate idempotency key; authenticated INSERT of the id and SELECT of the id are granted on the live target, and RLS is enabled. Prove role-scoped reads and duplicate/retry behavior; do not add SQL merely to duplicate that key. The current host/admin INSERT policy exceptions do not bind the author ID to the actor; investigate the UPDATE policy's session binding too and prepare a separately reviewed forward migration. The observed pending 028 capacity versions are 20261104090000 and the WIP forward correction 20261104110000. Refresh version collisions, source hashes, live definitions, grants and tracking before planning their rollout. Any additional migration requires a newly reserved, checked timestamp, forward-only SQL, rollback rehearsal, concurrency evidence where relevant, an 8-second lock timeout and atomic tracking. Never edit a migration known to be applied.

## Delivery Sequence

1. Finish this plan, requirements checklist, actionable tasks and consistency analysis; independently review before marking Spec 029 Phase A complete.
2. Continue already-approved 028 workers in isolation. For 029, claim a lane only after the phase gate; reproduce red, repair, test and checkpoint each task.
3. Integrate reviewed 028 and 029 work without overlapping route edits; run the affected tests and both session-core checks.
4. Coordinator performs fresh migration inventory, safe rehearsals and only proven pending production SQL. Run the full main push guard on the final committed tree; push normally without force or bypass.
5. Verify GitHub main and Lovable editor SHA, then Publish this exact reviewed release under Yusuf's explicit instruction already given for this continuation. That authorization does not imply approval of a different later release. Confirm the deployed SHA; if unavailable, leave identity blocked. Run the existing 26-case Phase D matrix against the confirmed release and reopen only failed journeys.

## Project Structure

Application routes and shared components remain under src/routes, src/components and src/lib. Focused tests live in src/test; forward migrations stay in supabase/migrations. This spec's research.md, data-model.md, contracts/journeys.md, quickstart.md and tasks.md hold the planning and traceability artifacts; record the read-only analysis outcome in the phase state separately.

## Complexity Tracking

No new framework, broad redesign or additional service is planned. If investigation requires a new schema or external integration, stop that slice, document its evidence and obtain a reviewed scoped delta before implementation.
