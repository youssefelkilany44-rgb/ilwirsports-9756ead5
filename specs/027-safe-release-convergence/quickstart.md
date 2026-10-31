# Quickstart Validation: Safe Release Convergence

This guide validates spec 027 after implementation. It does not apply migrations, publish products, send real campaigns, enable live payments, invoke the Lovable agent, or deploy.

## 1. Prerequisites and evidence labels

- Work in isolated worktree `w-ms-1028` on `work/ms-1028`.
- Install existing dependencies; do not add a second test runner or spreadsheet stack.
- Prepare local authenticated fixtures for a host and a second player. Do not invent production users or sessions.
- Keep HitPay in sandbox. Actual merchant, webhook, campaign-recipient, device, live schema, and deploy checks require their own authorized prerequisites.
- Obtain actual current TikTok Shop Malaysia and Shopee workbooks for template verification. Without them, template status remains provisional.
- Record results as VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, or NOT DONE with the evidence class named.

## 2. Focused source gates

Use the pinned Vitest binary and a unit-only config copied from the workspace’s `unit` project; do not invoke the Storybook browser project for these runs.

```bash
node ./node_modules/vitest/vitest.mjs run --workspace .tmp/vitest.unit.config.ts \
  src/test/027-session-create-recovery.test.tsx \
  src/test/027-lineup-bench.test.tsx \
  src/test/027-session-realtime.test.tsx \
  src/test/027-marketplace-export.test.ts \
  src/test/027-recap-story.test.tsx
```

Run existing neighbouring regressions, including:

```bash
node ./node_modules/vitest/vitest.mjs run --workspace .tmp/vitest.unit.config.ts \
  src/test/023-lineup-server.test.ts \
  src/test/023-mcp-lineup.test.ts \
  src/test/023-wizard-lineup.test.tsx \
  src/test/023-session-lineup.pglite.test.ts \
  src/test/store-parcel.test.ts \
  src/test/store-parcel-export.test.ts \
  src/test/022-rv-recap.test.tsx \
  src/test/022-rv-auto-recap.test.ts \
  src/test/022-c2-hitpay-runtime.test.ts \
  src/test/hitpay-webhook-contract.test.ts \
  src/test/hitpay-idempotency.test.ts \
  src/test/026-hitpay-panel-ui.test.tsx
```

Add the actual payment/campaign/FCM negative-control suites touched by implementation; do not treat the illustrative minimum above as the whole payment matrix.

After shared boundaries change:

```bash
npm run typecheck
npm run lint
npm run build
```

Run focused lint on changed files during iteration if useful, but retain the final repository gate results. Record exact pass/fail counts and commands. A production build is source evidence only.

## 3. Session creation acceptance

Use immediate, delayed, definite-failure, and lost-response fixtures.

1. Immediate success: assert one create call and navigation only to the returned UUID.
2. Delayed success: wait for recovery, choose “Keep waiting”, then resolve the original request. Assert one create call and one persisted destination.
3. Unknown/lost response: assert no automatic retry, draft retention, and a working existing-sessions recovery path.
4. Definite validation refusal: assert editable failure and no session-detail navigation.
5. Secondary lineup/host-seat failure after create: assert the persisted session remains reachable and is not reported as absent.
6. Negative control: attempt `optimistic-*` navigation and double submission; both must be blocked by the existing guards.

See `contracts/session-creation.md`.

## 4. Bench and realtime acceptance

Use Football and Futsal fixtures with enough join capacity for the intended starters and substitutes.

1. During creation, set three bench players per team. Confirm the saved `position_limits.SUB` is three and `sessions.capacity` is unchanged.
2. Edit names/formation without intending a bench reset; confirm the explicit bench choice follows the contract.
3. Seat two substitutes, then attempt to reduce capacity below the required count. Assert refusal and unchanged spots/settings.
4. Exercise a concurrent final-seat claim/reduction through the PGlite/RPC harness; assert no accepted over-cap state and no silent removal.
5. With host and player views open, perform join, leave, status change, claim, release, host move, and settings change from the other account. Assert both views and WhatsApp text converge without manual refresh.
6. Simulate a missed event/reconnect and hidden→visible document. Assert `SUBSCRIBED`/visibility reconciliation refetches authoritative state.
7. Repeat denied player/host/staff actions and private/public viewer cases. Assert no private payload or unauthorized write and no false empty state.
8. Through the authorized read-only live path, when available, verify realtime publication/RLS separately. Do not infer it from mocked tests.

See `contracts/lineup-realtime.md` and `contracts/assistant-actions.md`.

## 5. Payment and notification acceptance

Run existing source negative controls first. For each invalid signature/environment/order/amount/currency/replay/unauthorized fixture, assert protected state remains unchanged, not merely that an error string returned.

With separately authorized sandbox fixtures only:

- exercise one valid sandbox transition and replay;
- verify the active mode uses only sandbox configuration and no secret is rendered;
- verify campaign preview and fixture dispatch apply audience, opt-out/minimal/quiet-hour rules and audit;
- exercise enhanced-notification support and a limited-capability fallback on actual supported devices when available.

Do not enable live charging or message real users. Missing merchant webhook configuration or devices is a named blocker.

See `contracts/payment-notifications.md`.

## 6. Marketplace export acceptance

Build a mixed local catalog containing selected/unselected, active/inactive/draft/archived, physical/digital, variant/no-variant, complete/incomplete, real-zero-stock, missing-stock, missing-price, missing-SKU, missing-image, non-MYR, and parcel-override cases.

1. Select products and export each format: only selected eligible candidates are evaluated.
2. Clear selection: only all active/published/not-archived physical products are evaluated; UI states this scope.
3. Assert no digital rows and no generated SKU, default price/stock, blank image, currency conversion, or guessed parcel values.
4. Assert real zero stock remains zero and missing stock is rejected rather than coerced.
5. Reopen both XLSX files and compare sheet names, exact headers/order, variation rows, values, and rejection sheets.
6. Simulate missing parcel columns and a distinct query failure: the first yields explicit schema-unavailable rejections; the second is a failed export, not an empty catalog.
7. Compare against actual current seller templates when supplied. Until then record `templateStatus=provisional` and template verification as BLOCKED/NOT DONE.

See `contracts/marketplace-export.md`.

## 7. MCP and recap acceptance

For representative player/host/staff tools, run missing, stale, reused, wrong-actor, wrong-tool/target, changed-state, and expired confirmation cases. Assert refusal before protected writes. Preview and confirm a bench change, then assert browser and MCP reads agree.

For recap/story fixtures:

- public indexed and noindex stories render the automatic story link;
- pending/private-draft/absent states render their truthful fallback and no private URL;
- failed lookup renders failure/retry, not “no story”;
- premium-slug and UUID review links agree across product, MCP, sharing, and metadata;
- the old “Turn into article” control is absent.

See `contracts/assistant-actions.md` and `contracts/recap-links.md`.

## 8. Rendered phone and reduced-motion pass

Run the app with `npm run dev` (default port 8080). In Chrome DevTools use device emulation `375x812x3`, mobile + touch; resizing the desktop window alone is not sufficient.

For every changed journey, inspect populated, loading, empty, restricted, failed, and success states where applicable. Measure:

```js
document.documentElement.clientWidth === 375
document.documentElement.scrollWidth === 375
```

Check readable status/next action/unavailable reason, keyboard and screen-reader names, tap targets, reduced motion, no private draft link, and no unexpected OpenStreetMap directions handoff. Save screenshots/DOM measurements as local evidence, not deployment proof.

## 9. Live and Phase D stops

- Use only the authorized live MCP/database path for schema/realtime probes; if absent, record BLOCKED.
- Obtain explicit action-specific owner approval for every live migration/mutation/publication/deploy.
- Do not invoke the Lovable agent without explicit authorization for that exact action.
- After an owner publish, independently verify Lovable’s reported commit and the custom production domain.
- Start Phase D only when production `/version.json` equals the pushed SHA. TestSprite may then run only against that reachable, matching deployed build.
