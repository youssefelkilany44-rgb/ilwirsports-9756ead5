# Task 2 — fix round 2 package (re-review of `43235723b`: 1 new Important)

Plan: `evidence/store-first/PHASE_E_DIGITAL_FLOW_PLAN.md` · Ledger: `.superpowers/sdd/phase-e/progress.md`
Earlier packages: `task-2-package.md`, `task-2-fix1-package.md` (constraints still apply).

## The finding (verbatim from the scoped re-review, controller-verified against the code)
> `OrderActions.tsx:20-24` and the `SHARE_CALL_SITES` comment claim `openExternal` "owns … the
> visibility watchdog". It does not: `watchForSchemeDenial` and `actionableFallback` are called only
> from `openWhatsAppShare` (`external-open.ts:215-260`); `openExternal` (125-176) only ladders and
> tracks. So the fallback-toast half of finding A is unfixed — in a webview that accepts the
> navigation without handing off, the control still fails silently. (Choosing `openExternal` is itself
> defensible: `whatsappShareUrl` cannot carry a phone number.)

Controller verification: `src/lib/external-open.ts` — `openExternal` (line ~125) has no watchdog;
`openWhatsAppShare` (~215) runs `pickWhatsAppLaunchStrategy` → `tryLaunch` → `watchForSchemeDenial`
(~328) → `actionableFallback` (~397). `actionableFallback` is hard-wired to a share CAPTION: it copies
`text` and retries `whatsappNativeUrl(text)`, which has no `phone=` — wrong for an order inquiry.

## What to build
A phone-aware WhatsApp chat launcher with the SAME safety net as the share flow, used by the
"Inquire on WhatsApp" control in `src/components/orders/OrderActions.tsx`:
1. Launch order from `pickWhatsAppLaunchStrategy(platform, webview)` (anchor-first on mobile and in
   in-app webviews; window_open first on desktop) — this also resolves the re-review's deferred
   observation that `openExternal`'s default ladder is desktop-order.
2. URL = the existing `whatsappOrderInquiryUrl(number, orderId)` (`whatsapp://send?phone=…&text=…`).
   Do NOT introduce `wa.me` (guarded by `whatsapp-no-inapp-rendering-regression`).
3. After a successful launch, the visibility watchdog (`watchForSchemeDenial` semantics: hidden /
   pagehide within ~1600 ms = handoff; else denial).
4. On denial or when every method is blocked, an actionable fallback that fits an INQUIRY: copy the
   inquiry message (it contains the order reference) to the clipboard, show the store's WhatsApp
   number in the toast so the customer can message it manually, and offer a retry action that uses
   the phone-bearing URL. Label it for what it does. If you can wire it cleanly, a secondary path to
   "Message support" (in-app) is welcome — the customer must never be left with nothing.
Prefer generalising the existing private watchdog/fallback (e.g. parameterise the copy text, retry URL
and toast copy) over duplicating them. **`openWhatsAppShare` must behave byte-for-byte as today** —
same toast text, same clipboard text, same retry URL, same telemetry stages — pin that with a
regression test before you refactor.

Correct the false comments: `OrderActions.tsx` header (~lines 20-29) and the `SHARE_CALL_SITES`
comment in `src/test/whatsapp-share-uses-external-open.test.ts` must describe what the code really
does after your change. Keep that suite enforcing the import + call for this file (update what it
asserts if the call site changes from `openExternal` to the new launcher; never weaken it to pass).

## Also in this round (deferred observation, cheap, owner's 375px bar)
The reserved placeholder for the actions row in `src/routes/orders.tsx` (`ORDER_ACTIONS_RESERVED_CLASS`)
is one 36px line, but at 375px with 4 controls the real row wraps to ~2 lines, so the card still
re-measures once. Make the reservation match the real row at 375px (or make the row not wrap, e.g.
a 2×2 grid at narrow widths with stable height). Test the class/structure; state honestly that the
pixel result is UNVERIFIED until a real browser at 375px.

## PARKED (controller ruling)
An `indeterminate` order with real tracking renders the Truck/Track chip under a track that stops at
"Paid" — cannot occur live (no published product declares `delivery_method`); parked for final review.

## Tests (TDD, negative controls mandatory)
- Fake `document.visibilityState` / timers: launch accepted but tab stays visible → fallback toast
  shown, clipboard gets the inquiry text, retry URL carries `phone=`. Negative control: tab goes
  hidden within the window → NO fallback.
- Every method blocked → fallback shown immediately.
- Webview / mobile → anchor is tried first; desktop → window_open first.
- `openWhatsAppShare` regression pin (above).

## Constraints
NO builds. Tests only via
`NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/vitest run --project unit --pool=forks --poolOptions.forks.singleFork=true --maxWorkers=1 <files>`.
No full suite. Explicit-path staging; never `routeTree.gen.ts`, `public/*.json`, `reports/*`. LF endings.
Commit on `fix/017-launch-blockers`; do not push. No reset/checkout/restore/clean/stash. No new npm deps.
Report: DID / EVIDENCE (real output) / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score.
