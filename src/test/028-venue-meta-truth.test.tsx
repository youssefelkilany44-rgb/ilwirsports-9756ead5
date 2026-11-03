import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { VenueMeta } from "@/components/sessions/VenueMeta";

describe("venue metadata truth", () => {
  it("does not invent a new-venue or no-activity claim when no signals were supplied", () => {
    const view = render(<VenueMeta />);
    expect(view.container.textContent).not.toContain("New venue");
    expect(view.container.textContent).not.toContain("no activity");
  });

  it("still renders a badge when a real badge is supplied", () => {
    const view = render(<VenueMeta venue_badge="verified" />);
    expect(view.container.textContent).toMatch(/verified/i);
  });
});
