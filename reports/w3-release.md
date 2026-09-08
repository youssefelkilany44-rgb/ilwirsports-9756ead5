# Worker E — SPECS 001-011 + ADSENSE/SEO, Wave 2 release (`feat/w3-release`)

Base: canonical tip `923a44489`. Worktree `ilwir-w3-release`, branch
`feat/w3-release`. No push, no force-push, no merge, no stash (per-branch
commits only). No product-domain logic, no payments, no migrations touched.

## DID

1. Ran analyze over specs 001-011 open tasks (13/6/2/97/3/64/78/0/12/1/15).
   Genuine-gap rule applied: zero-consumer module != implemented, mocks !=
   provider/device proof, skipped test != gate. Nearly all open rows are
   owner-gated (sandbox/device/live/migrations) or product-domain logic
   outside this worker's ownership — recorded, not mass-checked.
2. Revived two skipped SEO gates inside ownership (sitemap/blog/seo routes +
   audit script/tests):
   - `src/test/blog-seo.test.ts`: 14 skipped → 10 green. Suites 1–2
     (`/blog index head`, `buildSeoArticleHead`) un-skipped unmodified —
     assertions match the live head contract. Suite 3 rewritten: the
     hardcoded 8-slug list had rotted (16 posts now); replaced with
     mechanical bidirectional parity (index POSTS ↔ STATIC_BLOG_ENTRIES ↔
     route files + ItemList count).
   - `src/test/markets-seo.test.ts`: repointed the skipped sitemap assertion
     from `src/routes/sitemap[.]xml.ts` to `src/lib/sitemap-shared.ts` (static
     entries moved in the wave2-release split) and un-skipped. 9/9 green.
3. Release evidence, read-only against LIVE: content audit (`exit 1`, empty
   `sitemap-articles` as before), serving probe (4/4 pass), TanStack
   alignment (1.163.3/1.163.3), `/version.json` still orphan `bd2b35f2d`,
   robots/ads.txt/trust/canonicals/nav verified (details in ADSENSE_READY.md
   append + DEFECTS below).
4. Static sitemap/blog integrity: 16/16 POSTS slugs == 16/16 sitemap entries
   == 16/16 route files; live `sitemap-blog.xml` carries 17 locs; live
   `sitemap-articles.xml` confirmed empty `<urlset/>`.

## EVIDENCE

- `vitest run --project unit` (14 owned files: blog/markets/seo-sitemap/
  lane-d/content-readiness/wave1-readiness/adslot/ad-density/worship-ads/
  sitemap-quality/lastmod/failure-truth/private-routes/hreflang): **139
  passed / 0 failed / 0 skipped.**
- Before: `blog-seo` 14 skipped, `markets-seo` 1 skipped. After: 0 skipped
  in either file.
- Negative control: scratch derivation with one sitemap slug deleted reports
  the orphan (`best-futsal-courts-kuala-lumpur`) and unmutated parity reads
  EQUAL (16 slugs). The gate discriminates; it is not a tautology.
- `node scripts/check-tanstack-alignment.mjs`: `react-start 1.163.3`,
  `react-router 1.163.3`, peer `1.163.3` — aligned.
- `tsc --noEmit`: 1 error, pre-existing + environmental, in untouched
  out-of-scope `src/lib/app-icon.functions.ts` (imports CI-baked
  `src/generated/repo-info.ts`, git-ignored per `.gitignore:36`, absent
  locally, identical at HEAD). Zero errors from touched files.
- Live numbers: see ADSENSE_READY.md append (350 declared / 37 sampled, all
  200, 12 thin / 9 sparse / `~93` est., dup groups 0, exit 1).

## FILES

- Modified: `src/test/blog-seo.test.ts`, `src/test/markets-seo.test.ts`
- Appended: `ADSENSE_READY.md` (measurement only; verdict stays NO)
- Created: `reports/w3-release.md` (this file)
- Explicitly NOT touched: `src/routes/__root.tsx` (shared, propose-only),
  all product/payment/migration files, all `specs/*/tasks.md` checkboxes,
  the pre-existing `stash@{0}` on another branch.

## TESTS

Focused vitest only (no full suite, per instructions): 139/139 green across
the 14 owned files above. `tsc`: 1 pre-existing environmental error (see
EVIDENCE). Read-only live audits: content audit, serving probe, TanStack
alignment, version/robots/ads.txt/trust/nav checks. No browser walk (dev SSR
cold-start ~5 min per wave2-ux report; no owned UI change needed one).

## DEFECTS (found this wave, with disposition)

1. `blog-seo.test.ts` fully skipped (14 tests) with a STALE note; suite 3's
   slug list rotted 8 → 16. FIXED in-branch (revive + mechanical parity).
2. `markets-seo.test.ts` sitemap assertion read the wrong file after the
   sitemap split and was skipped instead of repointed. FIXED (1-line repoint).
3. `src/routes/__root.tsx` default head has no canonical/hreflang fallback
   (confirmed lines 275–348: meta/links/scripts, no canonical). Per-route
   heads (`/blog`, `/`, `/markets`) set their own; deep routes without a
   head inherit none. PROPOSE-ONLY (shared file): add
   `links: [{ rel: "canonical", href: <route-canonical> }]` fallback in the
   root head (or a `head()` merger that backfills canonical from the matched
   route's canonical when absent), plus `hreflang="en-my"` self-reference
   per the existing `seo-hreflang-coverage` contract. Needs root edit +
   publish + live re-measure. NOT implemented here.
4. Skipped-suite class repo-wide (~60 `describe.skip`/`it.skip` hits, mostly
   sessions/store/FCM/product): observed, OUT OF SCOPE, not touched. A
   skipped suite is not coverage; lane owners should revive-or-delete with
   negative controls as done here.

## PER-SPEC DELTA (what converged this wave — nothing mass-checked)

| Spec | Open | This wave | Disposition |
|---|---|---|---|
| 001 competition-platform | 13 | 0 converged | Owner-gated (FK query, sandbox, push device, migrations) + product logic. No in-scope gap. |
| 002 club-chat | 6 | 0 converged | Schema/RLS/migration + product logic; out of ownership. C-01..C-06 stand. |
| 003 competition-ops | 2 | 0 converged | Both owner-gated (sandbox payment, owner SQL). |
| 004 experience-expansion | 97 | 0 converged | E2E/device/live rows owner-gated; product-logic rows out of ownership. XP-curve S-X/S-Z items untouched (product-domain). |
| 005 mcp-staff | 3 | 0 converged | All owner SQL/live-verify. |
| 006 store-commerce | 64 | 0 converged | E2E/sandbox/email/device rows owner-gated; S-K/S-C product rows out of ownership. |
| 007 launch-readiness | 78 | 0 checkboxes; related gates green | T060–T062 subject matter covered by green gates (`adslot-no-slot-null`, `seo-private-routes`), but 007's own evidence files/acceptance are its lane's to stamp — checkboxes untouched. CUJ E2E/device rows owner-gated. |
| 008 club-competition | 0 | confirmed still 0 | Untouched; no regression introduced (no shared-file edits). |
| 009 admin-surface | 12 | 0 converged | Admin product UI; out of ownership (product-domain + shared admin files). |
| 010 adsense-monetisation | 1 (T018 OWNER ONLY) | 0 converged; evidence extended | T018 stays open by rule — no submission attempted. Revived blog/markets gates + live re-measure support it. |
| 011 store-cutover | 15 | 0 converged | Payments/runbook/sandbox/live; out of ownership + owner-gated. |

Zero `tasks.md` checkboxes changed. Zero-consumer modules (membership
lifecycle, `flex-journey`, `team-league`, `tournament-bracket`) remain
zero-consumer — recorded as NOT implemented, not papered over. FCM/email
remain no-device/no-send. 004/006/007 E2E/device/live-proof rows remain
genuinely open behind owner gates (migrations apply + publish + sandbox
credentials + real devices).

## ADSENSE BLOCKERS (live numbers, nothing submitted)

1. Deployment gap: live build `bd2b35f2d` orphan; branch fixes (articles
   gate, HomeIntro, venue bodies) undeployed. Re-run audit after publish.
2. `empty sitemap: sitemap-articles` — advertised, 0 URLs (live child
   verified empty). Branch gate clears the index axis post-deploy.
3. Thin surface `~93/350` est.: `/` 395 chars, `/elite` 633, products 4/4,
   venues 6/6 (~473–504). Per-section genuine-fix vs noindex in
   ADSENSE_READY.md append — genuine-fix everywhere (post-deploy re-measure);
   noindex recommended nowhere (flagship URL, commercial core, local-SEO
   core). No pages fabricated.
4. Root canonical/hreflang fallback missing (DEFECT 3, propose-only).
5. Submission (010/T018) owner-only, not authorized here.

Serving layer green: ads.txt 200 + pub-id match, loader + meta on `/play`,
slot valid, no CSP block, trust pages 200, home trust-nav + self canonical
present. ADSENSE_READY stays **NO** until deployed evidence moves.

## NOT PROVEN

No checkout run, no webhook, no sandbox/live payment, no email/push/device,
no migration apply, no publish, no browser walk of changed surfaces (test-only
change; no UI delta to walk). Branch fixes unverified on the public site
until `/version.json` names this branch's build. Full unit suite not re-run
(139 focused green; canonical-tip full gate stands in HANDOFF.md).

## NOT DONE

- Root-head canonical/hreflang fallback (proposed, needs root edit).
- Publish + live re-measure of every number above.
- 004/006/007 E2E/device/live-proof rows (owner gates: migrations, publish,
  sandbox credentials, real devices, fixtures).
- 010/T018 submission (owner only).
- Full-suite re-stamp after this branch's test-only change.

## COMMIT SHA

To be filled at commit: `feat/w3-release` on top of `923a44489` (this report
+ ADSENSE_READY.md append + 2 test files). No push.

## INTEGRATION NOTES

- For root: the two revived gates are additive (no existing test modified
  except un-skip + one assertion repoint); lane-d `seo-sitemap` assertions
  pass unchanged. Merging is test-only + docs-only; zero runtime delta.
- For 007 lane: T060–T062 may cite `adslot-no-slot-null` (2), `blog-seo`
  (10), `markets-seo` (9) as supporting gates, but 007's own evidence files
  still need its lane stamp — do not close 007 tasks from this report.
- For AdSense lane: next measurement is `node
  scripts/adsense-content-audit.mjs --per-section 6 --json` after publish;
  expect the `sitemap-articles` finding to clear and pages/products/venues
  rows to move; homepage + PDP re-check first.
- `node_modules` in this worktree was installed via `npm install
  --legacy-peer-deps` (peer conflict on `dev @storybook/addon-mcp`; same
  workaround sibling trees use). Untracked, uncommitted.
- NEVER touched the foreign `stash@{0}` (root's QA-churn stash on
  `codex/commerce-kernel-convergence`); `git stash` not used at any point.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| (none — no `skill` tool invocation; Spec Kit chain run manually: analyze over `specs/*/tasks.md`, bounded implement of 2 owned test files, converge via focused gates + negative control) | — | — |

Unbacked rows: none. No skill was loaded; no skill claim is made.

## SELF-SCORE: 8/10

+2 genuine skipped gates revived with negative control, +live-measured
AdSense verdict with per-section fix guidance, +zero out-of-ownership edits,
+per-spec honest delta with no checkbox churn. −2: no browser/DOM proof of
anything (test-only change, acceptable), root-head fallback left as proposal,
full suite not re-stamped.
