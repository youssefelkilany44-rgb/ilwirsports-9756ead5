Task:            T-014-040 / T-014-041 / T-014-042 / T-014-045 (partial)
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        d048258cb (impl branch) · base fe319cb6d
Deployed SHA:    fe319cb6d2fb1fecb79c0934e267e4bca3785fb9 (UNCHANGED — no publish)
Evidence class:  SOURCE + TESTED_LOCAL
Verdict:         CODE_READY — runtime halves (DEPLOYED_BROWSER / PROVIDER_VERIFIED) BLOCKED

# T-014-040 — the PDP support CTA reversal

## The defect, quoted from the source that carried it

```tsx
{/* DEF-04: anonymous pre-purchase support surface. Buyers without an
    account cannot reach authenticated Chats; route sizing / shipping /
    order questions to the public /contact page instead. */}
<a href="/contact" ...>{t("store.pdp.support.cta")}</a>
```

FD-6 reverses this: **store support is the ILWIR Support Chat.** The comment
above was the defect, written down and shipped deliberately.

## What changed

| Before | After |
|---|---|
| `<a href="/contact">` | `<button onClick={openSupport}>` |
| Always → email-only page | Signed in → inline `SupportChat` |
| No context | Signed out → `/login?redirect=/product/<slug>[&order=…]` |
| — | Context handed to the chat on the first message |

`/contact` is **not deleted** — it survives for legal, safety, partnership and
fallback, and its route is asserted untouched.

## T-014-042 — guest context survives sign-in

`openSupport` builds `returnTo = /product/<slug>[?order=…]` and passes it as
`search.redirect` to `/login`. That route already validates the value with
`isSafeInternalPath` before use (the open-redirect guard at `login.tsx:325`), so
the return path is same-origin by construction rather than by our own regex.

The `order` value is read from the shopper's own URL and is treated as a **hint
for the thread body, never ownership proof** — the server re-checks any order a
user claims. Asserted as a negative control.

# THE DEFECT I ALMOST SHIPPED — worth recording in full

My first implementation called `open_or_reuse_support_thread` for the user path,
with invented args (`_subject`, `_order_id`). **Both halves were wrong:**

1. **The signature is `(_user_id uuid)`** — no subject, no order. My args did not
   exist.
2. **It is admin/moderator-only.** Migration `20260702212750`:

```sql
IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator')) THEN
  RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
END IF;
```

A normal authenticated customer calling it gets **42501**. Shipping that would
have broken support for **every customer** — the precise opposite of this wave's
purpose, introduced by the change meant to fix it.

## Why the existing tests did not catch it

The support system already had a working user path: a direct RLS-gated
read-or-insert against `support_threads`. My "reuse the RPC" instinct was
architecturally tidy and factually wrong. The task text even said *"reuse the
existing reuse-or-create RPC"* — **and the task text was wrong about which path
serves users.** Reading the migration is what caught it, not the directive.

## The correction

Reverted to the RLS-gated read-or-insert, hardened for the race the UNIQUE
constraint creates: a second concurrent insert loses on `UNIQUE(user_id)`, which
is **re-read as the winner rather than surfaced as an error**. Two tabs opening
support at once now converge on one thread instead of one of them erroring.

# T-014-045 — redaction (unit half)

The preview **never carries body content at all** — allow-list, not deny-list. A
deny-list regex will always miss a format, so the design carries a fixed summary
plus a sensitivity flag:

- `bodyLooksSensitive()` detects OTP-shaped, PAN-shaped, phone-shaped, email, and
  labelled `cvv|cvc|otp|pin|password|passcode`.
- `supportPreview()` returns a fixed string; it never receives the body.

## The negative control that was itself broken

My first attempt to prove the detector had teeth mutated it with
`return true && CREDENTIAL_SHAPED.some(...)`. **That is not a mutation** —
`true && X` evaluates to `X`, so the detector was never disabled and the
"negative control" passed while proving nothing.

The second attempt inserted an unconditional `return true;` and the control
**failed exactly as designed**:

```
× T-014-045: credential-shaped bodies are detected > NEGATIVE CONTROL:
  the detector is not a rubber stamp
Tests  1 failed | 11 passed (12)
```

Then restored and re-verified green (12/12), with `git diff --check` clean.

This is recorded because a negative control that cannot fail is worse than no
negative control: it certifies a property nobody tested.

# Tests

| Suite | Result |
|---|---|
| `support-cta-reversal.test.ts` (new) | **11/11** — RED first at 6F/5P |
| `def04-anonymous-support-surface.test.ts` (rewritten) | **6/6** |
| `support-redaction.test.ts` (new) | **12/12**, negative control fires |
| combined | **29/29** |

## The DEF-04 rewrite, stated plainly

`def04-anonymous-support-surface.test.ts` asserted
`expect(src).toContain('href="/contact"')`. That assertion pinned the superseded
contract **on purpose**. Per the repo rule, it is rewritten in the same commit
with the reversal documented in the file header — not deleted, and not silently
flipped. Its three still-valid protections (public `/contact`, gated chats
surface, single support system) are re-asserted.

# NOT DONE

- **T-014-043** admin fan-out: not started. `notify.server.ts` is the single
  enqueue path (`enqueueNotification` → `enqueue_notification` RPC → full
  pref/quiet-hours/dedupe ladder → FCM). Wiring the six legs is the next packet.
- **T-014-044** reply fan-out: `BLOCKED(OG-208)` for the device leg, per the
  task's own status.
- **T-014-046** quick actions + AI truth boundary: not started.
- All runtime halves above are `BLOCKED(publish)` / `BLOCKED(OG-208)`.
