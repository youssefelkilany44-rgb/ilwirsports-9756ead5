# i18n keys pending — appended per task

New copy keys required by tasks that were forbidden from editing
`src/lib/i18n.tsx` / `src/lib/i18n-domain-resources.ts`. Add each block to the
English dictionary (and translate) before release.

## T064

```json
{
  "sessions.card.spotsOpen": "Spots open"
}
```

SHIPPED by the coordinator: the key is in all seven locales of `src/lib/i18n.tsx` and
`PremiumSessionCard` now calls `t("sessions.card.spotsOpen")`; the session detail header uses the
same copy with the same guard (that route is still English-hardcoded).
slots-left pill, capacity row and joined row) as the FR-F05 label shown when the
viewer is signed out and the count is unknown, or when the session has no
capacity set — replacing a meaningless `0/0` / `0/—` readout. Until the key
ships, the literal `"Spots open"` (`SPOTS_OPEN_LABEL`) is rendered.

Follow-up (outside T064 file ownership): the session detail header
`src/routes/sessions.$sessionId.tsx:1225` renders `{joinedCount ?? "—"} / {s.capacity} joined`
and still shows `0 / 0 joined` when both are zero. It needs the same guard
(guest / zero capacity → `t("sessions.card.spotsOpen")`).

## T061

No new i18n keys are required. The `before*` veto surfaces the feature's own
`message` (and `code` as the `error` field on join) — the lifecycle wiring adds no
user-facing literal of its own. The two registered features (`sport_settings`,
`payments`) are settings-only and declare no copy.

```json
{}
```

## T014/T025

T014 adds no user-facing copy (it removes a slug coupling). T025 adds the
kind surfaces below. Add each key to the English dictionary and translate to
all seven locales (en, ms, ar, id, tr, ur, fr) before release. Until they ship,
`ProductDetail`/`Storefront` render the key via `t()`.

```json
{
  "store.pdp.instantDownload": "Instant download after payment",
  "store.pdp.digitalFormat": "Format",
  "store.pdp.digitalSize": "Size",
  "store.pdp.externalLink": "Open link",
  "store.pdp.getItFree": "Get it free",
  "store.kind.digitalDownload": "Digital download",
  "store.kind.externalLink": "External link"
}
```

Note for T031: the free primary CTA carries `data-free-claim="true"` so the
claim flow can attach without changing the label branch.

## T051/T052

New copy added by the rotating pass, the scanner decisions and the host review
queue. All render as literals today (English-hardcoded in
`QrAttendancePass.tsx` / `sessions_.$sessionId.scan.tsx` /
`sessions_.$sessionId.host.tsx`); add each key to the English dictionary and
translate to all seven locales (en, ms, ar, id, tr, ur, fr) before release.

```json
{
  "attendance.pass.title": "QR Attendance Pass",
  "attendance.pass.subtitle": "Scan upon arrival to confirm attendance, unlock XP rewards, and continue your Barakah streak.",
  "attendance.pass.locationReason": "Confirm you're at the court — we keep only distance, not your location.",
  "attendance.pass.locationShared": "Location shared — distance only, never coordinates.",
  "attendance.pass.locationOff": "Location is off. Your host will confirm you when you arrive.",
  "attendance.pass.rotatesIn": "Rotates in {seconds}s",
  "attendance.pass.refreshing": "Refreshing credential…",
  "attendance.pass.liveReady": "Live · ready to scan",
  "attendance.pass.online": "Online",
  "attendance.pass.offline": "Offline",
  "attendance.pass.locationSharedPill": "Location shared",
  "attendance.pass.locationOffPill": "Location off",
  "attendance.pass.backupCode": "Backup code",
  "attendance.pass.backupCodeHint": "Read this out — your host can type it in if the camera isn't working.",
  "attendance.pass.codeAnnounce": "New code ready. Backup code {code}.",
  "attendance.pass.doNotScreenshot": "Secure rotating credential — do not screenshot",
  "attendance.decision.accepted": "Accepted",
  "attendance.decision.needsReview": "Needs review",
  "attendance.decision.rejected": "Rejected",
  "attendance.decision.notVerified": "Not verified",
  "attendance.decision.confidence": "Confidence {percent}%",
  "attendance.scan.lastScan": "Last scan · {name}",
  "attendance.scan.backupCodeLabel": "Backup code",
  "attendance.scan.backupCodeHint": "If the camera isn't working, read out the code above. A player can also type their 6-character backup code here.",
  "attendance.scan.check": "Check",
  "attendance.scan.checking": "Checking…",
  "attendance.host.reviewTitle": "Attendance review",
  "attendance.host.reviewWaiting": "{count} waiting",
  "attendance.host.reviewEmpty": "Nothing to review. Scans that need a host decision show up here.",
  "attendance.host.confirm": "Confirm",
  "attendance.host.deny": "Deny",
  "attendance.host.adminReview": "Admin review"
}
```

Reason copy (server `reasons[]` → plain language) lives in
`src/lib/attendance/presence.ts` (`REASON_COPY`) and is intentionally English
literals until the keys above ship.

## T015/T024

T015 (FR-E05) adds three cart-level refusal messages; T024 (FR-C05) adds no copy
(the address block is simply hidden, reusing the existing digital note). Add each
key to the English dictionary and translate to all seven locales (en, ms, ar, id,
tr, ur, fr) before release. Until they ship, `Cart.tsx` / `Checkout.tsx` render the
key via `t()`.

```json
{
  "commerce.quote.mixedCurrency": "Your bag has items in different currencies. Remove one currency to continue.",
  "commerce.quote.zeroTotal": "Your total is RM 0 — use “Get it free” to claim this item instead of paying.",
  "commerce.quote.shippingUnavailable": "We can't calculate delivery for this address right now. Please try again or contact us."
}
```

## T031/T032

The free-claim panel (T031) and the admin "Free" chip (T032) add the keys below.
Until they ship, `ProductDetail` renders the key via `t()` (the panel is the only
new surface) and `admin.orders.tsx` renders the literal chip label "Free". Add
each key to the English dictionary and translate to all seven locales
(en, ms, ar, id, tr, ur, fr) before release.

```json
{
  "store.pdp.freeClaimTitle": "Claim your free item",
  "store.pdp.freeClaimIntro": "Free items are fulfilled without payment. We'll confirm your claim by email.",
  "store.pdp.freeClaimCancel": "Cancel",
  "store.pdp.freeClaimEmailLabel": "Email",
  "store.pdp.freeClaimEmailInvalid": "Enter a valid email address.",
  "store.pdp.freeClaimNameLabel": "Full name",
  "store.pdp.freeClaimPhoneLabel": "Phone",
  "store.pdp.freeClaimAddressLabel": "Address",
  "store.pdp.freeClaimCityLabel": "City",
  "store.pdp.freeClaimPostcodeLabel": "Postcode",
  "store.pdp.freeClaimAddressRequired": "Enter your shipping address to claim this free item.",
  "store.pdp.freeClaimConfirm": "Confirm free claim",
  "store.pdp.freeClaimSubmitting": "Claiming…",
  "admin.orders.freeChip": "Free"
}
```

The free-claim rail's SERVER copy (safe error mapping in
`src/lib/store/free-claim.functions.ts`, `FREE_CLAIM_COPY`) is intentionally
English literals for now, like the attendance reason copy above.

## T053/T054

No new i18n keys are required.

- **T053** adds the admin-only `/admin/attendance-anomalies` surface. Like every
  sibling `admin.*` route (e.g. `admin.audit-log.tsx`) it is English-hardcoded and
  `noindex` — admin tooling is not part of the translated player experience, so no
  dictionary keys are introduced.
- **T054** changes only which proofs award XP/attendance credit; it adds no
  user-facing copy.

```json
{}
```

