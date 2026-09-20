# Deployed SHA baseline (T-014-005)

**Fetched:** 2026-09-20T16:45:33Z · **Class:** DEPLOYED_BROWSER
**Probe:** `curl -s https://ilwirsports.app/version.json`

## Raw response

```json
{
  "build": "735e71c7fe8a7b8b3fa81a0311336a2fa4deb53c",
  "timestamp": 1789919110,
  "branch": "__orphan__",
  "repo_owner": null,
  "repo_name": null
}
```

## Verdict — **the deployed build equals merged main**

| Field | Value |
|---|---|
| deployed `build` | `735e71c7fe8a7b8b3fa81a0311336a2fa4deb53c` |
| remote `main` (`git ls-remote origin main`) | `735e71c7fe8a7b8b3fa81a0311336a2fa4deb53c` |
| equality | **YES — exact** |
| build timestamp | `1789919110` → 2026-09-20T15:45:10Z |
| PR #9 merged at | 2026-09-20T15:45:11Z |

This **closes Spec 008 T018b**, which has been open since 2026-09-08 recording that
live reported an orphan build. It no longer does. The deployed build is the PR #9
merge commit, published within one second of the merge.

**Consequence for the programme:** every `live` claim can now be anchored to a real
commit. The `live` baseline for Spec 014 is **`735e71c7f`**.

### Caveat on the metadata fields

`branch` reads `__orphan__` and both repo fields are `null`. Those fields are written
by the publish pipeline and are not evidence of an orphan build; the `build` SHA is
the load-bearing value and it resolves exactly to merged main. Recorded as-is rather
than interpreted.

## Positive test — the SHA resolves

`git ls-remote origin main` returns `735e71c7fe8a7b8b3fa81a0311336a2fa4deb53c`, and
the GitHub API confirms it is the merge commit of PR #9. The deployed value is a real
commit on this repository, not a placeholder.

## Negative control — the probe reaches the real origin, not a cache shell

```
curl -s -o /dev/null -w "%{http_code}" https://ilwirsports.app/this-path-does-not-exist-xyz-123
→ 404
```

A nonsense path returns 404, so the 200 on `/version.json` is a real origin response
and not a catch-all cache shell answering everything.

## Anchor rule for the rest of Spec 014

Any later task that claims a `live` or `DEPLOYED_BROWSER` result must record whether
the deployed SHA still equals `735e71c7f`. If a later publish moves it, the new value
is recorded here before any further `live` claim is made.
