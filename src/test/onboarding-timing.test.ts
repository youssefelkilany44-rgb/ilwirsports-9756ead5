/**
 * Smoke tests: step_N_timing events fire exactly once each with non-negative
 * duration_ms, and sport_selection_start/complete fire once per attempt with
 * the correct selected_count and duration_ms.
 *
 * Mirrors the effect logic in src/routes/onboarding.tsx so the contract can
 * be validated without mounting the component.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: null }, error: null }), getUser: async () => ({ data: { user: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) }, auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => ({ insert: async () => ({ data: null, error: null }) }),
  },
}));

import {
  track,
  getAnalyticsBuffer,
  __resetAnalyticsBufferForTests,
} from "@/lib/analytics";

type Ev = { name: string; props?: Record<string, unknown>; ts: number };

function setupSimulator(initialNow = Date.now()) {
  // Mirror of onboarding refs.
  const stepEnteredAt = { current: initialNow };
  const stepTimedFired = new Set<number>();
  const sportSelectionStarted = { current: false };
  const sportSelectionCompleted = { current: false };
  const prevStep = { current: 0 };
  let picked: string[] = [];

  // Run the same effect block onboarding.tsx runs for each step change.
  const enterStep = (step: number, now: number) => {
    if (step === 1 && !sportSelectionStarted.current) {
      sportSelectionStarted.current = true;
      track("sport_selection_start", { available: 26 });
    }
    const left = prevStep.current;
    if (left !== step && !stepTimedFired.has(left)) {
      const dur = now - stepEnteredAt.current;
      stepTimedFired.add(left);
      track(`step_${left + 1}_timing`, { step: left, duration_ms: dur });
      if (left === 1 && !sportSelectionCompleted.current) {
        sportSelectionCompleted.current = true;
        track("sport_selection_complete", {
          selected_count: picked.length,
          sports: picked,
          duration_ms: dur,
        });
      }
    }
    stepEnteredAt.current = now;
    prevStep.current = step;
  };

  // Mirror the submit-time backstops.
  const finish = (now: number) => {
    if (!stepTimedFired.has(4)) {
      stepTimedFired.add(4);
      track("step_5_timing", {
        step: 4,
        duration_ms: now - stepEnteredAt.current,
      });
    }
    if (!sportSelectionCompleted.current) {
      sportSelectionCompleted.current = true;
      track("sport_selection_complete", {
        selected_count: picked.length,
        sports: picked,
        duration_ms: 0,
      });
    }
  };

  return {
    enterStep,
    finish,
    setPicked: (s: string[]) => {
      picked = s;
    },
  };
}

const events = (): Ev[] => getAnalyticsBuffer() as unknown as Ev[];
const filter = (n: string) => events().filter((e) => e.name === n);

beforeEach(() => {
  __resetAnalyticsBufferForTests();
});

describe("onboarding step timing events", () => {
  it("fires step_1..step_5 timing exactly once each with non-negative duration_ms", () => {
    const sim = setupSimulator(1_000_000);
    sim.setPicked(["Football", "Futsal"]);
    let t = 1_000_000;
    // Walk through every step transition.
    sim.enterStep(1, (t += 50)); // leaves 0 -> step_1_timing
    sim.enterStep(2, (t += 75)); // leaves 1 -> step_2_timing + sport_selection_complete
    sim.enterStep(3, (t += 60));
    sim.enterStep(4, (t += 40));
    sim.finish(t + 90); // submit -> step_5_timing

    for (let i = 1; i <= 5; i++) {
      const matches = filter(`step_${i}_timing`);
      expect(matches, `step_${i}_timing fired count`).toHaveLength(1);
      const dur = matches[0].props?.duration_ms as number;
      expect(typeof dur).toBe("number");
      expect(dur).toBeGreaterThanOrEqual(0);
    }
  });

  it("does not double-fire step_N_timing when re-entering the same step", () => {
    const sim = setupSimulator(1_000_000);
    let t = 2_000_000;
    sim.enterStep(1, (t += 30));
    sim.enterStep(0, (t += 30)); // back
    sim.enterStep(1, (t += 30)); // forward again
    sim.enterStep(2, (t += 30));
    expect(filter("step_1_timing")).toHaveLength(1);
    expect(filter("step_2_timing")).toHaveLength(1);
  });
});

describe("sport_selection_start / sport_selection_complete", () => {
  it("fires start and complete exactly once per attempt with correct payload", () => {
    const sim = setupSimulator(1_000_000);
    const chosen = ["Football", "Basketball", "Cycling"];
    sim.setPicked(chosen);
    let t = 3_000_000;
    sim.enterStep(1, (t += 25));
    sim.enterStep(1, (t += 10)); // re-render no-op
    sim.enterStep(2, (t += 120)); // leave -> complete

    const starts = filter("sport_selection_start");
    const completes = filter("sport_selection_complete");
    expect(starts).toHaveLength(1);
    expect(completes).toHaveLength(1);

    const props = completes[0].props!;
    expect(props.selected_count).toBe(chosen.length);
    expect(props.sports).toEqual(chosen);
    expect(typeof props.duration_ms).toBe("number");
    expect(props.duration_ms as number).toBeGreaterThanOrEqual(0);
  });

  it("backstops sport_selection_complete at submit if user never left step 1", () => {
    const sim = setupSimulator(1_000_000);
    sim.setPicked(["Football"]);
    let t = 4_000_000;
    sim.enterStep(1, (t += 20));
    sim.finish(t + 50); // direct submit
    expect(filter("sport_selection_complete")).toHaveLength(1);
    expect(filter("sport_selection_start")).toHaveLength(1);
  });
});
