# Wave 4 — Release Hardening Candidate

## Phase 0 state (verified now)

- HEAD = `43c0e51d71990208054b59cd069df6678fb93285`
- remote `main` = same SHA — in sync, working tree clean
- Wave 3 work is persisted in history (`7088ce5` refund race, `f5794c8` double-refund & kick gaps, `43c0e51` 4 security findings)
- Preview and deployed revisions are not yet captured; recorded in the final report, not asserted here

Nothing from Wave 3 is at risk. No force-push, no rebase.

## What I confirmed before planning

Two of the named P1s are real and both have a precise, small root cause.

**1. Auth email brand regression — confirmed real.**
A complete ILWIR branded email shell already exists (`_auth-shell.tsx` + `_auth-styles.ts`: wordmark, emerald CTA, gold accents, motto, tagline footer). All six auth templates — confirm signup, reset password, magic link, invite, change email, reauth — ignore it and use their own generic Arial / black-button styling. This is why the test email looks default. The fix is wiring, not a redesign.

**2. Club chat authorization — confirmed real, and smaller than feared.**
`src/lib/club-chat.functions.ts` performs every read, send, delete, mute and report through the service-role client, so membership is enforced only by application code. However the database is already correct and does not need changing:
- `club_chat_messages` has row security on with three correct policies — member-only reads with blocked-sender filtering, sender-plus-mute-checked inserts, sender-or-club-admin soft delete.
- `authenticated` already holds select/insert/update on the chat tables; anonymous holds nothing.

So the whole fix is switching the handlers to the signed-in user's client. No migration, no policy change, no weakening.

## What I will do

### P1 — Restore ILWIR branded auth emails
Rewrite the six auth templates to render through the existing `AuthEmailShell`, keeping each one a single-action authentication email: one CTA, short copy, every auth variable and confirmation URL untouched. Verify each renders to HTML, keep the white outer body and inline styles for Gmail/Outlook/Apple Mail, and preserve the existing dark-mode CTA handling. Then review the transactional templates (receipt, membership, event, wishlist) for the same brand tokens and fix only genuine drift.

### P1 — Club chat defence in depth
Move message reads, sends, soft deletes and reports onto the request-scoped user client so the database enforces membership independently of the handler. Keep the service-role client only where it is genuinely required: writing moderation logs and cross-user lookups the caller cannot see. Add a focused test file asserting member allowed; non-member, former member, different-club member and anonymous all denied; club admin limited to intended moderation. Check the realtime subscription does not carry email or phone fields.

### P2 — One tap-target primitive, applied to /chats
Wave 3 landed the `.tap-44` utility and deliberately left the sweep. Apply that single existing utility across the Chats surfaces — no per-button padding hacks, no visual resizing — then re-measure at 320 / 360 / 375 / 390 / 430 and check safe areas, bottom nav and the floating Ask ILWIR button for collisions.

### Regression + gate
Re-run the Wave 3 money and session regressions (refund compare-and-set with audit, kicked user cannot clear their own kick, atomic waitlist promotion), plus typecheck and the focused security suites. Re-run the Lovable security analysis at the end. Update `docs/ai/FINAL_CONVERGENCE_LEDGER.md` and `HANDOFF.md`.

## Scoped out of this wave, and why

The request also asks for full end-to-end convergence of store, HitPay, membership billing, Flex/Team/Tournament journeys, FCM device behaviour, and an app-wide sweep of every route. Those are either already covered by Wave 3 evidence or blocked on things this environment cannot supply — HitPay sandbox credentials, verified email DNS, a published deployment, and a physical device. I will report each with its real status and evidence rather than re-auditing them, and will not mark anything green without proof.

Publish stays your call; I will prepare the candidate and report the gate, not deploy.

## Technical notes

- Club chat: `context.supabase` from `requireSupabaseAuth` replaces `supabaseAdmin` in the five exported server functions; `supabaseAdmin` stays lazily imported for moderation-log inserts only.
- Email: templates keep their existing prop signatures so `src/routes/lovable/email/auth/webhook.ts` and the registry need no changes.
- No database migration is required for either P1.
