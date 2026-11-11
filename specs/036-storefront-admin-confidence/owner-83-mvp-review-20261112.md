# Spec 036 — A83 Session MVP on the Review Page (12 November 2026 MYT)

This is the **only genuinely new** ID in the latest 14 screenshot annotations. XP copy belongs to A75/A79, and Arena sound to A82. Do not recreate A70–A82.

## Phase A — verified existing architecture
- Completed-session MVP already exists: `src/components/sessions/SessionWrapupCard.tsx`, `src/lib/session-wrapup.functions.ts`.
- The existing MVP window is **48 hours**, not an independently implemented 24-hour timer. It already has tally/reveal, public-host or attendee eligibility, `session_mvp_votes` and `session_mvp_awards`, and `refresh_leaderboards`.
- The current XP constants are **5 XP for voting** and **25 XP for winner**; the owner mentioned 100 XP but source authority does not support that figure. Do not issue retroactive or duplicate XP.
- `notifyUsers` already creates achievement/session notifications on resolution; separate FCM push/email transport and scheduling must be verified before stating they are live. Firebase requires actual service worker, VAPID project keys and permission. Never put Firebase private keys in client code.
- Attendance is proof-gated. A review or a joined RSVP does not automatically prove attendance. Review +10 XP and accepted attendance +40 XP stay separate.
- Session recap public payload has intentionally excluded nominee identities and MVP awards. Public winner appearance in an article requires resolved MVP, session-public visibility, and explicit profile publication/privacy rules.

## Phase B — current source changes (pending release)
- A83: add existing MVP vote/host reveal card **above the review form** on the post-session page; guests see sign-in explanation but no private lineup.
- A79: clarify the member's post-submit 10 XP versus verified +40, when host can scan the player's QR (-30 minutes through session end), and the host-attendance evidence path. Preserve all current translations; English copy updated, rest pending localization QA.
- A77: hide duplicate review encouragement card only on embedded dedicated review route, not the normal session UI.
- A82: shared on-device Web Audio midrange presence EQ + compressor for buzzer and final 10-second beep; conservative settings, no OS volume bypass or clipping amplifier. Prefer known locally installed masculine-named voices; Web Speech does not expose reliable gender metadata. Speech stays muted on user opt-out and never fetches external TTS.
- Server MVP protection: enforce completed session and host/confirmed attendee before opening; reject casting before vote opens or without attendance for voter AND nominee; never allow an authenticated caller to spoof auto_close; allow only the actual host to directly resolve; redact private candidate list/tally/winner identity from unrelated signed-in users.
- Do not modify private/paid sessions, payment proof, review moderation, leaderboard XP amounts, or migrations in this batch.

## Phase C — release gates
- New test `src/test/036-review-mvp-arena-audio-hardening.test.ts` includes pure mocked local Web Audio EQ/compressor tests, local/remote TTS voice selection, MVP page order, copy and server guard invariants.
- Existing review-kind, Arena control, attendance-hotfix and preview-auth race tests must pass, followed by TypeScript, pre-push main guard and production build.
- GitHub fast-forward main only; never override Lovable bot commits. Check `previewAuthStorage.ts` revision guard is still present.
- Update this ledger after exact SHA is accepted.

## Phase D — production acceptance (OPEN)
- Lovable source SHA matches GitHub AND deployment actually serves the new markup, not just a pending deploy ID.
- Mobile signed-in joined and host cases, guest privacy, one vote, duplicate vote, no self-vote, wrong-session denial, host tiebreak, and no XP duplication. Browser refresh and offline Arena reload with network disabled.
- MVP close automation's secret/cron schedule, winner email, FCM push, in-app award celebration, public article winner after resolution/consent, and sound on real Android/iOS devices must be verified separately. No claim of completion without evidence.
- Existing known issues: #38 preview-auth regeneration, #39 Arena offline release, #40 review-owner annotated release.
