# Contract — Support chat fan-out

Referenced by `plan.md` §5 and `spec.md` FD-6 / FR-230..FR-236.
Implements T-014-040..046.

**Why a contract and not a data model:** the tables already exist and are correct. What has
never been written down is the *behavioural* contract — what must happen, in what order, and
what must never happen. That is the part implementers get wrong.

---

## 1. Existing rails — reuse, never rebuild

| Component | Location | Status |
|---|---|---|
| `support_threads` | `20260519174227_*.sql` | live, 4 open threads |
| `support_messages` | same migration; index `support_messages_thread_idx (thread_id, created_at)` | live |
| Grants | `20260603054925_*.sql`: `SELECT, INSERT` to `authenticated`; `ALL` to `service_role` | correct |
| RLS | 4 policies on `support_messages` | intact — do not widen |
| Identity trigger | `support_messages_enforce_identity()` (`20260702214431_*.sql`) | authoritative for sender identity/role |
| Reuse-or-create RPC | `open_or_reuse_support_thread` | referenced by `admin-operations-registry.ts`, `PlayerCommandSheetTabs.tsx` |
| Customer chat UI | `src/components/support/SupportChat.tsx` | realtime on `thread_id=eq.${thread.id}` |
| Admin pulse | `src/lib/admin-pulse.functions.ts` | **30s poll — a dashboard, not a notification** |
| Order→support trigger | `trg_orders_post_status_support` → `post_order_support_message` | **has the guest null-guard defect** |

**Do not create:** a second thread table, a second chat component, a second admin inbox, or a
second notification pipeline.

---

## 2. Entry contract

```
Store / PDP support CTA
   |
   +-- authenticated ---> open_or_reuse_support_thread(user)
   |                      -> attach context {product_slug?, order_id?}
   |                      -> focus existing thread if one is open
   |
   +-- guest ----------> preserve {product_slug?, order_id?} across sign-in
                          -> after auth, resume at support chat with context intact
```

**Rules**

- The CTA opens **support chat**, not `/contact`. `/contact` remains for legal, safety,
  partnership and fallback and is not deleted.
- Reuse before create. A user with an open thread never accumulates a second one.
- Context is *attached*, never *asserted*. A guest may state an order number; the server
  re-checks ownership before rendering anything authoritative about it.
- Guest context travels by the same redirect-preserving mechanism already used for session
  invite deep links. Do not invent a new one.

---

## 3. Customer message → admin fan-out

Order matters. Each leg is independently observable.

| # | Leg | Authority | Failure behaviour |
|---|---|---|---|
| 1 | `support_messages` INSERT | database | if this fails, nothing else fires |
| 2 | Appears in Admin Support Inbox | query/realtime | must be immediate, not a 30s poll |
| 3 | Admin unread badge increments | derived count | must not double-count retries |
| 4 | In-app notification | `rpc("create_notification")` | logged, retried |
| 5 | FCM push to eligible admins | dispatch attempt row first | invalid token recorded + cleaned up |
| 6 | Internal admin email | provider | failure surfaces in app state, never silent |
| 7 | Deep link | thread URL | resolves to **that thread**, not the inbox root |

**Customer notifications go through `rpc("create_notification")`.** Searching for
`from("notifications").insert` returns nothing; that is a naming mismatch, not an absence.

**Single enqueue path.** All of legs 4–6 flow through `src/lib/notify.server.ts` with
Asia/Kuala_Lumpur quiet-hours handling. No surface may dispatch directly.

**Eligibility** is role-checked server-side and fails closed. An unresolvable role list sends
nothing and records why — it never broadcasts.

---

## 4. Admin reply → customer fan-out

```
admin reply INSERT
   -> user unread
   -> in-app notification
   -> push, if and only if the user's preferences allow it
   -> link opens the SAME thread_id
```

A user who disabled push receives in-app only. **That is a correct outcome, not a failure**,
and must be recorded as such rather than retried into the user's face.

---

## 5. Redaction contract

Applies to every push preview, email subject, email preview, and any log line.

**Allow-list, not deny-list.** A preview may contain: sender display name, thread subject or
quick-action label, a truncated first line with sensitive patterns stripped, and the thread
link.

A preview may **never** contain: passwords, OTP or verification codes, card numbers, CVV,
expiry, full addresses, government identifiers, or any full message body of unbounded content.

> A support message is free text typed by a frightened customer. Assume it contains the worst
> possible thing to put in a lock-screen notification, because eventually it will.

Redaction failures fail **closed**: if the redactor cannot process a body, send a generic
"You have a new support message" rather than the content.

---

## 6. Deduplication contract

**Key:** `(thread_id, message_id, channel)`.

- A retried dispatch with the same key delivers **once**.
- A genuine second message produces a genuinely different key and delivers again.
- Dedupe state is server-side. Browser storage is never the dedupe authority for anything a
  user receives.

If a durable dedupe key requires a schema addition, that is **OG-205**: author the migration
as an owner package with forward and rollback, and do not execute it.

---

## 7. AI truth boundary — non-negotiable

AI **may**: triage, categorise, suggest a reply to an admin, summarise a thread, route to a
quick action.

AI **may never state**: payment state, refund state, order state, delivery state, membership
state.

Those five render **only** from an authoritative DB or provider record read through an
authorised server function. If the read fails, the surface says it could not load the state.

**The forbidden pattern**, already observed once in this codebase as `getMyStreak` returning
`"free"` on error (004 S-Z28):

```
catch { return "not refunded" }        // FORBIDDEN
catch { return { paid: false } }       // FORBIDDEN
catch { return "couldn't load" }       // CORRECT
```

A failed read is never a negative answer. It is an unknown, and it must look like one.

---

## 8. Quick actions

Order status · Payment issue · Refund question · Sizing · Delivery · Session issue ·
Account issue · Safety issue · Other.

- All nine translated across the seven locales.
- Each seeds the thread with a labelled intent, which is what triage consumes.
- Selecting one never auto-resolves a thread and never sends an automated answer that asserts
  a §7 state.
- **Safety issue** is never auto-triaged away and never gets an AI-suggested dismissal.

---

## 9. Known defect on the order path

`trg_orders_post_status_support` calls `post_order_support_message` with no null guard, so a
status write on a **guest** order can fail with Postgres 23502. This is the leading root-cause
candidate for the historical "Mark Packed → Something went wrong".

The fix is already authored at
`supabase/migrations/20260904030800_fix_guest_order_support_trigger.sql` and is **OWNER_GATED
(003 T003-053, OG-205)**.

Until applied: walk member orders first. Do not work around the trigger in application code.

---

## 10. Acceptance

| Check | Evidence class |
|---|---|
| CTA opens chat for member | DEPLOYED_BROWSER |
| Guest context survives sign-in | DEPLOYED_BROWSER |
| Reuse returns the same `thread_id` | LIVE_DB |
| All seven admin legs fire on one real message | LIVE_DB + PROVIDER_VERIFIED |
| Deep link opens that thread | DEPLOYED_BROWSER |
| Reply reaches the user, same thread | DEPLOYED_BROWSER |
| Adversarial body produces a clean preview | TESTED_LOCAL |
| Retried dispatch delivers once | PROVIDER_VERIFIED |
| Failed state read renders "couldn't load" | DEPLOYED_BROWSER |
| Staff-created empty thread notifies **nobody** | LIVE_DB |
| Cross-user thread read refused (real 42501) | LIVE_DB |
