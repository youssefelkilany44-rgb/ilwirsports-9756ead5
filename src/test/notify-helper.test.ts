/**
 * Unit tests for the centralised notification helper preference gate.
 * The full notifyUsers() integration is exercised by the admin
 * "Send test notification" flow; this file pins the pure pref filter
 * so a regression in minimal-mode + category gating is caught instantly.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { allowsCategory } from "@/lib/notify.server";

const base = {
  id: "u1",
  notif_minimal_mode: false,
  notif_sessions: true,
  notif_clubs: true,
  notif_messages: true,
  notif_mentions: true,
  notif_nearby: true,
  notif_drops: true,
  notif_achievements: true,
};

describe("allowsCategory", () => {
  it("defaults to allow when prefs row is missing", () => {
    expect(allowsCategory(undefined, "sessions")).toBe(true);
    expect(allowsCategory(undefined, "drops")).toBe(true);
  });

  it("blocks the category when its toggle is false", () => {
    expect(allowsCategory({ ...base, notif_clubs: false }, "clubs")).toBe(false);
    expect(allowsCategory({ ...base, notif_drops: false }, "drops")).toBe(false);
  });

  it("respects minimal_mode by suppressing non-critical categories", () => {
    const min = { ...base, notif_minimal_mode: true };
    expect(allowsCategory(min, "drops")).toBe(false);
    expect(allowsCategory(min, "achievements")).toBe(false);
    expect(allowsCategory(min, "clubs")).toBe(false);
  });

  it("keeps critical categories in minimal_mode (messages/mentions/sessions)", () => {
    const min = { ...base, notif_minimal_mode: true };
    expect(allowsCategory(min, "messages")).toBe(true);
    expect(allowsCategory(min, "mentions")).toBe(true);
    expect(allowsCategory(min, "sessions")).toBe(true);
  });

  it("category toggle still wins inside minimal_mode for critical categories", () => {
    const min = { ...base, notif_minimal_mode: true, notif_messages: false };
    expect(allowsCategory(min, "messages")).toBe(false);
  });
});

it("only loads FCM tokens for recipients whose history row was newly inserted", () => {
  const source = readFileSync("src/lib/notify.server.ts", "utf8");
  const tokenLoad = source.slice(source.indexOf("// -------- Step 3: tokens"), source.indexOf("// -------- Step 3b:"));
  expect(tokenLoad).toContain('.in("user_id", Array.from(historyByUser.keys()))');
});
