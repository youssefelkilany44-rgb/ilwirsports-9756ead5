# ILWIR SPORTS Agent Rules

- Read `HANDOFF.md` before editing and update it before stopping. Use one active writer in this worktree; other agents inspect or work in isolated worktrees. Never force-push or combine unrelated changes.
- Preserve the existing TanStack Start, React, Supabase, Cloudflare, Capacitor, and Lovable architecture. Inspect the owning boundary first; make the smallest evidence-backed change.
- Brand name is **ILWIR SPORTS**. Product tone is disciplined, premium, energetic, respectful, and grounded in Iman, Leadership, Workrate, Ikhlas, and Respect.
- Never invent users, sessions, attendance, venues, mosque or prayer-space claims, stock, prices, reviews, rewards, results, analytics, or product identifiers.
- Keep RLS and least privilege intact. Never expose PII, banking, payment, worship, or private profile data. Use forward-only migrations and never commit secrets.
- Attendance and session validation use real QR-backed records; a host alone never validates a session. Existing XP truth stays authoritative; paid boosts are additive and activate only after confirmed payment.
- Keep HitPay in sandbox until the user explicitly authorizes live mode. Product drafts and previews never charge or auto-publish; publication and channel feeds require complete catalog truth.
- Worship features remain free and private. Faith content must be sincere and respectful. Generative sports visuals must include compression bottoms that fully cover the knees.
- Build mobile-first, accessible, reduced-motion-safe interfaces. Run focused regressions, TypeScript, and relevant lint; run a production build only when shared boundaries change, and never claim success without evidence.
- A successful GitHub push is not deployment proof. Verify Lovable's reported commit separately, and verify the custom production domain separately again.
- Any change touching sessions, session_participants, join_session, check-in or QR must keep session-core-contract green. Run `node scripts/verify-session-core-contract.cjs` and the focused `src/test/session-core-contract.test.ts` suite; local PGlite evidence never substitutes for target database or deployed-browser proof.
- Never message, prompt, or invoke the Lovable agent unless Yusuf explicitly authorizes that exact action in the current request. General instructions such as "tell all agents", "continue", or "fix and push" are not authorization; use the file-based agent bus instead, and ask before any ambiguous Lovable-agent action that could spend credits.

## Portable boot order

For a new agent or Lovable handoff, read these in order: `AGENT_RESUME_GUIDE.md`, `HANDOFF.md`,
`.specify/memory/constitution.md`, the relevant spec under `specs/`,
`docs/ai/RELEASE_STATE.md`, `docs/ai/QA_RELEASE_MATRIX.md`, and
`docs/ai/ARCHITECTURE.md`. Read the canonical marketing brain only for marketing or conversion
work. For marketing, conversion, creative, brand, or content work, use
`docs/ai/marketing/ILWIR_MARKETING_BRAIN.md`. For historical project decisions, use
`docs/ai/memory/INDEX.md` and only the relevant curated file. ILWIR-specific reusable workflows
are under `skills-source/`. Git/source, database, provider, deployed, and Lovable evidence are
separate claims.

---

<!-- BEGIN SPEC KIT LAW (owner-stated 2026-09-04, do not remove) -->
# ⚖️ SPEC KIT LAW — every agent in this folder

Canonical copy: `C:\Users\joo\.claude\rules\ecc\common\speckit-law.md` (loads globally).

## The full chain, never a subset
`/spec-specify → /spec-clarify → /spec-plan → /spec-tasks → /spec-analyze → /spec-implement → /spec-converge`

Skipping a stage is the most common failure here. `specify + tasks` with no `plan` and no
`analyze` is the shortcut that already shipped stale checkboxes and unreferenced requirements.
`/spec-converge` runs **after** an implementing agent reports — never instead of reading its diff.

## Proof of skill invocation is mandatory
Naming a skill is not using it. Every report carries a **SKILLS TABLE**:

| Skill | Invoked how | What it changed |
|---|---|---|

A row is valid only if the skill was actually loaded. An unbacked row is a fabricated claim.

## Verify against the repository, never the report
Open the file. Count the rows. Run the gate yourself. **Negative control before every reported
absence** — a grep returning zero is usually a naming mismatch (customer order notifications go
through `rpc("create_notification")`, so `from("notifications").insert` finds nothing and the
wrong conclusion nearly got recorded).

## "Documented" ≠ "installed" — and "not in the destination" ≠ "not on this machine"
The 67 ECC agents sat in `C:\Users\joo\ecc\agents` while every session reported them missing.
Look on disk before declaring a capability unavailable.

## The finishing bar
No customer ever reports an error. Every tab acts. Every control does what its label says. UI
parity with the apps people already use. 375px is a first-class target. Empty / loading /
restricted / failed / success states exist for every surface. Green gates do not prove a screen —
open it and measure the DOM.

## Reporting format
`DID: / EVIDENCE: / FAILED: / BLOCKED: / NOT DONE: / NEXT: / SKILLS TABLE / self-score /10`

`NOT DONE:` is mandatory. Unprovable claims are prefixed `UNVERIFIED —`. Git sync, HTTP 200, a
passing build and data presence are not production proof. A push to `main` is not a deploy.
<!-- END SPEC KIT LAW -->
