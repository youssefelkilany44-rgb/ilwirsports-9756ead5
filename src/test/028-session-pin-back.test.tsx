// @vitest-environment happy-dom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  useRouter: () => ({ navigate }),
}));
vi.mock("@/components/sessions/DropPinPanel", () => ({
  DropPinPanel: ({ onClose }: { onClose: () => void }) => (
    <button type="button" onClick={onClose}>Close pin</button>
  ),
}));

import { Route } from "@/routes/sessions.new.pin";

const PinRoute = (Route as unknown as { options: { component: React.ComponentType } }).options.component;

describe("session creation pin back navigation", () => {
  beforeEach(() => {
    navigate.mockReset();
    sessionStorage.clear();
    window.history.pushState({}, "", "/outside-entry");
    window.history.pushState({}, "", "/sessions/new/pin");
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("returns inside session creation even when browser history has other pages", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    render(<PinRoute />);
    fireEvent.click(screen.getByRole("button", { name: "Close pin" }));
    expect(back).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith({ to: "/sessions/new" });
  });

  it("does not navigate to an untrusted saved handoff path", () => {
    sessionStorage.setItem("ilwir.pinReturnTo", JSON.stringify({ path: "https://elsewhere.example/", name: "" }));
    render(<PinRoute />);
    fireEvent.click(screen.getByRole("button", { name: "Close pin" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/sessions/new" });
  });
});
