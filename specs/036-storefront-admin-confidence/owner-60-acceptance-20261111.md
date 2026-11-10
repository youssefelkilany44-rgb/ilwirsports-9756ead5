# Spec 036 — owner acceptance registry now 60 screenshot annotations (11 Nov 2026)

Append-only continuation of `owner-59-acceptance-20261111.md`. This new browser comment is **A60**; it is not a replacement or renumbering of any of the 59 previous entries. The owner's existing screenshot selections A49–A59 and the original 48 remain preserved as-is.

| ID | Page / selected screenshot element | Owner acceptance requirements | Source / QA evidence | Status |
| --- | --- | --- | --- | --- |
| A60 | `/arena`, main scoreboard clock “7:00” | During an active match announce **one minute left** when crossing 60 seconds, adding one *brief*, rotating five-pillar encouragement (Iman, Leadership, Workrate, Ikhlas, Respect) to motivate both teams without intrusive repetition. At **30 seconds**, say only a short “Thirty seconds left.” Keep the already requested separate final 10→1 and 0 buzzer/winner sequence. Offline local on-device speech, explicit mute and volume controls, visible/no-voice fallback, no duplicate cue on pause/resume, stale background-tab milestones skipped, no fabricated team/player identities. | Pure `arena-milestone.ts` helper plus hook integration in isolated worktree `fix/036-arena-59-20261111`; crossing, jump, short game, unique five-game phrases and mute/offline test scenarios. Full browser/audio validation and exact-SHA deployment still pending. | PARTIAL |

## Product and operational constraints
- One-minute rotation across games: “Play with iman and integrity”; “Lead with calm and courage”; “Workrate until the whistle”; “Play with ikhlas, not ego”; “Respect the game and each other.” Thirty-second cue is only “Thirty seconds left.”
- Announcer starts **only after explicit tap on Start**, never on page mount. It prefers an operating-system local voice by `SpeechSynthesisVoice.localService`; remote voices are excluded. If local speech is missing, the clock and synthesized buzzer still function offline; UI states local voice unavailable.
- The five pillars must feel sincere rather than a marketing advertisement played over the match. Suppress the prior midpoint line for short matches to avoid competing with 60s/30s cues.
- Dev/test status can be SOURCE_VERIFIED after tests and full TypeScript, but **PASS requires deployment source SHA match, audible device checks, offline revisit, mobile/desktop and production timing**. Current GitHub main `ee0cd8ab0` ≠ Lovable `cf4f48e`; do not deploy stale Lovable source.
