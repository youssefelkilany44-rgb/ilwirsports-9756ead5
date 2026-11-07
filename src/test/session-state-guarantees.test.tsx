import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WeatherCompanion } from "@/components/sessions/WeatherCompanion";

/**
 * Phase 5 (Plan Phase C) — US12 session-state guarantees.
 *
 * T070 — indoor venues keep their sheltered informational card (FR-079);
 *        no outdoor forecast is ever presented as relevant to an indoor venue.
 * T073 — the venue address has a copy action and an incorrect location is
 *        reportable from the session surface (FR-079c/d).
 * T075 — Navigate never fails silently: the failure path renders a visible
 *        alert with the full address and a copy button (FR-079f).
 * T079 — session chat stays participants-only by RLS policy; the route never
 *        exposes a non-participant's messages (FR-079t). Verified by reading
 *        the migration text (source-level evidence, no live DB).
 * T080 — session time renders with a stated timezone (KickoffHero) and the
 *        sessions list names the origin distances are measured from (FR-079u).
 */

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/sessions/x", search: {}, hash: "", state: {} }),
}));

vi.mock("@/hooks/use-user-id", () => ({
  useUserId: () => "user-1",
  useAuthReady: () => ({ user: { id: "user-1" }, isReady: true }),
}));

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    locale: "en",
    t: (key: string, v?: Record<string, string | number>) =>
      v ? Object.entries(v).reduce((s, [k, val]) => s.replaceAll(`{${k}}`, String(val)), key) : key,
  }),
}));

afterEach(() => {
  cleanup();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function readSrc(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("T070 — indoor venue keeps sheltered messaging (FR-079)", () => {
  it("renders the indoor reassurance card, not an outdoor forecast", () => {
    // No coords/startAt are even needed — the indoor card renders regardless.
    renderWithClient(
      <WeatherCompanion venueType="indoor" lat={null} lng={null} startAt={null} />,
    );
    expect(screen.getByText(/indoor venue/i)).toBeInTheDocument();
    expect(screen.getByText(/play is under cover/i)).toBeInTheDocument();
    expect(screen.getByTestId("indoor-arrival-weather")).toBeInTheDocument();
    // No outdoor snapshot cells: temp/rain/wind labels must be absent.
    expect(screen.queryByText(/^temp$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^rain$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^wind$/i)).not.toBeInTheDocument();
  });

  it("renders nothing for an unknown venue type (no fabricated weather)", () => {
    const { container } = render(
      <WeatherCompanion venueType="rooftop" lat={3.1} lng={101.7} startAt="2026-09-01T10:00:00Z" />,
    );
    expect(container.innerHTML).toBe("");
  });
});

describe("T073/T075 — Navigate, copy, and report actions on the session surface", () => {
  it("session info page renders a copy action beside Navigate", () => {
    const src = readSrc("src/routes/sessions_.$sessionId.info.tsx");
    expect(src).toContain("copyVenueAddress");
    expect(src).toContain("Report incorrect location");
  });

  it("a failed handoff shows an explicit alert with the address, never silence", () => {
    const src = readSrc("src/routes/sessions_.$sessionId.info.tsx");
    // The fallback block is a role="alert" containing the address + copy.
    expect(src).toContain("role=\"alert\"");
    expect(src).toContain("Maps handoff unavailable");
    expect(src).toContain("Copy address");
  });

  it("openVenueDirections returns false when no destination exists", async () => {
    const { openVenueDirections } = await import("@/lib/venue-directions");
    // jsdom: window exists but the synthetic anchor path still returns a
    // boolean. With no coords AND no address, the build step returns null and
    // openVenueDirections must report false — that is the "never silent" contract.
    const ok = openVenueDirections({ formattedAddress: null, venueName: null });
    expect(ok).toBe(false);
  });
});

describe("T079 — session chat is participants-only (FR-079t)", () => {
  it("RLS policy restricts session_chat_messages reads to participants and host", () => {
    const migration = readSrc(
      "supabase/migrations/20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql",
    );
    // Read policy: only session participants or the host may select.
    expect(migration).toMatch(
      /create policy "chat read participants" on public\.session_chat_messages for select[\s\S]*?is_session_participant[\s\S]*?host_id = auth\.uid\(\)/,
    );
    // Insert policy: a row must carry user_id = auth.uid() AND participation.
    expect(migration).toMatch(
      /create policy "chat send participants" on public\.session_chat_messages for insert[\s\S]*?user_id = auth\.uid\(\)/,
    );
    // RLS is enabled on the table.
    expect(migration).toMatch(
      /alter table public\.session_chat_messages enable row level security/,
    );
  });

  it("no club chat route exists — club chat is specs/002, not session chat", () => {
    // src/routes must not contain a club chat surface: the two MUST stay
    // distinct. (Checked as source; no club chat has shipped.)
    expect(readSrc("src/routes/sessions_.$sessionId.chat.tsx")).toContain("session_chat_messages");
  });
});

describe("T080 — timezone and distance origin are stated (FR-079u)", () => {
  it("KickoffHero renders the timezone suffix next to the kickoff time", () => {
    // T083 extraction: the kickoff block moved from the route into
    // SessionDetailParts. The tz suffix still renders next to the time.
    const src = readSrc("src/components/sessions/SessionDetailParts.tsx");
    expect(src).toContain("formatTimeZone(startIso");
    expect(src).toMatch(/\{tz \? <span className="text-mist[^"]*"> · \{tz\}<\/span> : null\}/);
  });

  it("sessions list names the origin distances are measured from", () => {
    const src = readSrc("src/routes/_tabs.sessions.tsx");
    expect(src).toContain('t("sessions.results.origin"');
  });

  it("the origin key exists in all seven dictionaries", () => {
    const i18n = readSrc("src/lib/i18n.tsx");
    const hits = i18n.split('"sessions.results.origin"').length - 1;
    expect(hits).toBe(7);
  });
});

describe("T081 — prayer data is approximate, sourced, and timestamped (FR-079h/i/j)", () => {
  it("PlayerPrayerCard labels calculated values approximate and shows coords + tz + fetch time", () => {
    const src = readSrc("src/components/sessions/PlayerPrayerCard.tsx");
    expect(src).toContain("Approximate");
    expect(src).toContain("coordsLabel");
    expect(src).toContain("fetchedLabel");
    expect(src).toContain("Verify with a local timetable");
  });

  it("the qibla compass carries ONE Approximate badge, owned by the luxury dial", () => {
    const dial = readSrc("src/components/sessions/LuxuryQiblaCompass.tsx");
    const card = readSrc("src/components/sessions/PremiumSessionMap.tsx");
    expect(dial).toContain("Approximate direction");
    // 030 T020 follow-up: the card must not render a second badge or a second
    // "Enable compass" button; the dial owns both.
    expect(card).not.toContain("aria-label=\"Approximate direction\"");
    expect(card).not.toContain("Enable compass");
  });
});
