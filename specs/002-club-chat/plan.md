# Implementation Plan: Club Chat

**Spec:** `specs/002-club-chat/spec.md` · **Tasks:** `specs/002-club-chat/tasks.md` (12 done, 0 open)
**Written:** 2026-09-04 by `/spec-plan`, retroactively. **Repo state:** `19908ea4e`.

> **Why this file exists and why it is late.** `tasks.md` was written and fully executed without a
> plan. The chain ran specify → tasks → implement, skipping plan, clarify and analyze. This document
> is the missing link, written against the code that now exists rather than against intent. It is
> therefore **not** a forward plan for a greenfield build; it is the design record for a feature that
> is already implemented, plus the plan for the two gates that still keep it invisible.

---

## 1. Technical Context

| Item | Value |
|---|---|
| Stack | TanStack Start + React 19 SSR, TanStack Router flat routes, TanStack Query, Vite 7 |
| Data | Supabase Postgres, RLS as the security boundary |
| Route | `src/routes/clubs.$clubId.chat.tsx` |
| Room shell | `src/routes/clubs_.$clubId.room.tsx` |
| Server functions | `src/lib/club-chat.functions.ts` |
| Migration | `supabase/migrations/20260904120000_club_chat_schema.sql` |
| Section registry | `src/lib/club-section-order.ts` |
| Copy | `src/lib/i18n.tsx`, key `club.room.chat.unavailableTitle` |
| Unknowns | **None.** Every item above was read at `19908ea4e`. No `NEEDS CLARIFICATION` remains. |

---

## 2. The finding this plan exists to record

**Club chat is built. It is invisible for two independent reasons, and neither is a missing
feature.**

### Gate 1 — a missing table is rendered as an unshipped feature

`club-chat.functions.ts` auto-provisions a channel on first read: it selects from
`club_chat_channels`, and when nothing comes back it inserts a row with `enabled: true` and a
90-day retention. That is a good design. But the failure path is not:

```
if (!channel || (!channel.enabled && !isOwner && membership?.role !== "admin")) {
  return { status: "disabled", reason: "unshipped", ... };
}
```

If migration `20260904120000_club_chat_schema.sql` has **not been applied in production**, the table
does not exist, the select fails, the insert fails, `channel` stays null, and the function reports
`reason: "unshipped"`. The room then renders **"Club chat is coming soon."**

So a **schema gap is presented to the user as a product decision.** A member is told the feature
does not exist yet, when in fact it exists and the database has not caught up.

This is Constitution Principle V — *a failed read must not be rendered as absence* — violated in the
same shape as `resolveActiveMembershipTier` returning `"free"` (spec 006 S-G01) and `useMyTotalXp`
returning `0` (spec 004 S-X17). Three surfaces, one bug class, and this is the third instance found
in two days. It is the recurring defect of this codebase.

### Gate 2 — the section registry hardcodes the feature as unshipped

`club-section-order.ts:56` declares `club_chat` with `source: "unshipped"`, and line 176 turns any
`source === "unshipped"` section into an unavailable state regardless of what the server returns.
So even with the table applied and a channel provisioned, the section stays dark until that literal
is changed to `"live"`.

Two gates, in different files, both required. Flipping one and shipping would look like a fix and
change nothing.

---

## 3. Constitution check

| Principle | Verdict |
|---|---|
| III — RLS and column grants are the security boundary | **Attention.** The read path uses `supabaseAdmin`, the service-role client, which **bypasses RLS**. Membership is checked in application code instead. That is a deliberate choice for auto-provisioning, but it means the club-chat RLS policies are not the thing actually protecting messages. Must be verified, not assumed. |
| IV — Verify with live evidence | **Violated today.** The feature has passing tasks and a "coming soon" screen in production at the same time. Local, deployed and database behaviour are three independent claims and only the first was ever checked. |
| V — A failed read must not be rendered as absence | **Violated.** See Gate 1. |
| VI — Owner-gated actions | Respected. Applying the migration is an owner action and this plan does not assume it. |
| XI — Spec Kit phase discipline | **Violated, and this file is the remedy.** Tasks were written and executed with no plan. |
| XV — Honest completion reporting | **At risk.** `tasks.md` reads 12 done / 0 open while no user can reach the feature. A task ledger that is fully green over an invisible feature is a false completion signal. |

**Gate result: proceed, with two violations recorded rather than waived.** Both are fixable inside
this spec and neither requires a redesign.

---

## 4. Phase 0 — Research

Consolidated in `research.md`. Summary of decisions:

- **Decision: separate `disabled` from `unavailable`.** The server must distinguish *the operator
  turned this off* from *I could not read the schema*. Rationale: they are different truths and only
  one of them is the user's problem. Alternative considered and rejected: keep one state and improve
  the copy, which hides an outage behind a roadmap message.
- **Decision: keep auto-provisioning.** Creating the channel on first read is the right call for a
  club feature nobody should have to configure. Alternative considered: provision at club creation,
  rejected because it needs a backfill for the ~113 existing clubs and fails the same way when the
  table is missing.
- **Decision: `source` in the section registry becomes derived, not declared.** A hardcoded
  `"unshipped"` literal is a second source of truth that drifts from the server. Alternative
  considered: leave it and remember to flip it, rejected for the same reason four XP curves existed.

---

## 5. Phase 1 — Design

### 5.1 Data model

Entities in `20260904120000_club_chat_schema.sql`:

| Entity | Key fields | Notes |
|---|---|---|
| `club_chat_channels` | `club_id`, `enabled`, `retention_days` (default 90) | One per club, auto-provisioned |
| `club_chat_messages` | channel ref, author, body, created_at | Filtered by retention cutoff on read |
| `user_blocks` | `blocker_id`, `blocked_id` | Read per request; blocked authors filtered client-side of the query |

### 5.2 Contract — the four states a club room may report

This is the contract the room UI must render, and the reason Gate 1 exists.

| `status` | `reason` | Means | User sees |
|---|---|---|---|
| `ok` | null | Channel exists and is enabled | The chat |
| `disabled` | `off` | An admin turned the channel off | "Chat is turned off for this club" |
| `disabled` | `unshipped` | The feature genuinely is not released | "Coming soon" |
| `error` | `schema` | The table could not be read | **An error with a retry, never "coming soon"** |

Today rows 3 and 4 are collapsed into one, which is the defect.

### 5.3 Quickstart validation

1. Confirm the migration is applied: query `club_chat_channels`. If it errors, Gate 1 is live.
2. Open a club room as a member. Record what renders.
3. **Negative control:** rename the table locally, reload, and assert the room shows an **error with
   a retry**, not "coming soon". If it still says "coming soon", the fix is not done.
4. Flip `club_chat` to `source: "live"` and confirm the section appears for a member and stays
   hidden for a non-member.

---

## 6. What this plan hands to `/spec-tasks`

Tasks are appended to `specs/002-club-chat/tasks.md` as Phase 2. Summary:

- **C-01 CRITICAL** — split the schema failure out of the `unshipped` reason in
  `club-chat.functions.ts`. A read that throws must surface as an error state with a retry.
  **Negative control:** point the client at a missing table and require an error, not "coming soon".
- **C-02 CRITICAL** — derive `source` from server state in `club-section-order.ts` rather than the
  hardcoded `"unshipped"` literal at line 56. **Negative control:** with the table present and a
  channel enabled, the section must go live with no code edit.
- **C-03 HIGH** — the read path uses `supabaseAdmin` and bypasses RLS, so the club-chat RLS policies
  are currently decoration. Either move the read to the user-scoped client, or document in the
  migration that application-level membership is the boundary. **Negative control:** attempt a read
  as a non-member and assert refusal.
- **C-04 HIGH** — `tasks.md` shows 12 done and 0 open for a feature no user can reach. Add a task
  state that distinguishes *code complete* from *reachable in production*, or the ledger keeps
  producing false green.
- **C-05 MEDIUM** — the owner must apply `20260904120000_club_chat_schema.sql`. Owner-gated, and
  this plan does not claim it.

---

## 7. Honest status

Club chat is **code complete and unreachable.** No customer has ever seen it. The tasks ledger says
otherwise, and that gap between the ledger and the screen is the single most useful thing this
retroactive plan records.

## 8. Convergence addendum 2026-09-15

- C-01 is source-complete: channel read/provision errors remain `error/schema` and the route offers
  retry; the negative-control suite covers the missing-schema path.
- C-02 is source-complete: `club_chat` is declared `live` in the canonical registry and the
  integration test proves member-ready and visitor-hidden states. The registry is an explicit
  manifest; runtime backend failures still flow through the section state model.
- C-03 is source-complete: access, blocks, messages, and mute reads use the request-scoped client.
  Service-role use is limited to channel control metadata/provisioning and display-only profiles;
  chat rows never cross that boundary.
- C-05 remains owner-gated. The migration is not applied in the live project, so deployed
  reachability is still **unproven**.
