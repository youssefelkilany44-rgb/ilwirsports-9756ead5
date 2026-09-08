# Wave 1 AdSense / SEO readiness evidence

Date: 2026-09-08  
Worktree: `D:/app/ilwirsports2/_codex_work/luna-0908-adsense`  
Branch base: `6281e232eb93734247034b8d40fa5ce752b18ace`

## Result

**NOT READY.** The live audit is useful evidence, but it is not an approval
prediction and it did not submit anything to AdSense or Search Console.

## Official guidance

Google's current guidance describes unique/original/relevant content, clear
navigation, user experience, policy compliance, and a live accessible site. It
does not define a required article count or guarantee approval:

- [AdSense page readiness](https://support.google.com/adsense/answer/7299563?hl=en)
- [AdSense eligibility](https://support.google.com/adsense/answer/9724?hl=en)
- [AdSense not-ready guidance](https://support.google.com/adsense/answer/12176698?hl=en)
- [Google Search sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [Google Search spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- [Google Search `noindex` guidance](https://developers.google.com/search/docs/crawling-indexing/block-indexing)

The repository's `<800` thin and `<1500` sparse values are diagnostic bands only.
They are not Google's published thresholds. A `noindex` header on an XML sitemap
child is diagnostic-only; `noindex` on a submitted HTML page blocks readiness.

## Live run

Command:

```text
node scripts/adsense-content-audit.mjs --per-section 6 --json
```

Observed `/version.json`:

```json
{ "build": "bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e", "branch": "__orphan__" }
```

That build is older than this branch and does not prove the branch changes.

| Child     | Declared | Sampled |   Thin | Sparse | Non-200 |
| --------- | -------: | ------: | -----: | -----: | ------: |
| pages     |       28 |       6 |      2 |      0 |       0 |
| clubs     |      105 |       6 |      0 |      6 |       0 |
| sessions  |        3 |       3 |      0 |      3 |       0 |
| blog      |       17 |       6 |      0 |      0 |       0 |
| articles  |    **0** |       0 |      0 |      0 |       0 |
| sports    |      113 |       6 |      0 |      0 |       0 |
| products  |        4 |       4 |      4 |      0 |       0 |
| venues    |       80 |       6 |      6 |      0 |       0 |
| **Total** |  **350** |  **37** | **12** |  **9** |   **0** |

All 37 sampled page responses were HTTP 200. Duplicate title groups: `0`.
Duplicate description groups: `0`. Estimated thin across the declared sitemap:
`~93`, explicitly labelled an estimate. The updated command exited `1` because
`sitemap-articles` is advertised but contains zero URLs.

## Changes in this checkpoint

- The audit now reports empty children, noindex headers, page/sitemap HTTP
  failures, and a nonzero exit for incomplete or contradictory public sitemap
  evidence. XML-child noindex is not itself a blocker; submitted HTML noindex is.
- Failed responses are excluded from thin/sparse content counts. An estimate is
  `null` when any sampled section is incomplete rather than silently extrapolated.
- The blog index removed unsupported wording about market growth and first-hand
  host experience; its list and structured metadata remain server-rendered.
- Focused tests cover empty-sitemap counting, failed-response handling,
  unavailable-index handling, and the blog-index wording guard.

## Root request

`src/routes/sitemap[.]xml.ts` is outside this worker's ownership and is currently
unconditional. Root should make `sitemap-articles.xml` conditional on at least one
published article, or remove it from the sitemap index until then, and update the
registration test. Do not create filler content.

## Not proven

- This branch is not deployed.
- No AdSense account state, review outcome, campaign, or submission was accessed.
- No production sitemap code was changed here.
- The live thin rows were measured, but their post-deploy causes remain
  unverified until the intended build is published and re-audited.

## Wave-2 convergence update — 2026-09-08 (Worker E, `feat/wave2-release`)

- Root request fulfilled in-branch: `src/routes/sitemap[.]xml.ts` now gates
  `/sitemap-articles.xml` on `publishedArticleCount() > 0` (fail-closed on DB
  error). The child route file stays, unadvertised, until a real published
  article exists. No filler content created. Regression-locked in
  `src/test/adsense-lane-d-gates.test.ts`; static registration assertions in
  `src/test/seo-sitemap.test.ts` still pass unchanged.
- Live re-measurement this session (read-only, `--per-section 6 --json`):
  350 declared / 37 sampled / 12 thin / 9 sparse / `~93` estimated thin /
  exit `1` on the still-advertised empty `sitemap-articles` — branch fix
  unpublished, verdict unchanged: **NOT READY**.
- Catalogue injection scanner: was RED on `src/server/import-draft.ts:20,34`
  (`admin.from("products")` via injected param). Fixed with a real contract
  test (`src/test/import-draft-injection-contract.test.ts`: every production
  call injects `supabaseAdmin`, helper constructs no client, caller-credential
  negative control) instead of a blanket exemption; the catalogue scan now
  carries an evidenced cross-reference and is green.
