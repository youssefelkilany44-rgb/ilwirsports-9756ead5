/**
 * Spec 024 T048 (US7, FR-029, FR-030, SC-007): /leagues/new is gated by the server's answer.
 * Switch OFF: "Leagues are created by ILWIR", a contact path, and no form. Switch ON: the form, which saves a
 * pending league. The page never decides eligibility itself; it renders the policy the server returns.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType, ReactNode } from "react";
import { LocaleStoreProvider } from "@/lib/i18n";

const serverFns = vi.hoisted(() => ({
  getClubLeaguePolicy: vi.fn(),
  createClubLeague: vi.fn(),
}));

vi.mock("@/lib/leagues/club-league-create.functions", () => serverFns);
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({
    ...options,
    useSearch: () => ({ clubId: undefined, clubIdInvalid: false }),
  }),
  useNavigate: () => vi.fn(),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => "user-1" }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/auth/SignInToContinue", () => ({ SignInToContinue: () => <p>Sign in</p> }));

import { Route } from "@/routes/leagues.new";

function EnWrapper({ children }: { children: ReactNode }) {
  return <LocaleStoreProvider initial="en">{children}</LocaleStoreProvider>;
}

function renderPage() {
  const Page = (Route as unknown as { component: ComponentType }).component;
  return render(<Page />, { wrapper: EnWrapper });
}

beforeEach(() => {
  serverFns.createClubLeague.mockResolvedValue({ id: "league-1" });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("/leagues/new with the switch OFF (T048, FR-029)", () => {
  beforeEach(() => {
    serverFns.getClubLeaguePolicy.mockResolvedValue({ canCreate: false, reason: "flag_off" });
  });

  it("says leagues are created by ILWIR, with a contact path, and shows no form", async () => {
    const { container } = renderPage();
    expect(
      await screen.findByRole("heading", { name: /Leagues are created by ILWIR/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /contact/i })).toHaveAttribute("href", "/contact");
    expect(container.querySelector("input, textarea")).toBeNull();
    expect(screen.queryByRole("button", { name: /create/i })).toBeNull();
  });

  it("saves nothing", async () => {
    renderPage();
    await screen.findByRole("heading", { name: /Leagues are created by ILWIR/ });
    expect(serverFns.createClubLeague).not.toHaveBeenCalled();
  });
});

describe("/leagues/new with the switch ON for an eligible caller (T048, FR-030)", () => {
  beforeEach(() => {
    serverFns.getClubLeaguePolicy.mockResolvedValue({ canCreate: true, reason: null });
  });

  it("shows the create form and no ILWIR-only message", async () => {
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector("input")).not.toBeNull());
    expect(screen.queryByText(/Leagues are created by ILWIR/)).toBeNull();
  });

  it("submits the name, sport and city to the gated server function", async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector("input")).not.toBeNull());

    const inputs = container.querySelectorAll("input");
    await user.type(inputs[0], "Pasir Panjang Futsal");
    await user.type(inputs[1], "Singapore");
    await user.click(screen.getByRole("button", { name: "futsal" }));
    await user.click(screen.getByRole("button", { name: /create/i }));

    await waitFor(() =>
      expect(serverFns.createClubLeague).toHaveBeenCalledWith({
        data: {
          name: "Pasir Panjang Futsal",
          sport: "futsal",
          city: "Singapore",
          description: null,
          club_id: null,
        },
      }),
    );
  });
});

describe("/leagues/new while the policy loads", () => {
  it("shows a loading state and no form", () => {
    serverFns.getClubLeaguePolicy.mockReturnValue(new Promise(() => {}));
    const { container } = renderPage();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(container.querySelector("input")).toBeNull();
    expect(within(container as HTMLElement).queryByRole("heading", { name: /ILWIR/ })).toBeNull();
  });
});
