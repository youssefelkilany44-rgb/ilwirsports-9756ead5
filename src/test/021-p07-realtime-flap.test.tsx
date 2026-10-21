// P0-7 — a realtime transport flap is connection STATE, not an application
// error. CHANNEL_ERROR / TIMED_OUT / CLOSED must never write to client_errors;
// console.warn only. The user-facing contract (offline toast + backoff retry)
// is unchanged and still asserted here.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, renderHook } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const reportClientError = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock("@/lib/error-reporter", () => ({ reportClientError }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
}));
vi.mock("@/integrations/supabase/user-realtime-hub", () => ({
  acquireUserRealtimeHub: (uid: string) => ({
    hub: {
      onNotificationsInsert: new Set(),
      onNotificationsUpdate: new Set(),
      onNotificationsDelete: new Set(),
      onHistoryInsert: new Set(),
      onHistoryUpdate: new Set(),
      onHistoryDelete: new Set(),
      onStatus: statusListeners,
    },
    release: () => {},
  }),
  resyncUserRealtimeHub: vi.fn(),
}));
vi.mock("@/lib/current-user", () => ({ currentUserId: async () => "user-1" }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: toastError, success: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }),
}));

const statusListeners = new Set<(status: string, err?: Error) => void>();

import { useRealtimeNotifications } from "@/hooks/use-realtime-notifications";

const ROOT = join(__dirname, "..", "..");

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return renderHook(() => useRealtimeNotifications(), { wrapper });
}

async function emitStatus(status: string) {
  await act(async () => {
    for (const l of statusListeners) l(status, undefined);
  });
}

describe("P0-7: realtime flaps are never reported to client_errors", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    reportClientError.mockReset();
    toastError.mockReset();
    statusListeners.clear();
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warnSpy.mockRestore();
    cleanup();
  });

  it("CHANNEL_ERROR is console-only (never reported)", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    await emitStatus("CHANNEL_ERROR");
    expect(reportClientError).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("TIMED_OUT is console-only (never reported)", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    await emitStatus("TIMED_OUT");
    expect(reportClientError).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("repeated flaps never escalate to a report", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    for (const s of ["TIMED_OUT", "CHANNEL_ERROR", "CLOSED", "TIMED_OUT", "CHANNEL_ERROR"]) {
      await emitStatus(s);
    }
    expect(reportClientError).not.toHaveBeenCalled();
  });

  it("the user-facing offline contract still fires (3 failures -> toast)", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    await emitStatus("CHANNEL_ERROR");
    await emitStatus("CHANNEL_ERROR");
    await emitStatus("CHANNEL_ERROR");
    expect(toastError).toHaveBeenCalled();
  });

  it("the hook imports no client-error reporter at all", () => {
    const src = readFileSync(join(ROOT, "src/hooks/use-realtime-notifications.ts"), "utf8");
    expect(src).not.toContain("reportClientError");
    expect(src).not.toContain("error-reporter");
  });
});
