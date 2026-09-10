---
name: ilwir-smart-attendance
description: "Locked, research-backed design for ILWIR's smart attendance-assurance system (RSVP + escalation + AI call) so hosts never nag — plus notify/email wiring facts (2026-06-28)"
metadata:
  node_type: project
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR smart attendance-assurance (researched + designed 2026-06-28)

## What ALREADY works (notify/email/reminder audit, new dump)
- **AUTO reminders fire via pg_cron** (no host action): T-24h (push+email session-prep), T-3h (push+email session-arrival), T-45m (push), live/T-0 (push). Handler src/routes/api/public/hooks/session-reminders.ts; cron migration 20260617175403 (session-reminders-every-5min). Dedupe reminder:{sessionId}:{window}.
- **In-app bell = instant realtime** (use-realtime-notifications.ts on public.notifications). Push = FCM cron (push-dispatch every 1min). 
- **Email fully tracked in DB**: send.server.ts → pgmq queue transactional_emails → process.ts uses @lovable.dev/email-js (provider = Lovable Emails, mail.ilwirsports.app, NOT Resend). email_send_log (pending→sent/failed) + session_email_dispatches (per-recipient message_id/status/reason). Drain cron every ~5s.
- **Anti-spam caps**: email 2/session/day (CRITICAL_TEMPLATES bypass), push 4/session lifetime + 10min cooldown (host-templates.functions.ts), per-user ladder in enqueue_notification (quiet hours, minimal mode, category caps).

## 3 GAPS (H1 fix)
1. **Notify/Email sheet scroll bug**: src/components/ui/ilwir/PremiumSheet.tsx L82-87 panel (overflow-hidden, NO max-h) + L152 content slot (no overflow-y-auto). Fix: panel max-h-[88dvh] keep overflow-hidden for corners; content slot max-h-[72dvh] overflow-y-auto overscroll-contain + pb safe-area. Fixes BOTH NotifyParticipantsSheet + EmailParticipantsSheet.
2. **Email delivery not surfaced to host**: data exists (session_email_dispatches keyed by session_id/idempotency prefix). Surface "Delivered N · Failed M · Skipped K" + reasons after send (poll/subscribe). Today toast says "Sent to N" = enqueued count only.
3. **Cron URL mismatch**: push-dispatch cron (20260530100754) posts to legacy ilwirsports.lovable.app; session-reminders cron posts to project--...lovable.app preview host. Verify both → live deployment.
- No tier gating on notify/email today (could add Pro = higher caps).
- **NO RSVP pre-confirmation** — only join → attended (QR). This is the big missing layer.

## SMART DESIGN (H2, data-backed — sources: Kaiser n=54k RCT, Nickerson&Rogers n=287k, Cialdini, Playo/Spond/Heja)
- **Cadence: 2 push touches MAX per confirmed player.** 3+ = fatigue. T-24h RSVP ask → T-3h nudge to UNCONFIRMED ONLY → silent T-15m roster. (2 reminders cut no-shows 5.8%→4.4% in Kaiser RCT; SMS/push ~3× email.)
- **One-tap 3-state RSVP: In / Late / Out.** "Late" converts silent no-shows to known arrival. New rsvp_status field (separate from join/attended).
- **Implementation-intention wording** (highest ROI, +4-9pp): "Reply with your arrival time" not "Confirm?".
- **Social proof**: "9 of 12 confirmed" + faces on session detail.
- **Loss aversion**: "Drop now = we play 5-a-side." Reliability score (NOT cash — free community app) for loss-aversion without payment. Ties to profile DIS/no-show stat.
- **Auto-waitlist backfill** the instant someone taps Out.
- **Escalation ladder — CONFIRM = SILENCE, escalate only to unconfirmed, shrinking targets:** T-24h push#1 (all) → T-3h nudge+social-proof (unconfirmed) → T-90m personal "holding your spot" (still-silent) → T-45m loss-framed spot-release → **T-30m AI VOICE CALL (Pro+, opt-in, only chronic non-repliers + at-risk sessions)**.
- **Anti-annoyance rules**: confirm=silence; cap 2 push; never publicly shame; honor quiet hours/channel pref; HOST only pinged if roster drops below playable minimum (one summary, not a stream).
- **AI CALL = Pro+ premium last rung** (the user's long-described feature): opt-in, warm, identified, ONE job ("are you playing futsal at 7? yes/no/late"), one call, never repeat. Cuts no-shows 30-50%, recovers 20-30%. ONE free trial per host then upgrade. Also markets ILWIR (5 pillars) briefly. Reports per-player response back to host.

## SHIPPED
- **H1 ✅ 2026-06-28**: PremiumSheet scroll fix (both sheets), email delivery confirmation (getSessionEmailDelivery reads session_email_dispatches → Delivered/Failed/Skipped + per-recipient resend + CSV), cron URLs all → ilwirsports.app.
- **H-DOMAIN ✅ 2026-06-28**: APP_ORIGIN hard-pinned = https://ilwirsports.app (src/lib/routes.ts:19); brandedUrl() helper; arena QR + /play + verify + share + invite all canonical; auth callbacks left on window.location.origin; all 16 cron jobs on ilwirsports.app.

## H3 — AI calling: COST RESEARCH + DECISION (2026-06-28, read Lovable docs + provider pricing)
- **"Zero cost" verdict (honest):** the AI BRAIN is free via **Lovable AI** (Gemini + 4 free AI credits/mo on Free plan; TTS/STT included) + orchestration/scheduling/secrets fit Lovable Cloud free grant (20 credits/mo). BUT Lovable AI is LLM+image+TTS/STT ONLY — **NO telephony**. A real phone call ALWAYS costs (Twilio/Vapi, billed by them). No free phone call.
- **THE REAL CHEATCODE = WhatsApp.** Malaysia is WhatsApp-first. WhatsApp interactive buttons (Yes/Late/No utility template) ≈ **RM 0.07/player, FREE within 24h service window**. AI brain free. Resolves ~85% near-zero. Provider: **Meta Cloud API direct** ($0 markup, REST+webhook→edge fn) or Twilio WhatsApp (+~RM0.02, faster setup).
- **Voice call (for the ghosts only):** **Vapi** = best (serverless API, voicemail detection, **$10 free credit no card** = host "try once free"); ~**RM 0.60–0.85 per 45s call to MY mobile**. Retell ($10 free) close 2nd. Bland turnkey. Twilio DIY cheaper (~RM0.30) but high effort.
- **RECOMMENDED ARCHITECTURE (tiered):** in-app push (free, =H2) → WhatsApp buttons (near-free, default chase) → AI Vapi call (Pro+, final escalation for chronic ghosts only). Blended ~RM2/session worst case. Edge fn orchestrates + pg_cron retry loop.
- **Feature reqs (user, fold into H3):** multi-retry if no answer (cap ~3, voicemail detection); HOST REPORT = who confirmed-by-tap / who answered + ON WHICH TRY / who never picked up, by channel; call stays SHORT + one brand touch ("come early, no ego just ILWIR") — FULL marketing (7 tabs/5 pillars/golden week/tiers/store) goes in the follow-up WhatsApp/in-app msg + the host REPORT screen (the upsell moment), NOT crammed in the 45s call (hurts confirms). Tier: WhatsApp+push free for all; AI voice = Pro+ with one free trial + locked-card guidance on perks.
- **PROVIDER DECISION (2026-06-29, after user's REAL test):** **BLAND** — user tested it, it dialed a Malaysian (+60) mobile easily, friendly UI. **VAPI free numbers CANNOT do international** (US-only; +60 only via bring-your-own-Twilio = 3 accounts, too much friction). Bland's garbled-Malay in user's test = wrong setting (was "Babel (English)" = English-locked STT). FIX: set Bland `language: "fluent"` (multilingual auto-detect + EN/MS code-switch) or `"ms"` (pure Malay) + prompt "respond in the language you're spoken to". Bland failed-call tax = $0.015/attempt ≈ RM0.07, negligible. Connected MY call ≈ RM0.50–1.30. Free trial 2 credits (enough to re-test). FALLBACK (only if Bland Malay underperforms): Vapi + Twilio-MY number + Deepgram Nova-3 (added Malay Nov-2025) + ElevenLabs/Azure ms-MY voice = higher ceiling, more setup.
- **NUMBER + CHEATCODE RESEARCH DONE (2026-06-29):**
  - **NO truly-free way to ring a phone not in the app.** Lovable = no telephony (re-confirmed). WhatsApp CALLING ≠ cheatcode: needs per-user "allow calls" permission (1-2 requests/user/week) + 2000 convos/day WABA tier to unlock — useless for cold confirms early. WhatsApp stays the cheap TEXT/button channel only. Real PSTN voice = ~$0.08/min (RM0.38) unavoidable. In-app VoIP = free but only if app open.
  - **Local +60 number:** cheap (Twilio $4/mo or Telnyx $1/mo + $0.08/min) BUT gated by MCMC — requires SSM-registered MY business + local MY address + proof. DECISION FORK: if user has/can get SSM business+address → get +60 (best answer rate). If NOT → use a **Singapore +65 number** as caller ID.
  - **KILLER TACTIC (near-free, both paths):** send a branded WhatsApp/SMS RIGHT BEFORE the call ("ILWIR is calling now to confirm your 8pm match") so an unfamiliar caller-ID still gets answered. Recovers most answer-rate loss.
  - **Multi-country:** ONE Singapore +65 number for all non-MY + branded pre-call; don't provision per-country until volume.
  - **Business model:** calls cost real $ → Pro+ should include a monthly call allowance (e.g. ~50 calls/mo); host one-free-trial uses Bland's 2 free credits; beyond allowance = top-up.
  - **USER DECISION (2026-06-29):** LAUNCH with Bland's default/any number now (get it working), DEFER the +60 Malaysian number to a LATER phase (when app has more users). Switch later = trivial (number is one config value; assistant/Malay-fluent/scripts/escalation/host-UI all unchanged — zero rework). Until then, lean HARD on the branded pre-call message ("ILWIR is calling now to confirm your 8pm match") to keep answer rates up despite a foreign caller-ID. Bland set to language:"fluent".
- **CHANNEL:** WhatsApp (Meta direct) for the cheap default text/button chase + Bland(fluent) for the AI voice call (Pro+). H3 build = AFTER H2.5 lands. Needs: Bland API key + WhatsApp/Meta keys in Lovable secrets, opt-in consent flow, per-session call cap, Malay language config.

## THE FLAKE PROBLEM (user's core pain 2026-06-29) — confirm ≠ show up
Players tap/say "yes coming" (even when called at 7:30 for an 8pm game) and STILL no-show. A single early confirm is worthless. FIXES (fold into H2):
1. **RE-CONFIRM ("double confirm") at T-60m** — EVERYONE incl. already-confirmed gets one last "Kickoff in 1h, leaving soon? Tap ✅ I'm on my way." If they don't re-confirm → treated as NOT coming, spot opens to waitlist. This catches plan-changers; confirming early no longer protects a flaker.
2. **Ask ARRIVAL TIME not yes/no** (implementation intention, +4-9pp).
3. **Reliability score with teeth** — confirm-then-noshow LOWERS reliability (profile Discipline), repeat flakers lose auto-spot/priority. Loss aversion, no cash.
4. **Group-cost framing** — "drop now = 11 brothers play short."
5. **DEEN ACCOUNTABILITY (ILWIR's superpower)** — frame punctuality as Ikhlās (keep your word = amanah) + Respect (don't make squad wait). e.g. "Your word is an amanah. Ikhlās means you keep it. Respect means you don't make the squad wait. See you at 8. — ILWIR". Encourage, not nag.

## EXACT TIMING (8pm session example)
T-24h(8pm prev): RSVP ask · 5:00pm(T-3h): nudge unconfirmed + social proof · 6:30pm(T-90m): personal to silent · **7:00pm(T-60m): RE-CONFIRM to ALL (the flake fix)** · 7:15pm(T-45m): loss-framed spot-release to non-re-confirmers · 7:30pm(T-30m): AI call to ghosts (Pro+).

## HOST READINESS WhatsApp (user idea) — at T-60m (7pm) host gets summary: "9 on their way · 2 said yes not re-confirmed · 1 silent · roster solid." Flags host ONCE if confirmed < playable minimum.

## PRAYER-AWARE REMINDERS (user idea — ILWIR-unique, deen)
We ALREADY have real prayer times (G2 Aladhan API per coords/date). If a fard prayer (esp. Maghrib/Isha for evening games) falls in the window before kickoff, remind: "Isha at {venue} is 8:39 tonight — pray before you come, then play. The game waits; the prayer doesn't." Compute for the SESSION VENUE location + that date (one shared time, no per-player confusion). Turns ILWIR into "football never costs you your salah" = Iman pillar lived. Big brand magic. Build into H2 (data exists).

**How to apply:** H2 (NEXT, buildable now, no external deps) = RSVP In/Late/Out + retarget the EXISTING session-reminders engine to unconfirmed-only + social proof + escalation ladder (silent→push→personal→spot-release) + auto-waitlist backfill + host-pinged-only-if-below-minimum + reliability score. **H3 (separate, bigger) = the AI VOICE CALL (Pro+)** — needs a telephony/voice-AI provider (Twilio + voice agent), per-call cost, consent flow; NOT a one-shot Lovable prompt — scope it separately. The reminder ENGINE already exists (session-reminders.ts T-24h/3h/45m/live); H2 adds RSVP/targeting/escalation on top. See [[ilwir-arena-mode-timer]] C4 announcer (separate voice feature) and [[ilwir-master-backlog]].
