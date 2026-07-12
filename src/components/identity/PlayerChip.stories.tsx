/**
 * PlayerChip stories — every render-slot × layout × size combination,
 * plus the 10 documented bespoke-layout exceptions.
 *
 * The vitest + @storybook/addon-vitest workspace mounts every story in a
 * Playwright-driven browser. If any story throws or fails to mount, the
 * storybook vitest project fails — this gives us render-regression
 * coverage without a separate Chromatic / test-runner setup.
 *
 * Pair stories with the `mobile` / `tablet` / `desktop` viewport globals
 * (configured in `.storybook/preview.tsx`) to eyeball stacking / centering /
 * truncation at each breakpoint.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Crown } from "lucide-react";
import { PlayerChip, type PlayerChipProps } from "./PlayerChip";
import { AvatarTier, type DisplayTier } from "./AvatarTier";
import { TierName } from "./TierName";

const BASE: PlayerChipProps = {
  userId: "demo-user-1",
  displayName: "Yusuf Ibrahim",
  avatarUrl: null,
  tier: "pro",
  handle: "yusuf",
  noOpen: true,
};

const meta: Meta<typeof PlayerChip> = {
  title: "Identity/PlayerChip",
  component: PlayerChip,
  parameters: { layout: "padded" },
  args: BASE,
};
export default meta;

type Story = StoryObj<typeof PlayerChip>;

/* ---------------- Slots ---------------- */

export const SlotFull: Story = { args: { slot: "full" } };
export const SlotAvatarOnly: Story = { args: { slot: "avatar" } };
export const SlotNameOnly: Story = { args: { slot: "name" } };

/* ---------------- Layouts × sizes ---------------- */

export const RowSm: Story = { args: { layout: "row", size: "sm" } };
export const RowMd: Story = { args: { layout: "row", size: "md" } };
export const RowLg: Story = { args: { layout: "row", size: "lg" } };

export const Stacked: Story = {
  args: { layout: "stacked", size: "lg" },
  render: (args: PlayerChipProps) => (
    <div className="w-40 rounded-2xl border border-white/10 bg-white/5 p-4">
      <PlayerChip {...args} />
    </div>
  ),
};

export const TruncatesLongName: Story = {
  args: {
    layout: "row",
    size: "md",
    displayName: "Abdurrahman-Al-Mustansir-Billah-The-Long-Named-Player",
  },
  render: (args: PlayerChipProps) => (
    <div className="w-56">
      <PlayerChip {...args} />
    </div>
  ),
};

export const WithMeta: Story = {
  args: {
    layout: "row",
    size: "md",
    meta: <span className="text-[11px] font-bold text-emerald-300">+128 XP</span>,
  },
};

/* ---------------- Tiers ---------------- */

export const TierFree: Story = { args: { tier: "free" satisfies DisplayTier } };
export const TierPlus: Story = { args: { tier: "plus" satisfies DisplayTier } };
export const TierPro: Story = { args: { tier: "pro" satisfies DisplayTier } };
export const TierElite: Story = { args: { tier: "elite" satisfies DisplayTier } };

/* ---------------- Viewport spotlights ---------------- */

export const StackedMobile: Story = {
  args: { layout: "stacked", size: "lg" },
  parameters: { viewport: { defaultViewport: "mobile" } },
  render: (args: PlayerChipProps) => (
    <div className="mx-auto grid w-full grid-cols-3 gap-3 p-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-white/10 bg-white/5 p-3">
          <PlayerChip {...args} />
        </div>
      ))}
    </div>
  ),
};

export const RowDesktop: Story = {
  args: { layout: "row", size: "md" },
  parameters: { viewport: { defaultViewport: "desktop" } },
};

/* ---------------- Documented exceptions (snapshots) ---------------- */

/**
 * Reference renders of the 10 bespoke layouts that intentionally keep raw
 * AvatarTier + TierName primitives (see PlayerChip.tsx header). These
 * stories give any future PlayerChip refactor a visible diff target.
 */
export const ExceptionChatBubble: StoryObj = {
  name: "Exception 1 — ChatBubble (fixed avatar gutter)",
  render: () => (
    <div className="flex max-w-md items-start gap-2 p-3">
      <AvatarTier
        userId={BASE.userId!}
        size={36}
        displayName="Yusuf"
        avatarUrl={null}
        tier="pro"
        noOpen
      />
      <div className="min-w-0">
        <p className="text-[11px] text-emerald-300">Yusuf</p>
        <div className="rounded-2xl rounded-tl-sm bg-white/10 px-3 py-2 text-sm text-pearl">
          Match starts in 10 mins, akhi.
        </div>
      </div>
    </div>
  ),
};

export const ExceptionMoverCard: StoryObj = {
  name: "Exception 2 — HomeTopMovers vertical card",
  render: () => (
    <div className="w-40 rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
      <div className="mx-auto inline-block">
        <AvatarTier
          userId={BASE.userId!}
          size={56}
          displayName={BASE.displayName!}
          avatarUrl={null}
          tier="pro"
          noOpen
        />
      </div>
      <TierName name={BASE.displayName} tier="pro" />
      <p className="mt-1 text-[11px] text-mist">#3 · +220 XP</p>
    </div>
  ),
};

export const ExceptionPeopleYouMightKnow: StoryObj = {
  name: "Exception 3 — PeopleYouMightKnow with presence dot",
  render: () => (
    <div className="w-36 rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
      <div className="relative mx-auto inline-block">
        <AvatarTier
          userId={BASE.userId!}
          size={48}
          displayName={BASE.displayName!}
          avatarUrl={null}
          tier="plus"
          noOpen
        />
        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-onyx bg-emerald-400" />
      </div>
      <p className="mt-2 truncate text-[12px] text-pearl">Yusuf I.</p>
      <button className="mt-2 w-full rounded-full bg-emerald-500 py-1 text-[11px] font-semibold text-onyx">
        Connect
      </button>
    </div>
  ),
};

export const ExceptionSessionInviteSquare: StoryObj = {
  name: "Exception 4 — SessionInvite square-ish tile",
  render: () => (
    <div className="flex items-center gap-2 p-3">
      <div className="grid h-9 w-9 place-items-center overflow-hidden rounded-xl bg-white/10">
        <span className="text-xs font-bold text-pearl">YI</span>
      </div>
      <span className="text-sm text-pearl">Yusuf invited you</span>
    </div>
  ),
};

export const ExceptionMembershipTierPreview: StoryObj = {
  name: "Exception 5 — Membership tier preview (forced tier)",
  render: () => (
    <div className="w-[104px] text-center">
      <AvatarTier
        userId={BASE.userId!}
        size={64}
        displayName={BASE.displayName!}
        avatarUrl={null}
        tier="elite"
        noOpen
      />
      <div className="mt-1 font-display text-sm font-bold">
        <TierName name="You" tier="elite" />
      </div>
      <p className="text-[10px] uppercase tracking-[0.18em] text-mist">Elite</p>
    </div>
  ),
};

export const ExceptionChatsThreadRow: StoryObj = {
  name: "Exception 6 — Chats thread row (group + archived states)",
  render: () => (
    <div className="space-y-2 p-3">
      <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-2">
        <AvatarTier
          userId={BASE.userId!}
          size={40}
          displayName="Yusuf"
          avatarUrl={null}
          tier="pro"
          noOpen
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-pearl">
            Yusuf · <span className="text-[10px] text-emerald-300">typing…</span>
          </p>
          <p className="truncate text-[12px] text-mist">See you at the pitch</p>
        </div>
      </div>
      <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-2 opacity-60 grayscale">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-xs font-bold">
          FC
        </div>
        <p className="text-sm text-mist">Futsal Crew · archived</p>
      </div>
    </div>
  ),
};

export const ExceptionDmHeaderPresence: StoryObj = {
  name: "Exception 7 — DM header with presence dot",
  render: () => (
    <div className="flex items-center gap-3 p-3">
      <div className="relative">
        <AvatarTier
          userId={BASE.userId!}
          size={40}
          displayName={BASE.displayName!}
          avatarUrl={null}
          tier="pro"
          noOpen
        />
        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-onyx bg-emerald-400" />
      </div>
      <div>
        <p className="text-sm font-semibold text-pearl">{BASE.displayName}</p>
        <p className="text-[11px] text-emerald-300">Online now</p>
      </div>
    </div>
  ),
};

export const ExceptionDmHeaderInlineChip: StoryObj = {
  name: "Exception 8 — Session DM header inline mutual chip",
  render: () => (
    <div className="flex items-center gap-3 p-3">
      <AvatarTier
        userId={BASE.userId!}
        size={40}
        displayName={BASE.displayName!}
        avatarUrl={null}
        tier="pro"
        noOpen
      />
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold text-pearl">{BASE.displayName}</p>
        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
          2 mutuals
        </span>
      </div>
    </div>
  ),
};

export const ExceptionRosterHostRing: StoryObj = {
  name: "Exception 9 — Session roster host ring + crown badge",
  render: () => (
    <div className="flex items-center gap-2 p-3">
      <div className="relative">
        <div className="rounded-full ring-2 ring-amber-300 ring-offset-2 ring-offset-onyx">
          <AvatarTier
            userId={BASE.userId!}
            size={28}
            displayName="Host"
            avatarUrl={null}
            tier="pro"
            noOpen
          />
        </div>
        <Crown className="absolute -top-2 left-1/2 h-3 w-3 -translate-x-1/2 text-amber-300" />
      </div>
      <AvatarTier userId="u2" size={28} displayName="Ali" avatarUrl={null} tier="plus" noOpen />
      <AvatarTier userId="u3" size={28} displayName="Omar" avatarUrl={null} tier="free" noOpen />
    </div>
  ),
};

export const ExceptionLeagueStandingsCell: StoryObj = {
  name: "Exception 10 — Flex/League standings cell",
  render: () => (
    <table className="w-full text-left text-sm">
      <tbody>
        <tr className="border-b border-white/10">
          <td className="py-2 pr-3 text-mist">#1</td>
          <td className="py-2">
            <div className="flex items-center gap-2">
              <AvatarTier
                userId={BASE.userId!}
                size={28}
                displayName={BASE.displayName!}
                avatarUrl={null}
                tier="pro"
                noOpen
              />
              <TierName name={BASE.displayName} tier="pro" />
            </div>
          </td>
          <td className="py-2 pl-3 text-right text-pearl">1820</td>
        </tr>
      </tbody>
    </table>
  ),
};
