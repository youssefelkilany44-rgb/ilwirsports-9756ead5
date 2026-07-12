#!/usr/bin/env node
/**
 * Verify the PlayerChip Storybook story matrix is fully covered.
 *
 * Fails (exit 1) if any required story export is missing from
 * `src/components/identity/PlayerChip.stories.tsx`. This guards against
 * accidental story deletions that would silently shrink Chromatic /
 * Playwright visual coverage.
 *
 * Run locally:   node scripts/check-playerchip-story-matrix.mjs
 * Run in CI:     wired into `.github/workflows/storybook.yml`.
 *
 * When you intentionally add or rename a story, update REQUIRED below
 * AND `docs/identity-story-matrix.md`.
 */
import { readFileSync, existsSync } from "node:fs";

const FILE = "src/components/identity/PlayerChip.stories.tsx";

const REQUIRED = [
  // Slot axis
  "SlotFull",
  "SlotAvatarOnly",
  "SlotNameOnly",
  // Layout × size
  "RowSm",
  "RowMd",
  "RowLg",
  "Stacked",
  // Special
  "TruncatesLongName",
  "WithMeta",
  // Tier axis
  "TierFree",
  "TierPlus",
  "TierPro",
  "TierElite",
  // Viewport spotlights
  "StackedMobile",
  "RowDesktop",
  // 10 documented exceptions
  "ExceptionChatBubble",
  "ExceptionMoverCard",
  "ExceptionPeopleYouMightKnow",
  "ExceptionSessionInviteSquare",
  "ExceptionMembershipTierPreview",
  "ExceptionChatsThreadRow",
  "ExceptionDmHeaderPresence",
  "ExceptionDmHeaderInlineChip",
  "ExceptionRosterHostRing",
  "ExceptionLeagueStandingsCell",
];

if (!existsSync(FILE)) {
  console.error(`[story-matrix] FATAL: ${FILE} not found.`);
  process.exit(1);
}

const src = readFileSync(FILE, "utf8");
const missing = REQUIRED.filter((name) => !new RegExp(`export\\s+const\\s+${name}\\b`).test(src));

if (missing.length) {
  console.error(
    `[story-matrix] FAIL: ${missing.length} required PlayerChip story export(s) missing:`,
  );
  for (const n of missing) console.error(`  - ${n}`);
  console.error(
    `\nFix: re-add the missing stories in ${FILE} or update REQUIRED in this script ` +
      `AND docs/identity-story-matrix.md to match the new matrix.`,
  );
  process.exit(1);
}

console.log(`[story-matrix] OK — all ${REQUIRED.length} required PlayerChip stories present.`);
