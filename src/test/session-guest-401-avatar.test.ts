import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

/**
 * 23 Dec 2026 — signed-out visitor on /sessions/<id>:
 *  - 5 server-function calls returned 401 because auth-only server fns fired
 *    without a signed-in viewer;
 *  - the guest preview had no host avatar;
 *  - the "Seat yourself" picker was shown to a viewer who had not joined.
 */
describe("signed-out session page: no auth-only server fn fires for guests", () => {
  it("getVenuePrayerContext is callable without a session (guests on public sessions)", () => {
    const src = read("src/lib/rsvp.functions.ts");
    const start = src.indexOf("export const getVenuePrayerContext");
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, src.indexOf(".handler(", start));
    expect(block).not.toMatch(/requireSupabaseAuth/);
    // The visibility check still runs through a caller-scoped client.
    const handler = src.slice(start, start + 2500);
    expect(handler).toMatch(/getRequest\(\)\?\.headers\.get\("authorization"\)/);
    expect(handler).toMatch(/from\("sessions"\)\s*\.select\("id"\)/);
  });

  it("SessionMvpBanner only reads MVP awards for a signed-in viewer", () => {
    const src = read("src/components/sessions/SessionMvpBanner.tsx");
    expect(src).toMatch(/enabled:\s*!!currentUserId/);
  });

  it("YourTeamCallout only reads fixtures when a viewer id exists", () => {
    const src = read("src/components/sessions/YourTeamCallout.tsx");
    expect(src).toMatch(/enabled:\s*!!sessionId && !!meId/);
  });

  it("useSessionMotivations is enabled only for a signed-in user", () => {
    const src = read("src/hooks/use-session-motivations.ts");
    expect(src).toMatch(/useAuth\(\)/);
    expect(src).toMatch(/enabled:\s*sessions\.length > 0 && !!user\?\.id/);
  });
});

describe("guest session preview shows the host's public avatar", () => {
  it("the public host server fn reads only a public, non-cancelled session", () => {
    const src = read("src/lib/public-session-host.functions.ts");
    expect(src).toMatch(/visibility !== "public"/);
    expect(src).toMatch(/status === "cancelled"/);
    expect(src).toMatch(/select\("display_name, avatar_url"\)/);
  });

  it("PublicSessionPreview renders the avatar next to the host name", () => {
    const src = read("src/components/sessions/PublicSessionPreview.tsx");
    expect(src).toMatch(/getPublicSessionHost/);
    expect(src).toMatch(/hostAvatarUrl/);
    expect(src).toMatch(/<img\s+src=\{hostAvatarUrl\}/);
  });
});

describe("Seat yourself is not offered before the viewer has joined", () => {
  it("HostSeatPicker checks participant membership on a session route and shows the join step", () => {
    const src = read("src/components/lineup/HostSeatPicker.tsx");
    expect(src).toMatch(/from\("session_participants"\)/);
    expect(src).toMatch(/status === "joined" \|\| status === "attended"/);
    expect(src).toMatch(/joinedState === "not_joined"/);
    expect(src).toMatch(/data-testid="host-seat-join-first"/);
    expect(src).toMatch(/Join this session first, then pick your team and position\./);
    // Choices stay disabled while membership is still unknown on a session route.
    expect(src).toMatch(/disabled=\{locked\}/);
  });
});
