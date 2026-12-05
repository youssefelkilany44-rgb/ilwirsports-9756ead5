import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sanitizePushUrl } from "@/lib/safe-push-url";
import { buildFcmPayload } from "@/lib/fcm.server";

describe("sanitizePushUrl", () => {
  it.each([
    "/sessions/abc",
    "/store?x=1#top",
    "https://ilwirsports.app/sessions/1",
    "https://www.ilwirsports.app/blog/x",
  ])("allows %s", (u) => expect(sanitizePushUrl(u)).toBe(u));

  it.each([
    "https://evil.example/login",
    "https://ilwirsports.app.evil.example/",
    "https://evililwirsports.app/",
    "https://ilwirsports.app@evil.example/",
    "http://ilwirsports.app/",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "https://ilwirsports.app:8443/",
    "https://ilwirsports.app/a b",
    "",
    null,
    42,
  ])("rejects %s", (u) => expect(sanitizePushUrl(u as unknown)).toBeNull());
});

describe("push delivery", () => {
  it("drops an off-site url from the FCM payload", () => {
    const p = buildFcmPayload({
      token: "t",
      title: "a",
      body: "b",
      url: "https://evil.example/x",
    } as never);
    expect((p.message.data as Record<string, string>).url).toBeUndefined();
  });
  it("keeps an in-app url", () => {
    const p = buildFcmPayload({ token: "t", title: "a", body: "b", url: "/sessions/1" } as never);
    expect((p.message.data as Record<string, string>).url).toBe("/sessions/1");
  });
  it("service worker only opens same-origin targets", () => {
    const sw = readFileSync(join(__dirname, "../../public/firebase-messaging-sw.js"), "utf8");
    expect(sw).toContain("resolved.origin === self.location.origin");
  });
});
