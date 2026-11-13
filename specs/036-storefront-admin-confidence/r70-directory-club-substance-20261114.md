# Spec036 R70 — Public directory indexing quality (2026-11-14 MYT)

## Phase A: Observed evidence

- Owner resubmitted AdSense at 01:12 MYT Nov 14, 2026; current Google site status is **Getting ready**, not approved. Do not change submission or place real ads.
- Live OpenSEO audit 751529e4-2f67-4bca-801a-069070e3cb60 on 50 pages reported 28 thin-content warnings, mostly /club/ pages; quality risk, not a verified Google policy violation.
- Production read-only SQL: 112 public unverified `listing_kind='directory'` clubs; most have one member and missing or templated one-line descriptions. No underlying club deletion or membership change is authorized.
- Existing `isSubstantialClub` and sitemap considered `member_count > 0` substantial, thus a single owner or templated 80-character description caused hundreds of low-information directory entries to qualify for indexing.
- Google recommends useful original content, and exclusion of mass-generated low-value pages from Search: https://developers.google.com/search/docs/essentials/spam-policies ; https://support.google.com/adsense/answer/7299563

## Phase B: Shared quality gate

- One pure `isSubstantialClub` policy governs public canonical club robots, localized club robots, and club sitemap.
- Sessions or tournaments remain sufficient authentic activity. An unverified directory listing without live activity requires both more than one member and at least 220 characters of genuine owner description; verified listings can qualify with a real profile or participation.
- A real community club qualifies with more than one member or meaningful description, instead of qualifying only because its creator joined.
- Public URLs, club owners, descriptions, members, memberships, and administrative directory are untouched; qualifying routes keep their canonical, schema and hreflang behavior.
- No made-up players, places, events, fabricated reviews or article padding.

## Phases C/D release controls

- Focused regression: `src/test/036-r70-club-seo-quality.test.ts` alongside `src/test/seo-substance-and-sitemap-deindex.test.ts`: **18/18 PASS**, review-diff zero findings, whitespace check clean. Initial dependency mismatch resolved by installing this branch's frozen Bun dependencies in its isolated worktree.
- Run focused tests, TS, static diff review, full protected main guard; nonforce PR and exact Lovable import + publication only after all mandatory guards pass.
- Live verify one one-member public directory returns `noindex,follow`, active community stays indexable, sitemap excludes the thin URL, and AdSense/trust/payment scripts are unchanged.
- AdSense remains under Google's external review; no timeline, approval, ranking, or indexing guarantee.
