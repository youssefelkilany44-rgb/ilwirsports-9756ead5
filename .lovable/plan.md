# ILWIR Premium MVP System — Build Plan

This is a large multi-surface system. To ship it without breaking the existing session/XP/chat flows, I'll deliver it in 4 phases. Each phase is independently shippable and visually complete on its own.

---

## Phase 1 — MVP Core (Host selection + DB foundation)

**Backend (Lovable Cloud)**
- New table `session_mvp_awards` — fields: session, awarded_user, category (`mvp` | `leadership` | `workrate` | `respect` | `most_improved` | `brotherhood`), awarded_by, reason, ai_suggested, created_at. Unique per (session, category).
- RPC `award_session_mvp(_session_id, _user_id, _category, _reason)` — host-only, verifies:
  - caller is session host
  - session status = `completed`
  - target has `attended` participant status AND a verified QR scan
  - target ≠ host (anti-self-award)
  - no duplicate category for the session
- RPC `ai_suggest_mvp_candidates(_session_id)` — returns ranked attendees using existing signals (attendance time, reactions, chemistry, prior consistency) with fairness rotation (suppress users awarded in last 3 sessions by same host).
- XP hook: award category-specific XP via existing `award_xp` (mvp=120, leadership=80, workrate=80, respect=60, most_improved=50, brotherhood=40).

**Host UI** — new component `HostMvpPicker` rendered in `sessions_.$sessionId.host.tsx`:
- Appears when session is `completed` and no MVP awarded yet
- Status pill on the session header flips to "Awaiting MVP" (gold pulse)
- Eligible attendees as premium glass cards (avatar, sport icon, attendance ✓, XP earned, workrate glow meter)
- AI suggestion banner at top with rotating reasons
- 6 category tabs (MVP required, others optional)
- Selection → emerald + gold crown reveal animation, haptics, particle burst (respect `useMotionPreference`)

---

## Phase 2 — User Session Detail + Live Status Chips

**`sessions.$sessionId.tsx`**
- New `SessionStatusStrip` component above the hero showing dynamic chips: sport, visibility, skill, gender, format, fee tier, photographer, host-playing, spots-left.
- New `SessionEnergyBlock`: atmosphere meter, chemistry %, top performer (if awarded), host reputation, fair-play rating, sportsmanship level.
- If current user won an MVP category → luxury crown banner + XP burst + "Session MVP" badge unlock toast.
- Live signals: spots left, attendance verified ✓, payment approved ✓.

---

## Phase 3 — Post-Session Recap

**New route `sessions_.$sessionId.recap.tsx`** — cinematic full-screen experience for any participant after session end:
- Slide 1: MVP reveal (gold trophy shimmer, emerald particles)
- Slide 2: Your stats (attendance, XP gained, reactions received)
- Slide 3: Session highlights (photos if any + top moments)
- Slide 4: Player reactions panel — tap to give Respect / Workrate / Leadership / Discipline / Positive Energy to other attendees (1 per attendee, writes to new `session_player_reactions` table)
- Slide 5: Next recommended session CTA
- Auto-opens via toast after session ends; accessible from session detail.

---

## Phase 4 — Profile + Achievements

**`_tabs.profile.tsx` + `PlayerCard.tsx`**
- New prestige row: MVP count, Leadership, Workrate, Respect awards
- Premium badges: Reliable Player, Elite Workrate, Brotherhood Leader, Respect Icon, Session General (derived from award counts + streaks)
- Chemistry rating + attendance consistency meter
- Pillar tags (Iman, Leadership, Workrate, Ikhlas, Respect) with award-mapped XP categories

---

## Technical Section

- Tables: `session_mvp_awards`, `session_player_reactions` — both RLS-locked (host writes awards, attendees write reactions, public read for awards on completed sessions).
- RPCs: `award_session_mvp`, `revoke_session_mvp` (host-only, 24h window), `ai_suggest_mvp_candidates`, `give_session_reaction`.
- New server fns: `src/lib/mvp.functions.ts` (getMvpForSession, awardMvp, getSuggestedCandidates, getRecapData).
- Reuse existing `award_xp` + `xp_reason` enum (add reasons: `mvp_award`, `leadership_award`, `workrate_award`, `respect_award`, `most_improved_award`, `brotherhood_award`).
- All animations gated by `useMotionPreference()` for reduced-motion users.
- Design tokens only (`--emerald-core`, `--emerald-glow`, `--gold`) — no hardcoded colors.

---

## What ships first

I'll start with **Phase 1** (foundation + host picker) since every other phase depends on the awards table existing. Phases 2–4 follow in subsequent turns.

Approve to proceed, or tell me which phase to prioritize / skip.