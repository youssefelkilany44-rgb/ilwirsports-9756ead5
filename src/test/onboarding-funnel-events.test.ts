import { describe, expect, it, vi, beforeEach } from "vitest";
import { track } from "@/lib/analytics";

describe("T010 / FR-034: Onboarding Funnel Telemetry Preservation", () => {
  const eventsReceived: Array<{ name: string; props?: any }> = [];

  beforeEach(() => {
    eventsReceived.length = 0;
    if (typeof window !== "undefined") {
      window.addEventListener("ilwir:analytics", (e: any) => {
        eventsReceived.push(e.detail);
      });
    }
  });

  it("fires all canonical six-step onboarding funnel events cleanly", () => {
    // Step 0 -> Step 1: Step viewed
    track("onboarding_step_viewed", { step: 1, total_steps: 6 });

    // Step 1: Sports selection
    track("sport_selection_start", { available: 5 });
    track("sport_selection_complete", { selected_count: 2 });

    // Step 2: Skill level selection
    track("skill_selection_start", { available: 4 });
    track("skill_selection_complete", { sport_id: "sport-1", skill_level: "intermediate" });

    // Step 3: Profile fields & Gender selection
    track("onboarding_profile_fields_completed", { completed_count: 3 });
    track("onboarding_gender_selected", { gender: "male" });

    // Step 4: Avatar upload or skip
    track("onboarding_avatar_uploaded", { size: 102400 });

    // Step 5: Push notifications prompt
    track("push_permission_prompted", { result: "granted", source: "onboarding" });

    const eventNames = eventsReceived.map((e) => e.name);

    expect(eventNames).toContain("onboarding_step_viewed");
    expect(eventNames).toContain("sport_selection_start");
    expect(eventNames).toContain("sport_selection_complete");
    expect(eventNames).toContain("skill_selection_start");
    expect(eventNames).toContain("skill_selection_complete");
    expect(eventNames).toContain("onboarding_profile_fields_completed");
    expect(eventNames).toContain("onboarding_gender_selected");
    expect(eventNames).toContain("onboarding_avatar_uploaded");
    expect(eventNames).toContain("push_permission_prompted");

    expect(eventsReceived.length).toBe(9);
  });

  it("negative control: empty/undefined event payloads do not crash the tracker", () => {
    expect(() => track("onboarding_step_viewed", {} as any)).not.toThrow();
  });
});
