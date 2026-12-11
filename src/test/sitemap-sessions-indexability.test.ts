import { afterEach, describe, expect, it, vi } from "vitest";

const { read, report } = vi.hoisted(() => ({ read: vi.fn(), report: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => {
  const query = {
    select: () => query, eq: () => query, not: () => query,
    gt: () => query, order: () => query, range: read,
  };
  return query;
} }) }));
vi.mock("@/lib/error-reporter.server", () => ({ reportServerError: report, toReport: () => ({}) }));
import { Route } from "@/routes/sitemap-sessions[.]xml";

const get = (Route as unknown as { server: { handlers: { GET: () => Promise<Response> } } }).server.handlers.GET;
const session = (slug: string, title = "Community futsal", status = "scheduled", start_at = "2099-01-01T00:00:00Z") => ({
  id: slug, slug, title, status, start_at, updated_at: null,
});

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
function configure() {
  vi.stubEnv("SUPABASE_URL", "https://example.com");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "public-test-key");
}

describe("sessions sitemap page-head parity", () => {
  it("includes open and scheduled future sessions, excluding past, cancelled and QA titles", async () => {
    configure();
    read.mockResolvedValueOnce({ data: [
      session("scheduled"), session("open", "Community game", "open"),
      session("past", "Past game", "scheduled", "2000-01-01T00:00:00Z"),
      session("cancelled", "Cancelled game", "cancelled"),
      session("qa", "QA game"), session("test", "Test-match"), session("bracket", " [QA] game"),
      session("qa-slug", "Real community game"),
    ], error: null });
    const xml = await (await get()).text();
    expect(xml.match(/<url>/g)).toHaveLength(3);
    for (const slug of ["scheduled", "open", "qa-slug"]) expect(xml).toContain(`/session/${slug}</loc>`);
    for (const slug of ["past", "cancelled", "qa", "test", "bracket"]) expect(xml).not.toContain(`/session/${slug}</loc>`);
    expect(xml).not.toContain("<lastmod>");
  });

  it("paginates rather than returning a truncated sitemap", async () => {
    configure();
    read.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => session(`game-${i}`)), error: null });
    read.mockResolvedValueOnce({ data: [session("last-game")], error: null });
    const xml = await (await get()).text();
    expect(xml.match(/<url>/g)).toHaveLength(1001);
    expect(read).toHaveBeenNthCalledWith(1, 0, 999);
    expect(read).toHaveBeenNthCalledWith(2, 1000, 1999);
  });

  it("returns 503 instead of partial XML when a later page fails", async () => {
    configure();
    read.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => session(`game-${i}`)), error: null });
    read.mockResolvedValueOnce({ data: null, error: new Error("read failed") });
    expect((await get()).status).toBe(503);
    expect(report).toHaveBeenCalledOnce();
  });
});