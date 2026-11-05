/**
 * 030 P0 hotfix — remove the "YOUR POSITION" panel from the session DETAIL
 * page while keeping the underlying position data contract intact.
 *
 * The blue rectangle and the small blue "button"/"div" badges visible in the
 * owner's screenshot are the Lovable editor element-selection overlay, not app
 * CSS (the app's selected state uses emerald `--primary`). Removing the mount
 * removes what the overlay was highlighting.
 *
 * Deliberately a source-contract test: mounting the full route requires a live
 * router, server functions and an authorized session, and would test the
 * harness rather than this removal.
 */
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DETAIL = "src/routes/sessions.$sessionId.tsx";

describe("030 P0 — YOUR POSITION panel removed without losing position data", () => {
  it("the session detail route no longer imports or mounts PositionPicker", () => {
    const source = readFileSync(DETAIL, "utf8");
    expect(source).not.toContain("PositionPicker");
    expect(source).not.toContain("Your position");
  });

  it("still saves the viewer's position through the existing server contract", () => {
    const source = readFileSync(DETAIL, "utf8");
    expect(source).toContain("async function savePosition(");
    expect(source).toContain("setMySessionPosition");
    expect(source).toContain("setPosition({ data: { sessionId, position: pos } })");
    expect(source).toContain("position: pos");
  });

  it("the settings page keeps its own unrelated local position picker", () => {
    const settings = readFileSync("src/routes/settings.sports.tsx", "utf8");
    expect(settings).toContain("function PositionPicker");
  });

  it("the shared presentational component remains available for the lineup flow", () => {
    expect(existsSync("src/components/sessions/PositionPicker.tsx")).toBe(true);
  });
});
