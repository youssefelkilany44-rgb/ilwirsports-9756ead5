/**
 * Overlay coordinator (contrast pass): one floating overlay at a time.
 *
 * Floating widgets - the PWA install sheet, the Playbook pill, the Ask pill
 * and the page FABs - used to stack on top of each other and cover content.
 * Each transient overlay claims a priority while it is visible; anything
 * lower-priority renders nothing until the claim is released. Claims are
 * released on unmount or when the overlay hides, so the next one reappears.
 *
 * Priorities: PWA install sheet 50 > Playbook pill 40 > Ask pill / FABs 30.
 */
import { create } from "zustand";

type OverlayCoordinatorState = {
  /** Active overlay id -> priority. */
  claims: Record<string, number>;
};

export const useOverlayCoordinator = create<OverlayCoordinatorState>(() => ({ claims: {} }));

export function claimOverlay(id: string, priority: number): void {
  useOverlayCoordinator.setState((s) =>
    s.claims[id] === priority ? s : { claims: { ...s.claims, [id]: priority } },
  );
}

export function releaseOverlay(id: string): void {
  useOverlayCoordinator.setState((s) => {
    if (!(id in s.claims)) return s;
    const next = { ...s.claims };
    delete next[id];
    return { claims: next };
  });
}

/** True while another overlay with a strictly higher priority is visible. */
export function useOverlaySuppressed(selfId: string, selfPriority: number): boolean {
  return useOverlayCoordinator((s) =>
    Object.entries(s.claims).some(([id, p]) => id !== selfId && p > selfPriority),
  );
}
