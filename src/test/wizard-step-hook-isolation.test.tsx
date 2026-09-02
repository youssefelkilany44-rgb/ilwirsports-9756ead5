import { describe, it, expect } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { useState } from "react";
import { WizardShell, type WizardStep } from "@/lib/wizard/WizardShell";

/**
 * Regression: WizardShell called `current.render({ data, update })` as a plain
 * function, so every hook inside a step ran in WizardShell's own hook slots.
 * Two steps with different hook counts then produced a hook-order mismatch —
 * React throws, unmounts the tree, and the page goes blank with the server HTML
 * already painted. That is exactly what shipped to /clubs/new: SSR delivered the
 * step-1 markup, the client resumed a saved draft on step 2, and the body
 * emptied.
 *
 * Steps below deliberately have DIFFERENT hook counts, which is the shape that
 * used to crash.
 */
type Draft = { name?: string };

const labels = { stepOf: "STEP {n} OF {total}", back: "Back", next: "Next", submit: "Submit" };

function makeSteps(): WizardStep<Draft>[] {
  return [
    {
      title: "No hooks",
      render: () => <p>step-one-body</p>,
    },
    {
      title: "Two hooks",
      render: () => {
        const [a] = useState("a");
        const [b] = useState("b");
        return <p>{`step-two-body-${a}${b}`}</p>;
      },
    },
  ];
}

describe("WizardShell step hook isolation", () => {
  // No global auto-cleanup here, so unmount between cases or earlier renders stay
  // in document.body and every screen query matches twice.
  afterEach(() => cleanup());
  it("renders a step with zero hooks", () => {
    const { getByText } = render(
      <WizardShell<Draft>
        steps={makeSteps()} step={0} data={{}} update={() => {}}
        onNext={() => {}} onBack={() => {}} onSubmit={() => {}} submitting={false} labels={labels}
      />,
    );
    expect(getByText("step-one-body")).toBeTruthy();
    expect(getByText(/STEP 1 OF 2/)).toBeTruthy();
  });

  it("renders a step with more hooks than the previous step, without crashing", () => {
    // Under the old inline-call implementation this is the render that threw.
    const { getByText } = render(
      <WizardShell<Draft>
        steps={makeSteps()} step={1} data={{}} update={() => {}}
        onNext={() => {}} onBack={() => {}} onSubmit={() => {}} submitting={false} labels={labels}
      />,
    );
    expect(getByText("step-two-body-ab")).toBeTruthy();
    expect(getByText(/STEP 2 OF 2/)).toBeTruthy();
  });

  it("survives switching between steps of differing hook counts", () => {
    const { rerender, getByText, container } = render(
      <WizardShell<Draft>
        steps={makeSteps()} step={0} data={{}} update={() => {}}
        onNext={() => {}} onBack={() => {}} onSubmit={() => {}} submitting={false} labels={labels}
      />,
    );
    rerender(
      <WizardShell<Draft>
        steps={makeSteps()} step={1} data={{}} update={() => {}}
        onNext={() => {}} onBack={() => {}} onSubmit={() => {}} submitting={false} labels={labels}
      />,
    );
    expect(getByText("step-two-body-ab")).toBeTruthy();
    // And back again — the direction that shrinks the hook count.
    rerender(
      <WizardShell<Draft>
        steps={makeSteps()} step={0} data={{}} update={() => {}}
        onNext={() => {}} onBack={() => {}} onSubmit={() => {}} submitting={false} labels={labels}
      />,
    );
    expect(getByText("step-one-body")).toBeTruthy();
    // Never NaN, whatever the step.
    expect(container.textContent).not.toContain("NaN");
  });
});
