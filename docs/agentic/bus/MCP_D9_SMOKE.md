# MCP D9 — smoke list and connection lifetimes

Status: **§Lifetimes written (T061). §Reconnect written (2026-10-29). §D9 smoke list generated from the registration surface (T064).**

## §Lifetimes — why the ILWIR MCP connector disconnects (T061)

Source: Supabase Auth, "User sessions" (https://supabase.com/docs/guides/auth/sessions), read
2026-10-28. The owner's screenshots showed callback errors on the connector; this is the mechanism
behind them.

| Fact | Value / behaviour |
|---|---|
| Access token (JWT) lifetime | **1 hour by default**; the dashboard setting is Auth → Sessions → JWT expiry. Supabase does not recommend going below 5 minutes. |
| Refresh token lifetime | Never expires on its own, but **can only be used once** — exchanging it returns a new access + refresh pair. |
| Refresh token reuse interval | **10 seconds by default.** Inside that window the same refresh token may be reused (needed for SSR and for clients that retry); Supabase does not recommend changing it. |
| Reuse outside the interval | The session is treated as terminated and **all refresh tokens for that session are revoked**. |
| Parent-token exception | Using the parent of the currently active refresh token returns the active token, so a client that missed a response is not logged out. |
| Session time-box / inactivity timeout | **Off by default**; both are Pro-plan features, set in Auth → Sessions. |
| When the limits apply | Not proactively — they are enforced on the **next refresh**. Real duration is therefore `configured timeout + JWT expiry`. |
| Cleanup | Expired sessions are deleted progressively **24 hours** after they expire. |
| Sign-out | Removes the session row; a JWT whose `session_id` no longer exists is signed out. |

### What this means for a 24/7 MCP client (ChatGPT / Claude connectors)

1. **The client must be allowed to refresh.** A connector that stores the refresh token but cannot
   complete the refresh flow will fail roughly one JWT lifetime (≤ 1 hour) after connecting — which
   matches "it worked, then the callback screen appeared".
2. **Do not run two refreshes at once.** Two tabs or a server + client sharing one refresh token can
   both spend it; outside the 10 s reuse interval that revokes the whole session. This is the most
   likely cause of a connector dying while the app is still open elsewhere.
3. **A closed callback listener is fatal for the first connect.** The OAuth redirect must land on a
   page that is still listening; the screenshots showed the listener already closed.
4. **Nothing in the app can extend these lifetimes.** They are project Auth settings, not app code.

### Owner / dashboard checklist (NOT verified by an agent)

These are read-only checks only the owner can make, in Supabase → Authentication → Sessions:

- [ ] JWT expiry value (default 1 h) — `UNVERIFIED — not read`.
- [ ] Inactivity timeout (default off) — `UNVERIFIED — not read`.
- [ ] Time-box user sessions (default off) — `UNVERIFIED — not read`.
- [ ] Single session per user (default off) — `UNVERIFIED — not read`.
- [ ] Refresh token reuse detection enabled (default on) — `UNVERIFIED — not read`.

If the connector must survive longer than an hour unattended, the fix is client-side reconnection
guidance (T060), not a longer JWT.

## §Reconnect — what to do when the consent screen comes back (T062)

The owner reported the connector dropping and the consent screen reappearing. That screen is **not an
app bug**: it is what Supabase does when a refresh cannot be completed (§Lifetimes rows 1–3). The
connector is not broken and nothing needs to be rebuilt. What follows is the exact recovery, and how to
tell a normal expiry from a real fault.

### The one-minute recovery

The app shows the same verdict at **Settings → Account → Connections** (`src/lib/assistant-status.ts`,
`describeAssistantStatus`): a `connected` / `expired` / `never` badge, with "Reconnect" when the last
request was refused. That badge is evidence, not a fix — the fix is below.

1. In the MCP client, **remove** the ILWIR connector (do not just "retry" it — a retry replays the dead
   refresh token, which is what revoked the session in the first place).
2. **Close every other tab or client** that is signed in as the same staff account. Two holders of one
   refresh token is the most common cause (§Lifetimes row 2).
3. Add the connector again and complete the consent screen **in the window it opens**. The callback must
   land on a page that is still listening; a closed listener is fatal for the first connect
   (§Lifetimes row 3).
4. Immediately call one cheap read — `get_my_staff_status` or any `store_*` read — to prove the token
   works before relying on it.

### Telling a normal expiry from a real fault

| What you see | What it is | What to do |
|---|---|---|
| Consent screen after roughly an hour of use | Normal JWT expiry; the client could not refresh | The four steps above |
| Consent screen minutes after connecting | A second client spent the refresh token | Close the other client, then the four steps |
| Consent screen every time, even on a fresh connect | The callback page is not listening, or the redirect URL changed | Check the connector's redirect URL against the Supabase Auth → URL Configuration allow-list; the callback must be reachable and open |
| `403` / "staff role required" after a successful connect | The token is fine; the account lost its role | Staff role problem, not a connector problem — check `user_roles` |
| Tools list empty after a successful connect | The client cached an old tool manifest | Remove and re-add the connector once; the manifest is rebuilt from `src/lib/mcp/tools/` |

### What is deliberately not done

- **No longer JWT.** Raising JWT expiry trades a visible reconnect for a longer-lived stolen token. The
  owner has not asked for it and Supabase does not recommend going below 5 minutes.
- **No silent refresh loop in app code.** The app is not the OAuth client for the connector; it cannot
  refresh a token it never receives.
- **No second session per staff account.** Running the connector and a browser as the same user is what
  triggers reuse detection. If both are needed, use a separate staff account for the connector and
  record it in the owner decisions file.

### Proof this section is about configuration, not code

`UNVERIFIED —` the five dashboard values in the checklist above are still unread. Until they are read,
the lifetimes in §Lifetimes are the documented defaults, not this project's configured values.

## §D9 smoke list (T064)

`src/lib/mcp/tools/` holds **161 files**: 150 tools plus 11 shared `_*.ts` helpers. All 150 tool files
are registered in `src/lib/mcp/index.ts` and **0 are orphans** (checked 2026-10-28; the generator fails
if either direction drifts). The table covers the registered surface, because a file the server never
registers is not reachable and would make a smoke list look complete while leaving a tool dead.
Regenerate with:

```bash
node scripts/mcp-d9-smoke-list.mjs          # rewrite the table below
node scripts/mcp-d9-smoke-list.mjs --check  # fail if the table is stale
```

The table is derived from the code, not typed by hand: `name` from `defineTool({...})` (including
tools that name themselves through a constant), role from the description's own opening clause with
`requireAdmin(`/`requireStaff(` as the fallback — some tools delegate the role check to a server
function, so the guard alone under-reports — kind from `annotations.readOnlyHint`, required inputs
from the top-level `inputSchema` keys that are neither `.optional()` nor `.default(`, and the expected
result from the tool's own first description sentence. Role counts: 41 Admin, 55 Staff, 19 Host,
35 User.

**Universal pass/fail rule.** A read passes when it returns real data or an empty list — never a raw
driver error. A write passes when it either applies (and is audited) or returns a preview plus a
`confirm_token`; it never applies on the first call when the description says two-step. Every failure
must read `[code] tool: message — hint` (D9 contract, pinned by
`src/test/026-mcp-store-error-contract.test.ts`). A smoke run never confirms a destructive or money
action.

<!-- D9:TABLE:START -->

_237 tools registered in `src/lib/mcp/index.ts`. Generated by `scripts/mcp-d9-smoke-list.mjs`._

| # | Tool | Role | Kind | Call with | Pass looks like |
| --: | --- | --- | --- | --- | --- |
| 1 | `echo` | User | Read | `text` | Echo the input text back. |
| 2 | `list_store_capabilities` | User | Read | `query` | Enumerate the actual registered merchant tools visible to your verified role. |
| 3 | `list_tools_by_domain` | User | Read | schema defined in code | Read the actual registered tool catalog for one supported domain. |
| 4 | `diagnose_tool_error` | User | Read | `code` | Return the canonical safe recovery steps for a documented error code. |
| 5 | `get_mcp_health` | User | Read | schema defined in code | Read-only diagnostic of the executing MCP handler, current verified identity, real RLS role/host lookup and caller-visible registry. |
| 6 | `store_remote_health` | Staff | Read | no required fields | Staff-only read-only check of the connected remote MCP server, current actor's merchant role and role-visible registered examples from the 16 source capability families. |
| 7 | `store_remote_product_receipts` | Staff | Read | `product_id` | Merchant staff read-only. |
| 8 | `store_remote_import_failures` | Staff | Read | no required fields | Merchant staff read-only. |
| 9 | `store_collection_drafts` | Staff | Write | `action` | Merchant staff. |
| 10 | `get_my_profile` | User | Read | schema defined in code | Return the signed-in ILWIR user's own profile (username, display name, city, tier, verification). |
| 11 | `list_my_upcoming_sessions` | User | Read | no required fields | List upcoming sessions the signed-in user is hosting or has joined. |
| 12 | `get_my_session_detail` | User | Read | `session_id` | Detail for a single ILWIR session the signed-in user can view (RLS enforced). |
| 13 | `list_my_orders` | User | Read | no required fields | Return the signed-in user's own recent store orders, bounded to the requested limit. |
| 14 | `get_my_store_rewards_or_boosts` | User | Read | schema defined in code | Return the signed-in user's own active XP boosts and complete reward points balance using the same authoritative balance RPC as the app. |
| 15 | `get_my_notifications_summary` | User | Read | schema defined in code | Own unread notifications grouped by sessions, clubs, rewards, and payments/orders, with safe same-origin deep links. |
| 16 | `admin_store_overview` | Staff | Read | schema defined in code | High-level store KPIs: product counts, feed included/skipped, orders, active offers, active boosts. |
| 17 | `store_operations_health` | Staff | Read | no required fields | Inspect real product variant stock/reservations, package price mismatches and configured shipping regions (including destinations outside Malaysia). |
| 18 | `store_get_release_status` | Staff | Read | schema defined in code | Reads the current handler's bundled build metadata and compares optional exact commit/source-digest pins. |
| 19 | `store_manage_kit_prices` | Staff | Write | `product_id`, `prices` | Update Signal Jersey, Match Kit and Complete Player System base prices in MYR cents consistently across product, all 3 package rows and all 30 existing size variants. |
| 20 | `store_manage_shipping_policy` | Staff | Write | no required fields | action=list returns current MY, SG, ID, TH, BN, INTL shipping rates in MYR cents and free-shipping thresholds. |
| 21 | `admin_list_products` | Staff | Read | no required fields | Compact product list with filters. |
| 22 | `admin_get_product_detail` | Staff | Read | `product_id` | Public fields, variants, images, SEO/FAQ, and feed/JSON-LD readiness for one product. |
| 23 | `admin_diagnose_product` | Staff | Read | `product_id` | Pass/warn/fail checklist for a product across storefront + feed readiness. |
| 24 | `admin_get_channel_feed_status` | Admin | Read | schema defined in code | Canonical Google/Meta/TikTok feed URLs + included/skipped counts and reason breakdown. |
| 25 | `store_list_integrations` | Staff | Read | schema defined in code | Read current canonical catalog-feed and authorized payment-rail configuration diagnostics. |
| 26 | `store_get_integration_status` | Staff | Read | `id` | Read one supported feed or authorized payment rail from its canonical source. |
| 27 | `store_validate_integration` | Staff | Read | `id` | Run the real canonical feed serializer or inspect authorized payment configuration. |
| 28 | `store_get_feature_flags` | Admin | Read | no required fields | Admin-only persisted feature flag listing with stable key pagination. |
| 29 | `store_get_webhook_deliveries` | Admin | Read | no required fields | Admin-only read of the same HitPay observation ledger used by payment settings, including inbound requests and internal audit records. |
| 30 | `admin_get_recent_store_errors` | Admin | Read | no required fields | Bounded recent client error records from store/product/checkout/feed routes. |
| 31 | `ilwir_generate_product_page_draft` | Admin | Read | `product_id` | Draft product-kind-aware hero, benefits, story, pillars, purchase journey, FAQ, SEO and media instructions from real product data. |
| 32 | `ilwir_generate_video_prompt` | Admin | Read | `engine` | Brand-safe video prompt blocks + captions for Seedance / Omni / Canva / generic engines. |
| 33 | `ilwir_generate_canva_brief` | Admin | Read | no required fields | Canva-ready creative brief (format, headline, visual direction, color/material, 5-pillar copy, export sizes). |
| 34 | `ilwir_generate_product_media_plan` | Admin | Read | `product_id` | Builds rights-aware ILWIR SPORTS image prompts and shot plans from real product data. |
| 35 | `import_product_url_as_draft` | Admin | Write | `source_url` | Extract real public product facts, preview them, then create an inactive ILWIR SPORTS draft only after confirm=true. |
| 36 | `store_import_marketplace_product` | Admin | Write | `url`, `request_id` | Reads a product listing (Shopee, AliExpress, Amazon or a generic public page) through the matching extractor, shows what it found, and creates an INACTIVE ILWIR draft only after confirm=true. |
| 37 | `store_get_import_status` | Admin | Read | `request_id` | Reads a persisted product-row observation for a request ID, redacted extraction summary and historical blockers. |
| 38 | `store_retry_import` | Admin | Write | `url`, `retry_request_id` | Retries reading a product listing, optionally with a different extractor, and creates a private draft only after confirm=true — the same preview-then-confirm workflow as store_import_marketplace_product. |
| 39 | `attach_product_media_with_confirmation` | Admin | Write | `product_id`, `image_url` | Preview, then confirm attachment of an owned/licensed public image to an inactive product draft. |
| 40 | `store_create_product_draft` | Staff | Write | `title`, `slug` | Creates an INACTIVE product draft via the product authority — visibility is forced off, never inferred. |
| 41 | `store_update_product_draft` | Staff | Write | `product_id`, `patch` | Updates product content on the preview/confirm protocol. |
| 42 | `store_set_variants` | Staff | Write | `product_id`, `variants` | Replaces the owned variant set on the preview/confirm protocol. |
| 43 | `store_attach_digital_asset` | Staff | Write | `product_id` | Attaches one digital file to a product, through the product authority (version bump, old file kept). |
| 44 | `store_publish_product_with_confirmation` | Staff | Write | `product_id` | First call returns a readiness preview plus a 15-minute confirm token — publish happens ONLY on a second call echoing that token, and only if readiness still passes on fresh state. |
| 45 | `list_product_drafts` | Admin | Read | `product_id` | List timestamped AI draft snapshots (id, created_at, note) for a product. |
| 46 | `get_product_draft` | Admin | Read | `id` | Load a single AI draft snapshot by id, including the full snapshot payload. |
| 47 | `save_product_draft` | Staff | Write | `product_id` | Save a private product AI draft. |
| 48 | `restore_product_draft` | Staff | Write | `id` | Restore a saved AI draft by inserting its snapshot as the newest draft version, and log the restore to the store audit trail. |
| 49 | `publish_product_page` | Admin | Write | schema defined in code | Existing product AI draft snapshots from save_product_draft can hold rearrangeable custom PDP sections. |
| 50 | `feed_preview_diff` | Admin | Read | no required fields | Compare live storefront product values against Google Merchant / Meta / TikTok mapped feed values and return any mismatches (title, price, availability, image). |
| 51 | `validate_product_jsonld` | Admin | Read | no required fields | Validate JSON-LD for schema.org completeness (Product/Offer, SportsClub/Event/Person/BreadcrumbList/FAQPage). |
| 52 | `list_product_audit_events` | Admin | Read | no required fields | Read selected persisted product audit receipts with safe details, newest first. |
| 53 | `export_product_audit_csv` | Admin | Read | `product_id` | Export selected persisted product audit receipts, safe details, and receipt IDs as CSV. |
| 54 | `admin_list_tables` | Admin | Read | no required fields | List every table in the |
| 55 | `admin_select` | Admin | Read | `table` | Select rows from ANY public table using service-role access (RLS bypassed). |
| 56 | `admin_insert` | Admin | Write | `table`, `rows`, `reason` | Insert up to 500 rows (RLS bypassed) into an allowlisted set of tables only; every other table (including store catalog, session, roster, payment, membership, role and audit tables) is refused and needs its dedicated … |
| 57 | `admin_update` | Admin | Write | `table`, `patch`, `filters`, `reason` | Update rows (RLS bypassed) in an allowlisted set of tables only; every other table (store catalog, session, roster, payment, membership, role and audit tables) is refused and needs its dedicated guarded tool (host_cre… |
| 58 | `admin_delete` | Admin | Write | `table`, `filters`, `reason` | Delete rows (RLS bypassed) in an allowlisted set of tables only; every other table (store catalog, session, roster, payment, membership, role and audit tables) is refused and needs its dedicated guarded tool (host_cre… |
| 59 | `draft_edit_product_fields` | Staff | Write | `product_id`, `patch` | Propose a field-level patch to a product. |
| 60 | `draft_edit_session` | Admin | Write | `session_id`, `patch` | Propose a patch to a session. |
| 61 | `draft_edit_store_section` | Admin | Write | `section_id`, `patch` | operation=proposal (default) retains the legacy audit-only proposal. |
| 62 | `get_my_profile_summary` | User | Read | schema defined in code | Warm summary of the signed-in player's ILWIR profile — identity, contact status (present/verified only, no full values), onboarding, tier, and the single next action to take. |
| 63 | `find_sessions` | User | Read | no required fields | Find upcoming public ILWIR sessions filtered by sport, city, date, or nearby coordinates. |
| 64 | `get_session_brief` | User | Read | `session_id` | Baby-step brief for a session: what, when, where, host, fee, spots left, QR check-in status, prayer/mosque note, and the next best action. |
| 65 | `join_session_with_confirmation` | User | Write | `session_id`, `confirm` | PLAYER joins a session (two-step). |
| 66 | `leave_session_with_confirmation` | User | Write | `session_id` | Two-step leave. |
| 67 | `list_my_sessions` | User | Read | schema defined in code | List the signed-in player's active sessions (joined + hosted) with a suggested next action per row. |
| 68 | `get_match_day_checklist` | User | Read | `session_id` | Baby-step checklist for a session: arrival time, venue directions, fee reminder, QR check-in status, Qibla + nearest mosque, kit to bring, and the ILWIR player pledge. |
| 69 | `get_my_progress` | User | Read | schema defined in code | Return the signed-in player's XP total, current tier, active streaks, and a suggested next action. |
| 70 | `find_competitions` | User | Read | no required fields | Find real leagues and tournaments the player can explore or join, filtered by sport, city, or type. |
| 71 | `find_clubs` | User | Read | no required fields | Find real ILWIR clubs the player can explore or join, filtered by sport or city. |
| 72 | `get_my_orders_and_boosts` | User | Read | schema defined in code | Return the signed-in player's ten most recent own orders, active XP boosts and authoritative reward-points balance. |
| 73 | `get_my_qr_check_in_status` | User | Read | `session_id` | Show my QR check-in status for a session and the next step if I haven't checked in yet. |
| 74 | `mark_notifications_read` | User | Write | schema defined in code | Mark own unread notifications by explicit ids OR one bucket (up to 500 scanned and 200 selected per call). |
| 75 | `update_my_profile_contact` | User | Write | no required fields | Update the signed-in player's phone, gender, or city. |
| 76 | `get_my_account_contact_status` | User | Read | no required fields | Return the signed-in user's own email + phone. |
| 77 | `admin_get_user_profile_support_view` | Admin | Read | no required fields | Returns a support-safe profile view: identity, tier, verified, onboarding, joined sessions count, plus MASKED email + phone. |
| 78 | `admin_update_user_profile_support` | Admin | Write | `user_id`, `reason` | Update a user's safe support fields (display_name, username, city, gender, onboarded). |
| 79 | `run_ask_action` | User | Write | `action` | Run a shared Ask ILWIR action (join_session, leave_session, update_profile_contact, start_walkthrough, find_sessions, my_profile_summary, plus staff-only store_draft_product, store_update_price_stock, store_publish_pr… |
| 80 | `admin_check_sw_health` | Admin | Read | no required fields | Aggregates recent Service Worker / FCM registration failures by stage and error_code so support can spot push-registration regressions. |
| 81 | `admin_list_notification_campaigns` | Staff | Read | no required fields | Lists recent push_campaigns rows with title, category, status, audience, and scheduled_at. |
| 82 | `admin_send_promo_campaign` | Admin | Write | `title`, `body`, `reason` | Creates a promo/store push campaign (category=promos). |
| 83 | `admin_season_close_readiness` | Staff | Read | `season_id` | Audit readiness checklist before closing a league season: verifies unplayed fixtures, unconfirmed score sheets, disputed matches, and standings integrity. |
| 84 | `admin_standings_review` | Staff | Read | `season_id` | Inspect the official standings order for a league season and which confirmed teams sit inside the season's playoff qualifier rule (top N, default 8). |
| 85 | `admin_close_season` | Staff | Write | `season_id`, `confirm` | Team-league season close is temporarily paused while database locking and playoff seeding are repaired. |
| 86 | `admin_staff_recovery` | Staff | Write | `action`, `target_id`, `reason` | Execute authorized recovery actions for exceptional competition incidents (e.g. |
| 87 | `competition_staff_action` | Staff | Write | `action` | Staff only (admin/super_admin/tournament_manager). |
| 88 | `host_list_my_sessions` | User | Read | no required fields | Lists sessions where YOU are the host: upcoming plus recent (default last 14 days), with id, title, start_at, status, joins_locked, capacity and joined count. |
| 89 | `host_get_roster` | Host | Read | `session_id` | Returns one complete roster with display names, handles, joined / attended / waitlist status and counts. |
| 90 | `host_edit_session` | Host | Write | `session_id` | Edit title, description, start/end time, venue name/address, capacity, fee, public/private visibility or slug. |
| 91 | `host_set_split_halves` | User | Write | `session_id` | Read, preview and then confirm changes to a football/futsal session's optional Split-Halves mode. |
| 92 | `host_cancel_session` | Host | Write | `session_id`, `reason` | Cancels a session you host exactly like the app's cancel button: status becomes cancelled, chat is frozen, players are notified (in-app, push, email) and, for paid sessions, approved payments are recorded as refunds o… |
| 93 | `host_set_join_lock` | Host | Write | schema defined in code | locked=true closes joins; locked=false reopens spots. |
| 94 | `host_message_players` | Host | Write | `session_id`, `message` | Sends a short note (max 500 characters) to everyone joined or waitlisted on a session you host — posted in the session chat, saved in session history and pushed as a notification. |
| 95 | `host_get_checkin_code` | Host | Read | `session_id` | Returns the current 6-character rotating check-in code for a session you host (rotates every 15 seconds) and the link to the host scan page. |
| 96 | `host_get_share_links` | Host | Read | `session_id` | Returns the canonical https://ilwirsports.app links for a session you host: /session/<slug> and, for public sessions, /join/<slug>. |
| 97 | `store_update_live_product` | Staff | Write | `product_id` | Edits a product's title, description, price, compare-at price, kind or SEO fields (seo_title, seo_description, seo_keywords). |
| 98 | `store_create_product_from_json` | Staff | Write | no required fields | Creates an INACTIVE product draft (is_active=false, status=draft, catalog_visible=false) from one JSON product: title, description, price_cents, currency (default MYR), kind, images [{url, alt}], variants [{name or si… |
| 99 | `store_set_product_active` | Staff | Write | `product_id` | Takes a product off the storefront: mode='unpublish' returns it to an inactive draft; mode='archive' archives it (hidden, kept for order history); mode='restore' returns an archived product to a hidden, inactive draft. |
| 100 | `store_delete_product` | Staff | Write | `product_id` | Permanently deletes a product, but only when no order has ever included it. |
| 101 | `store_create_digital_upload` | Staff | Write | `product_id`, `ext` | Issues a signed upload URL into the private store-digital bucket for one allow-listed file (pdf, zip, epub, mp4, mp3, png, jpg; max 200 MB). |
| 102 | `store_upload_digital_asset_inline` | Staff | Write | `product_id`, `filename`, `file_base64` | Authenticated store staff: provide the complete Base64 bytes of an owned PDF/asset (max 4 MiB), product_id, filename and optional SHA-256 checksum. |
| 103 | `store_manage_product_packages` | Staff | Write | `product_id`, `action` | action=list shows the product's packages and each variant's current package. |
| 104 | `host_search_venue` | User | Read | `query` | Step 1 of creating a session. |
| 105 | `host_upload_payment_qr` | User | Write | no required fields | Paid-session payment QR upload. |
| 106 | `host_create_session` | User | Write | schema defined in code | Create an ILWIR session the same way the app's 5-step wizard does. |
| 107 | `host_set_payment_qr` | Host | Write | `session_id` | Set or change a session's per-player fee (fee_myr) and/or its DuitNow payment QR (payment_qr_url from host_upload_payment_qr). |
| 108 | `host_list_payments` | Host | Read | `session_id` | Lists player payments for a session: player name, method (receipt upload or pay-at-venue), status (pending / approved / rejected / reupload_requested), whether a receipt was uploaded, whether it needs review, the AI r… |
| 109 | `host_decide_payment` | Host | Write | `payment_id`, `decision` | Approve a player's payment (confirms their spot), reject it, or ask for a clearer re-upload. |
| 110 | `store_manage_promo_code` | Staff | Write | `action` | Staff list/draft editing; admin/super_admin approval for live activation and pausing live offers. |
| 111 | `store_manage_product_media` | Staff | Write | `product_id`, `action` | Works on live and draft products. |
| 112 | `host_session_options` | User | Read | no required fields | Returns the choices for every step of creating a session: all ILWIR sports (and the formats for each, e.g. |
| 113 | `host_seat_myself` | User | Write | no required fields | For the session HOST: join the roster and optionally claim their selected team+position in one guided action. |
| 114 | `store_manage_marketing` | Staff | Write | `action` | action=overview → live promo codes, banners, bundles, volume tiers, gift-with-purchase offers and REAL performance (orders, revenue). |
| 115 | `admin_user_contact_directory` | Admin | Read | `purpose` | Returns members' full mobile numbers (E.164) with a WhatsApp link, for staff follow-up. |
| 116 | `admin_user_activity_timeline` | Admin | Read | `user_id`, `reason` | Combines the durable-audited user journey and staff activity records. |
| 117 | `admin_live_pulse` | Staff | Read | `reason` | Uses the server's real-player scope by default; optional internal/test inclusion follows the existing staff function's policy. |
| 118 | `admin_create_advanced_product` | Staff | Write | schema defined in code | Two-step creation of an advanced store product (physical, digital, or free) with tier restriction, inventory, payment rails, and digital assets. |
| 119 | `admin_attach_product_video` | Staff | Write | schema defined in code | Two-step workflow to attach an MP4/HLS video URL to an existing product with role and aspect ratio. |
| 120 | `admin_generate_pillar_copy` | Staff | Read | schema defined in code | Drafts product copy from supplied details and aligns review guidance with the five ILWIR pillars (Iman, Leadership, Workrate, Ikhlas, Respect). |
| 121 | `admin_broadcast_product_launch` | Admin | Write | schema defined in code | Previews and queues a push product-launch campaign for a published, active, catalog-visible product. |
| 122 | `admin_get_store_analytics` | Admin | Read | schema defined in code | Computes server-backed live SQL analytics matching getStoreAnalytics, with live funnel and separate preview_funnel rather than mixing preview with real-store conversions. |
| 123 | `admin_set_product_payment_rails` | Staff | Write | schema defined in code | Preview exact product and global configuration revisions, saved and effective rails, and blockers. |
| 124 | `admin_set_store_duitnow_qr` | Admin | Write | schema defined in code | Two-step upload and verification of the official ILWIR Store DuitNow QR code. |
| 125 | `admin_recent_signups` | User | Read | `reason` | Staff-only read of recently created member profiles, using the server's profiles.created_at pulse window. |
| 126 | `admin_errors` | Admin | Read | `reason` | Admin-only, read-only error overview for all routes, including client, service-worker and RPC reports. |
| 127 | `host_remove_player` | Host | Write | `session_id`, `reason` | Removes one player (by user_id or participant_id from host_get_roster) and frees their spot; the next waitlisted player is promoted automatically and notified. |
| 128 | `host_delete_session` | User | Write | `session_id` | Session host or admin only (co-hosts can never delete). |
| 129 | `host_mark_refund` | Host | Write | `session_id`, `user_id`, `reason` | Records that a player's APPROVED session payment must be refunded (e.g. |
| 130 | `store_list_orders` | Staff | Read | schema defined in code | Shared admin order classification and filters, default product orders; explicit free-claim/competition/league/membership/review categories and live/sandbox/free/unknown environments. |
| 131 | `store_get_order` | Staff | Read | `order_id` | Full bounded detail of one order (masked contact data) with domain classification before advertising parcel stages. |
| 132 | `store_update_order_status` | Staff | Write | `order_id`, `status` | Moves an order through fulfilment using the store's own state machine (e.g. |
| 133 | `store_refund_order` | Admin | Write | `order_id`, `reason` | Refunds an order (full, or a partial amount in cents) through the store's refund engine: idempotent (retrying the same order+amount never refunds twice), capped at the captured amount, and sent to the payment environm… |
| 134 | `store_sales_report` | Staff | Read | no required fields | Atomic live merchandise capture ledger, net of confirmed full/partial refunds, grouped by MYT order creation day or pre-discount product line value. |
| 135 | `store_bulk_update_products` | Staff | Write | `product_ids` | Applies one change to up to 50 products through the product authority: publish/unpublish (active), price, compare-at price, or add tags (SEO keywords). |
| 136 | `store_list_articles` | Staff | Read | no required fields | Lists store articles with optional filters: product_id, status, sport_slug. |
| 137 | `store_get_article` | Staff | Read | no required fields | Fetches one article by id OR slug and returns the full row including body_md, seo_title, meta_description, faq and metadata. |
| 138 | `store_update_article` | Staff | Write | no required fields | Edits an article by id OR slug. |
| 139 | `store_set_article_status` | Staff | Write | `status` | Sets an article's status to draft, published or scheduled, by id OR slug. |
| 140 | `store_rerun_publish_effects` | Staff | Write | `product_id` | Re-runs the publish side effects (product SEO fill, article research queue, launch announcement) for an already-published product. |
| 141 | `admin_sessions` | Staff | Read | `reason` | Staff read-only directory of ILWIR sessions with status, city, sport, and title search filters. |
| 142 | `admin_session_action` | Staff | Write | `session_id`, `reason` | Two-step preview and confirm staff session cancellation. |
| 143 | `staff_flex_match_action` | Staff | Write | `action`, `match_id`, `reason` | Two-step preview and confirm staff intervention on a flex league match: reschedule_match, resolve_dispute, void_match, or force_confirm. |
| 144 | `staff_close_flex_season` | Staff | Write | `season_id`, `reason` | Two-step preview and confirm closure of a flex league season, through the canonical close engine (runFlexSeasonClose). |
| 145 | `staff_set_season_playoff_size` | Staff | Write | `season_id`, `top_n`, `reason` | Set how many top finishers qualify for a league season's playoff (2 to 64; the default is 8). |
| 146 | `staff_manage_league_lifecycle` | Staff | Write | `action`, `confirm` | Competition staff can preview and confirm league/season creation, field edits, registration open/close, reasoned season reopen, hide, archive, and guarded league or season deletion, and season entry price changes that… |
| 147 | `staff_team_league_action` | Staff | Write | `action`, `reason` | Two-step preview and confirm staff action on team leagues: generate_fixtures, approve_registration, reject_registration, enter_result, or reopen_sheet. |
| 148 | `staff_club_action` | Staff | Write | `action`, `club_id`, `reason` | Two-step preview and confirm staff moderation on clubs: feature, suspend, or listing_kind. |
| 149 | `store_create_article` | Staff | Write | `slug`, `title`, `reason` | Evaluates SEO readiness via buildReadinessReport, refuses schedule_at if readiness score < 60, returns a preview + confirm_token on the first call, and persists the article draft/scheduled row on confirm with an audit… |
| 150 | `store_delete_article` | Staff | Write | `reason` | Safely archives an article (or deletes a draft) by id or slug. |
| 151 | `admin_qa_data_cleanup` | Admin | Write | `reason` | Lists QA and probe rows across products, articles, clubs, leagues, and tournaments matching [QA] at the start, qa- , probe, klklkk, KLl+ (anchored) or owned by test accounts. |
| 152 | `seo_route_audit` | Staff | Read | `reason` | Audits one or more allow-listed https://ilwirsports.app/* URLs and returns HTTP status, <title>, meta description, visible word count, canonical URL, robots meta, JSON-LD @type list, and AdSense tags. |
| 153 | `site_adsense_readiness` | Staff | Read | `reason` | Audits ads.txt, robots access, seven trust pages, loader availability, and an INTERNAL editorial heuristic: >=15 published source-backed articles with readiness >=60. |
| 154 | `admin_membership_action` | Admin | Write | `action`, `reason` | Admin-only membership management tool wrapping membership-admin.functions.ts. |
| 155 | `admin_campaign_action` | Admin | Write | `action`, `reason` | Admin-only campaign and announcement management wrapping campaigns.functions.ts (list, create, update, cancel, schedule, send_user_message) and broadcasts.functions.ts (create_announcement, update_announcement). |
| 156 | `admin_feature_flags` | Admin | Write | `action`, `reason` | 'list' reads current feature_flags rows and exposes known A31 store_early_access_promo policy (missing row means OFF). |
| 157 | `admin_user_action` | Admin | Write | `action`, `reason` | Admin user action tool supporting suspend, unsuspend, classify, grant_role, and revoke_role. |
| 158 | `admin_payments_action` | Admin | Write | schema defined in code | Currently supports approve_manual and retry_fulfilment using their shared payment/recovery services. |
| 159 | `admin_payments_health` | Admin | Read | `reason` | Admin-only read-only pre-flight health check for HitPay payment credentials and mode. |
| 160 | `admin_security_findings` | Admin | Write | `action`, `reason` | Admin-only tool wrapping admin-security-findings.functions.ts. |
| 161 | `get_session_reviews` | User | Read | `session_id` | Returns only visible reviews that the reviewer consented to publish. |
| 162 | `host_request_reviews` | Host | Write | `session_id` | Sends one gentle review reminder to players who were in the session and have not reviewed: joined players and QR-attended players. |
| 163 | `admin_reviews_moderate` | Staff | Write | `action`, `reason` | Authorized staff can list session reviews or hide/restore one. |
| 164 | `share_article` | User | Read | `slug` | Returns the public article URL, its Open Graph card details and share destinations. |
| 165 | `admin_article_comments_moderate` | Staff | Write | `action`, `comment_id`, `reason` | Authorized staff can hide or restore an article comment. |
| 166 | `get_session_review_link` | User | Read | schema defined in code | Returns the direct review deep link (/session/<slug>/review, with an ID fallback), recap link, article readiness, pre-filled WhatsApp share text, and OG card image URL for the session host, an active participant (join… |
| 167 | `get_session_article` | User | Read | schema defined in code | Returns the automatic story article for a session: article_status (pending, live_noindex with index_reason, live_indexed, private_draft or none), the public article_url (null for a private draft), title, slug and exce… |
| 168 | `admin_regenerate_session_article` | Staff | Write | `session_id`, `reason` | Staff only (admin, super_admin, store_manager). |
| 169 | `admin_article_agent_status` | Admin | Read | no required fields | Read-only ILWIR Article Autopilot operations. |
| 170 | `admin_article_agent_plan` | Admin | Write | schema defined in code | Queue a real, public ILWIR product for the autonomous Article Brain to research, correct or publish on its next scheduled run. |
| 171 | `admin_article_editorial_overview` | Admin | Read | no required fields | Read-only authoritative inventory of ILWIR journal categories (Session stories, Store & kits, Guides & tips), article status and hero generation states, current Search Console data freshness, and the exact MCP tool se… |
| 172 | `admin_article_generate_hero` | Admin | Write | `article_id` | Authenticated ILWIR admin/super_admin only. |
| 173 | `host_get_lineup` | Host | Read | `session_id` | Returns the lineup: whether it is on, the sport and format, the formation, team count and names, every team's spots (player display name, slot, payment tick label), the open spots per team and totals. |
| 174 | `host_set_lineup` | Host | Write | `session_id`, `team_count`, `formation` | Sets a football or futsal lineup's team count (2-4), formation (for example 4-3-3 or futsal 1-2-1, from host_session_options), team names, on/off (enabled; omit to keep) and bench size per team (bench_per_team, 0-99; … |
| 175 | `host_move_player` | Host | Write | `session_id`, `team_index`, `slot` | Moves one joined or attended player to a team (0 = Team 1) and slot key (for example GK, CB2, ST, or SUB for the bench). |
| 176 | `host_set_whatsapp_group` | Host | Write | `session_id`, `url` | Saves the session's WhatsApp group invite (https://chat.whatsapp.com/...) or clears it when url is empty. |
| 177 | `host_find_payment` | Host | Read | `session_id` | Finds one player's payment in this session by exact display name (or user_id). |
| 178 | `host_get_payment_receipt` | Host | Read | `payment_id` | Returns a signed link to one payment's receipt image that expires in … minutes. |
| 179 | `get_session_lineup` | User | Read | `session_id` | Returns a session's lineup as the viewer may see it: teams and names, formation, each spot (player display name, slot, and the payment tick label), the open spots per team and the viewer's own spot. |
| 180 | `pick_my_lineup_spot` | User | Write | `session_id`, `team_index`, `slot` | Takes a free spot for you in a session's lineup, after you have joined the session. |
| 181 | `store_list_pages` | Admin | Read | schema defined in code | Admin-only paginated listing of visual pages, templates and their revision/publication pointers. |
| 182 | `store_get_page` | Admin | Read | schema defined in code | Admin-only exact working-copy document, typed section/block IDs, version, release pointers and latest 100 revision records. |
| 183 | `store_list_section_types` | Admin | Read | schema defined in code | Admin-only authoring settings and allowed section/block types; no arbitrary code. |
| 184 | `store_visual_page_mutate` | Admin | Write | no required fields | Real versioned pages: create, save (including section/block ordering), restore draft, publish, schedule, unpublish, rollback, archive and unarchive. |
| 185 | `store_get_visual_page_receipt` | Admin | Read | schema defined in code | Admin-only receipt lookup by the requestId previously used by this actor. |
| 186 | `store_media_library_list` | Admin | Read | schema defined in code | Admin-only search, folder and format filtering of verified public assets. |
| 187 | `store_get_recent_errors` | Admin | Read | no required fields | Bounded recent client error records from store/product/checkout/feed routes. |
| 188 | `store_get_brain_insights` | Admin | Read | no required fields | Uses the same first-party reader as the Store Brain dashboard. |
| 189 | `store_get_wishlist_alert_health` | Admin | Read | schema defined in code | Actual queue and bounded sanitized receipt summaries, not an email-send operation. |
| 190 | `store_list_email_campaigns` | Admin | Read | no required fields | Bounded aggregate campaign receipts, no recipient contact information. |
| 191 | `store_manage_email_campaign` | Admin | Write | schema defined in code | Preview exact consented audience and approved copy; repeat only after explicit merchant approval using the one-use confirmation token. |
| 192 | `store_get_article_skills` | Admin | Read | no required fields | Lists actual local executable Article Brain skills and bounded review receipts. |
| 193 | `store_media_library_jobs` | Admin | Read | schema defined in code | Actor-scoped durable upload and derivative job history, including failed and cancelled jobs. |
| 194 | `store_media_create_derivative` | Admin | Write | schema defined in code | Exact verified asset ID, bounded geometry, preserves original and references. |
| 195 | `store_media_import_artwork` | Admin | Write | schema defined in code | Import direct first-party raster artwork with explicit public rights; never fetch arbitrary external hosts, signed URLs or paid originals. |
| 196 | `store_media_upload_create` | Admin | Write | schema defined in code | Explicit public rights required. |
| 197 | `store_media_upload_job` | Admin | Write | schema defined in code | Finalize verifies bytes and immutable checksum; retries bounded. |
| 198 | `store_media_library_edit` | Admin | Write | schema defined in code | Admin-only version-checked metadata edit or archive. |
| 199 | `store_get_inventory_levels` | Staff | Read | schema defined in code | Real current on-hand, held and available inventory for physical variants; optional product scope and stable UUID cursor. |
| 200 | `store_list_low_stock` | Staff | Read | schema defined in code | Lists live finite-inventory SKUs with available units below the threshold (default 10), including invalid counts requiring reconciliation. |
| 201 | `store_get_brain_finance` | Admin | Read | no required fields | Admin only; actual orders, captures and confirmed refunds grouped by currency and Malaysia calendar week. |
| 202 | `store_list_workflow_runs` | Admin | Read | no required fields | Admin-only read of persistent workflow configurations, cursor-paginated and filterable history, step receipts, budgets and unacknowledged dead letters. |
| 203 | `store_manage_workflow` | Admin | Write | no required fields | Creates or edits a draft, activates or pauses an exact workflow version, queues an isolated dry-run test, cancels a queued run, retries a dead-lettered local run once, acknowledges an internal failure or changes the b… |
| 204 | `store_get_order_timeline` | Staff | Read | schema defined in code | Recorded order environment, payment attempts, refund request and settlement state, order status transitions, entitlement/note/delivery job creation. |
| 205 | `store_get_product_payment_rails` | Staff | Read | schema defined in code | Saved preference, global enablement, configured provider, domain policy and effective availability by rail. |
| 206 | `store_get_free_claim_summary` | Staff | Read | schema defined in code | Committed free claims, verified zero-value orders, separate account and guest identities, entitlement status and recorded download attempts. |
| 207 | `store_bulk_product_payment_rails` | Staff | Write | no required fields | Preview at most 10 published non-QA products; return each product's effective rails, blockers and signed token. |
| 208 | `store_get_payment_settings` | Admin | Read | schema defined in code | Effective environment, credential presence/source, enabled global/domain rails and recent signed webhook diagnostics. |
| 209 | `store_get_payment_settings_history` | Admin | Read | schema defined in code | Recent configuration audit receipts, revision transitions and allowlisted change fields. |
| 210 | `store_manage_payment_configuration` | Admin | Write | schema defined in code | Preview mode/global rail/domain rail changes. |
| 211 | `store_media_reference_backfill` | Admin | Write | schema defined in code | Process a bounded batch for a pinned source, returning durable coverage progress. |
| 212 | `store_get_media_lineage` | Admin | Read | schema defined in code | Exact asset ID; returns ready upload receipts with immutable source kind, source ID/hash, public import URL, actual output dimensions and transform. |
| 213 | `store_preview_social_share` | Admin | Read | schema defined in code | Check an eligible published product, collection, article or visual page by exact slug, anonymous WhatsApp-style HTTP fetch, canonical, OG/X tags and bounded first-party image bytes. |
| 214 | `store_media_library_get` | Admin | Read | schema defined in code | Read exact asset ID and verify public object bytes, MIME and SHA-256. |
| 215 | `store_get_media_usage` | Admin | Read | schema defined in code | Bounded read-only scan of current and historical references. |
| 216 | `store_reconcile_channel_prices` | Admin | Read | `channel`, `mode` | Admin-only read-only local feed reconciliation with explicitly mapped caller-supplied provider snapshots, or Google Merchant API ProductInput preview. |
| 217 | `store_adjust_inventory` | Staff | Write | schema defined in code | Preview a counted target on-hand quantity (not available quantity) and reason; confirm with the exact signed token and snapshot after owner authorization. |
| 218 | `store_get_inventory_history` | Staff | Read | schema defined in code | Read a variant's manual inventory adjustment receipts with before/after and reason. |
| 219 | `store_preview_tax` | Staff | Read | schema defined in code | Resolves a real current guest quote for provided variants and shipping country, validates the current explicit tax policy, and returns policy version, currency, tax and quote total. |
| 220 | `learn_ilwir_api` | User | Write | schema defined in code | Read-only onboarding for authenticated agents. |
| 221 | `search_docs_chunks` | User | Write | no required fields | Read-only searchable documentation derived from currently registered tool descriptions, exact policy metadata and input fields. |
| 222 | `fetch_full_docs` | User | Write | `id` | Read-only exact tool documentation by tool:<registered_name> returned by search_docs_chunks. |
| 223 | `introspect_store_schema` | User | Write | `name` | Read-only contract introspection for an authorized registered tool. |
| 224 | `get_api_version` | User | Write | schema defined in code | Read-only. |
| 225 | `get_deprecations` | User | Write | schema defined in code | Read-only. |
| 226 | `echo` | User | Write | `name` | Read-only curated examples validated against the actual registered input shape, never executed. |
| 227 | `get_tool_help` | User | Read | `name` | Read-only. |
| 228 | `validate_tool_payload` | User | Read | `name` | Read-only preflight for a role-visible registered tool. |
| 229 | `validate_store_schema` | User | Write | `payload_json` | Merchant read-only. |
| 230 | `validate_component_schema` | Admin | Write | `kind` | Reuses the canonical visual node and homepage section contracts; does not write, fetch or publish content. |
| 231 | `validate_theme` | Admin | Write | no required fields | Validate the actual visual document schema including node topology, depth, unique IDs, safe media and links, accessibility fields and optional canonical publication readiness. |
| 232 | `validate_theme_codeblocks` | Admin | Write | `language` | ILWIR authoring accepts typed JSON, not arbitrary JavaScript, HTML, CSS or Liquid. |
| 233 | `validate_workflow` | Admin | Write | `payload_json` | Validate the real workflow command and trigger/action/condition compatibility policy used by store_manage_workflow. |
| 234 | `get_my_permissions` | User | Read | schema defined in code | Read-only. |
| 235 | `omni_discover_capabilities` | User | Read | schema defined in code | Read-only. |
| 236 | `omni_get_workflow_guide` | Workflow-specific | Read | `workflow` | Read-only, source-checked workflow instructions for ILWIR MCP clients. |
| 237 | `omni_get_error_playbook` | User | Read | `code` | Read-only. |

<!-- D9:TABLE:END -->

### What a smoke run cannot prove

- It cannot prove a role boundary holds for the *other* roles; each `Admin`/`Staff` row must also be
  called once as a lower role and must be refused.
- It cannot prove the deployed build matches this commit. Record the deployed commit separately.
- Rows whose call column reads "schema defined in code" have their schema in a referenced object
  rather than a literal; read that file before calling.
