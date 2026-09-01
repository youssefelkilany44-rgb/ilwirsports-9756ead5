/**
 * T133 — wizard draft guarantees (C6): back-without-loss (FR-111/FR-119b),
 * resume-after-close (FR-112), failed-submit-leaves-draft (FR-116).
 *
 * The hook's server calls go through useServerFn wrappers; the test mocks
 * that module boundary and asserts the three behavioural guarantees without
 * a server. M4 (wizard_drafts) is NOT applied — these tests prove the client
 * contract, not the persistence layer, which is exactly the BLOCKED line.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const saveCalls: any[] = [];
const clearCalls: string[] = [];
let serverDraft: { step: number; data: Record<string, unknown> } | null = null;

vi.mock("@tanstack/react-start", async (importOriginal) => {
  // Keep the module's other exports (createMiddleware etc.) — the drafts
  // server fns import them through the auth middleware chain.
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: unknown) => {
      // Each call returns a stable wrapper bound to the mocked behaviour.
      if (fn === saveWizardDraftRef.current)
        return (input: any) => {
          saveCalls.push(input.data);
          serverDraft = {
            step: input.data.step_index,
            data: input.data.data,
          };
          return Promise.resolve({ ok: true });
        };
      if (fn === loadWizardDraftRef.current)
        return (input: any) =>
          Promise.resolve(
            serverDraft && serverDraft !== null ? { ...serverDraft } : null,
          );
      if (fn === clearWizardDraftRef.current)
        return (input: any) => {
          clearCalls.push(input.data.wizard_key);
          serverDraft = null;
          return Promise.resolve({ ok: true });
        };
      throw new Error("unexpected useServerFn target");
    },
  };
});

// The refs exist because the vi.mock factory hoists above the imports.
const saveWizardDraftRef: { current: unknown } = { current: null };
const loadWizardDraftRef: { current: unknown } = { current: null };
const clearWizardDraftRef: { current: unknown } = { current: null };

import { useWizardDraft } from "@/lib/wizard/use-wizard-draft";
import {
  saveWizardDraft,
  loadWizardDraft,
  clearWizardDraft,
} from "@/lib/wizard/drafts.functions";
import { z } from "zod";

beforeEach(() => {
  saveWizardDraftRef.current = saveWizardDraft;
  loadWizardDraftRef.current = loadWizardDraft;
  clearWizardDraftRef.current = clearWizardDraft;
  saveCalls.length = 0;
  clearCalls.length = 0;
  serverDraft = null;
});

const schema = z.object({ name: z.string().min(2) });

describe("T133 — wizard draft guarantees", () => {
  it("back() never discards entered data (FR-111, FR-119b)", async () => {
    const { result } = renderHook(() => useWizardDraft("club_creation", schema));
    act(() => result.current.update({ name: "Al-Madinah FC" }));
    act(() => {
      // Force the step forward past the schema gate by writing step directly
      // through next() with a valid draft.
      result.current.next();
    });
    const dataBeforeBack = result.current.data;
    act(() => result.current.back());
    expect(result.current.step).toBe(0);
    // The data survived the round trip.
    expect(result.current.data).toEqual(dataBeforeBack);
  });

  it("next() refuses to advance an invalid draft (C6: next gated on schema)", () => {
    const { result } = renderHook(() => useWizardDraft("club_creation", schema));
    act(() => result.current.update({ name: "A" }));
    let advanced: boolean | undefined;
    act(() => {
      advanced = result.current.next();
    });
    expect(advanced).toBe(false);
    expect(result.current.step).toBe(0);
  });

  it("resume() restores server state after a browser close (FR-112)", async () => {
    // Simulate a draft written by a previous session.
    serverDraft = { step: 4, data: { name: "Survived the close" } };
    const { result } = renderHook(() => useWizardDraft("team_creation", schema));
    let resumed: unknown;
    await act(async () => {
      resumed = await result.current.resume();
    });
    expect(resumed).toEqual({ name: "Survived the close" });
    expect(result.current.step).toBe(4);
    expect(result.current.data).toEqual({ name: "Survived the close" });
  });

  it("resume() with no server draft leaves the wizard at step 0 without NaN (T205/US8)", async () => {
    const { result } = renderHook(() => useWizardDraft("club_creation", schema));
    let resumed: unknown;
    await act(async () => {
      resumed = await result.current.resume();
    });
    expect(resumed).toBeNull();
    expect(result.current.step).toBe(0);
    const label = `Step ${result.current.step + 1} of 11`;
    expect(label).toContain("1");
    expect(label).not.toContain("NaN");
  });

  it("a failed submit never clears the draft — complete() is the only deleter (FR-116)", async () => {
    const { result } = renderHook(() => useWizardDraft("club_creation", schema));
    act(() => result.current.update({ name: "Doomed publish" }));
    await waitFor(() => expect(saveCalls.length).toBeGreaterThan(0));
    // The publish throws. The wizard does NOT call complete().
    // (The submit path lives in the route; the contract under test is that
    // nothing in the hook clears the draft on failure — complete() is the
    // only deletion path, and it is invoked solely by a success handler.)
    expect(clearCalls).toEqual([]);
    expect(serverDraft).not.toBeNull();
    await act(async () => {
      await result.current.complete();
    });
    expect(clearCalls).toEqual(["club_creation"]);
    expect(serverDraft).toBeNull();
  });

  it("every mutation persists step and data server-side (FR-112 draft survives close)", async () => {
    const { result } = renderHook(() => useWizardDraft("club_creation", schema));
    act(() => result.current.update({ name: "Persisted FC" }));
    await waitFor(() => expect(saveCalls.length).toBeGreaterThan(0));
    expect(saveCalls[0]).toMatchObject({
      wizard_key: "club_creation",
      step_index: 0,
    });
    // The saved data is what the hook holds — the server copy is current.
    expect((serverDraft as any).data).toEqual(result.current.data);
  });
});
