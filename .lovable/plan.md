## What I found

- The hosted backend is healthy.
- The sender domain `mail.ilwirsports.app` is verified and ready.
- Password reset emails are being accepted by the auth system, but the custom email hook is failing at the queue step: recent rows show `pending` followed by `failed` with `Failed to enqueue email`.
- Signup currently tells users to enter a 6-digit OTP, but the signup email template is written like a link-only confirmation email. Even after delivery is fixed, the OTP experience can still feel broken.
- The last captured login failure is `Invalid login credentials` from the preview domain. Preview auth can be unreliable for real auth POSTs, so final verification should be done on the published/custom domain.

## Plan

1. **Repair email queue infrastructure**
   - Re-run the managed email infrastructure setup so the auth email queue, cron dispatcher, queue permissions, and service key used by the dispatcher are refreshed.
   - Verify that the queue job exists and that auth email messages can be enqueued instead of immediately failing.

2. **Fix auth email templates for the actual UX**
   - Update the signup/OTP email template so it clearly includes the 6-digit verification code when available, while keeping the verification link as a fallback.
   - Keep the ILWIR email branding consistent and keep email body background white for inbox compatibility.

3. **Make the login/signup screen match the email flow**
   - Keep the existing ILWIR visual design.
   - Improve the signup verification copy so users know they can either enter the code or open the verification link.
   - Ensure resend verification still routes users through `/auth/callback` on the production domain.

4. **Check reset-password callback behavior**
   - Confirm `/forgot-password` sends reset links to `/reset-password` on `ilwirsports.app`.
   - Confirm `/reset-password` correctly exchanges the recovery code and allows password update.

5. **Verify with real signals**
   - Check auth logs and `email_send_log` after a test request.
   - Confirm queue rows become `sent` instead of `failed`.
   - For actual login/signup testing, use the published/custom URL instead of the preview URL to avoid preview auth proxy interference.

## Technical details

- Likely backend-side fix: refresh managed email queue setup rather than hand-building queue tables.
- Likely frontend/template fix: edit `src/lib/email-templates/signup.tsx` and the verification text in `src/routes/login.tsx`.
- No redesign will be made; only auth/email functionality and matching copy will be repaired.