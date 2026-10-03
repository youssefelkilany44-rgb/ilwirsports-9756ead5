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
