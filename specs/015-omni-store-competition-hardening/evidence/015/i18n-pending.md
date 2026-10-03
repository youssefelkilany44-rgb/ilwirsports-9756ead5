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
