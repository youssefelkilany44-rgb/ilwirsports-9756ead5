# R10 signed push approval source and dependencies

Status: source implemented, not deployed or activated. Native SQL fixture execution is pending the shared exclusive PostgreSQL validation slot.

## Authority contract

- Existing Campaign Center saves a draft, then opens a dedicated exact-content approval review. It never queues via create/update/dispatch shortcuts.
- approvePushCampaign and runPushCampaignApproval issue a 15-minute actor/campaign/revision/content/media/audience/schedule-bound confirmation capability. The signed recipient UUID array stays server-side.
- Confirmation repeats the canonical complete audience read, validates the snapshot, and uses one SQL transaction for the unique nonce, immutable approval receipt and draft-to-queued/scheduled transition.
- An existing approval nonce is reconciled before checking token expiry or new activation gates, without another mutation. Authority checks still apply. Transport or receipt failure never becomes a delivered/accepted claim.
- The candidate adds approval_revision, a service-only immutable approved-user snapshot and default-disabled SQL policy. ILWIR_PUSH_RECEIPTS_V2_ENABLED must also equal 1.
- The z_push_campaign_approval_guard trigger sorts after root's evidence guard. It denies legacy direct queued/scheduled creation, reviewed content/media/schedule changes and terminal campaign resurrection.
- Schedules are bound as canonical UTC JSON and displayed/entered in Malaysia time.
- approveExplicitSelfTest uses the same authority and nonce transaction for an already explicitly requested self-test. It requires is_test=true, creator=actor, exact user_ids:[actor]. Optional registration_ids remains in the signed payload and canonical selector, limited to 20 current owned registrations.
- Promotions require explicit notif_promos; store/drops also require notif_drops. Every recipient requires a preference row. Other known categories preserve explicit opt-out/default behavior and minimal mode. Shared cap reservation and current quiet-hour/permission checks remain root's dispatch responsibility; preview reserves nothing.

## Root integration contract

Root owns push_campaign_audience_users(jsonb), canonical receipt/snapshot/provider-start functions and legacy campaigns.functions.ts adapters.

This candidate exposes:

- omni_preview_push_campaign_approval(p_actor uuid,p_campaign_id uuid,p_scheduled_at timestamptz)
- omni_confirm_push_campaign_approval(p_actor uuid,p_campaign_id uuid,p_revision bigint,p_payload jsonb,p_users uuid[],p_scheduled_at timestamptz,p_nonce text,p_fingerprint text)
- omni_get_push_campaign_approval(p_actor uuid,p_campaign_id uuid,p_nonce text)
- omni_push_campaign_approved_users(p_campaign_id uuid) RETURNS SETOF uuid

Apply root receipt candidate first, this approval candidate second, then perform combined native/security tests before any enablement. Root snapshot and provider start must intersect the frozen approved-user set with current canonical membership, and preserve any registration subset. Missing approvals, changed content/revision/schedule, revoked approver or disabled policy are refusals.

## MCP compatibility

The existing admin_campaign_action tool remains the same tool and central registry is unchanged.

- create/send_user_message retain draft-creation confirmation; delivery requests save a draft and return a separate canonical push approval preview.
- schedule with campaign_id and scheduled_at (null means the next allowed tick) previews/confirms via the new authority.
- create/update now use the actual nested campaign argument contract. Update retains other saved draft fields; approved rows are immutable.
- A failure to preview approval after successful draft creation reports the saved draft, not a failed creation or queue success.
- Announcements retain their existing behavior.

Agent01 should update central capability prose/typed metadata to explain the second approval step and schedule null input. No central registry file was edited here.

## Evidence

51/51 focused tests passed in five suites, exit 0:

- 038-push-campaign-approval.test.ts: 20 (actual HMAC actor/target/revision/content/recipient binding, expiry, replay reconciliation, self-test subset).
- 038-push-approval-review.test.tsx: 4.
- 038-campaign-center-approval.test.tsx: 3 (draft-only adapter, exact recipient, MYT schedule).
- 022-mcp-admin-campaigns.test.ts: 19.
- 022-c5-campaign-audience-form.test.ts: 5.

Subsequent small source refinements narrow returned payload values to serializable JSON shapes and sanitize thrown RPC errors. Combined integration verification is still required.

Read-only independent candidate review by analytics found two concrete issues: terminal-to-sending resurrection and timezone-dependent timestamp JSON. Both were corrected, and the isolated native fixture covers them. The reviewer did not certify final pinned bytes or execute SQL.

scripts/test-omnicommerce-push-approval-native-pg.sh creates only a disposable database and tests default-off, ACL/admin, atomic nonce/replay/concurrency, consent/revision drift, frozen audience, media/schedule immutability, terminal denial and cross-TimeZone comparisons. It uses a fixture canonical selector; root's real selector and full combined candidate still need integration tests.

## Remaining

No production sends, flags, migrations or provider calls. No native fixture PASS claimed yet. Full compile/protected guard, canonical-selector integration, production migration allocation, deployment and provider/device acceptance remain Agent05 gates. This does not implement the still-pending durable free-product follow-up worker described in r10-engagement-actions-evidence.md.

## Replay clarification follow-up

Existing-receipt reconciliation now refuses a changed requested schedule and rejects an impossible draft-status approval receipt. Two focused regressions were added; their exact post-commit rerun is pending the shared validation slot, while the preceding 20 approval tests passed. No SQL bytes or activation were changed by this follow-up.
