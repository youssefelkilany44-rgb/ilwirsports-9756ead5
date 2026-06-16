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
    { id: "session.boost", title: "Boost a session", desc: "Push one of your own sessions to the top for 24h so more players see it and join. One free boost each month.", cta: "Boost", to: "/sessions" },
  ],
  elite: [
    { id: "card.reveal", title: "Reveal your Crown card", desc: "Your player card now wears the Elite Crown finish. Open it and show it off.", cta: "See my card", to: "/profile" },
    { id: "card.share", title: "Share your card", desc: "Send it to WhatsApp or Instagram, or copy the link. Friends who join through it become your referrals.", cta: "Share", to: "/profile" },
    { id: "store.discount", title: "Shop member pricing", desc: "Your 10% member discount + free shipping is auto-applied to everything in the Store — no code needed.", cta: "Shop", to: "/store" },
    { id: "vip.use", title: "Boost a session", desc: "Push one of your own sessions to the top for 7 days so more players see it and join. One free boost each month.", cta: "Boost", to: "/sessions" },
  ],
};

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
      start: (tier) => {
        const s = get();
        if (s.tier === tier && s.completed) return;
        set({
          tier,
          done: { "card.reveal": true }, // endowed progress
          dismissed: false,
          completed: false,
        });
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
      reset: () =>
        set({
          tier: null,
          done: {},
          dismissed: false,
          completed: false,
          drops_celebrated: false,
        }),
    }),
    {
      name: "ilwir.playbook.v1",
      storage: createJSONStorage(() =>
        typeof window !== "undefined"
          ? window.localStorage
          : { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      ),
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
