Task:            T-014-043 / T-014-044 / T-014-045 (fan-out repair)
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        c33af399a (impl branch) · base fe319cb6d
Deployed SHA:    fe319cb6d2fb1fecb79c0934e267e4bca3785fb9 (UNCHANGED — no publish)
Evidence class:  LIVE_DB (real Postgres 16) + SOURCE + TESTED_LOCAL
Verdict:         MIGRATION_VERIFIED (not applied) · PROVIDER legs still BLOCKED

# T-014-043 — the support fan-out, and the three defects it was carrying

## The defects, quoted from the shipped trigger (20260519174227)

```sql
-- user branch
INSERT INTO public.notifications(user_id, type, title, body, link)
VALUES (_owner, 'support_reply', 'Support replied',
        left(NEW.body, 140), '/settings/support/contact');
```

**1. Raw body in the preview.** `left(NEW.body, 140)` writes the customer's
message text into a notification row that fans out to admin in-app, FCM push and
email. A customer pasting an OTP or a card number had it delivered to an admin's
lock screen. FD-6 and T-014-045 forbid exactly this.

**2. No preference ladder.** The trigger `INSERT`s into `notifications` directly,
bypassing `enqueue_notification` — so per-category prefs, Asia/Kuala_Lumpur quiet
hours, daily caps, cooldowns and the dedupe ledger never applied to support. A
user who muted notifications still got support pushes.

**3. The user deep link was not thread-specific.** Admin got
`/admin/support/<thread_id>`; the user got the static `/settings/support/contact`.

# PROVEN ON REAL POSTGRES 16 — before and after

Disposable `postgres:16-alpine` container (removed afterwards; the running
`little_egypt_evolution_pg` was never touched). Prereq schema in
`evidence/support/fanout-prereq.sql`; probes in `fanout-probe.sql`,
`fanout-dedupe-probe.sql`.

The adversarial message was a frightened customer pasting both secrets:
`"my otp is 483920 and card 4111111111111111 was declined"`.

## BEFORE (original trigger, verbatim)

```
### OLD-1: raw body reached the admin notification?
                    notification_body                    | leaked_otp | leaked_card
---------------------------------------------------------+------------+-------------
 my otp is 483920 and card 4111111111111111 was declined | t          | t

### OLD-2: delivery-ledger rows written (preference ladder)?
 delivery_rows
---------------
             0
```

**`leaked_otp = t`, `leaked_card = t`, zero delivery rows.** Both defects
reproduced, not asserted.

## AFTER (repaired trigger)

```
### NEW-1: raw body still in the admin notification?
                         notification_body                         | leaked_otp | leaked_card | deep_link
-------------------------------------------------------------------+------------+-------------+--------------------------------------
 New support message (may contain sensitive details — open in app) | f          | f           | /admin/support/aaaa…aaaa

### NEW-2: delivery-ledger row written (preference ladder engaged)?
 category |                    dedup_key                     | priority | thread_id                            | sensitive
 support  | support_msg:a685784c-30c3-4927-a4a4-1ca9aff0196c |        7 | aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa | true

### NEW-5: ADMIN REPLY -> user leg, exact-thread deep link
                 body                  |                                 link
---------------------------------------+-----------------------------------------------------------------------
 ILWIR Support replied to your message | /settings/support/contact?thread=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa
```

`leaked_otp = f`, `leaked_card = f`. The preview is a fixed allow-list string.
A `support`-category delivery row now exists with a stable dedupe key, priority 7
and `sensitive: true` in metadata. Both deep links now carry the exact thread id.

# Retry dedupe — proven, and the first two attempts were wrong

The property was tested at the level it actually lives, after two failed
approaches, both recorded because they show how easily this is faked:

1. **First attempt deleted a notification row by hand** to make the count come
   out right. That proves nothing about dedupe — it proves the author can
   delete rows. Discarded.
2. **Second attempt called the trigger function directly** → `ERROR: trigger
   functions can only be called as triggers`. The message PK also prevents
   re-inserting the same id.

The real scenario is the same enqueue call made twice with the same stable key —
which is what the repaired trigger produces for one message:

```
### DEDUPE-1: first dispatch     -> {"sent": true,  "notification_id": "f98913a0…"}
### DEDUPE-2: REPLAY same key    -> {"sent": false, "reason": "duplicate"}
### DEDUPE-3: delivered exactly once?
 notification_rows | delivery_rows
                 1 |             1
### DEDUPE-4: NEGATIVE CONTROL — a DIFFERENT key DOES deliver (not a dead switch)
 notification_rows | delivery_rows
                 2 |             2
```

**Retry delivers once; a genuinely new message still delivers.** The negative
control matters: without it, a dedupe that swallowed everything would look
identical.

# An error that was NOT a defect — worth recording

The first full probe failed with:

```
ERROR: unsafe use of new value "support" of enum type notification_category
HINT:  New enum values must be committed before they can be used.
```

That is a **Postgres rule**, not a migration defect — and it appeared only because
my probe added the enum value and used it inside one transaction. In production
the migration runner commits the migration and messages arrive later. Restructured
to model that faithfully, the migration applies cleanly and the probe passes with
**0 errors**.

**But it is a real deployment note:** whatever applies this migration must **commit
before** any support message is processed. If a migration runner wrapped the
migration and an inbound message in one transaction, support notifications would
fail. Flagged for the owner.

# Source-shape gate

`src/test/support-fanout-migration.test.ts` — **19/19**. It first proves the
three defects are real (from the old migration text), then asserts the repair,
with negative controls for the redaction regexes, the fixed-string preview, the
self-notification exclusion, and forward-only-ness.

One failure was caught and fixed honestly: the assertion "the repaired trigger no
longer slices the body" failed because **my own post-apply verification comment**
contained the literal `left(NEW.body`. The comment was wrong, not the test.

# What is NOT proven

- **The migration is NOT applied.** Applying production SQL is owner-gated. This
  is `MIGRATION_VERIFIED`, not `APPLIED`.
- **FCM device leg:** `BLOCKED(OG-208)` — registration alone is not delivery, and
  no registered device was available. The enqueue path reaches FCM
  (`notify.server.ts` → `pushEnqueuedToDevices`), but that is source evidence.
- **Email leg:** not wired in this packet. `src/lib/email-server.ts` exists; the
  internal admin alert is still `NOT DONE`.
- **Quiet hours:** now applied via `enqueue_notification`, but only the stub's
  contract was exercised here — the real ladder's quiet-hours behaviour is not
  re-proven by this probe.
- **T-014-044** remains `BLOCKED(OG-208)` for its device leg.
