# SUPERSEDED 2026-09-17 — Launch catalog identity correction

## Status: SUPERSEDED by owner product intent 2026-09-17

The 2026-09-16 decision (`release-scope-reduction-2026-09-16.md` §4) named
`House Jersey — Obsidian` as the one physical launch product and staged the
archival of `ILWIR Obsidian Energy`. That decision was WRONG and is reversed:

- Live anon probe 2026-09-17 proved the placeholder is live-visible (MYR 120,
  sizes M/L only, no packages, no thumb/video) while the real flagship
  (`ilwir-obsidian-energy`, preorder, MYR 79 stored, packages + XS–6XL variants,
  42 historic order lines, real `public/store/ilwir-home-kit/` assets) is archived.
- The 2026-09-11 live purchase proof ran on `/product/ilwir-obsidian-energy`.
- Source already treats `ilwir-obsidian-energy` as flagship (founding campaign,
  quote package guard, PDP panel, PDP 301 from `ilwir-home-kit`).

## Replacement (this program, wave 1)

- Source head (`src/routes/_tabs.store.tsx`) names ILWIR Obsidian Energy.
- PDP 301 extended: `ilwir-house-jersey-obsidian` → `ilwir-obsidian-energy`.
- Owner-gated reversal SQL: `ops/owner-gated/2026-09-17-catalog-restore-obsidian-flagship.sql`
  (mirrors the 09-16 file with roles swapped; no deletes; no order rewrites).
- The 09-16 file and decision record are kept as history and MUST NOT be applied.

## Remaining owner gates

1. Apply the 2026-09-17 SQL in production, verify the 5-row SELECT, then COMMIT.
2. Republish Lovable so the deployed store serves the corrected head + catalog.
