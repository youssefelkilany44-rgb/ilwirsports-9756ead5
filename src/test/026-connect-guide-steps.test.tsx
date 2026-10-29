/**
 * 026 T039 — the shared renderer both connect surfaces use.
 *
 * Split from `026-connect-guide-parity.test.ts` only because JSX needs a
 * `.tsx` file; the model and the route assertions stay in the row's named
 * file.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import {
  PLAN_DISCLAIMER,
  buildConnectGuide,
  connectStepIds,
  type ConsentRead,
} from "@/lib/ask-ilwir/connect-guide";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: any) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
}));

import { ConnectGuideSteps } from "@/components/connect/ConnectGuideSteps";

const OK_CONNECTED: ConsentRead = { status: "ok", connected: true };
const OK_NOT_CONNECTED: ConsentRead = { status: "ok", connected: false };
const FAILED: ConsentRead = { status: "failed", reason: "network" };

afterEach(cleanup);

describe("026 T039 — the shared renderer", () => {
  function idsInOrder() {
    return Array.from(document.querySelectorAll("[data-step-id]")).map((el) =>
      el.getAttribute("data-step-id"),
    );
  }

  it("renders the same ids, in the same order, for both platforms", () => {
    render(<ConnectGuideSteps guide={buildConnectGuide("chatgpt", OK_NOT_CONNECTED)} />);
    const chatgpt = idsInOrder();
    cleanup();
    render(<ConnectGuideSteps guide={buildConnectGuide("claude", OK_NOT_CONNECTED)} />);
    const claude = idsInOrder();

    expect(chatgpt).toEqual(claude);
    expect(chatgpt).toEqual(connectStepIds("chatgpt"));
  });

  it("shows the manual fallback when the read failed", () => {
    render(<ConnectGuideSteps guide={buildConnectGuide("claude", FAILED)} />);
    expect(screen.getByTestId("connect-manual-fallback")).toHaveTextContent(
      /couldn't read your connection status/i,
    );
  });

  it("NEGATIVE CONTROL: no fallback when the read succeeded", () => {
    render(<ConnectGuideSteps guide={buildConnectGuide("claude", OK_CONNECTED)} />);
    expect(screen.queryByTestId("connect-manual-fallback")).toBeNull();
  });

  it("admits plan dependence instead of promising the menu", () => {
    render(<ConnectGuideSteps guide={buildConnectGuide("chatgpt", OK_NOT_CONNECTED)} />);
    expect(screen.getByText(PLAN_DISCLAIMER)).toBeInTheDocument();
    expect(screen.getByText(/plan dependent/i)).toBeInTheDocument();
  });

  it("offers a per-step control only on the approve step", () => {
    const seen: string[] = [];
    render(
      <ConnectGuideSteps
        guide={buildConnectGuide("claude", OK_NOT_CONNECTED)}
        onStepAction={(_p, id) => seen.push(id)}
      />,
    );
    expect(screen.getAllByRole("button", { name: /mark done/i })).toHaveLength(1);
    screen.getByRole("button", { name: /mark done/i }).click();
    expect(seen).toEqual(["approve"]);
  });
});
