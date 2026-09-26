# T-014-334 browser gate checkpoint (2026-09-27)

Status: QA harness LOCAL_TESTED; customer acceptance still NOT PROVEN.
Application source input:8d1eeea1415672899d9195078fdf784aadb1937b.
Worktree/branch:repair-runtime-0924 / repair/runtime-0924, PR15.

## Changes

- Replaced the log-only Store script with asserted public catalogue/PDP checks.
  Actual `/product/<slug>` links must contain formatted prices, navigate to a
  successful PDP with a displayed price and loaded primary image. Search must
  remove and restore product links, not merely render its SSR input.
- CTA trial clicks, nine-point hit tests, visual viewport bounds, text bounds,
  opacity,44px minimum size and keyboard focus are asserted without purchase.
  Optional Obsidian configuration checks QA PLAYER/07 and Your kit text.
- Explicit origin and declared candidate SHA preflight; wrong SHA fails,
  omitted expected SHA cannot produce candidate PASS. Nonsense route must404.
  Default seven widths and LTR/DOM RTL stop at first failure, not silent skips.
- No application, dependency, SQL, credential, server or product-data change.

## Executed evidence

Installed Google Chrome, isolated headless context; no browser installation.

- `node --check scripts/qa/final-store-browser-check.mjs`:exit0.
- `node scripts/qa/final-store-browser-check.mjs --self-test`:exit0.
  Eleven named controls: valid button; covered, clipped, transparent,
  undersized, disabled and overflowing-text controls rejected; page overflow
  rejected; orders/foreign/unpriced links rejected; actual priced link accepted;
  malformed/absent prices rejected. These are synthetic harness controls only.
  Report:`%TEMP%/ilwir-store-browser-gate-20260927/final-store-harness-controls.json`.
- `QA_WIDTHS=375` read-only run against retained `http://127.0.0.1:4176`:exit1.
  First375 LTR probe reported dynamic-import-failed and timed out waiting for
  a visible product link. Screenshot was opened and shows skeleton cards.
  Artifacts retained under `%TEMP%/ilwir-store-browser-gate-20260927/`:
  `final-store-draft-recovery-local.json` and
  `draft-recovery-local-375-ltr-failed.png` (opened and inspected).
  This diagnostic preceded four additional harness negative controls; it is
  not a successful end-to-end test of the final script or final app.
- Origin's version.json declares1b62140d4d6c833aa6c9235e3d23ea4086264ec4,
  not input8d1eeea. No expected SHA was supplied for that diagnostic; no candidate
  identity was asserted. Direct client-entry and nonsense-route probes both404.
  Existing QA README already records this dev hydration limitation.
- CUA bootstrap failed with kernel-assets path error. Playwright used installed
  Chrome instead. No privileged workaround or setup change was attempted.
- `node --check scripts/qa/store-browser-assertions.mjs` and `git diff --check`
  passed. Generated browser artifacts were retained outside the source checkout.

Mechanisms follow [Playwright actionability](https://playwright.dev/docs/actionability)
and [VisualViewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport).
Neither API makes a desktop headless run a native phone keyboard test.

## NOT DONE / next

T-014-334 stays SOURCE_PARTIAL. No375px/RTL/native-keyboard/reload/back or S01-S32
customer acceptance passes are claimed. Complete approved built-candidate runtime
and owned fixture are still needed. Do not restart the dev server or create a
new server under the current restriction. T-014-335 manufacturing/restock source
work remains next; its release acceptance retains the unresolved334 dependency.

No TestSprite run: candidate undeployed and no paid execution authorized. No
typecheck/build rerun for QA-script-only changes; prior192-test/typecheck/build
evidence belongs to the unchanged application checkpoint, not this browser run.
D1/D2/preview161500 migrations remain UNAPPLIED. No main merge, Publish or payment.

## Skills

| Skill | Invoked how | Effect |
|---|---|---|
| browser-qa | Read SKILL.md | Screenshots and executable geometry/actionability assertions |
| fable-5.1-intelligence-superpowers | Read relevant SKILL.md section | Confirmed runtime failure; no invented pass or installation |
| codex-orchestration | Read plugin SKILL.md; routing status command | Single root retained; orphan role declarations reported, no worker/model call |

Existing014 spec/plan/tasks are the contract. No new spec or slash-command claim.
