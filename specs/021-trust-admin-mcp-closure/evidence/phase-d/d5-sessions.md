# D5 — Sessions (spec 021, Phase D)

Date: 2026-10-20/21. Live `https://ilwirsports.app`, deployed build `556481d6`. Owner approved the
session-write lane on 2026-10-21 ("approve … finish phase D fully"). All work used a single
**private, free, QA-labelled** fixture so no payment, no public listing and no customer message was
involved, and it was deleted at the end.

Fixture: `[QA] D5 Session Lifecycle`, `240083c6-6839-4338-be69-a3eb6a1e5daf`,
`qa-d5-session-lifecycle`, Futsal 5v5, 22 Oct 20:00–22:00 MYT, free, private, capacity 10.
Final state: **deleted** (0 rows by id, 0 by slug) with **4 audit rows** preserving the trail.

---

## 1. Creation — PASS (stepwise wizard)

`host_create_session` behaved exactly as designed: called with the full set of answers it returned
`status: ready_to_confirm` with a readable summary and a 15-minute `confirm_token`; the same payload
plus the token returned `status: created`.

| Check | Result |
| --- | --- |
| Summary shown before writing | title, sport · format, "Thu 22 Oct, 8:00 pm – 10:00 pm (Malaysia time)", venue + map link, "10 total · 10 open spots", "Free", "Mixed", "All levels", "private" |
| Timezone handling | 20:00 MYT stored as `2026-10-22T12:00:00+00:00`, echoed back as `start_at_myt: Thu 22 Oct, 8:00 pm` — correct |
| Token required | creation only happens with `confirm_token` |
| Links returned | `session_link` `/sessions/<uuid>`, `host_checkin_link` `/sessions/<uuid>/scan`, `share_link` `/join/<slug>` |
| Roster at birth | `0 / 10`, `host_on_roster: false` (host does not play) |

## 2. Host tools — PASS

| Tool | Result |
| --- | --- |
| `host_get_checkin_code` | 6-character code (`618DC5`), `rotates_every_seconds: 15`, `step_ends_at` two minutes out, scan page URL; note states the code alone does not verify attendance |
| `host_get_roster` | `0/10` before the join, `1/10` after; player row carries `display_name`, `handle`, `status: joined`, `is_host: true`; `host_on_roster` flips to `true` once the host joins |
| `host_get_share_links` | private session → `join_url: null` with the reason ("shared with an invite code from the app, not a /join link") |
| `host_set_join_lock` | `{locked:true}` then `{locked:false}` |
| `host_cancel_session` | `dry_run` returned `would_cancel` with `message_to_players`, `paid_session:false`, `refund_ledger:null`; confirm returned `{cancelled:true, reason:"other"}` |
| `host_delete_session` | `{deleted:true}` plus a snapshot (title, start, slug, venue, `status:cancelled`, host id) |

## 3. Join — PASS, including the private-session guard

| Step | Result |
| --- | --- |
| `join_session_with_confirmation` without `confirm` | preview only: lists the four things that will happen (place request, kick-off, fee, when the QR appears) and warns nothing |
| same call with `confirm:true` | `{joined:true, status:"joined"}`, `payment_step:null` (free), check-in instructions returned |
| `get_my_qr_check_in_status` | `joined:true, checked_in:false, status:"pending", arrive_by 2026-10-22T11:45Z` |
| **non-invited player** (`qa_playerf`, browser) opens `/join/qa-d5-session-lifecycle` | page renders **"This invite has expired — Ask your host for a fresh link"**, **no join control offered**, zero page errors |

The private guard holds: the `/join/<slug>` URL returns HTTP 200 (the SPA shell) but the content is
the expired-invite state and there is nothing to click. `/session/<slug>` (the public slug URL)
returns a real 404 for a private session — private sessions are not publicly addressable.

## 4. Refusals — correct and well-worded

- `leave_session_with_confirmation` as the host → `[is_host] Hosts can't leave their own session —
  cancel it from the app instead.` Clear, actionable, and it does not silently do the wrong thing.
- `host_cancel_session` with a free-text reason → schema rejection listing the four allowed values
  (`host`, `weather`, `venue`, `other`) plus an optional `note`.

## 5. Not verified — and why

| Scenario | Blocker |
| --- | --- |
| join **while locked** | the private-visibility guard refuses first, and `host_edit_session` has no `visibility` field, so the lock could not be isolated. The lock is stored (`host_set_join_lock` round-trips) but its enforcement was not separately proven. |
| waitlist | needs capacity 1 and two joiners; a second MCP identity is not available |
| player leave | no non-host could join a private session |
| paid session (DuitNow QR, fee split, refund ledger) | moves money and needs a host payment QR → not attempted |
| `host_message_players` | a message/email write → not attempted |
| `host_remove_player` | needs a second joined player |
| check-in scan / attendance | needs match day at the venue (the code only appears 30 min before kick-off) |

## 6. Finding

**D5-F1 (P3) — the creation response hands a private host a share link that does not work.**
`host_create_session` always returns `share_link: https://ilwirsports.app/join/<slug>`, but for a
**private** session `host_get_share_links` reports `join_url: null` and the link lands on "This invite
has expired". No data is exposed (the guard holds), but the host is told to share a dead link. Fix:
return the invite-code instruction instead of a `/join` link when `visibility` is private/club.

**Observation (not a defect):** `visibility` cannot be changed after creation —
`host_edit_session` accepts title, description, times, venue, capacity, fee and slug only. A host who
picks the wrong visibility must recreate the session.

## 7. Lane verdict

Session creation, the host toolset (code, roster, share links, lock, cancel, delete), the join
preview/confirm protocol, the check-in status and the private-session guard are **proven live**, with
correct timezone handling and clean refusals. The paid path, waitlist, player leave, player removal,
host messaging and check-in scanning remain **unverified** — they need a second identity, a payment
rail, or match day. D5 is **partially verified**.
