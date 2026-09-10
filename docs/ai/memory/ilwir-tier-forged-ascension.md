---
name: ilwir-tier-forged-ascension
description: "Locked ILWIR tier visual identity \"Forged Ascension\" — palette per tier, animations, rules, rationale"
metadata: 
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR Tier Identity — "Forged Ascension" (LOCKED)

The official, user-approved per-tier visual identity. Centralized in `TIER_THEME` (one source of truth) and applied to every avatar+name across the app via the global `AvatarTier` component.

## The four tiers — escalating energy

- **Free = Graphite** (matte, lowest energy): ring `#6B6F71`, accent `#B9BEBE`, no animation. The contrast that makes the paid tiers feel earned.
- **ILWIR+ = Emerald** (brand soul / Iman / belonging): ring `linear-gradient(135deg,#34E0A0,#138A5D)`, accent `#34E0A0`, emerald sheen sweep (2.6s). Tagline: "I belong."
- **Pro = Neon Performance — EXACTLY 3 STOPS** (eye-catching sales-driver, no rainbow): ring `conic-gradient(from 0deg, #FFD23F neon-gold, #2A45F0 strong pen-blue, #2BE88B neon-green, #FFD23F)`, accent `#5FE9C8`, metallic sheen + slow spin (5s). Tagline: "I compete."
- **Elite = Royal Gold + 👑** (peak prestige): ring `conic-gradient(from 0deg,#FFE9A8,#EFB23E,#C8841F,#FFE9A8)`, accent `#FFD96B`, shimmer spin (5s) + gold aura + crown. Tagline: "I lead & give."

## Hard rules (do not relax — these are how we got here)

- **Pro ring uses EXACTLY 3 color stops, never more.** Rainbow = many stops; we burned multiple turns learning this. No hue between 280°–340° (magenta/pink). No red, no orange. Cool/neon spectrum + gold only.
- **No equal-width bands** (would read as a flag — pride-flag risk was an explicit user concern as a Malaysia-based Muslim community brand).
- **Animations are owner-approved exception to Lovable's "no-looping-motion" policy** — but only the tier rings + tier name shine, only CSS transform/opacity (compositor-friendly), and `prefers-reduced-motion` → fully static. State "owner-approved" in any Lovable prompt overriding the policy.
- **ILWIR+ must NOT look like Elite gold.** Earlier `#FFD27A` (Plus) ≈ `#FFE08A` (Elite) cannibalised the apex feeling. Emerald is the locked answer.
- **Crown is centered on the top edge of the avatar** (`left:50%; transform:translateX(-50%)`), absolute-positioned above the ring.
- **`TIER_THEME` is the SINGLE source of truth.** Tier colors must live in one file — copy-pasting into ~22 surfaces was the original drift.

## Where it applies — everywhere a user shows as avatar+name

Membership cards (incl. the "you as this tier" preview top-right of each paid card), home crew feed, session players list, session "Hosted by", sessions list cards, profile header, Player Card + 9:16 export, leaderboards (all ranks), club/tournament rosters, DM inbox, chat bubbles, and any future surface. The `AvatarTier` component is the global avatar — don't render raw avatars.

## display_tier wiring

Every query feeding a user's avatar+name must SELECT `profiles.display_tier`. Default `'free'` if null. Other users' tiers must render too (not just self). The `display_tier` column is display-only — NEVER referenced by RLS or feature gating (those use `get_active_membership_tier`).

## Rationale (so future-Claude can judge edge cases)

- **Hormozi:** "cheap signals cheap; if it costs more we think it's worth more." Each tier must look like a real material jump.
- **Tier psychology (Yu-kai Chou / loyalty research):** "the artwork quality difference between tiers creates pull toward the higher tiers — the badge has to look worth earning."
- **2026 trend:** full-rainbow holo is OUT; refined iridescent/metallic ON dark base + ONE luxe spark color IS premium.
- **Hard limit on color stops + cool spectrum:** kills the pride-flag misread risk entirely.

## See also

- [[ilwir-branded-ids]] — the ILW-XXXXX code rules (separate identity surface).
- [[feedback-ilwir-workflow]] — Lovable-prompt style + reference-image rule.
