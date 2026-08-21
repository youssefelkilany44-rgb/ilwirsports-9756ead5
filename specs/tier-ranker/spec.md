# Spec: Tier-Ranker Cluster ("Get Seen More")

**Status:** planned (not built) · **Priority:** highest-value unbuilt perk system
**Created:** 2026-08-21 · **Constitution:** v1.0.0 (Principles III, V, VI, VII apply)

## Why

The membership pricing page advertises "get seen more" as a core paid value prop across **five**
perks that today are honestly labeled "Coming soon" (in `UNBUILT_PERKS`). One ranking system unlocks
all five — the highest-leverage single build in the [[tier-enforcement-gap]] Bucket-D backlog. This
spec + plan makes it founder-ready; it does NOT implement the risky ordering change (that is a
dedicated tested pass, per the perf/ranker safety note).

## The five perks (advertised → tier, from `membership-perks.ts`)

| Perk | Min tier | Surface it should boost |
|------|----------|-------------------------|
| `host.featured` | plus | Eligible for a "Featured" badge + featured slots |
| `host.spotlight7d` | plus | A **time-boxed 7-day** boost after publishing a session |
| `host.topOfSessions` | pro | Boosted within the **Sessions** tab list |
| `host.topOfHome` | elite | Boosted within the **Home / Discover** rail |
| `clubs.featured` | pro | Club boosted in **club discovery** |

## Current ordering (the injection points, code-verified 2026-08-21)

- `discovery-rails.functions.ts`: clubs `ORDER BY member_count DESC LIMIT 12`; sessions
  `ORDER BY start_at ASC LIMIT 12` (Home/Discover rails).
- `sessions.functions.ts`: session lists `ORDER BY start_at / created_at` (Sessions tab).
- None of the five perks is referenced in ranking code today (only in `membership.overview.tsx`
  marketing) → confirmed unbuilt.

## Functional requirements

- **FR1 — canonical gate:** a boost derives from the owner's tier via `hasPerk(ownerTier, <perk>)`,
  never a raw `tier === "…"` string (Principle III/constitution discipline; mirrors the
  `store.freeShipping` fragility we just flagged).
- **FR2 — fail-closed:** free/expired/unknown tier → zero boost. No boost is the safe default
  (Principle V). Expired memberships must not retain boost.
- **FR3 — bounded + fair (anti-domination):** boosts are capped and rotated so paid hosts do not
  permanently monopolize a rail. `spotlight7d` is time-boxed to 7 days from publish. Within a boost
  tier, ties break by the genuine existing signal (start_at / member_count / recency). A rail caps
  featured slots (max N) and round-robins among eligible owners.
- **FR4 — server-side:** boost computed server-side in the existing `supabaseAdmin` query path;
  never trust a client-supplied tier.
- **FR5 — honest marketing on ship:** remove the five keys from `UNBUILT_PERKS` only when each is
  enforced end-to-end at its real surface, so "Coming soon" drops exactly when it becomes true.
- **FR6 — no visual/brand regression:** a "Featured" badge follows the brand guardian (Principle VII).

## Acceptance criteria

- A Pro host's upcoming session ranks above an equal-signal free host's session in the Sessions tab,
  and an Elite host's on the Home rail — proven by a unit test on the sort helper AND a live render.
- A free (or lapsed) host receives **no** boost (guard test).
- `spotlight7d` boost is present within 7 days of publish and absent after (time-boxed test).
- No rail shows more than the configured cap of boosted items; the rest are genuine-signal ordered.
- All five keys leave `UNBUILT_PERKS` only in the commit that enforces them; `membership.tsx` stops
  showing their "Coming soon" chip.

## Non-goals

Paid ad auctions, per-impression billing, or any fabricated "trending/popular" signal. Boost is a
membership entitlement, not a pay-per-click. No change to who CAN host — only ordering.
