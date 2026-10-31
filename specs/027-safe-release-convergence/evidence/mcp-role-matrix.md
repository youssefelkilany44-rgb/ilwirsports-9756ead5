# MCP session action matrix (T036)

Status: **source-audited** on 2026-10-30 in worktree `w-ms-1028` (branch `work/ms-1028`).
Live MCP registration, the deployed assistant, and any target-database behaviour are **not** proven
here. No tool was changed by T036: T033 proved no authority or confirmation gap in
`host_set_lineup`, and the other rows below were read, not repaired.

Evidence classes used in the last column:

- **test** — a test in this repo exercises the refusal (or the allow) against the real tool module
  and the real guard; the database is faked.
- **code read** — the guard is present and returns before any write, but no test in this spec
  exercises it.

## Guards

| Guard | Who passes | Where |
|---|---|---|
| `requireSessionHost` | the session's host, or an `admin` (`requireAdmin`) | `src/lib/session-host-ops.server.ts:136` |
| `requireAdmin` | `admin`, then `super_admin` | `src/lib/mcp/tools/_admin.ts` |
| `requireStaff(ctx, roles)` | any listed role, exact match, fail closed on RPC error | `src/lib/mcp/tools/_staff.ts` |
| `requireSessionHost` + `confirm_token` | the host/admin, and only after a previewed state is confirmed | `src/lib/mcp/tools/_confirm-token.ts` |
| `ctx.isAuthenticated()` only | any signed-in account; row-level rules still apply in the database | tool handler |

`confirm_token` is actor-bound, tool-bound, target-bound and fingerprint-bound, valid for 15
minutes, and single-use. The full negative matrix is `src/test/027-mcp-confirmation-matrix.test.ts`
(13 tests) plus the tool-boundary cases in `src/test/023-mcp-lineup.test.ts`.

## Player actions

| Action | Tool | Allowed | Preview / confirmation | Evidence |
|---|---|---|---|---|
| Find sessions | `find_sessions` | any signed-in account | none (read) | code read |
| Session brief | `get_session_brief` | any signed-in account | none (read) | code read |
| My session detail | `get_my_session_detail` | any signed-in account; RLS limits rows | none (read) | code read |
| My sessions / upcoming | `list_my_sessions`, `list_my_upcoming_sessions` | any signed-in account | none (read) | code read |
| Join a session | `join_session_with_confirmation` | signed-in player; database join rules apply | **required** (`confirm_token`) | code read |
| Leave a session | `leave_session_with_confirmation` | signed-in player | **required** (`confirm_token`) | code read |
| See the lineup | `get_session_lineup` | signed-in player of that session; names only, no ids, no PII | none (read) | test (`023-mcp-lineup.test.ts`) |
| Take a lineup spot | `pick_my_lineup_spot` | active participant of that session | **required** (`confirm_token`); RPC re-checks participation, slot, bench cap | test (`023-mcp-lineup.test.ts`) |
| Matchday checklist | `get_match_day_checklist` | any signed-in account | none (read) | code read |
| My QR check-in status | `get_my_qr_check_in_status` | any signed-in account | none (read) | code read |
| Read a session story | `get_session_article` | host, active participant (`joined`/`attended`/`waitlist`), or staff (`admin`/`super_admin`/`moderator`) | none (read); private drafts return no URL | test (`027-mcp-links.test.ts`) |
| Get a review link | `get_session_review_link` | host, active participant, or the same staff roles | none (read) | test (`027-mcp-links.test.ts`) |
| Update my contact | `update_my_profile_contact` | the account itself | none (write); own row only | code read |

## Host actions

`host_*` means the caller is the session's host **or** an ILWIR admin, unless the row says
otherwise.

| Action | Tool | Guard | Preview / confirmation | Evidence |
|---|---|---|---|---|
| Create a session | `host_create_session` | signed-in account (anyone may host) | **required** (`confirm_token`) | test (`023-mcp-lineup.test.ts`, lineup fields) |
| List my sessions | `host_list_my_sessions` | host ops module | none (read) | code read |
| Roster | `host_get_roster` | host ops module | none (read) | code read |
| Read the lineup | `host_get_lineup` | `requireSessionHost` | none (read) | test (`023-mcp-lineup.test.ts`) |
| Set teams / formation / names / bench | `host_set_lineup` | `requireSessionHost` | **required** (`confirm_token`); bench 0–99, refused below occupied SUBs | test (`023-mcp-lineup.test.ts`, `027-mcp-confirmation-matrix.test.ts`) |
| Move a player | `host_move_player` | `requireSessionHost` | **required** (`confirm_token`) | test (`023-mcp-lineup.test.ts`) |
| Set the WhatsApp group | `host_set_whatsapp_group` | `requireSessionHost` | **required** (`confirm_token`); link never echoed | test (`023-mcp-lineup.test.ts`) |
| Edit a session | `host_edit_session` | host ops module | `dry_run=true` preview | code read |
| Cancel a session | `host_cancel_session` | host ops module | `dry_run=true` preview | code read |
| Delete a session | `host_delete_session` | host ops module | `dry_run=true` preview | code read |
| Lock / unlock joins | `host_set_join_lock` | host ops module | `dry_run=true` preview | code read |
| Set the payment QR | `host_set_payment_qr` | host ops module | `dry_run=true` preview | code read |
| Upload a payment QR image | `host_upload_payment_qr` | signed-in account; returns a storage URL, touches no session | none | code read |
| List / find payments | `host_list_payments`, `host_find_payment` | host ops module | none (read) | code read |
| Payment receipt | `host_get_payment_receipt` | host ops module | none (read) | code read |
| Decide a payment | `host_decide_payment` | host ops module | `dry_run=true` preview | code read |
| Mark a refund | `host_mark_refund` | host ops module | `dry_run=true` preview | code read |
| Remove a player | `host_remove_player` | host ops module | `dry_run=true` preview | code read |
| Message players | `host_message_players` | host ops module | `dry_run=true` preview | code read |
| Check-in code | `host_get_checkin_code` | host ops module | none (read) | code read |
| Share links | `host_get_share_links` | host ops module | none (read) | code read |
| Seat myself | `host_seat_myself` | signed-in account; the lineup rules decide | none | code read |
| Request reviews | `host_request_reviews` | host only (handler compares `host_id`); active staff are **not** allowed | **none** — it sends notifications immediately | code read |
| Session options | `host_session_options` | signed-in account | none (read) | test (`023-mcp-lineup.test.ts`) |
| Search a venue | `host_search_venue` | signed-in account | none (read) | code read |

## Staff and admin actions

| Action | Tool | Roles | Preview / confirmation | Evidence |
|---|---|---|---|---|
| Browse sessions | `admin_sessions` | `STAFF_ROLES` | none (read) | code read |
| Session action | `admin-session-action.ts` | `STAFF_ROLES` | **required** (`confirm_token`) | code read |
| Moderate reviews | `admin_reviews_moderate` | `STAFF_ROLES` | none (write, role-guarded) | code read |
| Moderate article comments | `admin_article_comments_moderate` | `STAFF_ROLES` | none (write, role-guarded) | code read |
| Regenerate a session story | `admin_regenerate_session_article` | `STORE_ROLES` | **required** (`confirm_token`) | code read |
| Payment health | `admin_payments_health` | `admin` | none (read) | code read |

## Observations recorded, not repaired

1. `host_request_reviews` writes (sends notifications) without a preview or a `confirm_token`.
   It is host-only and idempotent per player per session, so it was not classified as a defect in
   T033 and was left unchanged.
2. `get_session_reviews` and `share_article` have no guard beyond the caller's own RLS: both read
   only rows that are already public (visible + consented reviews; published articles). No gap
   proven, no change made.
3. `get_session_review_link` returns two different fields: `article_status` is story **readiness**
   (`ready_to_create` / `not_yet`) and `session_article_status` is the actual article
   (`live_indexed` / `live_noindex` / `pending` / `private_draft` / `none`). Both tools that return
   them agree, and `article_url` is null unless the article is published with a slug. Renaming the
   readiness field would break existing MCP consumers, so it was left as is.
