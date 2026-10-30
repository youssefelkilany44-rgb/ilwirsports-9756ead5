# Public crawlability — SB-17 / T061 (FR-028)

## Source evidence

- `src/routes/play.tsx` defines the `/play` route with `robots: index, follow` and canonical URL `https://ilwirsports.app/play`.
- `public/robots.txt` allows `/` for the default crawler group. It does not disallow `/profile` or `/deen`, so crawlers can read those pages' route-level metadata.
- `src/routes/_tabs.profile.tsx` keeps the private profile surface `noindex,nofollow,noarchive`; `src/test/seo-private-routes.test.ts` pins that policy and the `/play` robots and canonical metadata.

## Runtime probes — measured 2026-10-30 (local dev server)

Probed with plain `curl -s` GET against `vite dev` on `http://localhost:8080`,
**with no session cookie**. HEAD is not used: it misreports the sitemap content
type.

| Probe | Expected observation | Observed | Status |
|---|---|---|---|
| `/` as a signed-out guest | renders without an auth redirect | 200, 29 759 bytes, canonical `https://ilwirsports.app/`, no `robots` meta (default indexable) | **LOCAL_MEASURED** |
| `/play` as a signed-out guest | 200; `index, follow`; canonical `/play` | 200, 60 771 bytes, `<meta name="robots" content="index, follow">`, canonical `https://ilwirsports.app/play` | **LOCAL_MEASURED** |
| `/sessions` as a signed-out guest | renders | 200, 45 738 bytes, canonical `https://ilwirsports.app/sessions` | **LOCAL_MEASURED** |
| `/clubs` as a signed-out guest | renders | 200, 38 899 bytes, canonical `https://ilwirsports.app/clubs` | **LOCAL_MEASURED** |
| `/deen` as a signed-out guest | renders | 200, 30 384 bytes, canonical `https://ilwirsports.app/deen` | **LOCAL_MEASURED** |
| A nonsense path | 404, not an app shell or redirect | `/definitely-not-a-route-xyz` → **404**, 20 046-byte not-found page | **LOCAL_MEASURED (control passes)** |

The 404 control is what makes the five 200s meaningful: the app does not answer
every path with a success shell.

## robots.txt as served

```
User-agent: *
Allow: /
Disallow: /admin        Disallow: /admin/
Disallow: /api/         Disallow: /auth/
Disallow: /checkout     Disallow: /cart
Disallow: /settings     Disallow: /onboarding
Disallow: /notifications  Disallow: /my-reports
Disallow: /orders       Disallow: /unsubscribe
Disallow: /reset-password  Disallow: /forgot-password
Disallow: /poster-diff
```

`/admin` is disallowed here **and** every admin route carries
`noindex,nofollow` in its own `head()` — verified in `admin.seo-scan.tsx`,
`admin.seo-dispatch.tsx`, `admin.debug.tsx` and `admin.invite.$token.tsx`.

## Still unverified

| Claim | Status |
|---|---|
| The deployed production domain serves these routes crawlably | UNVERIFIED — no deploy in this session; a push is not a deploy |
| The production 404 is a real 404, not a soft 404 served with 200 | UNVERIFIED — measured locally only |
| Google has indexed `/play` | UNVERIFIED — needs Search Console, which this environment cannot reach |

The focused route metadata test is LOCAL_TESTED. Local probes do not establish
deployed behaviour.
