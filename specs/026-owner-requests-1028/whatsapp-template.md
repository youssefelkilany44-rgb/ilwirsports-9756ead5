# WhatsApp template — `session_review_request`

Owner task: 026 T056. Status: **specification only**. Nothing here has been
submitted to Meta, and no message has been sent.

## What it is for

One message, sent once, to a player who attended a session, asking them to leave
a review. It is transactional (a follow-up on a session they attended), not
marketing. It is sent only when the player opted in, the feature flag is on, the
connector is configured, and the monthly cap has not been reached.

## Template definition

| Field | Value |
|---|---|
| Name | `session_review_request` |
| Category | **Utility** |
| Languages | `en`, `ms` |
| Header | none |
| Footer | `ILWIR SPORTS` |
| Buttons | 1 quick-reply? **No.** One URL button: `Leave a review` → `{link}` |

Meta requires the URL button's base to be a fixed prefix with the variable as a
suffix. The button is `https://ilwirsports.app/sessions/{{1}}/review`, and
`{{1}}` is the session id. That is the real route
(`src/routes/sessions_.$sessionId.review.tsx`), so the button opens the review
sheet directly. A `?review=1` query was considered and rejected: no route reads
it, so the player would land on the session page with no review form.

### Body — English (`en`)

```
Assalamualaikum {name}, thank you for joining {session}. Your review helps the host and the next player. Leave one here: {link}
```

### Body — Malay (`ms`)

```
Assalamualaikum {name}, terima kasih kerana menyertai {session}. Ulasan anda membantu penganjur dan pemain seterusnya. Tinggalkan ulasan di sini: {link}
```

## Variables

| Variable | Source | Rules |
|---|---|---|
| `{name}` | `profiles.display_name` | First name or the whole display name; never an email, phone number or user id. Fall back to `kawan` / `there` when empty — never to a raw identifier. |
| `{session}` | `sessions.title` | The session title as the host wrote it. Truncate at 60 characters on a word boundary. |
| `{link}` | review link | `https://ilwirsports.app/sessions/<id>/review`, the same URL the push and email use (`reviewPagePath`). No phone number, no user id, no payment reference. |

Sample values for submission:

```
{name} = Aiman
{session} = Saturday Night Futsal
{link} = https://ilwirsports.app/sessions/6f1c2a3e-.../review
```

## Rules the sender must enforce

1. **Opt-in only.** `whatsapp_preferences.opted_in = true` for that user. A
   missing row means no message. Opt-out is immediate and permanent until the
   player turns it back on.
2. **Verified phone only.** `profiles.phone_verified_at` must be set. An
   unverified number is never messaged, even if the preference row says opted
   in.
3. **One per session.** `whatsapp_message_log` has
   `UNIQUE (user_id, session_id, template)`. A retry is a no-op, not a second
   message.
4. **Cap.** `WHATSAPP_MONTHLY_CAP` (default 950) counts sent rows in the current
   calendar month. At the cap the sender falls back to push/email and records
   `cap_reached`.
5. **Flag off by default.** `whatsapp_review_links` is OFF until the owner links
   the connector and approves the template. With the flag off the sender
   returns `flag_off` before reading any phone data.
6. **Quiet hours.** Respect the same quiet-hours window as push and email.
7. **No PII in logs.** Log `kind`, `status`, `provider_message_id` and the
   session id only. Never the phone number, the rendered body, or the raw
   webhook payload.

## What the message must never contain

- A phone number, email address, booking reference or payment id.
- A price, discount or promotion (that would make it Marketing, not Utility).
- A claim about attendance that the database cannot prove.
- Worship content of any kind. Review requests are never sent from, or about,
  a prayer-space session.

## Submission checklist (owner)

1. Link the WhatsApp Business connector to the project in Lovable (026 T057).
2. Submit `session_review_request` as **Utility**, `en` + `ms`, with the samples
   above.
3. Wait for approval. Do not send a test before approval — an unapproved
   template fails at the provider and burns the number's quality rating.
4. After approval, the coordinator flips `whatsapp_review_links` in sandbox and
   sends exactly one test message to the owner's own number.
5. Record the provider's template id in the connector settings, not in code.
