# Public crawlability — SB-17

## Source evidence

- `src/routes/play.tsx` defines the `/play` route with `robots: index, follow` and canonical URL `https://ilwirsports.app/play`.
- `public/robots.txt` allows `/` for the default crawler group. It does not disallow `/profile` or `/deen`, so crawlers can read those pages' route-level metadata.
- `src/routes/_tabs.profile.tsx` keeps the private profile surface `noindex,nofollow,noarchive`; `src/test/seo-private-routes.test.ts` pins that policy and the `/play` robots and canonical metadata.

## Runtime probes

| Probe | Expected observation | Status |
|---|---|---|
| Open `/` as a signed-out guest | Public guest entry renders without an authentication redirect | UNVERIFIED — Phase D browser check |
| Open `/play` as a signed-out guest | HTTP 200; rendered robots metadata is `index, follow`; canonical is `https://ilwirsports.app/play` | UNVERIFIED — Phase D browser check |
| Open a nonsense path | HTTP 404, not a successful app shell or redirect | UNVERIFIED — Phase D live probe |

The focused route metadata test is LOCAL_TESTED. It does not establish deployed behavior or a live 404 response.
