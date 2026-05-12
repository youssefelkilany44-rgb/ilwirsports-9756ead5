
# ILWIR Next-Gen Sessions, Attendance, Payments, Rewards & AI Ecosystem

A single coordinated build delivering the full spec. We extend the existing `sessions`, `participant_payments`, `xp_events`, `payment_messages`, `session_chat_messages`, and `reward_unlocks` foundations rather than rebuild — and layer cinematic emerald/gold UI, a real XP rules engine, native chat, AI Coach, and host operations on top.

---

## 1. Cinematic post-join transition + Sessions Hub

**Trigger flow** (after "Ameen, Let's Play")
- New `<JoinTransitionOverlay />` plays a 1.6s sequence: emerald stadium glow burst, floating particles (framer-motion), motion-blur sweep, gold lighting bar, soft haptic-style scale pulse, success chime (Web Audio API, respects prefers-reduced-motion + a muted toggle persisted in localStorage).
- On completion, navigate to `/sessions/mine?tab=active&highlight={sessionId}`. Newly joined card animates in with `layoutId` insertion + emerald aura.

**Sessions Hub** (`/sessions/mine`, replaces current `sessions.mine.tsx`)
- Tabs: **Active · Upcoming · Hosting · Invited · Pending Approval · Completed · Nearby · Archived** (horizontal scrollable segmented control, glassmorphism + gold underline indicator).
- New server fns in `src/lib/sessions-mine.functions.ts`:
  - `listMySessionsByBucket({ bucket })` — single endpoint that returns the right slice based on participant/host/invite/access-request/distance state.
  - Reuses existing nearby logic for the Nearby tab.
- Premium `SessionLifeCard` component:
  - Animated gradient per sport (sport→gradient map in `src/lib/sport-theme.ts`).
  - Live countdown, slot counter (realtime via supabase channel on `session_participants`), host trust % (computed from past attendance), payment chip, attendance chip, AI motivation label (from existing `session-motivation.functions.ts`, expanded prompts).
  - Weather preview (Open-Meteo free API by lat/lng — no key needed), distance via geolocation.
  - Prayer-break indicator if session window crosses prayer time (use existing prayer logic).

---

## 2. Immersive Session Details (`/sessions/$sessionId`)

Redesign `sessions.$sessionId.tsx` into an operational hero + modular sections:

- **Hero**: title, sport icon, venue + mini static map (already have `SessionMapView`), date/time, large countdown ring, host avatar + trust %, participant ring, skill level, visibility, attendance state, payment state, weather, prayer reminder, session-energy bar (computed from join velocity + chat activity).
- Layered emerald/gold cards, glass surfaces, ambient particle layer, gold lighting sweep on scroll.
- **QR Attendance Pass section** (free sessions OR paid+approved):
  - New `<LuxuryQrPass />` component upgrades existing `QrAttendancePass`.
  - Animated emerald glow border (CSS conic-gradient + framer rotate), moving reflections, subtle scan lines, expiry countdown, screenshot-deterrent overlay diagonal pattern, "live" pulsing dot.
  - QR payload signed with HMAC (existing scan flow already validates).
- **Paid sessions w/o approval**: "Awaiting Venue Payment Confirmation" card with educational copy; QR section locked with shimmering outline.

---

## 3. Cinematic Payment Flow

Replace `PaymentSelector` modal with `<PaymentChoiceStage />` full-screen stage:
- Two large premium cards: **Upload Receipt** / **Pay at Venue**, with magnetic hover (motion `useMotionValue`), gold underglow, animated icons.
- **Upload Receipt** path → `<DuitNowPayStage />`:
  - DuitNow QR (host's preconfigured payload, fall back to existing).
  - Drag-and-drop + tap upload, client-side compression (browser-image-compression, already common, will install if missing), realtime progress, retry, duplicate-hash detection (sha256 of file → checked against `participant_payments.metadata->>'sha256'`), basic AI receipt validation via Lovable AI Gateway (`google/gemini-2.5-flash` parsing amount + reference; flag mismatches).
  - Status card "Awaiting Host Approval" with animated steps + ETA.
- **Pay at Venue** path → marks `participant_payments` row with `method='cash'`, status `pending`, and unlocks: details, participant list, reminders, chat. QR remains locked until host confirms.

---

## 4. Native ILWIR chat (replaces WhatsApp host link)

- **Per-payment thread**: extend existing `payment_messages` table — add `kind` enum (text/image/system/quick_action), `media_url`, `reply_to`. Realtime via supabase channel.
- **Session room chat**: leverage existing `session_chat_messages` + `session_chat_reactions`. Add typing indicators via supabase Presence channel `session-chat-{id}`. Add pinned announcement (new column `pinned_message_id` on `sessions`), tactical poll (new `session_polls` + `session_poll_votes` tables), voice notes (record via MediaRecorder, store in `chat-media` bucket).
- AI quick replies: edge function `chat-ai-reply` calls Lovable AI to suggest 3 short replies based on last 6 messages.
- Unified `<ChatRoom />` component used in both contexts.

---

## 5. Host operations dashboard

New route `/sessions/$sessionId/host` with tabs (segmented, sticky):
**Overview · Participants · Scanner · Payments · Chat · Analytics · Export · AI Insights**

- **Participants**: grouped collapsible sections (Confirmed, Pending Receipt, Pay-at-Venue, Waitlist, Checked In, No-Show). Glass cards w/ trust badges, AI reliability score (from `xp_events` + past attendance ratio).
- **Scanner**: cinematic camera UI (already have `sessions.$sessionId.scan.tsx`) — upgrade with dark emerald frame, animated targeting reticle, scan-success burst, error states for: expired QR, duplicate, screenshot (detect by signature ts skew), wrong session, already scanned.
- **Payments**: list of `participant_payments` with image preview, approve/reject, AI parse summary, message thread inline.
- **Analytics**: join velocity, fill %, attendance %, no-show %, avg trust score, chat heat, payment method split (Recharts).
- **AI Insights**: edge function `host-ai-insights` summarizes session health and recommends actions.
- **Export**: WhatsApp-ready text, CSV, PDF (jsPDF + autotable), share-card PNG (html-to-image). All branded with ILWIR emerald/gold header.

---

## 6. Attendance celebration on user device

When scanner posts attendance success, `session_participants.status` flips to `attended`. User device subscribes to its own row:
- Triggers `<AttendanceCelebration />`: emerald burst, floating XP particles, sporty confetti (canvas-confetti), glowing XP counter tick, streak flame animation, reward card. Texts: "Attendance Confirmed", "+120 XP Earned", "Brotherhood Strengthened", "Barakah Maintained".

---

## 7. XP & Rewards engine (real, end-to-end)

Schema additions (migration):
- Extend `xp_reason` enum: add `attendance_scan`, `prayer_streak_milestone`, `dhikr_session`, `barakah_daily`, `no_show_avoided`, `positive_rating`, `club_join`, `friend_invite`, `punctuality`, `club_activity`, `goal_logged`.
- Add `xp_category` enum: `barakah | brotherhood | activity | leadership | consistency`. Add `category` column on `xp_events` (default mapped via trigger from `reason`).
- View `xp_user_totals` (per category + overall + level computed via `floor(sqrt(total_xp/50))`).
- Table `reward_points_ledger` (user_id, delta, source, created_at) and view `reward_points_balance`.
- Trigger: every `xp_events` insert posts 10% as reward points.
- Table `xp_leagues_seasons` (id, name, starts_at, ends_at) and view `xp_league_standings`.
- Table `achievements` (code, title, description, category, threshold) seeded with starter set; `user_achievements` (user_id, code, unlocked_at) populated by trigger.
- Tie store discounts to `reward_points_balance`: extend existing `products`/`orders` flow to allow point redemption at checkout (new `points_redeemed` column on orders + server-fn `redeemPoints`).

Rules engine: implemented as Postgres triggers on `session_participants`, `participant_payments` (approval), `prayer_logs`, `clubs`, `session_invites`, `session_chat_messages` (rate-limited), and a daily edge cron `reward-rollups` for streak milestones.

---

## 8. Profile system upgrade

`/profile` becomes a living identity hub:
- Player Card hero (animated gradient, ambient particles, level ring).
- Attendance heatmap (52-week, derived from `session_participants` where `status='attended'`).
- Skill evolution radar (sport-by-sport from session count + ratings).
- Consistency rating, preferred play windows, prayer consistency %, teammate chemistry (Jaccard on co-attended sessions), club loyalty, sport archetype label (AI-generated, cached weekly).
- Brotherhood Level + hosting reputation, XP per category bars.
- New `<PlayerCard />`, `<AttendanceHeatmap />`, `<SkillRadar />`, `<ArchetypeBadge />` components.

---

## 9. AI Coach

Edge function `ai-coach-personalize` (Lovable AI, `google/gemini-2.5-flash`):
- Inputs: onboarding selections, sport preferences, recent attendance, prayer streaks, hosting activity, active hours, club memberships.
- Output: structured JSON `{ recommendedSessions[], teammates[], clubs[], trainingTimes[], hydrationTips[], prayerNudges[], injuryTips[], motivationalLine }`.
- Cached daily per user in new `ai_coach_snapshots` table.
- Surfaced on Home, Sessions feed, Deen tab, Profile, Notifications, Achievements.
- New `<AiCoachCard />` and `<AiRecommendationStrip />` reused across tabs.

---

## 10. Messaging & post-session archive

- After session `end_at`, scheduled job (pg_cron daily) flips `session_chat_messages.archived=true` and snapshots: photos uploaded, MVP votes, XP gained per user → new `session_memories` table. Archived rooms render in beautiful read-only "Memory" mode.

---

## 11. Design system additions

`src/styles.css` additions:
- New tokens: `--emerald-glow`, `--gold-shimmer`, `--gradient-stadium`, `--gradient-night-pitch`, sport-specific gradients, `--shadow-luxury`, `--shadow-card-float`.
- Keyframes: `glow-pulse`, `shimmer-sweep`, `particle-drift`, `qr-scan-line`, `stadium-burst`, `confetti-rise`, `magnetic-hover`.
- Utility classes: `.glass-luxury`, `.aura-emerald`, `.aura-gold`, `.shimmer`, `.pulse-live`.

All new components consume tokens — no raw colors. SF Pro–like display headers via existing font stack, body unchanged.

---

## 12. Technical details

**New / extended server functions** (`src/lib/`):
- `sessions-hub.functions.ts` — bucketed lists, motivation labels, weather, distance.
- `xp-rewards.functions.ts` — totals, ledger, redeem, league standings.
- `host-ops.functions.ts` — participant grouping, approve/reject payments, scanner event log, exports.
- `chat.functions.ts` — list/send/react/typing/poll/quick-replies.
- `ai-coach.functions.ts` — read snapshot, trigger refresh.
- `profile-stats.functions.ts` — heatmap, radar, archetype, chemistry.

**New edge functions** (`supabase/functions/`):
- `chat-ai-reply` (calls Lovable AI Gateway).
- `host-ai-insights`.
- `ai-coach-personalize` (cron-triggerable).
- `reward-rollups` (daily streak milestones, season scoring).
- `receipt-validate` (vision parse of uploaded receipt).

**Migrations** (single combined migration):
- xp_reason + category enum extension, ledger, leagues, achievements, polls, session_memories, ai_coach_snapshots, payment_messages columns, sessions.pinned_message_id, ratings table for teammate chemistry. Full RLS policies with `has_role`, `is_session_host`, `is_session_participant`, `is_club_member`.

**Realtime**: enable supabase_realtime publication on `session_participants`, `participant_payments`, `payment_messages`, `session_chat_messages`, `session_polls`, `xp_events`.

**Packages to add**: `framer-motion` (likely present), `canvas-confetti`, `browser-image-compression`, `html-to-image`, `jspdf`, `jspdf-autotable`, `qrcode.react` (if not already), `recharts` (likely present).

**Routes added/changed**:
- `_tabs.sessions.tsx` redesign (hub).
- `sessions.$sessionId.tsx` immersive hero.
- `sessions.$sessionId.host.tsx` (new dashboard).
- `sessions.$sessionId.payments.tsx` upgraded.
- `sessions.$sessionId.qr.tsx` luxury pass.
- `sessions.$sessionId.scan.tsx` cinematic scanner.
- `sessions.$sessionId.chat.tsx` upgraded.
- `_tabs.profile.tsx` identity hub.
- `_tabs.index.tsx` AI Coach surfaces.
- `rewards.tsx` upgraded with categories, leagues, achievements.

**Hardening included**: typed JSON errors from all server fns, anonymous-safe access widgets, hydration-safe countdown components (`useEffect`-mounted timers).

---

## 13. Sequence of execution

1. Database migration (schema + RLS + triggers + realtime publication).
2. Design tokens + animation utilities.
3. Cinematic transition + Sessions Hub.
4. Session Details hero + Luxury QR pass.
5. Payment cinematic flow + native chat threads.
6. Host dashboard + scanner + exports.
7. XP rules engine wiring + Rewards UI + Achievements.
8. Profile identity hub + Heatmap/Radar/Archetype.
9. AI Coach (edge fn + cards).
10. Post-session archive cron + Memories view.
11. Pass to QA: hydration, RLS linter, smoke test major flows.

This delivers the entire spec end-to-end while reusing every existing table where possible.
