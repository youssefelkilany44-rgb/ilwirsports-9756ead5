import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let enabled = false;

vi.mock("@/lib/feature-flags", () => ({
  useFeatureFlag: () => ({
    key: "clubs",
    enabled,
    status: "coming_soon",
    title: "Clubs",
    message: "Clubs are being refined.",
  }),
}));

// FeatureGate renders FeatureUnavailableExperience (renamed from LockedExperience).
vi.mock("@/components/feature/FeatureUnavailableExperience", () => ({
  FeatureUnavailableExperience: ({ flag }: any) => (
    <section aria-label="locked clubs">
      <h1>{flag.title}</h1>
      <p>{flag.status === "coming_soon" ? "Coming soon" : "Maintenance"}</p>
      <p>{flag.message}</p>
    </section>
  ),
}));

import { FeatureGate } from "@/components/feature/FeatureGate";

afterEach(() => {
  cleanup();
  enabled = false;
});

describe("Clubs feature gate", () => {
  it("shows the coming-soon lock instead of Clubs content while disabled", () => {
    render(
      <FeatureGate feature="clubs">
        <div>The Clubs</div>
      </FeatureGate>,
    );

    expect(screen.getByRole("region", { name: /locked clubs/i })).toBeTruthy();
    expect(screen.getByText(/coming soon/i)).toBeTruthy();
    expect(screen.queryByText("The Clubs")).toBeNull();
  });

  it("renders Clubs content only when the flag is enabled", () => {
    enabled = true;
    render(
      <FeatureGate feature="clubs">
        <div>The Clubs</div>
      </FeatureGate>,
    );

    expect(screen.getByText("The Clubs")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /locked clubs/i })).toBeNull();
  });
});
