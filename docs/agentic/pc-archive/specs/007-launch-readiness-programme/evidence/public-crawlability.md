# Public crawlability — T061 / FR-028

**Measured against:** `https://ilwirsports.app`, deployed build `e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe`
(read from `/version.json` on this run). **This is the deployed build, not this worktree.** Every
result below is a statement about production as it is today. It does not prove the unreleased
changes in this worktree. Status: `live` for the deployed build only.

Method: `Invoke-WebRequest` with GET (not HEAD). A HEAD request misreports sitemap content-type
(see T062 note).

| Probe | Result | Reading |
|---|---|---|
| `/` | 200, `text/html; charset=utf-8`, 32,355 chars | public home reachable signed-out |
| `/store` | 200, 45,933 chars | public store reachable |
| `/compete` | 200, 40,041 chars | public competition page reachable |
| `/__no_such_page_probe__` | **404** | the probe discriminates: a nonsense path is refused |
| `/sitemap.xml` | 200, `application/xml`, 940 chars | sitemap index reachable |
| `/robots.txt` | 200, `text/plain`, 4,634 chars | robots reachable |

Negative control: the 404 on a nonsense path shows the check can fail. A host that answered 200 to
everything would have passed the first four rows and failed this one.

Guard test: `src/test/seo-private-routes.test.ts` (3 tests, passed in this worktree).

NOT DONE:
- The T061 wording asks to extend `seo-private-routes.test.ts`. It was not extended in this pass.
- The play route (`/play`) is public-facing in the source (`src/routes/play.tsx`). It was not probed
  against the deployed build in this pass.
- Results are for the deployed SHA above. A republish must re-run this probe.
