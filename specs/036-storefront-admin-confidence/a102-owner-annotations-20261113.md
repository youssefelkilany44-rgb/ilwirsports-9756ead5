# A102 — Owner mobile annotation crosswalk (13 November 2026 MYT)

**Scope:** seven annotated screenshots for /sessions/ac41c1ef-5a9a-4524-9087-c55d52cefe61 and expanded owner instructions. This is a specification for opt-in football/futsal Pay as You Play. **No changes to that live session were requested or performed.** Preserve existing Dua, lineup and QR booking flows. Keep `SPLIT_HALVES_RELEASE_ENABLED=false` until acceptance.

## Seven screenshots (deduplicated, not seven duplicate tasks)
1. **Pick Your Spot bottom/selected team:** After choosing a team/role, a small 1 Half, 2 Halves, Full Match selector with direct MYR prices and one selection/confirmation. Existing `SplitHalvesPlayerPicker` and canonical join snapshot handle the selected *count*; the full price must persist through payment and receipt.
2. **Picker full mobile sheet:** Same current premium pitch and scroll position; selector must fit <=320/375 px without obscuring confirm or duplicating backdrops.
3. **Occupied pitch & capacity:** Show compact chip on avatar or bench (1H / 2H / FULL) without obscuring payment ticks, photos, positions or team names. Host may move players, but package choice does not automatically move people.
4. **DuitNow QR caption:** Show selected price above **one unchanged reusable static DuitNow QR**, not a generated/fixed-price QR per package. Update text for selection, receipts and host console. Server must verify QR image and amount snapshot.
5. **Payment choice sheet:** Clear copy that booking/seat is recorded but payment confirmation by host is still pending.
6. **Upload receipt / pay at venue:** Always show the selected exact fee from DB snapshot and preserve normal moderation states. Existing flat-fee session unchanged.
7. **Public/session lineup:** 1H/2H/FULL small chips for joined players, visible to authorized joined participants/host, never expose private user IDs to guests. All teams and bench share the same underlying snapshot; card lists separately show prices.

## Expanded instructions
- **New session:** Default OFF; 2/3/4 half options with per-tier cents and optional 1..120 minutes *informational only*; sport-limited to Football/Futsal. Lineup, start_at/end_at, prayer, other current session details unchanged.
- **Existing session edit:** Support opt-in/off and package changes only before match starts and before ANY non-host join/waitlist/history/payment. After that, lock mode, count and prices; allow informational minutes note only. The host's existing full-match snapshot must stay in sync in the same DB transaction. Reject direct fee/QR edits bypassing the mode. Recurring series require separate vetted lifecycle implementation.
- **Admin/staff:** Independent `split_halves_hosting` policy flag, fail-closed, no row = OFF; included in /admin/features and existing `admin_feature_flags` MCP tool. Exclude from global bulk module toggles. Turning OFF hides *new* host opt-in but does not erase data or cancel joined sessions. Separate compile RELEASE gate OFF during build.
- **MCP:** Extend host-create/edit/join with identical server gates, prices, selected package, QR checks, and preview-confirm handshake; do not silently create a normal flat-fee game on opt-in request. Currently `host-create-session` fails closed for opt-in; full parity is PENDING.
- **Exact half identity:** Count 1H/2H/FULL is implemented, but user also asked *which half* (e.g. H1/H2/H3). Must define and persist a segment-mask/selection semantics or only claim a count; do not imply specific slot/rotation from count alone. PENDING.
- **Show social details:** Card tier pricing and small lineup/bench badge. Session detail shows chosen tier and fee. Reused sessions and recurring events require explicit opt-in and no accidental inherited pricing. PENDING.
- **Accessibility:** Premium obsidian/emerald/gold, readable contrast, short labels, 44px actions, aria selection and 320/375px browser acceptance. PENDING REAL DEVICE QA.

## Current source-only implementation (branch PR #43)
- [x] Admin policy flag model and /admin/features surface; host-creation server allowlist.
- [x] Mode only renders in new-session wizard when RELEASE flag AND admin flag allow it; stays OFF by default.
- [x] Joined-only roster badges on pitch/bench, unique role labels, private read; no guest ID feed.
- [x] Opt-in card tier price strip and pure parser; feature-gated.
- [x] New host edit sheet path + authenticated host read/write functions; QR server revalidation.
- [x] Additive PostgreSQL update function with no retroactive price changes, admin availability guard, session fee/QR bypass trigger; disposable DB tests only.
- [x] Existing earlier price-snapshot/receipt OCR/player picker/static-QR work remains staged in branch.

## Release blockers
- [ ] PGlite/TypeScript/full regression pass on final revision and code review.
- [ ] Exact segment identity vs count semantics, automatic availability, rotation policy.
- [ ] MCP create/edit/join full parity and admin staff-lens visibility confirmation.
- [ ] Recurrence, reuse, payment/cancellation/refunds, host-initiated moves with modified packages; migrated data authority.
- [ ] Real signed-in two-player mobile/desktop QA + QR payment screenshot/host moderation + guest privacy; empty/full/waitlist, newcomer phone/gender gates.
- [ ] Independent SQL schema/trigger review, approved migration, protected merge, exact Lovable deploy and live readback. **DO NOT RELEASE UNTIL ACCEPTED.**

## R75 addendum — 14 Nov 2026 authorization correction (draft)
Earlier source snapshots described both JOIN RPC grants revoked. After short-lived server QR attestation and storage protection were implemented, that withholding also accidentally denied normal signed-in players their own tier-selected atomic join. R75 adds *player-only* authenticated EXECUTE after attested CREATE/EDIT; both raw host CREATE/EDIT remain denied, anonymous player joins denied, the app release flag and staff availability remain OFF in the draft. **This is not proof of real Supabase or QR payment flow acceptance**. Disposable PGlite test proved canonical actual ROLE authenticated package JOIN and MYR tier snapshot; two-account provider/browser QA still required before enabling the workflow.
