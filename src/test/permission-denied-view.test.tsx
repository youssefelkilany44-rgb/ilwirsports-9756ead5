import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PermissionDeniedView } from "@/components/PermissionDeniedView";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: any) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
  // Component calls useNavigate() (added with the goBackOr back-button fix,
  // 131889c). Without this the hook is undefined and every render throws.
  useNavigate: () => vi.fn(),
}));

const track = vi.fn();
vi.mock("@/lib/analytics", () => ({
  track: (...args: unknown[]) => track(...args),
}));

beforeEach(() => track.mockClear());

function pgErr(message: string, code = "42501") {
  return Object.assign(new Error(message), { code });
}

describe("PermissionDeniedView — 42501 sub-cases", () => {
  it("renders Access Denied + Contact Support for generic 42501", () => {
    render(<PermissionDeniedView error={pgErr("permission denied for table sessions")} />);
    expect(screen.getByRole("heading", { name: /access denied/i })).toBeTruthy();
    expect(screen.getByTestId("permission-cta-support")).toBeTruthy();
    expect(screen.getByTestId("permission-cta-back")).toBeTruthy();
  });

  it("renders Members only + Join club CTA when user must be a member", () => {
    render(
      <PermissionDeniedView error={pgErr("User must be a member of this club")} clubId="abc" />,
    );
    expect(screen.getByRole("heading", { name: /members only/i })).toBeTruthy();
    const cta = screen.getByTestId("permission-cta-join-club");
    expect(cta.textContent?.toLowerCase()).toContain("join club");
  });

  it("renders Host only + Go back CTA for 'Only host can ...'", () => {
    render(<PermissionDeniedView error={pgErr("Only host can cancel this session")} />);
    expect(screen.getByRole("heading", { name: /host only/i })).toBeTruthy();
    expect(screen.getByTestId("permission-cta-host-back")).toBeTruthy();
  });

  it("renders Sign in + login CTA for 'User must be authenticated'", () => {
    render(<PermissionDeniedView error={pgErr("User must be authenticated")} />);
    expect(screen.getByRole("heading", { name: /sign in required/i })).toBeTruthy();
    const cta = screen.getByTestId("permission-cta-login") as HTMLAnchorElement;
    expect(cta.getAttribute("href")).toBe("/login");
  });

  it("emits analytics with the matched intent + route", () => {
    render(<PermissionDeniedView error={pgErr("Only host can edit")} resource="session" />);
    expect(track).toHaveBeenCalledWith(
      "data_error.permission_denied",
      expect.objectContaining({
        code: "PERMISSION_DENIED",
        intent: "host-only",
        resource: "session",
      }),
    );
  });
});
