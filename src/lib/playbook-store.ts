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
    {
      id: "card.reveal",
      title: "Reveal your Gold card",
      desc: "Your player card now wears the Gold finish. Open it and show it off.",
      cta: "See my card",
      to: "/profile",
    },
    {
      id: "card.share",
      title: "Share your card",
      desc: "Send it to WhatsApp or Instagram, or copy the link. Friends who join through it become your referrals.",
      cta: "Share",
      to: "/profile",
    },
    {
      id: "store.early",
      title: "Catch early drops",
      desc: "You get new drops 48h before everyone. Take a look at what's coming.",
      cta: "See drops",
      to: "/store",
    },
  ],
  pro: [
    {
      id: "card.reveal",
      title: "Reveal your Holo card",
      desc: "Your player card now wears the Holographic Pro finish. Open it and show it off.",
      cta: "See my card",
      to: "/profile",
    },
    {
      id: "card.share",
      title: "Share your card",
      desc: "Send it to WhatsApp or Instagram, or copy the link. Friends who join through it become your referrals.",
      cta: "Share",
      to: "/profile",
    },
    {
      id: "store.discount",
      title: "Shop member pricing",
      desc: "Your 5% member discount is auto-applied to everything in the Store — no code needed. Go see your prices.",
      cta: "Shop",
      to: "/store",
    },
    {
      id: "session.boost",
      title: "Use your free XP Boost",
      desc: "Your free XP Boost — earn double XP for 24 hours, once a month.",
      cta: "Use boost",
      to: "/profile",
    },
  ],
  elite: [
    {
      id: "card.reveal",
      title: "Reveal your Crown card",
      desc: "Your player card now wears the Elite Crown finish. Open it and show it off.",
      cta: "See my card",
      to: "/profile",
    },
    {
      id: "card.share",
      title: "Share your card",
      desc: "Send it to WhatsApp or Instagram, or copy the link. Friends who join through it become your referrals.",
      cta: "Share",
      to: "/profile",
    },
    {
      id: "store.discount",
      title: "Shop member pricing",
      desc: "Your 10% member discount + free shipping is auto-applied to everything in the Store — no code needed.",
      cta: "Shop",
      to: "/store",
    },
    {
      id: "vip.use",
      title: "Use your free XP Boost",
      desc: "Your free XP Boost — earn double XP for 7 days, once a month.",
      cta: "Use boost",
      to: "/profile",
    },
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
  /** Identifier of the membership cycle this progress belongs to.
   *  A new cycle (re-subscribe after a lapse) resets in-progress state — but
   *  NOT the per-user completion ledger below. */
  membershipKey: string | null;
  done: Record<string, boolean>;
  dismissed: boolean;
  completed: boolean;
  /** Permanent per-user completion ledger. Once a user finishes the Playbook
   *  their auth uid lands here; the pill and route treat them as completed
   *  forever after, regardless of membership_id changes or re-subscribes. */
  completedUsers: Record<string, true>;
  /** User-scoped local reminder opt-out; deliberately separate from completion. */
  hiddenUsers: Record<string, true>;
  /** Current viewer's auth uid — used so `mark()` can record completion
   *  against the right user without changing its callsite signature. */
  userId: string | null;
  drops_celebrated: boolean;
  lastMarked: { id: PlayId; at: number } | null;
  start: (tier: Exclude<MembershipTier, "free">, membershipKey?: string | null) => void;
  mark: (id: PlayId) => boolean;
  /** uid is the pill's resolved user id, so the opt-out is written even before the store catches up. */
  dismiss: (uid?: string | null) => void;
  reset: () => void;
  sync: () => boolean;
  syncWithMembership: (
    tier: MembershipTier,
    membershipKey: string | null,
    userId?: string | null,
  ) => void;
  hydrated: boolean;
  setDropsCelebrated: () => void;
  setUserId: (uid: string | null) => void;
  isCompletedForUser: (uid: string | null | undefined) => boolean;
  isHiddenForUser: (uid: string | null | undefined) => boolean;
};

export const usePlaybookStore = create<State>()(
  persist(
    (set, get) => ({
      tier: null,
      membershipKey: null,
      done: {},
      dismissed: false,
      completed: false,
      completedUsers: {},
      hiddenUsers: {},
      userId: null,
      drops_celebrated: false,
      lastMarked: null,
      hydrated: false,
      setUserId: (uid) => {
        const state = get();
        if (state.userId === uid) return;
        const completedUsers = { ...state.completedUsers };
        // Migrate completions created before the per-user ledger existed.
        if (uid && state.completed) completedUsers[uid] = true;
        set({ userId: uid, completedUsers });
      },
      isCompletedForUser: (uid) => !!uid && !!get().completedUsers[uid],
      isHiddenForUser: (uid) => !!uid && !!get().hiddenUsers?.[uid],
      start: (tier, membershipKey = null) => {
        const s = get();
        if (s.userId && s.completedUsers[s.userId]) {
          set({ tier, membershipKey, completed: true });
          return;
        }
        const sameCycle = s.tier === tier && s.membershipKey === membershipKey && !!membershipKey;
        const persisted = readPersistedPlaybook();
        const persistedSame =
          persisted?.tier === tier && persisted?.membershipKey === membershipKey && !!membershipKey;
        const persistedDone = persistedSame ? (persisted?.done ?? {}) : {};
        const currentDone = sameCycle ? s.done : {};
        const done = { ...persistedDone, ...currentDone, "card.reveal": true };
        set({
          tier,
          membershipKey,
          done,
          dismissed: false,
          completed: progressIsComplete(tier, done),
        });
      },
      mark: (id) => {
        const s = get();
        if (!s.tier) return false;
        if (s.done[id]) return false;
        const plays = PLAYBOOK[s.tier];
        const done = { ...s.done, [id]: true };
        const allDone = plays.every((p) => done[p.id]);
        const completedUsers = { ...s.completedUsers };
        if (allDone && s.userId) completedUsers[s.userId] = true;
        set({ done, completed: allDone, completedUsers, lastMarked: { id, at: Date.now() } });
        return true;
      },
      dismiss: (uid) => set((s) => {
        // Clicking X is a reminder opt-out for this player, NOT fabricated proof
        // that every membership walkthrough was done. Key it to the player the
        // pill resolved, not to whatever the store had at that instant: an
        // unkeyed dismissal used to be cleared by the next membership sync, which
        // is why the pill kept coming back.
        const key = uid ?? s.userId;
        return {
          dismissed: true,
          hiddenUsers: key ? { ...s.hiddenUsers, [key]: true } : s.hiddenUsers,
        };
      }),
      setDropsCelebrated: () => set({ drops_celebrated: true }),
      sync: () => {
        const persisted = readPersistedPlaybook();
        if (!persisted?.tier && !persisted?.completedUsers) return false;
        set((s) => {
          const tier = (persisted?.tier ?? s.tier) as Exclude<MembershipTier, "free"> | null;
          const membershipKey = persisted?.membershipKey ?? s.membershipKey ?? null;
          const sameCycle = s.tier === tier && s.membershipKey === membershipKey;
          const done = sameCycle
            ? { ...(persisted?.done ?? {}), ...s.done, "card.reveal": true }
            : { ...(persisted?.done ?? {}), "card.reveal": true };
          const completedUsers = {
            ...(persisted?.completedUsers ?? {}),
            ...s.completedUsers,
          };
          const hiddenUsers = {
            ...(persisted?.hiddenUsers ?? {}),
            ...s.hiddenUsers,
          };
          const permanentlyDone = !!s.userId && !!completedUsers[s.userId];
          return {
            tier,
            membershipKey,
            done,
            dismissed: persisted?.dismissed ?? s.dismissed,
            drops_celebrated: persisted?.drops_celebrated ?? s.drops_celebrated,
            lastMarked: persisted?.lastMarked ?? s.lastMarked,
            completed: permanentlyDone || progressIsComplete(tier, done),
            completedUsers,
            hiddenUsers,
          };
        });
        return true;
      },
      syncWithMembership: (tier, membershipKey, userId) => {
        const s = get();
        const uid = userId ?? s.userId;
        if (uid && uid !== s.userId) set({ userId: uid });
        // Permanent: this user finished the Playbook on a prior cycle.
        if (uid && s.completedUsers[uid]) {
          const nextTier = tier === "free" ? null : (tier as Exclude<MembershipTier, "free">);
          if (s.tier !== nextTier || s.membershipKey !== membershipKey || !s.completed) {
            set({ tier: nextTier, membershipKey, completed: true, dismissed: false });
          }
          return;
        }
        if (tier === "free" || !membershipKey) {
          if (s.tier !== null || s.membershipKey !== null || Object.keys(s.done).length) {
            set({
              tier: null,
              membershipKey: null,
              done: {},
              dismissed: false,
              completed: false,
              drops_celebrated: false,
              lastMarked: null,
            });
          }
          return;
        }
        const t = tier as Exclude<MembershipTier, "free">;
        if (s.membershipKey !== membershipKey || s.tier !== t) {
          set({
            tier: t,
            membershipKey,
            done: { "card.reveal": true },
            dismissed: false,
            completed: false,
            drops_celebrated: false,
            lastMarked: null,
          });
        }
      },
      reset: () =>
        set({
          tier: null,
          membershipKey: null,
          done: {},
          dismissed: false,
          completed: false,
          drops_celebrated: false,
          lastMarked: null,
          // completedUsers intentionally preserved — completion is permanent.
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
