/**
 * 026 T043 — Ask action state: cancel and retry, no fake timer.
 *
 * A slow action could only be waited out: `send` held `pending` for the whole
 * request with no way to stop, and a rejected action left the player with an
 * apology and no way to try again.
 *
 * The tests below pin three properties:
 *   1. `pending` follows the promise — still true while it is unsettled, false
 *      the moment it settles, and never flipped by a clock;
 *   2. cancel returns to idle without inventing an answer;
 *   3. a failure says it failed and the retry re-runs the same request.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderInLocale } from "@/test/support/locale-provider";

const { runAskActionFn } = vi.hoisted(() => ({ runAskActionFn: vi.fn() }));

vi.mock("@/lib/ask-ilwir/actions.functions", () => ({
  runAskActionFn,
  listAskActionsFn: vi.fn(async () => ({ actions: [], ids: [] })),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: any) =>
    select ? select({ location: { pathname: "/" } }) : "/",
  Link: ({ children, to, ...rest }: any) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
}));

import { FloatingAskPill } from "@/components/ask-ilwir/FloatingAskPill";

async function openPill() {
  renderInLocale(<FloatingAskPill />, "en");
  await new Promise((r) => setTimeout(r, 0));
  fireEvent.click(screen.getByRole("button", { name: /ask ilwir/i }));
  await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
}

async function ask(text: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: /send/i }));
}

const cancelButton = () => screen.queryByRole("button", { name: /cancel/i });

beforeEach(() => {
  runAskActionFn.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("026 T043 — pending follows the promise", () => {
  it("stays pending while the request is unsettled and clears when it settles", async () => {
    let resolve!: (v: unknown) => void;
    runAskActionFn.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );

    await openPill();
    await ask("show my profile");

    await waitFor(() => expect(cancelButton()).not.toBeNull());
    expect(screen.getByRole("button", { name: /send/i })).toHaveAttribute(
      "aria-busy",
      "true",
    );

    // Wall-clock time passing must not resolve anything.
    await new Promise((r) => setTimeout(r, 80));
    expect(cancelButton()).not.toBeNull();

    resolve({ ok: true, data: { display_name: "Yusuf", level: 4, xp_total: 120 } });
    await waitFor(() => expect(cancelButton()).toBeNull());
    expect(screen.getByRole("button", { name: /send/i })).toHaveAttribute(
      "aria-busy",
      "false",
    );
  });

  it("NEGATIVE CONTROL: no timer makes pending true on its own", async () => {
    await openPill();
    expect(cancelButton()).toBeNull();

    vi.useFakeTimers();
    vi.advanceTimersByTime(10_000);
    vi.useRealTimers();

    expect(cancelButton()).toBeNull();
    expect(runAskActionFn).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /send/i })).toHaveAttribute(
      "aria-busy",
      "false",
    );
  });
});

describe("026 T043 — cancel returns to idle and invents nothing", () => {
  it("stops waiting and adds no answer", async () => {
    // Never settles: the only way out is the cancel control.
    runAskActionFn.mockImplementation(() => new Promise(() => {}));

    await openPill();
    await ask("show my profile");
    await waitFor(() => expect(cancelButton()).not.toBeNull());

    fireEvent.click(cancelButton()!);

    await waitFor(() => expect(cancelButton()).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
    // The user's own words stay in the thread.
    expect(screen.getByText("show my profile")).toBeInTheDocument();
    // Nothing claims a result.
    expect(screen.queryByText(/Level/)).toBeNull();
  });

  it("NEGATIVE CONTROL: without the abort the run stays pending forever", async () => {
    runAskActionFn.mockImplementation(() => new Promise(() => {}));
    await openPill();
    await ask("show my profile");
    await waitFor(() => expect(cancelButton()).not.toBeNull());

    // Deliberately no click. This is the behaviour the cancel control removes.
    await new Promise((r) => setTimeout(r, 50));
    expect(cancelButton()).not.toBeNull();
  });
});

describe("026 T043 — a failure says so, and the retry re-runs it", () => {
  it("shows the error, then succeeds on retry with the same request", async () => {
    runAskActionFn.mockRejectedValueOnce(new Error("network down"));

    await openPill();
    await ask("show my profile");

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert").textContent).toMatch(/retry/i);
    // No plausible-looking answer was rendered.
    expect(screen.queryByText(/Level/)).toBeNull();

    runAskActionFn.mockResolvedValueOnce({
      ok: true,
      data: { display_name: "Yusuf", level: 4, xp_total: 120 },
    });
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => expect(screen.getByText(/Yusuf · Level 4/)).toBeInTheDocument());

    // The retry re-ran the same action, not a fresh prompt.
    expect(runAskActionFn).toHaveBeenCalledTimes(2);
    const [first, second] = runAskActionFn.mock.calls;
    expect(second[0].data).toEqual(first[0].data);
    // The error note is gone once the retry lands.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a failed action never becomes an assistant bubble", async () => {
    runAskActionFn.mockRejectedValueOnce(new Error("boom"));

    await openPill();
    await ask("show my profile");
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());

    // The only message in the thread is the player's own.
    const thread = screen.getByTestId("ask-thread-scroll");
    expect(thread.textContent).toContain("show my profile");
    expect(thread.textContent).not.toMatch(/Something went wrong reaching ILWIR/);
  });
});
