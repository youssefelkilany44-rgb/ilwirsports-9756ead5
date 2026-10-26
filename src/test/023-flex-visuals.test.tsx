/**
 * Spec 023 T19 / FR-018 — Flex visuals (read-only).
 *
 * Real statuses come from the CHECK constraints:
 *  - flex_matches.status: proposed, accepted, attended, reported, confirmed, disputed, void
 *  - flex_match_results.status: pending_confirm, confirmed, disputed, auto_confirmed
 * Anything else is an unknown status and must render the neutral state.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", async (importOriginal) => {
  // Spec 023 T20: components translate through useI18n. Give the mock the real English copy so
  // assertions keep their English text.
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
import { cleanup, render, screen, within } from "@testing-library/react";
import { FlexHowItWorks } from "@/components/leagues/FlexHowItWorks";
import { FlexMatchPath, flexPathFor, FLEX_MATCH_STEPS } from "@/components/leagues/FlexMatchPath";
import { FlexHeadToHead } from "@/components/leagues/FlexHeadToHead";

const REAL_MATCH_STATUSES = [
  "proposed",
  "accepted",
  "attended",
  "reported",
  "confirmed",
  "disputed",
  "void",
] as const;

const REAL_RESULT_STATUSES = [
  "pending_confirm",
  "confirmed",
  "disputed",
  "auto_confirmed",
] as const;

afterEach(() => cleanup());

describe("flexPathFor — every real status maps to exactly one step", () => {
  it.each([
    ["proposed", 0],
    ["accepted", 1],
    ["attended", 2],
    ["reported", 3],
    ["confirmed", 4],
    ["disputed", 3],
    ["void", 0],
  ])("match status %s -> step %i", (status, step) => {
    const path = flexPathFor(status, null);
    expect(path).not.toBeNull();
    expect(path?.step).toBe(step);
  });

  it("covers every real match status", () => {
    for (const status of REAL_MATCH_STATUSES) {
      expect(flexPathFor(status, null), status).not.toBeNull();
    }
  });

  it.each([
    ["pending_confirm", 3, "active"],
    ["confirmed", 4, "done"],
    ["auto_confirmed", 4, "done"],
    ["disputed", 3, "disputed"],
  ])("result status %s -> step %i (%s)", (resultStatus, step, tone) => {
    const path = flexPathFor("reported", resultStatus);
    expect(path).toEqual({ step, tone });
  });

  it("every real result status maps to a step", () => {
    for (const status of REAL_RESULT_STATUSES) {
      expect(flexPathFor("reported", status), status).not.toBeNull();
    }
  });

  it("unknown match status is neutral (null), never a guessed step", () => {
    expect(flexPathFor("organizer_resolved", null)).toBeNull();
    expect(flexPathFor("weird_future_status", null)).toBeNull();
    expect(flexPathFor(null, null)).toBeNull();
    expect(flexPathFor(undefined, null)).toBeNull();
  });

  it("unknown result status is neutral even when the match status is real", () => {
    // organizer_resolved is shown in the route UI but is NOT in the DB CHECK, so it is not a real status here.
    expect(flexPathFor("reported", "organizer_resolved")).toBeNull();
  });
});

describe("FlexMatchPath render", () => {
  it.each(REAL_MATCH_STATUSES.map((s) => [s]))(
    "marks exactly one step current for %s",
    (status) => {
      const { container, unmount } = render(
        <FlexMatchPath matchStatus={status} resultStatus={null} />,
      );
      const current = container.querySelectorAll('[aria-current="step"]');
      if (status === "void") {
        expect(current.length).toBe(1);
        expect(container.textContent).toMatch(/void/i);
      } else {
        expect(current.length).toBe(1);
      }
      unmount();
    },
  );

  it("renders the neutral state for an unknown status with no current step", () => {
    const { container } = render(
      <FlexMatchPath matchStatus="organizer_resolved" resultStatus={null} />,
    );
    expect(container.querySelectorAll('[aria-current="step"]').length).toBe(0);
    expect(screen.getByRole("status")).toHaveTextContent(/not available yet/i);
  });

  it("renders one node per step in FLEX_MATCH_STEPS", () => {
    const { container } = render(<FlexMatchPath matchStatus="accepted" resultStatus={null} />);
    const list = container.querySelector("ol");
    expect(list).not.toBeNull();
    expect(within(list as HTMLElement).getAllByRole("listitem")).toHaveLength(
      FLEX_MATCH_STEPS.length,
    );
  });
});

describe("FlexHowItWorks render", () => {
  it("renders an ordered stepper with five steps", () => {
    const { container } = render(<FlexHowItWorks />);
    const list = container.querySelector("ol");
    expect(list).not.toBeNull();
    expect(within(list as HTMLElement).getAllByRole("listitem")).toHaveLength(5);
  });
});

describe("FlexHeadToHead render — only real numbers passed in", () => {
  it("shows the set scores it was given and the sets won derived from them", () => {
    render(
      <FlexHeadToHead
        nameA="Aisyah"
        nameB="Farid"
        sets={[
          { a: 6, b: 3 },
          { a: 4, b: 6 },
          { a: 7, b: 5 },
        ]}
        winnerSide="a"
      />,
    );
    expect(screen.getByText("Aisyah")).toBeInTheDocument();
    expect(screen.getByText("Farid")).toBeInTheDocument();
    expect(screen.getAllByText("6").length).toBeGreaterThan(0);
    expect(screen.getAllByText("7").length).toBeGreaterThan(0);
    // sets won: A 2, B 1
    expect(screen.getByTestId("h2h-sets-a")).toHaveTextContent("2");
    expect(screen.getByTestId("h2h-sets-b")).toHaveTextContent("1");
  });

  it("renders no score numbers when no sets were passed", () => {
    const { container } = render(
      <FlexHeadToHead nameA="Aisyah" nameB="Farid" sets={null} winnerSide={null} />,
    );
    expect(screen.getByText("Aisyah")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-testid^='h2h-set-']").length).toBe(0);
    expect(screen.getByTestId("h2h-sets-a")).toHaveTextContent("0");
  });
});
