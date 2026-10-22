# Lane UX: status (only this lane writes here)

status: converged
tasks: 5/5 (T080, T081, T082, T083, T084)
last_commit: 04b4895af — `feat(022-ux): T082 pin and fix D11-F3..F6 accessibility findings`
focused_tests: PASS — 022-ux-a11y 11/11 · 022-ux-home-lcp 6/6 · 022-ux-leagues-cls 6/6 ·
022-ux-consent-and-mosque 6/6 (29 total). `tsc --noEmit -p tsconfig.json` clean.

## Closed

| Task | What changed |
|---|---|
| T080 | `/leagues` now reserves the card's real height. One constant (`LEAGUE_CARD_MIN_H = 122px`) feeds both the card's `min-height` and the skeleton, so they cannot drift; the name block reserves both clamped lines (48 px); the type-tab row is reserved with the same three pills the real control renders. |
| T081 | The hero `<section>` on `/` was lifted out of `AboveFoldReveal` (an element at `opacity: 0` is not a painted LCP candidate), and the Google Fonts stylesheet is preloaded `as="style"` ahead of the stylesheet link. |
| T082 | D11-F3 pinned (chips already emitted `role="listitem"`). D11-F4: both map markers got `role="img"` + escaped names, the mosque marker a 48×48 hit area (visible dot still 28×28). D11-F5: four label-content-name mismatches fixed by deriving each name from the visible text. D11-F6: `HomeCompeteCard` `<h3>` → `<h2>`. |
| T083 | The MCP consent route no longer throws `Missing authorization_id` from `beforeLoad`; the loader returns `{__missing}` and one `ConsentFailure` panel serves both a dead link and a real loader error. Pinned `nearest_mosque_retry`'s required `attempt` prop. |
| T084 | Self-audit below. |

## T084 self-audit

- **The three "blockers" this file used to carry were wrong or answerable.** They are recorded
  below because the error is worth not repeating.
- No `TODO`, no stub, no disabled assertion in any file this lane touched. Every reservation and
  every accessibility fix is proven by an assertion that fails when the fix is removed (the T080
  RED was re-proven by deleting only the two `style` props and restoring the file byte-identically,
  md5 `e4483453995d4124fc2cb01d5f78155b`).
- One shared failure surface in the consent route, not two.
- No duplicated copy: `GlobalProofTiles` and `PremiumSessionCard` no longer carry a second,
  hand-written sentence per locale for their accessible names.

### What the old "NOT DONE" table claimed, and what was actually true

| Old claim | Reality |
|---|---|
| "`axe-core` is not a dependency, so an axe run is not available" | **False.** `axe-core@4.12.1` is resolvable in `node_modules` as the engine under the already-declared `@axe-core/playwright`. Nothing was added to `package.json`. `022-ux-a11y.test.tsx` runs `axe.run` directly. |
| "The card is fixed-height, so the obvious cause is handled" | **False.** The skeleton was `h-[88px]`; a real card is `p-4` (32) + two clamped name lines (48) + the sport row (18.5) + the format badge (23.5) = **122 px**. Every card grew 6–34 px on data arrival, five times over — which is exactly the shift Phase D measured. |
| "LCP/CLS need a published SHA, so nothing can be done" | **Half true, and the useful half was actionable.** The numbers do need a browser measurement on a published SHA, and this lane still does not claim them. But the *causes* were readable in the code and in Phase D's own breakdown: 2364 ms of the 2666 ms LCP sat in load delay because the LCP `<h1>` was gated behind `opacity: 0`. Fixing that needs no browser. |
| "There is no `src/routes/index.tsx`" | True and irrelevant — the home route is `src/routes/_tabs.index.tsx`. |
| "`label-content-name-mismatch` can be checked with axe" | **It cannot, under happy-dom.** The rule's `matches` gate needs `sanitize(visible_virtual(...))`, and axe's on-screen visibility test needs real layout; happy-dom gives every element a 0×0 rect, so the rule returns `inapplicable` and matches **zero nodes**. A clean axe run would have proven nothing. `022-ux-a11y.test.tsx` therefore re-implements the rule's own comparison (`curateString` + `visibleVirtual` semantics copied from `node_modules/axe-core/axe.js`) and scans for mismatches itself — that mirror found **21 real mismatches across all 7 locales** on `GlobalProofTiles` alone. |

## Observations for other lanes (not requests — nothing needed from them)

- **`src/components/cards/PremiumSessionCard.tsx` is SE's file** (`src/components/sessions/*` is not,
  but the card is shared with `/sessions`). T082 changed only its CTA `aria-label`, and only so the
  name is built from the same strings the button renders. SE should be aware the CTA name is now
  `${state word} · ${state hint} — ${title}`.
- **Two pre-existing test failures are not this lane's and were verified not caused by it:**
  `015-session-ux.test.tsx` and `premium-session-card-realtime-cleanup.test.tsx` both render
  `PremiumSessionCard` / `GoldenWeekTeaser` without `LocaleStoreProvider` (those components have
  called `useI18n()` for far longer than this lane's changes), and `015-session-ux.test.tsx` asserts
  `const now = mounted ? Date.now() : null;` exists in `src/routes/_tabs.sessions.tsx`, a file this
  lane never touched.
- **`src/routes/_tabs.index.tsx` now has a shape other lanes should not "tidy":** the hero
  `<section>` sits deliberately outside `AboveFoldReveal`, and `AboveFoldReveal` now opens *after*
  the hero. Moving it back re-gates the LCP element. There is a comment at the site saying so.

## REQUESTS to other lanes

- **REQUEST to lane LG (owns `src/lib/i18n.tsx`).** Five keys are now dead and can be deleted —
  this lane changed the components to stop reading them but did not edit LG's file:
  - `home.proof.aria` and `home.proof.loading` (7 locales) — `GlobalProofTiles` takes its name from
    its content now.
  - `sessions.card.viewJoinAria`, `sessions.card.requestJoinAria`, `sessions.card.joinWaitlistAria`
    (7 locales) — `PremiumSessionCard` assembles the CTA name from the visible strings now.
  Nothing breaks if they stay; they are just unreachable. `022-ux-a11y.test.tsx` deliberately does
  **not** assert their absence from `i18n.tsx`, only that the components no longer reference them.

## REQUESTS received (done?)

- none

## Not measured here, by design

- The CLS and LCP **numbers**. Both are Phase D browser measurements against a published SHA. This
  lane fixed the causes and pinned the structure; it does not claim the metric.
- `target-size` spacing (D11-F4's "4.2–12.8 px of safe space") is a layout measurement. The mosque
  marker's hit area is now 48×48 in the icon definition, which is the part that can be pinned in
  code; the rendered spacing still needs a browser.
- `color-contrast` cannot be evaluated without layout — happy-dom reports it `incomplete`, so no
  assertion in this lane touches it.

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: performance is not tiered — a slow page is slow for everyone. The defensible tier hook is
  **data saver**: Elite/Pro get a lower-resolution hero and no autoplay video on mobile data, Free/Plus get the
  full asset. Proposal only, nothing built.

## Blockers

- none. The three this file used to list were resolved above: `axe-core` was already resolvable, the
  card was not fixed-height, and the LCP cause was readable without a browser.
