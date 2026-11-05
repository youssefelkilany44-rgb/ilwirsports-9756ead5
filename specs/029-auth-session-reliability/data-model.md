# Data model and state transitions

## Auth journey

The user has an existing provider session and a safe internal destination. A private invitation is a credential: it may be used by the authorized redemption flow but must not be placed in analytics, general logs, screenshots or handoff records. Account confirmation, provider errors, callback exchange and onboarding may each fail; no state may claim success before an actual session exists.

## Session and participant

The existing session row, host identity, role/visibility checks and participant statuses remain authoritative. Capacity changes must not reduce below joined/attended occupancy; a seated host is counted according to existing rules. Disabled or absent lineups and unchanged legacy rows require compatible behavior. The 028 capacity worker owns the current forward migration and proof.

## Chat message

Existing session_chat_messages.id is a UUID primary key with a server default, and generated insert types permit a client-provided UUID. A proposed local state has one immutable message ID and one session/author/body tuple: composing → pending → confirmed, confirmed failure → retryable, or uncertain → reconciliation/recheck. A retry must reuse the same ID. Duplicate-key or a timeout cannot alone establish that the intended message was delivered; an authorized exact-ID read and payload check are needed. Retain the current RLS and role boundaries. No new column is assumed.

## Product and payment

Existing product, variant, rail and order records remain authoritative. Admin and MCP changes require their established role, validation, confirmation and audit behavior. A receipt, OCR or WhatsApp handoff is never payment confirmation. Sandbox and live credentials remain isolated and secrets stay out of evidence.
