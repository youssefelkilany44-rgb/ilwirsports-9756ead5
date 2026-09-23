# T-014-076 — FCM / email truth split

**Evidence class:** LIVE_DB (notification lanes) + SOURCE+TESTED_LOCAL (the table's own
rule and its negative control). The DEVICE and PROVIDER_VERIFIED lanes below are
**RED or NOT_PROVEN** and are not promoted by anything in this file.

**Rule:** each lane's status comes only from its own evidence source. No lane inherits
another's evidence. The rule is executable — see the negative control below.

## The nine lanes (live reads 2026-09-21)

Source snapshot: `evidence/notifications/truth-split-live-reads.json`
(read-only selects against the live Supabase project).

| # | Lane | Evidence class | Own source | Status | Live detail |
|---|---|---|---|---|---|
| 1 | registration | LIVE_DB | `fcm_tokens` rows | **GREEN** | 9 tokens / 5 users |
| 2 | token-freshness | LIVE_DB | `last_seen_at` spread | **AMBER** | 7 fresh / 2 stale (>7d) |
| 3 | send | PROVIDER_VERIFIED | `push_dispatch_attempts` | **RED** | 0 dispatch attempts |
| 4 | delivery | PROVIDER_VERIFIED | provider delivery receipt | **RED** | no dispatch ⇒ no delivery |
| 5 | open | LIVE_DB | `notification_deliveries.opened_at` | **RED** | 0 opens recorded |
| 6 | deep-link | DEVICE | device observation | **NOT_PROVEN** | no device evidence exists |
| 7 | invalid-token-cleanup | PROVIDER_VERIFIED | `attempts.invalid_token` | **NOT_PROVEN** | cleanup never ran: 0 attempts |
| 8 | native-android | DEVICE | native android tokens | **RED** | 0 (the 3 `android-pwa` rows are a PWA) |
| 9 | native-ios-apns | DEVICE | ios tokens | **RED** | 0 |

**Summary: 1 green / 5 red / 3 not-proven.** The only thing this proves is that
**tokens are registered**. It does not prove a push was sent, delivered, opened, or
that a deep link works — and the table refuses to say otherwise.

## The email half (separate pipeline, T-014-075)

| Lane | Evidence class | Own source | Status | Live detail |
|---|---|---|---|---|
| enqueue | LIVE_DB | `email_send_log` rows | **GREEN** | 107 rows total |
| send (app record) | LIVE_DB | `status = sent` | **GREEN** | 62 sent |
| failure surfacing | LIVE_DB | `status = failed` + error text | **GREEN** | 45 failed, each carrying the provider's own 409 `run_failed` code and `request_id` |
| provider receipt | PROVIDER_VERIFIED | provider's own record | **NOT_PROVEN** | OG-207 |

The failure lane is the honest negative control for the email pipeline: a failed send
is recorded **as a failure with the provider's error code**, not swallowed and read as
success. That is the property T-014-075's negative control asks for, proven against
live data.

## Negative control (the table's own rule must reject a promotion)

The task: *"Attempt to mark `delivery` green from a registration count and confirm the
table's own rule rejects it."*

```
$ node scripts/notification-truth-split.mjs \
    specs/014-final-public-release-closure/evidence/notifications/truth-split-live-reads.json \
    --negative-control
{
  "negativeControl": "PASSED",
  "rejected": "lane 'delivery' may only be evidenced by 'provider delivery receipt', not 'fcm_tokens rows'"
}
```

The same run confirms the rule still **accepts** delivery's own source, so it rejects
inheritance without rejecting the lane itself.

## Reproduce

```bash
node scripts/notification-truth-split.mjs \
  specs/014-final-public-release-closure/evidence/notifications/truth-split-live-reads.json
```

## Blocked

- Lanes 3, 4, 6, 7, 8, 9 cannot advance without a real device (**OG-208**) and a
  deployed build. `send` could be observed from a deployed candidate even without a
  handset (a dispatch attempt row would exist), but that still requires **OG-204**.
- Provider email receipt requires the provider's own record (**OG-207**).
