/**
 * Playbook store — additive, web-safe localStorage tracker for the
 * post-activation walkthrough. Never blocks the app on failure.
 *
 * Tier-specific play lists are data-driven from real perks so we never
 * show a step the member doesn't actually have.
 */
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { MembershipTier } from "@/lib/membership-perks";

export type PlayId =
  | "card.reveal"
  | "card.share"
  | "store.early"
  | "store.discount"
  | "session.boost"
  | "vip.use";

export type Play = {
  id: PlayId;
  title: string;
  desc: string;
  cta: string;
  to: string;
};

export const PLAYBOOK: Record<Exclude<MembershipTier, "free">, Play[]> = {
  plus: [
    { id: "card.reveal", title: "Reveal your Gold card", desc: "Your player card now wears the Gold finish. Open it and show it off.", cta: "See my card", to: "/profile" },
    { id: "card.share", title: "Share your card", desc: "Send it to WhatsApp or Instagram, or copy the link. Friends who join through it become your referrals.", cta: "Share", to: "/profile" },
    { id: "store.early", title: "Catch early drops", desc: "You get new drops 48h before everyone. Take a look at what's coming.", cta: "See drops", to: "/store" },
  ],
  pro: [
    { id: "card.reveal", title: "Reveal your Holo card", desc: "Your player card now wears the Holographic Pro finish. Open it and show it off.", cta: "See my card", to: "/profile" },
    { id: "card.share", title: "Share your card", desc: "Send it to WhatsApp or Instagram, or copy the link. Friends who join through it become your referrals.", cta: "Share", to: "/profile" },
    { id: "store.discount", title: "Shop member pricing", desc: "Your 5% member discount is auto-applied to everything in the Store — no code needed. Go see your prices.", cta: "Shop", to: "/store" },
    { id: "session.boost", title: "Use your free XP Boost", desc: "Your free XP Boost — earn double XP for 24 hours, once a month.", cta: "Use boost", to: "/profile" },
  ],
  elite: [
    { id: "card.reveal", title: "Reveal your Crown card", desc: "Your player card now wears the Elite Crown finish. Open it and show it off.", cta: "See my card", to: "/profile" },
    { id: "card.share", title: "Share your card", desc: "Send it to WhatsApp or Instagram, or copy the link. Friends who join through it become your referrals.", cta: "Share", to: "/profile" },
    { id: "store.discount", title: "Shop member pricing", desc: "Your 10% member discount + free shipping is auto-applied to everything in the Store — no code needed.", cta: "Shop", to: "/store" },
    { id: "vip.use", title: "Use your free XP Boost", desc: "Your free XP Boost — earn double XP for 7 days, once a month.", cta: "Use boost", to: "/profile" },
  ],
};

function readPersistedPlaybook() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("ilwir.playbook.v1");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: Partial<State> } | null;
    return parsed?.state ?? null;
  } catch {
    return null;
  }
}

function progressIsComplete(
  tier: Exclude<MembershipTier, "free"> | null,
  done: Record<string, boolean>,
) {
  return !!tier && PLAYBOOK[tier].every((p) => done[p.id]);
}

type State = {
  tier: Exclude<MembershipTier, "free"> | null;
  done: Record<string, boolean>;
  dismissed: boolean;
  completed: boolean;
  drops_celebrated: boolean;
  lastMarked: { id: PlayId; at: number } | null;
  start: (tier: Exclude<MembershipTier, "free">) => void;
  mark: (id: PlayId) => boolean;
  dismiss: () => void;
  reset: () => void;
  sync: () => boolean;
  hydrated: boolean;
  setDropsCelebrated: () => void;
};

export const usePlaybookStore = create<State>()(
  persist(
    (set, get) => ({
      tier: null,
      done: {},
      dismissed: false,
      completed: false,
      drops_celebrated: false,
      lastMarked: null,
      hydrated: false,
      start: (tier) => {
        const s = get();
        const persisted = readPersistedPlaybook();
        const persistedDone = persisted?.tier === tier ? (persisted.done ?? {}) : {};
        const currentDone = s.tier === tier ? s.done : {};
        const done = { ...persistedDone, ...currentDone, "card.reveal": true };
        set({ tier, done, dismissed: false, completed: progressIsComplete(tier, done) });
      },
      mark: (id) => {
        const s = get();
        if (!s.tier) return false;
        if (s.done[id]) return false;
        const plays = PLAYBOOK[s.tier];
        const done = { ...s.done, [id]: true };
        const allDone = plays.every((p) => done[p.id]);
        set({ done, completed: allDone, lastMarked: { id, at: Date.now() } });
        return true;
      },
      dismiss: () => set({ dismissed: true }),
      setDropsCelebrated: () => set({ drops_celebrated: true }),
      sync: () => {
        const persisted = readPersistedPlaybook();
        if (!persisted?.tier) return false;
        set((s) => {
          const tier = persisted.tier as Exclude<MembershipTier, "free">;
          const done = s.tier === tier
            ? { ...(persisted.done ?? {}), ...s.done, "card.reveal": true }
            : { ...(persisted.done ?? {}), "card.reveal": true };
          return {
            tier,
            done,
            dismissed: persisted.dismissed ?? s.dismissed,
            drops_celebrated: persisted.drops_celebrated ?? s.drops_celebrated,
            lastMarked: persisted.lastMarked ?? s.lastMarked,
            completed: progressIsComplete(tier, done),
          };
        });
        return true;
      },
      reset: () =>
        set({
          tier: null,
          done: {},
          dismissed: false,
          completed: false,
          drops_celebrated: false,
          lastMarked: null,
        }),
    }),
    {
      name: "ilwir.playbook.v1",
      storage: createJSONStorage(() =>
        typeof window !== "undefined"
          ? window.localStorage
          : { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      ),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.hydrated = true;
        state.sync();
      },
    },
  ),
);

export function playbookProgress(
  tier: Exclude<MembershipTier, "free"> | null,
  done: Record<string, boolean>,
) {
  if (!tier) return { done: 0, total: 0 };
  const plays = PLAYBOOK[tier];
  return { done: plays.filter((p) => done[p.id]).length, total: plays.length };
}
