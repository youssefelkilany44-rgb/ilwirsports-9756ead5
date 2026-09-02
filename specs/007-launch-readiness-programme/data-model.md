# Phase 1 — Data model: 007 Launch Readiness Programme

The five entities spec §6 names. This describes the shape the requirements are measured
against; it is not a migration plan. **007 introduces no new table.** Every entity below
already exists in some form — the work is truthfulness and completeness, not creation.

---

## E1 — Admin registry entry

**Source of truth:** `src/lib/admin-operations-registry.ts` (3,647 lines, carries its own
coverage scanner).

| Field | Type | Notes |
|---|---|---|
| `id` | stable string | Never renamed; guides and coverage reports reference it |
| route | path | Must match a route that is actually reachable, not merely a file that exists |
| `classification` | enum | Groups the surface for coverage reporting |
| `sourceCategory` | enum incl. `unverified`, `static`, `unknown` | `unverified` is a real state, not a placeholder |
| `actionTrace` | `traced` \| `verified` \| `read_only` \| `unverified` \| `blocked` | |
| `guideStatus` | `not_started` \| `compact_only` \| `full_guide` \| `intentionally_excluded` | **Required field.** `intentionally_excluded` is a decision, not an omission |
| `evidenceStatus` | `verified` \| `source_read_only` \| `needs_live_proof` \| `blocked` | |
| `batch` | 1–5 \| `excluded` \| `host_operations` | |
| `scope` | `admin` \| `host_operator` | Host entries do not appear in the admin sidebar and are counted separately |

**Validation rules**
1. Every reachable admin route maps to exactly **one** entry (FR-002).
2. A contextual entry — a sheet or sub-tab identified by the URL — wins over its parent.
3. A sheet parameter without the identifier it depends on resolves to a safe parent, never to a detail guide (FR-003).
4. `guideStatus: "full_guide"` is valid **only** when the guide satisfies every clause of [contracts/admin-registry-entry.md](contracts/admin-registry-entry.md). Metadata alone never earns it (FR-006).

**Known integrity issue:** three counting methods disagree on the number of entries.
`guideStatus` is declared required, yet explicit assignments are fewer than the count of
`id:` fields. FR-001 resolves this from the registry's own scanner, not from a text scan.

---

## E2 — Guide

Bound one-to-one to a registry entry. Not a separate store; the content attached to E1.

| Clause | Meaning |
|---|---|
| source | Which table or function the surface reads |
| freshness | How current that data is, and how the reader can tell |
| action chain | What each control does, end to end |
| audit trail | What is recorded when an action runs, and where to read it |
| empty meaning | What an empty state means here — "no data yet" versus "filtered out" versus "you lack permission" |
| warning meaning | What each warning indicates and its severity |
| next action | What the operator should do next |

A guide missing any clause is `compact_only` at best.

---

## E3 — Session participant

**Distinct from the host.** The host is not a row in the participant roster.

| Field | Notes |
|---|---|
| session reference | |
| player reference | |
| attendance state | joined · checked-in · no-show |
| payment state | free sessions carry none; paid carry a payment reference; pay-at-venue carry pending or confirmed |
| reliability effect | a confirm-then-no-show carries a Discipline consequence |

**State transitions**

```
  invited/joined ──► checked-in            (QR or host action)
        │
        └────────► no-show                 (host action, or T+n with no check-in)

  RSVP:  In ──► Late ──► Out               (Out frees a slot to the waitlist)
```

**Validation rules**
1. The host never appears in the participant roster (FR-010).
2. The host is not counted toward participant totals when the session's include-host setting says otherwise (FR-013).
3. Chip states are exact per session type (FR-012): free → joined / checked-in / no-show; paid → payment plus attendance; pay-at-venue → pending or confirmed, plus attendance.
4. Every host action on a participant writes an audit record (FR-011).
5. `Out` triggers waitlist backfill (FR-016).

**Already built:** `include_host`, host handling, no-show, RSVP status and waitlist are
present across the codebase (spec §1.2). **Genuinely absent:** the participant action
sheet — no match anywhere in `src`.

---

## E4 — Orphan profile

A profile row with no corresponding authentication user. **A data-integrity condition,
never an account kind** — it must not be modelled as a value of the account
classification field.

**Rules (FR-008)**
1. Excluded from growth metrics, Player Command Center, Live Pulse, Atlas, showcase and campaigns.
2. Never silently deleted.
3. Never relabelled as Test or Internal — that would hide the condition rather than record it.
4. Retained for a controlled remediation review.

Distinct from **account classification** (`real` · `internal` · `test` ·
`needs_classification`), which is a separate field with its own rules (FR-009): changes
are authorized, audited and reversible, and internal/test accounts stay out of real-player
metrics and any showcase evidence.

---

## E5 — Prayer context

Derived, not stored: venue location plus session time, resolved to prayer timing for that
session.

**Rules**
1. Never gated by membership tier (FR-021, SC-007) — constitution principle 8.
2. Deen progress and Barakah remain private and are never publicly ranked.
3. Mosque data is real or absent; no fabricated pin (FR-019).
4. Qibla states its precision honestly; no false precision (FR-020).
5. An unknown or unnormalised location reads "Location not available" rather than an inferred pin (FR-005, same rule as the Atlas).
