import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup } from "@testing-library/react";
import { WizardShell, type WizardStep } from "@/lib/wizard/WizardShell";

describe("T206 — WizardShell step label safety", () => {
  afterEach(() => {
    cleanup();
  });

  const dummySteps: WizardStep<{ name?: string }>[] = [
    {
      title: "Step 1 Title",
      render: () => React.createElement("div", null, "Step 1 Content"),
    },
    {
      title: "Step 2 Title",
      render: () => React.createElement("div", null, "Step 2 Content"),
    },
  ];

  const defaultProps = {
    steps: dummySteps,
    data: {},
    update: () => {},
    onNext: () => {},
    onBack: () => {},
    onSubmit: () => {},
    submitting: false,
    labels: {
      back: "Back",
      next: "Continue",
      submit: "Submit",
      stepOf: "Step {n} of {total}",
    },
  };

  it("renders 'Step 1 of 2' when step is 0", () => {
    const { container, getByText } = render(
      React.createElement(WizardShell, { ...defaultProps, step: 0 }),
    );
    expect(container.textContent).toContain("Step 1 of 2");
    expect(container.textContent).not.toContain("NaN");
    expect(getByText("Step 1 Title")).toBeDefined();
  });

  it("never renders 'NaN' when step is undefined", () => {
    const { container, getByText } = render(
      React.createElement(WizardShell, { ...defaultProps, step: undefined as unknown as number }),
    );
    expect(container.textContent).toContain("Step 1 of 2");
    expect(container.textContent).not.toContain("NaN");
    expect(getByText("Step 1 Title")).toBeDefined();
  });

  it("never renders 'NaN' when step is null", () => {
    const { container, getByText } = render(
      React.createElement(WizardShell, { ...defaultProps, step: null as unknown as number }),
    );
    expect(container.textContent).toContain("Step 1 of 2");
    expect(container.textContent).not.toContain("NaN");
    expect(getByText("Step 1 Title")).toBeDefined();
  });

  it("never renders 'NaN' when step is NaN", () => {
    const { container, getByText } = render(
      React.createElement(WizardShell, { ...defaultProps, step: NaN }),
    );
    expect(container.textContent).toContain("Step 1 of 2");
    expect(container.textContent).not.toContain("NaN");
    expect(getByText("Step 1 Title")).toBeDefined();
  });
});
