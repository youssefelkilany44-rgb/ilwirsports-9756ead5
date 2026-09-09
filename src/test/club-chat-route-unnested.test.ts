import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Lane C P1: club chat shadowing. `clubs.$clubId.tsx` has NO <Outlet/>, so
 * the nested `clubs.$clubId.chat` route never rendered. The fix un-nests
 * the chat route (`clubs_.$clubId.chat`, same URL `/clubs/$clubId/chat`,
 * parent = root) matching `clubs_.$clubId.room` + the `sessions_` pattern.
 */
const NEW_FILE = "src/routes/clubs_.$clubId.chat.tsx";
const OLD_FILE = "src/routes/clubs.$clubId.chat.tsx";

describe("Lane C: club chat route is un-nested (shadowing fix)", () => {
  it("new un-nested route file exists, nested file is gone", () => {
    expect(existsSync(resolve(process.cwd(), NEW_FILE))).toBe(true);
    expect(existsSync(resolve(process.cwd(), OLD_FILE))).toBe(false);
  });

  it("route id is un-nested with the URL preserved", () => {
    const src = readFileSync(resolve(process.cwd(), NEW_FILE), "utf8");
    expect(src).toContain('createFileRoute("/clubs_/$clubId/chat")');
    expect(src).not.toContain('createFileRoute("/clubs/$clubId/chat")');
    // Same user-visible URL is produced by the un-nested route's path.
    const tree = readFileSync(resolve(process.cwd(), "src/routeTree.gen.ts"), "utf8");
    expect(tree).toContain("path: '/clubs/$clubId/chat'");
  });

  it("route reads params from its own route (no stale `from` id)", () => {
    const src = readFileSync(resolve(process.cwd(), NEW_FILE), "utf8");
    expect(src).toContain("Route.useParams()");
    expect(src).not.toContain('from: "/clubs/$clubId/chat"');
  });

  it("routeTree parents the chat under root (renders without an Outlet)", () => {
    const tree = readFileSync(resolve(process.cwd(), "src/routeTree.gen.ts"), "utf8");
    expect(tree).toContain("id: '/clubs_/$clubId/chat'");
    expect(tree).not.toContain("id: '/chat'");
    expect(tree).not.toContain("ClubsClubIdRouteWithChildren");
  });

  it("entry points still target the preserved fullPath (deep links intact)", () => {
    const section = readFileSync(
      resolve(process.cwd(), "src/components/clubs/detail/ClubChatSection.tsx"),
      "utf8",
    );
    expect(section).toContain('to="/clubs/$clubId/chat"');
    const inbox = readFileSync(resolve(process.cwd(), "src/routes/_tabs.chats.tsx"), "utf8");
    expect(inbox).toContain('to="/clubs/$clubId/chat"');
  });

  it("room wiring is preserved, not duplicated (single ClubChatSection mount)", () => {
    const room = readFileSync(
      resolve(process.cwd(), "src/routes/clubs_.$clubId.room.tsx"),
      "utf8",
    );
    const mounts = room.match(/<ClubChatSection/g) ?? [];
    expect(mounts).toHaveLength(1);
    expect(room).toContain('createFileRoute("/clubs_/$clubId/room")');
  });
});
