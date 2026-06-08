# SECURITY DEFINER → User-Friendly Error Mappings

Source of truth for how each `RAISE EXCEPTION` thrown by a `SECURITY DEFINER`
function in `public` is translated by `src/lib/data-errors.ts` into a
`DataErrorCode` and the copy shown in the UI.

Mapping is performed in `classify()` (case-insensitive substring match) and
rendered via `FRIENDLY[code]`.

## Code → UI copy

| Code | UI message |
|---|---|
| `UNAUTHENTICATED` | Your session has expired. Please sign in again. |
| `PERMISSION_DENIED` | You don't have permission to view this data. If you believe this is a mistake, sign out and back in or contact an admin. |
| `RLS_VIOLATION` | You can't perform this action with your current role. Contact an admin if you need access. |
| `NOT_FOUND` | That data could not be found. |
| `UNKNOWN` | We hit a snag loading this. Please try again in a moment. |

## Raw exception → Code

Substrings are matched against the lower-cased pg error message.

| Raised by | Substring | Mapped code |
|---|---|---|
| `join_session`, `host_*`, `redeem_session_invite`, `claim_receipt_ocr`, `verify_qr_scan`, `issue_qr_nonce`, `get_session_qr_token`, `mark_notification_opened`, `close_session_poll`, `get_or_create_dm_thread`, `restore_album`, `soft_delete_album`, `record_player_share`, `record_share_referral`, `log_verification_event` | `not authenticated` | `UNAUTHENTICATED` |
| Supabase auth layer | `jwt … expired` | `UNAUTHENTICATED` |
| Postgres / PostgREST | `permission denied` | `PERMISSION_DENIED` |
| Postgres RLS | `row-level security`, `violates row-level` | `RLS_VIOLATION` |
| `host_lock_chat`, `host_end_chat`, `host_unlock_chat`, `host_moderate_participant`, `host_confirm_venue_payment`, `host_delete_message`, `host_pin_message`, `host_revoke_qr` | `only host`, `only the host` | `PERMISSION_DENIED` |
| `admin_*`, store/publish helpers when called by non-admin | `admin access required` | `PERMISSION_DENIED` |
| `join_session` (private session path) | `host approval required` | `PERMISSION_DENIED` |
| Generic guard (most `host_*`, moderation paths) | `not allowed`, `not authorized` | `PERMISSION_DENIED` |
| `redeem_session_invite`, `verify_qr_scan` | starts with `invalid or expired` | `PERMISSION_DENIED` |
| anything else | (no match) | `UNKNOWN` |

## Adding a new SECDEF function

1. Throw with one of the substrings above so the UI auto-classifies it. If
   you need a new phrase, add it to `classify()` in `src/lib/data-errors.ts`
   **and** to this table.
2. Add the function name to the appropriate bucket in
   `tests/security/security-definer-grants.sql` (`service_only` or
   `must_be_callable`).
3. Add an end-to-end assertion in `e2e/secdef-role-matrix.spec.ts` if the
   function is user-callable.
4. The mapping regression `src/test/secdef-error-mapping.test.ts` will fail
   if a phrase you added drifts away from its expected code.

Linked from [`audit/REPORT.md`](../../audit/REPORT.md#pr-7--ci--docs--role-matrix).
