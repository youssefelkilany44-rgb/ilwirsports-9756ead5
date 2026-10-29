/**
 * 026 T038 — Ask-open deep link (MSG-FR-10 / ORL D2).
 *
 * `src/routes/ask-ilwir.tsx` had no `validateSearch`, so a link that says
 * "open the assistant" only worked if the pill was already mounted and the
 * player clicked. A cold load ignored it.
 *
 * The negative control is the one that matters: an unknown `chat` value must
 * leave the sheet shut. A stale campaign link should not open a panel the
 * player did not ask for.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderInLocale } from "@/test/support/locale-provider";
import { parseAskDeepLink, validateAskSearch } from "@/lib/ask-ilwir/deep-link";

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

function setUrl(search: string) {
  window.history.replaceState({}, "", `/${search}`);
}

beforeEach(() => {
  setUrl("");
  window.localStorage.clear();
});

afterEach(cleanup);

describe("026 T038 — parsing the link", () => {
  it("opens only for chat=open", () => {
    expect(parseAskDeepLink("?chat=open").open).toBe(true);
    expect(parseAskDeepLink("chat=open").open).toBe(true);
    expect(parseAskDeepLink("?chat=open&setup=assistant").open).toBe(true);
  });

  it("stays shut for closed, absent and unknown values", () => {
    expect(parseAskDeepLink("?chat=closed").open).toBe(false);
    expect(parseAskDeepLink("").open).toBe(false);
    expect(parseAskDeepLink(null).open).toBe(false);
    // NEGATIVE CONTROL: a stale or mistyped value is not an instruction.
    expect(parseAskDeepLink("?chat=OPEN").open).toBe(false);
    expect(parseAskDeepLink("?chat=banana").open).toBe(false);
    expect(parseAskDeepLink("?chat=").open).toBe(false);
  });

  it("recognises the setup target", () => {
    expect(parseAskDeepLink("?setup=assistant").setup).toBe(true);
    expect(parseAskDeepLink("?setup=other").setup).toBe(false);
  });

  it("the route validator agrees with the parser and never throws", () => {
    expect(validateAskSearch({ chat: "open" })).toEqual({ chat: "open" });
    expect(validateAskSearch({ chat: "closed" })).toEqual({ chat: "closed" });
    expect(validateAskSearch({ setup: "assistant" })).toEqual({ setup: "assistant" });
    // NEGATIVE CONTROL: junk is dropped, and the result is still `{}` so a
    // plain <Link to="/ask-ilwir"> needs no search param.
    expect(validateAskSearch({ chat: "banana" })).toEqual({});
    expect(validateAskSearch({})).toEqual({});
    expect(validateAskSearch({ chat: 42, setup: null })).toEqual({});
  });
});

describe("026 T038 — a cold load with ?chat=open renders the thread", () => {
  it("opens the sheet without any click", async () => {
    setUrl("?chat=open");
    renderInLocale(<FloatingAskPill />, "en");

    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    // The entry button is gone because the sheet is open.
    expect(screen.queryByRole("button", { name: /^ask ilwir$/i })).toBeNull();
  });

  it("NEGATIVE CONTROL: ?chat=banana leaves the pill shut", async () => {
    setUrl("?chat=banana");
    renderInLocale(<FloatingAskPill />, "en");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /ask ilwir/i })).toBeInTheDocument(),
    );
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("a plain load still requires the tap", async () => {
    setUrl("");
    renderInLocale(<FloatingAskPill />, "en");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /ask ilwir/i })).toBeInTheDocument(),
    );
    expect(screen.queryByRole("textbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /ask ilwir/i }));
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
  });
});
