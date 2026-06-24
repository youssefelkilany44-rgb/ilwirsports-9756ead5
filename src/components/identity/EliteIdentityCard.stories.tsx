/**
 * EliteIdentityCard stories — sheet vs full variants across every
 * membership tier (free / plus / pro / elite), plus the documented
 * exception layouts (radar locked, no top sport, on-streak badge).
 *
 * The stories are mounted as render smoke tests by @storybook/addon-vitest
 * and can be inspected at mobile / tablet / desktop viewports via
 * `.storybook/preview.tsx` globals.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  EliteIdentityCard,
  type EliteCardStats,
  type EliteCardSport,
  type EliteCardRadar,
} from "./EliteIdentityCard";
import type { MembershipTier } from "@/lib/membership-perks";

const STATS: EliteCardStats = {
  sessions_joined: 215,
  sessions_hosted: 42,
  attendance_rate: 94,
  streak: 6,
};

const SPORT: EliteCardSport = {
  name: "Football",
  skill_level: "advanced",
  positions: ["ST", "CAM"],
};

const RADAR: EliteCardRadar = {
  public: true,
  stats: [
    { key: "ATT", value: 82 },
    { key: "PAC", value: 76 },
    { key: "STA", value: 88 },
    { key: "ENG", value: 91 },
    { key: "DIS", value: 84 },
    { key: "IMM", value: 70 },
  ],
};

const BASE = {
  name: "Yusuf Ibrahim",
  handle: "yusuf",
  avatarUrl: null,
  city: "Dubai",
  memberYear: 2024,
  lastSeenAt: new Date().toISOString(),
  topSport: SPORT,
  stats: STATS,
  reputation: RADAR,
};

const meta: Meta<typeof EliteIdentityCard> = {
  title: "Identity/EliteIdentityCard",
  component: EliteIdentityCard,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <div className="mx-auto w-full max-w-md">
        <Story />
      </div>
    ),
  ],
  args: BASE,
};
export default meta;

type Story = StoryObj<typeof EliteIdentityCard>;

/* ---------------- Variants ---------------- */

export const SheetFree: Story = { args: { variant: "sheet", tier: "free" } };
export const SheetPlus: Story = { args: { variant: "sheet", tier: "plus" } };
export const SheetPro: Story = { args: { variant: "sheet", tier: "pro" } };
export const SheetElite: Story = { args: { variant: "sheet", tier: "elite" } };

export const FullFree: Story = { args: { variant: "full", tier: "free" } };
export const FullPlus: Story = { args: { variant: "full", tier: "plus" } };
export const FullPro: Story = { args: { variant: "full", tier: "pro" } };
export const FullElite: Story = { args: { variant: "full", tier: "elite" } };

/* ---------------- Tier matrix at-a-glance ---------------- */

const TIERS: MembershipTier[] = ["free", "plus", "pro", "elite"];

export const TierMatrix: Story = {
  render: (args) => (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {TIERS.map((t) => (
        <EliteIdentityCard key={t} {...args} tier={t} />
      ))}
    </div>
  ),
};

/* ---------------- Exception layouts ---------------- */

export const RadarLocked: Story = {
  args: { reputation: { public: false }, tier: "pro" },
};

export const RadarLoading: Story = { args: { reputation: null, tier: "pro" } };

export const NoTopSport: Story = { args: { topSport: null, tier: "free" } };

export const OnStreakBadge: Story = {
  args: {
    stats: { sessions_joined: 8, sessions_hosted: 1, attendance_rate: 60, streak: 5 },
    tier: "plus",
  },
};

export const EliteHostBadge: Story = {
  args: {
    stats: { sessions_joined: 30, sessions_hosted: 12, attendance_rate: 80, streak: 1 },
    tier: "elite",
  },
};

export const NoPresence: Story = { args: { lastSeenAt: null } };
