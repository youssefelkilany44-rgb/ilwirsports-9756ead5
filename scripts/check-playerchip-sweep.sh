#!/usr/bin/env bash
# One-command regression check for the PlayerChip identity sweep.
#
#   bash scripts/check-playerchip-sweep.sh
#
# Runs:
#   1. tsgo --noEmit (full project typecheck)
#   2. PlayerChip + social-rail vitest suites (structural exceptions + slot contract)
#   3. Sweep grep — fails if a NEW file outside the documented allowlist
#      imports AvatarTier / PlayerAvatar / TierName directly.
set -euo pipefail

cd "$(dirname "$0")/.."

echo "▶ typecheck (tsgo --noEmit)"
bunx tsgo --noEmit

echo "▶ playerchip + social-rail tests"
bunx vitest run \
  src/test/playerchip-slots.test.ts \
  src/test/chatbubble-playerchip-exception.test.ts \
  src/test/home-top-movers-playerchip-exception.test.ts \
  src/test/social-rails-null-contract.test.ts

# Files allowed to import AvatarTier/PlayerAvatar/TierName directly.
# Keep in sync with the numbered exceptions in PlayerChip.tsx.
ALLOWLIST='src/components/identity/(PlayerChip|AvatarTier|PlayerAvatar|TierName|VerifiedTick|EliteIdentityCard)\.tsx
src/components/chat/ChatBubble\.tsx
src/components/home/HomeTopMoversRail\.tsx
src/components/social/PeopleYouMightKnowRail\.tsx
src/components/sessions/SessionInvitesSection\.tsx
src/routes/membership\.tsx
src/routes/_tabs\.chats\.tsx
src/routes/dm\.\$userId\.tsx
src/routes/sessions_\.\$sessionId\.dm\.\$participantUserId\.tsx
src/routes/sessions_\.\$sessionId\.chat\.tsx
src/routes/flexmatch\.\$leagueId\.\$matchId\.tsx
src/routes/leagues\.\$leagueId\.tsx
src/components/leagues/(flex/.*|StandingsRankUp|LeagueSeasonCelebrationsHost)\.tsx
src/test/.*\.test\.tsx?'

# asDisplayTier + type-only DisplayTier imports are presentation-policy
# helpers, not avatar/name primitives — exclude from the sweep.
PATTERN='from "@/components/identity/(AvatarTier|PlayerAvatar|TierName)"'

echo "▶ sweep grep — non-allowlisted direct imports"
OFFENDERS=$(rg -l "$PATTERN" src/ \
  | rg -v "^($(echo "$ALLOWLIST" | tr '\n' '|' | sed 's/|$//'))$" \
  | { grep -v -f <(rg -l 'asDisplayTier|type DisplayTier' src/ 2>/dev/null \
      | xargs -I{} sh -c 'rg -L "AvatarTier|PlayerAvatar|TierName" {} >/dev/null 2>&1 && echo {}') || true; })

if [ -n "${OFFENDERS}" ]; then
  echo "✖ Non-allowlisted PlayerChip-bypass imports found:"
  echo "${OFFENDERS}"
  echo
  echo "Either migrate to <PlayerChip /> or add the file to PlayerChip.tsx exception list"
  echo "AND scripts/check-playerchip-sweep.sh ALLOWLIST."
  exit 1
fi

echo "✓ PlayerChip sweep clean"
