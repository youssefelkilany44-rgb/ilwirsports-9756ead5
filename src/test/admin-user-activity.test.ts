/**
 * The admin hub showed only what ADMINS did. The owner asked to see what
 * USERS do. analytics_events already records it — the risk in surfacing it is
 * that `props` is free-form jsonb written from ~33 call sites, so rendering
 * it wholesale is how a stray email or token ends up on a screen.
 */
import { describe, expect, it } from "vitest";
import { summariseProps } from "@/lib/admin-user-activity.functions";

describe("summariseProps", () => {
  it("surfaces the known, safe keys", () => {
    expect(summariseProps({ channel: "whatsapp", sport: "futsal" })).toBe(
      "channel: whatsapp · sport: futsal",
    );
  });

  it("drops anything not on the allowlist", () => {
    // The point of an allowlist over a denylist: a new call site adding
    // props.email cannot leak it by default.
    const out = summariseProps({
      email: "someone@example.com",
      phone: "+60123456789",
      token: "abc123",
      access_token: "xyz",
      channel: "whatsapp",
    });
    expect(out).toBe("channel: whatsapp");
    expect(out).not.toContain("@");
    expect(out).not.toContain("60123456789");
    expect(out).not.toContain("abc123");
  });

  it("refuses long values even on allowlisted keys", () => {
    // A 400-character "reason" is not a label, and could carry anything.
    expect(summariseProps({ reason: "x".repeat(400) })).toBeNull();
  });

  it("only renders scalars", () => {
    expect(summariseProps({ channel: { nested: "object" } })).toBeNull();
    expect(summariseProps({ sport: ["a", "b"] })).toBeNull();
  });

  it("caps how much it shows", () => {
    const out = summariseProps({
      channel: "a",
      aspect: "b",
      sport: "c",
      city: "d",
      tier: "e",
    });
    expect(out!.split("·").length).toBeLessThanOrEqual(3);
  });

  it("handles the shapes a jsonb column really returns", () => {
    expect(summariseProps(null)).toBeNull();
    expect(summariseProps(undefined)).toBeNull();
    expect(summariseProps({})).toBeNull();
    expect(summariseProps([])).toBeNull();
    expect(summariseProps("a string")).toBeNull();
    expect(summariseProps(42)).toBeNull();
  });

  it("skips null and empty values rather than printing them", () => {
    expect(summariseProps({ channel: null, sport: "", city: "  ", tier: "pro" })).toBe("tier: pro");
  });

  it("keeps booleans and numbers, which are legitimate labels", () => {
    expect(summariseProps({ step: 3, result: true })).toBe("step: 3 · result: true");
  });
});

describe("the feed is admin-gated and reads only granted profile columns", () => {
  const read = async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    return readFileSync(
      path.resolve(__dirname, "..", "lib", "admin-user-activity.functions.ts"),
      "utf8",
    );
  };

  it("re-checks the admin role rather than trusting RLS alone", async () => {
    const src = await read();
    expect(src).toContain('_role: "admin"');
    expect(src).toContain("Forbidden: admin role required");
  });

  it("never selects a revoked profiles column", async () => {
    // profiles grants are the security boundary; selecting an ungranted
    // column rejects the whole query and also risks exposing it.
    const src = await read();
    const select = src.slice(src.indexOf('.from("profiles")'), src.indexOf('.in("id", ids)'));
    for (const col of ["email", "phone", "bank", "country", "ic_number"]) {
      expect(select, `profiles select must not include ${col}`).not.toContain(col);
    }
  });

  it("performs no writes", async () => {
    const src = await read();
    for (const verb of [".insert(", ".update(", ".delete(", ".upsert("]) {
      expect(src, `activity reader must not ${verb}`).not.toContain(verb);
    }
  });
});
