# T-014-212 — Interaction coverage (LOCAL half)

**Evidence class:** SOURCE+TESTED_LOCAL, browser-measured. Deployed half is
BLOCKED(OG-204).

**Harness:** `scripts/interaction-matrix.mjs` — 6 checks, each asserting an
**observable behaviour**, never a class name or a source string.

## Result: 4 PASS, 2 honestly `not-exercised`, 0 FAIL

The two `not-exercised` entries are the point of this harness. Both were
initially scored `PASS` by my own code, and both were wrong — I caught them by
reading the raw measurements rather than the verdict:

```
{ "checks": 6, "passed": 4, "notExercised": 2, "failed": 0 }
negativeControl: PASSED
```

| Check | Verdict | What was measured |
|---|---|---|
| **deep link** | **PASS** | `/store` deep-linked directly: `mainIntact: true`, 0 raw errors |
| **back** | **PASS** | `/store` → `/notifications` → back landed on `/store`, `mainIntact: true` |
| **refresh** | **PASS** | `/cart` reloaded: same path, `mainIntact: true`, 0 raw errors, 0 page errors |
| **slow response** | **PASS** | 3000ms latency / 20KB/s via CDP: 1 busy element during load, 0 raw errors, content rendered after 18.5s |
| **offline** | **not-exercised** | see below |
| **double click** | **not-exercised** | see below |

### Why `offline` is not-exercised (and was a false pass)

First run scored `PASS` because the page had text and no raw backend error.
The text was:

> `Press space to play Try: Checking the network cables, modem, and router Reconnecting to Wi-Fi Running Windows Network Di…`

That is **Chrome's own offline error page**. The app never rendered at all —
so the check was measuring the browser, not the product. It cannot be scored as
app behaviour: a genuine offline test needs an app-level offline shell /
service worker, which this local build does not serve. The harness now detects
the browser error page and returns `not-exercised` with that reason.

### Why `double click` is not-exercised (and was a false pass)

First run scored `PASS` on "two clicks caused ≤ 1 navigation". It caused
**0** navigations — the click landed on `Sign in` on `/login`, which submits a
form and does not navigate. Zero effects proves nothing about idempotency: it
means the action never fired.

The check now requires a **demonstrably observable** effect before it will
score. A real double-click idempotency proof needs a mutating action against
live data — add-to-cart, RSVP, purchase — which the local worker cannot serve
(no Supabase env). Chained to OG-204.

### Negative control

A fixture containing `PGRST301: relation "orders" does not exist` and
`Cannot read properties of undefined` is fed to the same detector used by the
offline/slow checks. It catches **3** raw-error patterns and offers no retry
control — proving those checks' `rawErrors.length === 0` assertion can fail.
Without this, the checks would pass on any page that happens to be blank.

## Honest limitation

The local worker has no Supabase env vars, so **no data-mutating interaction can
be exercised here**. Three of these six checks are structural (deep link, back,
refresh) and are genuinely proven; the two that need real data are named rather
than claimed. The deployed half of this task remains open under OG-204.

## Reproduce

```bash
node scripts/interaction-matrix.mjs --base=http://127.0.0.1:4319
```

JSON: `evidence/browser/interactions.json`
