# Spec registry — what is a Spec Kit feature and what is a parked document

**Produced by `/spec-clarify` and `/spec-plan`, 2026-09-04, repo `19908ea4e`.**

`specs/` holds 20 directories. Running the chain "on all specs" looked like 20 items. It is not.
**Eleven are Spec Kit features. Nine are something else**, and writing a `plan.md` for those would
be ceremony that makes the chain look complete without making anything true.

## A. Full-chain features (spec + plan + tasks all present)

| Spec | Open | Chain |
|---|---:|---|
| 001-connected-competition-platform | 13 | complete, has a Clarifications section |
| 003-competition-operations | 2 | complete |
| 004-ilwir-experience-expansion | 84 | complete |
| 005-mcp-staff-operations | 3 | complete |
| 006-store-commerce-operations | 44 | complete |
| 007-launch-readiness-programme | 78 | complete |
| 008-club-competition-journey | 8 | complete, **clarified 2026-09-04** |
| 009-admin-operating-surface | 13 | complete |
| 010-adsense-monetisation | 1 | complete |
| admin-order-management | 0 | complete |
| club-page-rebuild | 1 | complete |
| tier-ranker | 10 | complete |
| **002-club-chat** | **6** | **plan written 2026-09-04, was missing** |

## B. Chain violations, now closed

**002-club-chat** had `tasks.md` with 12 done and 0 open and **no `plan.md`**. The chain ran
specify → tasks → implement, skipping plan, clarify and analyze. `plan.md` is now written
retroactively against the code, and it found the reason the live app still says
*"Club chat is coming soon"* for a feature that is fully built: two independent gates, one of which
renders a **missing database table as an unshipped feature**. Six tasks appended as Phase 2.

**008-club-competition-journey** carried the last `[NEEDS CLARIFICATION]` marker in the repository.
It was stale: §9 of the same file recorded the owner's decision on 2026-09-03 and
`src/lib/club-league-entry.ts` implements it. Resolved, with the process note that **an unresolved
marker is not proof that a question is unresolved.** Zero markers now remain across all 18 `spec.md`
files.

## C. Not features — parked documents living in `specs/`

None of these should receive a `plan.md`. They are reference material, and giving them the shape of
a feature would misreport the size of the programme.

| Directory | What it actually is |
|---|---|
| `store-inventory-reservation` | `design.md` only. A design note, no spec |
| `store-system-audit` | `PHASE-A-audit.md` only. An audit report, no spec |
| `club-model` | Self-described as *"a UI/product contract, not a claim that every distinction is already enforced"*. Its subject is now owned by 008 |
| `store-completion` | A *"Completion Program"* status ledger with a done/partial/gap legend. Its subject is owned by 006 |
| `store-launch-readiness` | A *"Green Light"* checklist. Its subject is owned by 006, whose Phase 10 supersedes it |

**Action:** leave the files, but they are excluded from chain reporting from here. A directory under
`specs/` that has no `spec.md` is not a spec.

## D. One genuine unstarted feature

**`one-link-product-importer`** is a real spec that stalled after specify. Its own header states the
pipeline it intended to follow and never did:
*"/speckit.specify (this doc) → clarify → plan → tasks → implement"*. Status: **SPECIFIED (not
built)**, authored 2026-08-19.

It is the only directory in group C or D that deserves the rest of the chain. It is **not** urgent:
spec 006 owns the store and carries 44 open tasks, and an importer for a store that cannot confirm a
paid order is out of order. Run `clarify` → `plan` → `tasks` on it **after** S-G02 is closed.

**Boundary note added 2026-09-16:** its subject overlaps 013-store-platform-expansion's merchant
admin. 013 does **not** implement the importer. `admin.store.import.tsx` and the
`import_product_url_as_draft` / `store_import_marketplace_product` / `store_get_import_status`
tooling remain this spec's property. See 013 `analysis.md` finding A-3.

## E. Owner-only, no agent work

**`supabase-env-hotfix`** has 2 open tasks and both are yours: apply the Publish, then verify
`/store` loads and re-run TestSprite. No plan is needed for two owner actions. It stays open until
you publish, and no agent may close it.

---

## The rule this produces

**Count features, not directories.** The programme is 13 chained features, not 20 specs. Nine
directories were inflating every status report, including mine. Before reporting the size of the
work, check that each unit has a `spec.md` and is not an audit, a ledger, or a design note that
happened to be filed in the same folder.

## F. Umbrella added 2026-09-15

**`012-final-release-convergence`** is the final release umbrella: full chain (spec + plan +
tasks + checklists + analyze, all authored 2026-09-15 by the Phase A compiler). It does not
restate 001–011 — it references them and owns only the release remainder: incomplete journeys,
live P0/P1 defects, production proof, integration, and the OG-1..OG-7 owner/external gates.
54 tasks, 8 phases, 24 P0. Entry point for `/speckit.implement`.

### F.1 Addendum added 2026-09-16

012 was **updated, not rewritten**. Two files were added; nothing existing was replaced and no
completed task was reset:

| File | Contents |
|---|---|
| `012-final-release-convergence/spec-addendum-2026-09-16.md` | Re-measured CURRENT-TRUTH matrix; the USER_OBSERVED session-permanent-loading P0; new **FR-016, FR-017, FR-018**; new **SC-011, SC-012, SC-013**; a 12-case session test matrix; new gate **OG-8** (browser proof) |
| `012-final-release-convergence/tasks-phase-8-session-reliability.md` | **Phase 8, T080–T089** — 10 tasks, 6 P0, 4 P1, 1 `[P]`. Owns FR-016..FR-018 and SC-011..SC-013. Strict order T080 → T081 → {T082–T086} → T087 → T088 → T089 |

012 therefore now stands at **64 tasks across 9 phases**. `.specify/feature.json` still points at
012 deliberately — the release remains the active entry point.

## G. Feature added 2026-09-16

**`013-store-platform-expansion`** is a new full-chain feature. Full chain authored 2026-09-16 by
the Phase A compiler: `spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `analysis.md`,
`checklists/requirements.md`, `checklists/release-readiness.md`.

**Subject:** make the store a platform the owner can operate — a coherent merchant product admin, a
professional PDP media gallery, and three new fulfilment rails (`digital_download`, `external_link`,
`free_claim`) added to the live `physical` and `power_up` kinds.

**It is additive by construction.** It does not rewrite the commerce kernel. It consumes the
existing quote authority, order state machine, HitPay webhook truth, inventory boundaries, member
pricing and public catalogue projections, and lists them as untouchable. Backward compatibility is
enforced as a hard gate (SC-108 / T112) against the measured live baseline: 12 products,
physical=9 / power_up=3, 4 live, 33 feed variants, 9 paid orders.

**33 tasks, 7 phases (0–6).** Phase 0 is strictly blocking: the live storage shape of
`product_kind` (enum vs text+CHECK) and the existence of a product-media table are both
**UNVERIFIED**, and no migration may be authored before T100/T101 answer them.

**Gates:** OG-101 production SQL, OG-102 storage buckets, OG-103 free-claim abuse policy,
OG-104 browser proof, OG-105 HitPay sandbox credentials, OG-106 live real-money (forbidden),
OG-107 live schema discovery (`admin_list_tables` returns `schema_read_failed`).

**Relationship to 012:** independent. 013 introduces no requirement that 012 already owns, and
012's session work (Phase 8) is untouched. 013 is sequenced **after** the 012 release P0s unless the
owner reprioritises; the storefront being 3-of-4 virtual goods is the argument for doing it soon.

---

## Registry count after 2026-09-16

**14 chained features**, not 21 directories. The rule in the section above is unchanged: a directory
under `specs/` without a `spec.md` is not a spec, and parked ledgers stay excluded from chain
reporting.
