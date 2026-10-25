# Phase C5 messaging and campaigns inventory

**Source snapshot:** `release/022` at `ab564197d339ebc09d9991d053ab635ff838f742`  
**Evidence class:** source inspected only. No message was sent and no live database/provider state was queried.

## Existing paths

| Area | Current source and behavior | Current limits / gap |
|---|---|---|
| Admin announcements | `src/routes/admin.announcements.tsx` calls `src/lib/broadcasts.functions.ts`. Server handlers require an authenticated admin. `previewAudience` resolves profile rows; `createBroadcast` requires a named audience and a separate confirmation for `everyone`. Campaign rows live in `notification_campaigns`; send-now and scheduled jobs fan out through `enqueueMany` / `enqueue_notification`. | Audience supports everyone, onboarded, app roles, and sport IDs. It does not support city, membership tier, store buyers, or session players. Channel is in-app plus push; no email campaign send. Summary records recipient/sent/skipped counts and an error/status, not per-recipient outcomes or open/click events. |
| Push campaign center | `src/routes/admin.notifications.campaigns.tsx` calls `src/lib/campaigns.functions.ts` and stores rows in `push_campaigns`. The server resolves real audience rows, previews user/device counts, creates/edits/schedules/cancels, and records admin audit entries. `src/routes/api.public.push-dispatch.ts` sends FCM and writes `notification_history`; campaign monitoring reads delivery/open/click rows. | Audience supports all/members/admins, topic, explicit user IDs, country, city, club, tournament participants, and session. It does not support sport, membership tier, or store buyers. The inspected dispatch path filters category preferences/minimal mode but contains no quiet-hour check. `is_test` is data metadata; there is no dedicated test-send-to-self flow in the composer. Push only. |
| MCP campaign actions | `src/lib/mcp/tools/admin-campaign-action.ts` checks the authenticated admin context. Mutations return a `confirm_token`, bind it to the request, and write an audit through `logAdminMutation`. It wraps push campaign CRUD/scheduling and announcement create/update/cancel. | No email channel, custom one-user message, product prefill, or dedicated test send. `create_announcement` is the only action with a send-now option; push campaign create has no send-now call in this tool. |
| MCP promo shortcut | `src/lib/mcp/tools/admin-send-promo-campaign.ts` checks admin and PII in the payload, but `dry_run` only previews an insert shape. A non-dry-run inserts directly into `push_campaigns`. | It bypasses the shared preview → confirm-token flow and has no explicit audit call. Route promo creation through the audited campaign action before treating this as an acceptable write path. |
| Host message to session players | `src/lib/mcp/tools/host-message-players.ts` delegates to `hostMessagePlayers` in `src/lib/session-host-ops.server.ts`. `requireSessionHost` checks the session boundary server-side; the handler limits message length, supports dry-run recipient count and an idempotency key, writes session history/chat, calls `enqueueMany`, and audits the host operation. | Existing owner-scoped player broadcast is push/in-app only. It is not an admin message-to-one-user tool or an email sender. Preserve the server-side ownership check and test host-to-outsider refusal. |
| Email | `src/lib/email/send.server.ts` is a server-only transactional dispatcher through the managed email-template provider. It logs sent/suppressed/failed results to `email_send_log`; provider suppression/unsubscribe is described in the wrapper, and the email event route records unsubscribe outcomes. Existing cart/wishlist templates include preference or unsubscribe links. | No marketing campaign sender, campaign-level recipient/result linkage, or separate marketing opt-out workflow was found in the inspected source. Do not reuse the transactional dispatcher for bulk marketing without an explicit marketing path and unsubscribe enforcement. |
| Store promo entry point | Product administration is in `src/routes/admin.store.products.tsx`; campaign administration is a separate route. Source searches found no product-to-campaign action. | No “Create promo campaign” action that pre-fills a product link. |
| Registry | Campaign tools are registered through `src/lib/mcp/index.ts`; the count is pinned at 140 in `src/test/mcp-registry-count.test.ts` and `src/test/s019-article-tools.test.ts`. The capability matrix already lists `admin_campaign_action`, `admin_send_promo_campaign`, and `host_message_players`. | Update instructions, registry pins only if tool count changes, and capability rows when adding or changing tools. |

## Required work from this inventory

1. Extend audience resolution from real rows for city, sport, tier, store buyers, and session players, with the selected filters included in the preview and bound confirmation.
2. Keep push delivery on the existing notification history and preference pipeline; add a separate marketing-email path with a real unsubscribe/suppression check and campaign-linked sent/failed results. Do not mix transactional email templates into marketing sends.
3. Add a test-send-to-self path that resolves only the authenticated admin, plus safe send-now/schedule behavior and quiet-hour/opt-out handling.
4. Add the product-admin promo action using the canonical product URL and prefill the campaign composer.
5. Add an admin one-user message path. Keep the existing host tool scoped to sessions the caller hosts; test a host attempting to message an outsider.
6. Bring promo MCP writes under preview → confirm-token → audit; update MCP instructions and the capability matrix. Preserve explicit server authorization and report audit failure with a trace identifier.
7. Add focused positive and negative tests for audience projections, preferences/quiet hours, email unsubscribe, host scope, audit, confirmation binding, and campaign delivery summaries.

## Source pointers

- Announcement composer and states: `src/routes/admin.announcements.tsx`; audience and send pipeline: `src/lib/broadcasts.functions.ts`, `src/lib/broadcast-lifecycle.ts`, `src/lib/notify.server.ts`.
- Push campaign schema, audience resolver, CRUD, and metrics: `src/lib/campaigns.functions.ts`; composer: `src/routes/admin.notifications.campaigns.tsx`; FCM dispatch and preference checks: `src/routes/api.public.push-dispatch.ts`.
- MCP actions: `src/lib/mcp/tools/admin-campaign-action.ts`, `src/lib/mcp/tools/admin-send-promo-campaign.ts`, `src/lib/mcp/tools/host-message-players.ts`.
- Host ownership and message/audit writes: `src/lib/session-host-ops.server.ts` (`hostMessagePlayers`, `requireSessionHost`).
- Email boundary and unsubscribe event handling: `src/lib/email/send.server.ts`, `src/lib/email-templates/`, `src/routes/lovable/email/events.ts`.

## C4 implementation update — verified at `release/022` HEAD `6e767a329`

The first section is the original source snapshot at `ab564197d`; this addendum records the later implementation and verification evidence without rewriting that history.

| Requirement | Current implementation / evidence | Remaining gap |
|---|---|---|
| Real campaign audience | `src/lib/campaigns.functions.ts` resolves all, city, sport, membership tier, store buyers, and session players from database rows. Resolution is paged, count-checked, capped at 50,000, and fails closed on incomplete or changing pages. Tests: `022-c5-campaign-audience.test.ts` 6/6, `022-c5-campaign-audience-form.test.ts` 4/4. | No live audience query or send was run. |
| Push consent and quiet hours | The push dispatcher applies per-user category opt-out, minimal mode, and local quiet-hours checks; preference/query failure requeues instead of sending. `022-c5-campaign-quiet-hours.test.ts` 6/6 and `022-c5-campaign-quiet-hours-dispatch.test.ts` 5/5. | No live push was sent. |
| Test send and product promo | Test-send resolves only the authenticated admin and uses the normal push policy. The admin product action opens a prefilled promo campaign with a validated product link. `022-c5-campaign-test-send.test.ts` 5/5; promo prefill assertion in `022-c5-campaign-audience-form.test.ts` 4/4. | Push-only. |
| MCP campaign and one-user actions | Promo campaign writes use admin authorization, actor-bound preview/confirm token and audit; one-user message validates a real profile and queues a push under the message opt-out category. Registry remains 140. `022-mcp-admin-campaigns.test.ts` 14/14; `mcp-registry-count.test.ts` 4/4. | No email channel. |
| Host message ownership | `host_message_players` retains the server-side host/session check. The negative test attempts a host targeting another host's session and expects `forbidden` with no write/enqueue. `mcp-host-store-016.test.ts` 30/30. | No email channel. |
| Delivery results | Push campaign monitoring reads per-recipient `notification_history` rows for sent/failed and tracked opened/clicked outcomes. | No email campaign delivery rows or linked email campaign summary. |

### Email remains blocked

`sendTransactionalEmailServer` uses the registered template path and `sendTemplateEmail` explicitly sends with `purpose: "transactional"`. The installed email SDK exposes a generic `purpose?: string` and optional `unsubscribe_token`, but those type fields do not prove provider-side marketing semantics or a complete app-level consent, unsubscribe and campaign-delivery flow. The repository has no locally tested marketing-consent record or campaign-linked email-delivery ledger. The existing provider webhook records sender-domain suppression, which is not sufficient evidence for the requested distinct marketing workflow. Therefore no C5 campaign or custom-message email sends were added, and the transactional dispatcher must not be reused for bulk marketing.

To close this safely, add explicit auditable user opt-in, a working one-click unsubscribe path that suppresses future marketing sends, an independent campaign delivery record and tests for consent, unsubscribe, suppression, audit and failure/retry behavior. Keep transactional templates on their existing path. No email was sent and no provider state was queried.
