# Data Model: Safe Release Convergence

**Status**: Phase 1 design. This documents existing persisted entities plus small client/result shapes. It does not authorize a migration.

## 1. Session creation outcome (client-only)

| Field | Type | Rule |
|---|---|---|
| `phase` | `idle \| submitting \| delayed \| succeeded \| failed` | `delayed` means outcome unknown, not failure. |
| `temporaryPresentationId` | `string \| null` | Optimistic display/cache use only; never a route parameter. |
| `persistedSessionId` | `UUID \| null` | Set only from the original successful create response; required for navigation. |
| `seriesCreated` | `number` | Source response value; no inferred count. |
| `draft` | existing wizard form state | Retained through delayed/unknown and definite failure; cleared only after confirmed success according to existing behaviour. |
| `failureKind` | `definite \| unknown \| null` | Validation/authorization refusal may be definite; timeout/network/lost response remains unknown. |

**Transitions**:
- `idle → submitting` on one guarded submission.
- `submitting → delayed` after the UI delay while the original request remains unsettled.
- `delayed → submitting` when the host continues waiting; this changes presentation only and does not issue a request.
- `submitting|delayed → succeeded` only when the original request returns a persisted session.
- `submitting|delayed → failed` only for a known refusal; ambiguous failures remain `delayed`/unknown.
- `succeeded` navigates only with a valid persisted UUID. Secondary lineup/seat/share failures do not turn an already-created session into “not created”.

**Invariant**: At most one original create request is eligible to complete for a submission attempt. No automatic second write exists.

## 2. Session and Participant (existing persisted records)

### Session

Relevant existing fields: `id` (UUID), `host_id`, `sport_id`, `play_format`, `capacity`, `visibility`, `access`, `status`, `joins_locked`, schedule and venue facts, and premium `slug` where present.

- `capacity` governs admission and is not rewritten by bench settings.
- Only persisted `id` is a session-detail destination.
- Public/premium slug rules affect review links, not the create-navigation guard.

### Participant

Relevant existing relationship: `session_participants(session_id, user_id, status, ...)`.

- Joined/attended active players may occupy lineup spots subject to existing RPC checks.
- Join, leave, and status changes are all realtime invalidation triggers.
- Realtime delivery never grants a read or write that RLS/server guards deny.

## 3. Lineup (existing persisted records)

### `session_lineup_settings`

| Field | Type | Validation/relationship |
|---|---|---|
| `session_id` | UUID PK/FK | One settings row per session. |
| `enabled` | boolean | Existing lineup on/off behaviour. |
| `team_count` | integer | 2–4. |
| `formation` | text | Must resolve for the session sport/format. |
| `position_limits` | JSONB object | Formation slot keys cap at 1; `SUB` is per-team bench capacity. |
| `teams` | JSONB array | Existing normalized team names/colours. |
| `updated_by`, `updated_at` | UUID/timestamp | Existing write metadata. |

New optional wire field:

| Field | Type | Rule |
|---|---|---|
| `bench_per_team` | integer, optional | 0–99; maps to `position_limits.SUB`; omitted preserves current capacity-derived default behaviour. It does not change `sessions.capacity`. |

### `session_lineup_spots`

Relevant fields: `session_id`, `user_id`, `team_index`, `slot_key`, `moved_by`, timestamps.

- One active player has at most one spot per session.
- Non-`SUB` slots are unique per team; `SUB` count is capped per team by `position_limits.SUB`.
- Settings and claims/moves serialize through the existing RPC locking.
- Reducing bench capacity must fail if active substitutes plus players displaced by a formation change would exceed the new cap. No player is silently dropped.

### Shared lineup view

`useSessionLineupQuery(sessionId, viewerId)` remains the read authority for the pitch, `YourTeamCallout`, and WhatsApp text. Its key prefix is `["session-lineup", sessionId]`; viewer-specific keys remain distinct. Member and public projections remain different.

## 4. Payment event and notification outcome (existing authorities)

No new payment table or notification model is introduced. Verification uses the existing persisted order/payment/entitlement/audit and campaign/delivery records.

A payment transition is acceptable only when the existing server path verifies:

- active environment and corresponding credential/salt;
- provider signature and event identity;
- order identity, expected amount, and currency;
- replay/idempotency state and crash-safe transition rules;
- actor/server authorization for the operation.

Invalid, mismatched, replayed, or unauthorized events produce no purchase, entitlement, membership, attendance, reward, or boost activation. A notification result separately records supported delivery, preference/quiet-hour refusal, unavailable configuration/device, or provider failure; it is never inferred from payment success.

## 5. Catalog product and variant (existing persisted records)

### Product fields used by export

`id`, `title`, `slug`, `description`, `status`, `is_active`, `archived_at`, `price_cents`, `currency`, `fulfillment_type`, `requires_package`, image facts, and product parcel fields.

### Variant fields used by export

`id`, `product_id`, `sku`, `size`, `color`, `stock`, `price_cents`, and optional variant parcel overrides.

### Export eligibility

- Selected scope: only requested product IDs are loaded, then active/published/not-archived and physical eligibility is applied.
- All-active scope: only active, published, not-archived physical products are candidates.
- A product with variants yields one candidate per real variant; without variants it yields one product candidate.
- Variant values override product values only where the existing data contract permits. Missing values remain missing.
- A real zero stock value is valid; absent/non-integer/negative stock is rejected.
- Prices remain source minor-unit values and require MYR; no conversion or default zero.
- SKU and image must come from source data. Parcel weight/dimensions must be complete and positive.

## 6. Export rejection/result (derived, not persisted)

Each excluded/rejected candidate retains safe source locators (`product_id`, `variant_id` where present), product title, source SKU when present, and one or more machine-readable reason codes with human-actionable messages.

Required reason classes include:

- `PRODUCT_NOT_ACTIVE`, `DIGITAL_PRODUCT`, `NOT_PHYSICAL`;
- `MISSING_SKU`, `MISSING_PRICE`, `INVALID_PRICE`, `MISSING_STOCK`, `INVALID_STOCK`, `UNSUPPORTED_CURRENCY`, `MISSING_IMAGE`;
- `MISSING_WEIGHT`, `MISSING_LENGTH`, `MISSING_WIDTH`, `MISSING_HEIGHT`, `INVALID_PARCEL`;
- `PARCEL_SCHEMA_UNAVAILABLE`, `TEMPLATE_UNVERIFIED` where the UI makes a template-status statement.

The workbook never uses a generated fallback identifier. A display dash in a rejection sheet is not an exported SKU.

## 7. Assistant confirmation (existing persisted nonce + derived fingerprint)

A sensitive MCP mutation retains:

- authenticated actor;
- tool/action name;
- target session/order/product/etc.;
- fingerprint of exact arguments and relevant current target state;
- expiry (15 minutes under the existing helper);
- single-use nonce redemption.

Missing, expired, replayed, wrong-actor, wrong-tool/target, or changed-state confirmation fails before the protected write. `bench_per_team` becomes part of the lineup arguments and preview/fingerprint.

## 8. Session story and review links (existing persisted records + derived summary)

### Article/story

The existing article lookup maps a session article to `pending`, `live_noindex`, `live_indexed`, `private_draft`, or `none`.

- Public story URL exists only for a public-compatible state with a real slug.
- `private_draft` and `none` never emit a public URL.
- `live_noindex` may be publicly readable but must not be described as search-indexed.
- Lookup failure and genuine absence must remain distinguishable wherever the read contract can report failure.

### Review/recap links

`buildSessionReviewMcpLinks` remains canonical:

- premium slug present → `/session/{slug}/review`;
- otherwise → `/sessions/{UUID}/review`;
- recap remains `/sessions/{UUID}/recap`.

Story links use the automatic article slug and are not derived from the review slug.

## 9. Verification evidence (documentation records)

Each acceptance record names the requirement, fixture, exact commit SHA, command/action, observed result, artifact path, and evidence class:

- source-ready;
- locally tested;
- live-database-proven;
- deployed-browser-proven;
- sandbox-payment-proven;
- device/provider-notification-proven.

Missing accounts, merchant configuration, templates, devices, authorized live access, or exact deployed SHA produce `BLOCKED`/`UNVERIFIED`, never a checked completion claim.
