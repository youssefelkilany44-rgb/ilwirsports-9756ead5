/**
 * Regression test — staff-lens feature-flag realtime channel hygiene.
 *
 * Historical issue: `useStaffLens()` is mounted by at least ten components
 * (StaffLensBanner, StaffLensToggle, StaffLensKillSwitchCard, StaffOnly,
 * CarouselDeniedNotice, HomeFeedDiagnosticsPanel, and the debug routes), and
 * each mount opened its OWN channel with a RANDOM topic suffix:
 *
 *     staff-lens-flag:<uid>:<Math.random().toString(36).slice(2, 8)>
 *
 * The cleanup was correct, so this was not a leak — but it was N channels for
 * one table+filter, and the random suffix made dedupe impossible. That is the
 * same shape as the notification storm already fixed by `user-realtime-hub`.
 * This pins the fix:
 *
 *  1. Several subscribers share exactly ONE channel.
 *  2. The topic is deterministic — no random suffix, so it can be deduped.
 *  3. The channel is torn down only when the LAST subscriber releases it.
 *  4. A later subscriber gets a fresh channel after a full teardown.
 *  5. Every listener is fanned out to, and none after it unsubscribes.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

type FakeChannel = {
  name: string;
  removed: boolean;
  handler: (() => void) | null;
  on: (...a: any[]) => FakeChannel;
  subscribe: (cb: (status: string) => void) => FakeChannel;
};

const channels: FakeChannel[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: (name: string) => {
      const ch: FakeChannel = {
        name,
        removed: false,
        handler: null,
        on(...args: any[]) {
          ch.handler = args[args.length - 1] as () => void;
          return ch;
        },
        subscribe(cb: (status: string) => void) {
          queueMicrotask(() => cb("SUBSCRIBED"));
          return ch;
        },
      };
      channels.push(ch);
      return ch as any;
    },
    removeChannel: (ch: FakeChannel) => {
      ch.removed = true;
    },
  },
}));

import {
  subscribeStaffLensFlag,
  __resetStaffLensFlagHubForTests,
  __staffLensFlagHubForTests,
} from "@/integrations/supabase/staff-lens-flag-hub";

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  __resetStaffLensFlagHubForTests();
  channels.length = 0;
});

describe("staff-lens flag hub › channel hygiene", () => {
  it("shares ONE channel across many subscribers", async () => {
    const offs = [
      subscribeStaffLensFlag(() => {}),
      subscribeStaffLensFlag(() => {}),
      subscribeStaffLensFlag(() => {}),
    ];
    await flush();

    expect(channels).toHaveLength(1);
    expect(__staffLensFlagHubForTests().refs).toBe(3);

    offs.forEach((off) => off());
  });

  it("uses a deterministic topic — no random per-mount suffix", async () => {
    subscribeStaffLensFlag(() => {});
    await flush();

    // The regression: a random suffix defeats realtime dedupe entirely.
    expect(channels[0].name).toBe("staff-lens-flag");
    expect(channels[0].name).not.toMatch(/[0-9a-z]{6}$/);
  });

  it("keeps the channel alive until the LAST subscriber releases it", async () => {
    const offA = subscribeStaffLensFlag(() => {});
    const offB = subscribeStaffLensFlag(() => {});
    await flush();

    offA();
    expect(channels[0].removed).toBe(false);
    expect(__staffLensFlagHubForTests().open).toBe(true);

    offB();
    expect(channels[0].removed).toBe(true);
    expect(__staffLensFlagHubForTests().open).toBe(false);
  });

  it("opens a fresh channel for a later subscriber after full teardown", async () => {
    const off = subscribeStaffLensFlag(() => {});
    await flush();
    off();

    const off2 = subscribeStaffLensFlag(() => {});
    await flush();

    expect(channels).toHaveLength(2);
    expect(channels[1].removed).toBe(false);
    off2();
  });

  it("fans one flag change out to every subscriber", async () => {
    const seen: number[] = [];
    const offA = subscribeStaffLensFlag(() => seen.push(1));
    const offB = subscribeStaffLensFlag(() => seen.push(2));
    await flush();

    channels[0].handler?.();
    expect(seen.sort()).toEqual([1, 2]);
    offA();
    offB();
  });

  it("stops notifying a listener that has unsubscribed", async () => {
    const seen: number[] = [];
    const offA = subscribeStaffLensFlag(() => seen.push(1));
    const offB = subscribeStaffLensFlag(() => seen.push(2));
    await flush();

    offA();
    channels[0].handler?.();
    expect(seen).toEqual([2]);
    offB();
  });

  it("is idempotent — releasing twice does not corrupt the ref count", async () => {
    const offA = subscribeStaffLensFlag(() => {});
    const offB = subscribeStaffLensFlag(() => {});
    await flush();

    offA();
    offA();
    expect(__staffLensFlagHubForTests().refs).toBe(1);
    expect(channels[0].removed).toBe(false);

    offB();
    expect(channels[0].removed).toBe(true);
  });
});
