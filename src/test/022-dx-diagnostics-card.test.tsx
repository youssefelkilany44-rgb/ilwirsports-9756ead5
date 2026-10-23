/**
 * 022 / lane DX / T150 — the diagnostics card renders a decision, not a number.
 *
 * A staff member should never have to know that "1240" is bad. The card states a
 * status, the threshold, and — when it fails — what it means and what to do.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { DiagnosticsCard, type DiagnosticCheck } from "@/components/staff/DiagnosticsCard";

// 022 W5: these components now read t() from useI18n. Pin the locale to English.
vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    useI18n: () => ({
      locale: "en",
      dir: "ltr",
      setLocale: () => {},
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
    }),
  };
});

// This suite does not rely on the global testing-library auto-cleanup: each test
// renders the same card, so a leaked DOM would make every query ambiguous.
afterEach(cleanup);

const okCheck: DiagnosticCheck = {
  name: "Sessions list loads",
  status: "ok",
  value: "412 ms",
  threshold: "under 800 ms",
};

const failCheck: DiagnosticCheck = {
  name: "Notification delivery",
  status: "fail",
  value: "7 stuck",
  threshold: "0 stuck",
  whatItMeans: "Queued notifications are not reaching anyone.",
  whatToDo: "Open Push diagnostics and re-run the drain.",
  errorText: "delivery_jobs: 7 queued older than 5 minutes",
};

describe("DiagnosticsCard", () => {
  it("shows a plain-language name, a status and a value with its threshold", () => {
    render(<DiagnosticsCard title="Home feed" checks={[okCheck]} />);
    expect(screen.getByText("Sessions list loads")).toBeTruthy();
    // One chip for the card summary and one for the row — both say "Working".
    expect(screen.getAllByText("Working")).toHaveLength(2);
    expect(screen.getByText(/412 ms/)).toBeTruthy();
    expect(screen.getByText(/good is under 800 ms/)).toBeTruthy();
  });

  it("answers 'what does this mean' and 'what do I do' only when it is not ok", () => {
    const { rerender } = render(<DiagnosticsCard title="Home feed" checks={[okCheck]} />);
    expect(screen.queryByText("What this means")).toBeNull();

    rerender(<DiagnosticsCard title="Home feed" checks={[failCheck]} />);
    expect(screen.getByText("What this means")).toBeTruthy();
    expect(screen.getByText(/not reaching anyone/)).toBeTruthy();
    expect(screen.getByText("What to do")).toBeTruthy();
    expect(screen.getByText(/re-run the drain/)).toBeTruthy();
  });

  it("takes the worst status for the card summary", () => {
    render(<DiagnosticsCard title="Home feed" checks={[okCheck, failCheck]} />);
    // Both chips plus the card header carry a status; the header must be "Failing".
    expect(screen.getAllByText("Failing").length).toBeGreaterThanOrEqual(2);
  });

  it("offers a copy button for the raw error", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<DiagnosticsCard title="Home feed" checks={[failCheck]} />);
    fireEvent.click(screen.getByText("Copy error"));
    expect(writeText).toHaveBeenCalledWith(failCheck.errorText);
  });

  it("says 'No data' instead of pretending an empty check list is healthy", () => {
    render(<DiagnosticsCard title="Home feed" checks={[]} />);
    expect(screen.getByText("No data")).toBeTruthy();
  });

  it("never renders a raw table or column name as the label", () => {
    render(<DiagnosticsCard title="Home feed" checks={[okCheck]} />);
    expect(screen.queryByText(/client_errors|store_paid_delivery_jobs|_cents/)).toBeNull();
  });
});
