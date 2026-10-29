/**
 * 026 T044 — self-only sporting snapshot read (MSG-FR-09 / ORL C2).
 *
 * `ai_coach_snapshots` is a real table with `user_id`, `payload`,
 * `generated_at`. Nothing read it. This file is the read half; *generation*
 * stays owner-gated (provider + retention decision), which is why every state
 * below has to be honest about there being no snapshot.
 *
 * Two rules carry the security weight:
 *   1. the actor is the authenticated session, never a request parameter —
 *      `resolveActorId` refuses a payload that names anyone else, before any
 *      query is issued;
 *   2. the payload is allowlisted, so a future generator writing a private
 *      field cannot leak it into the UI by accident.
 */
import { describe, it, expect, vi } from "vitest";
import {
  SNAPSHOT_KEYS,
  SNAPSHOT_STALE_MS,
  parseSnapshotRow,
  readOwnSnapshot,
  resolveActorId,
  SNAPSHOT_INPUT_SCHEMA,
} from "@/lib/companion-snapshot";

const NOW = Date.parse("2026-10-29T12:00:00Z");
const fresh = () => new Date(NOW - 60_000).toISOString();
const old = () => new Date(NOW - SNAPSHOT_STALE_MS - 86_400_000).toISOString();

function fakeDb(row: unknown) {
  const eq = vi.fn(() => ({ maybeSingle: async () => ({ data: row, error: null }) }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { db: { from } as any, from, select, eq };
}

describe("026 T044 — the actor is the session, not the request", () => {
  it("uses the authenticated id when no id is supplied", () => {
    expect(resolveActorId({}, "self")).toBe("self");
    expect(resolveActorId(undefined, "self")).toBe("self");
  });

  it("accepts a matching id", () => {
    expect(resolveActorId({ user_id: "self" }, "self")).toBe("self");
  });

  it("REFUSES another user's id", () => {
    expect(() => resolveActorId({ user_id: "other" }, "self")).toThrow(/another user/i);
  });

  it("refuses when there is no authenticated actor", () => {
    expect(() => resolveActorId({}, null)).toThrow(/sign/i);
    expect(() => resolveActorId({}, undefined)).toThrow(/sign/i);
    expect(() => resolveActorId({}, "")).toThrow(/sign/i);
  });

  it("NEGATIVE CONTROL: a forged id is not silently ignored", () => {
    // Silently ignoring would still query the right row — but it would hide a
    // caller trying to read someone else, which is worth refusing loudly.
    let reached = false;
    try {
      resolveActorId({ user_id: "someone-else" }, "self");
      reached = true;
    } catch {
      /* expected */
    }
    expect(reached).toBe(false);
  });
});

describe("026 T044 — a forged actor cannot even be expressed", () => {
  it("the request schema is empty and strict", () => {
    expect(SNAPSHOT_INPUT_SCHEMA.safeParse({}).success).toBe(true);
    expect(SNAPSHOT_INPUT_SCHEMA.safeParse({ user_id: "other" }).success).toBe(false);
    expect(SNAPSHOT_INPUT_SCHEMA.safeParse({ userId: "other" }).success).toBe(false);
  });

  it("NEGATIVE CONTROL: a permissive schema would accept the forgery", () => {
    // z.object({}) alone strips unknown keys and reports success — which is
    // exactly why the schema is `.strict()`.
    const permissive = (SNAPSHOT_INPUT_SCHEMA as unknown as { _def: { unknownKeys: string } })
      ._def.unknownKeys;
    expect(permissive).toBe("strict");
  });
});

describe("026 T044 — the query is scoped before it is issued", () => {
  it("asks for the actor's own row and nothing else", async () => {
    const { db, from, select, eq } = fakeDb({
      user_id: "self",
      payload: { headline: "Steady week" },
      generated_at: fresh(),
    });

    await readOwnSnapshot(db, "self", NOW);

    expect(from).toHaveBeenCalledWith("ai_coach_snapshots");
    expect(select).toHaveBeenCalledTimes(1);
    expect(eq).toHaveBeenCalledWith("user_id", "self");
  });

  it("issues no query at all without an actor", async () => {
    const { db, from } = fakeDb(null);
    await expect(readOwnSnapshot(db, "", NOW)).rejects.toThrow(/sign/i);
    expect(from).not.toHaveBeenCalled();
  });

  it("returns `none` for a missing row rather than throwing", async () => {
    const { db } = fakeDb(null);
    await expect(readOwnSnapshot(db, "self", NOW)).resolves.toEqual({ state: "none" });
  });
});

describe("026 T044 — parsing is honest about what it has", () => {
  it("returns ok for a fresh, well-formed row", () => {
    const view = parseSnapshotRow(
      { user_id: "self", payload: { headline: "Steady week", streak_days: 4 }, generated_at: fresh() },
      NOW,
    );
    expect(view.state).toBe("ok");
    if (view.state !== "ok") return;
    expect(view.data).toEqual({ headline: "Steady week", streak_days: 4 });
  });

  it("labels a stale row and says how old it is", () => {
    const view = parseSnapshotRow(
      { user_id: "self", payload: { headline: "Old news" }, generated_at: old() },
      NOW,
    );
    expect(view.state).toBe("stale");
    if (view.state !== "stale") return;
    expect(view.ageDays).toBeGreaterThan(7);
  });

  it("calls a non-object payload malformed", () => {
    expect(parseSnapshotRow({ payload: "not an object", generated_at: fresh() }, NOW).state).toBe(
      "malformed",
    );
    expect(parseSnapshotRow({ payload: null, generated_at: fresh() }, NOW).state).toBe("malformed");
  });

  it("calls a payload with no allowlisted key malformed", () => {
    const view = parseSnapshotRow(
      { payload: { something_else: 1 }, generated_at: fresh() },
      NOW,
    );
    expect(view.state).toBe("malformed");
    if (view.state !== "malformed") return;
    expect(view.reason).toMatch(/no known/i);
  });

  it("calls an unparseable timestamp malformed", () => {
    const view = parseSnapshotRow({ payload: { headline: "x" }, generated_at: "not-a-date" }, NOW);
    expect(view.state).toBe("malformed");
  });

  it("drops keys outside the allowlist", () => {
    const view = parseSnapshotRow(
      {
        payload: { headline: "Steady", secret_note: "private", email: "a@b.c" },
        generated_at: fresh(),
      },
      NOW,
    );
    expect(view.state).toBe("ok");
    if (view.state !== "ok") return;
    expect(Object.keys(view.data).sort()).toEqual(["headline"]);
  });

  it("NEGATIVE CONTROL: a user_id planted in the payload is dropped", () => {
    const view = parseSnapshotRow(
      { payload: { headline: "x", user_id: "someone-else" }, generated_at: fresh() },
      NOW,
    );
    expect(view.state).toBe("ok");
    if (view.state !== "ok") return;
    expect(view.data).not.toHaveProperty("user_id");
  });

  it("declares a non-empty allowlist with no identity or contact fields", () => {
    expect(SNAPSHOT_KEYS.length).toBeGreaterThan(0);
    for (const k of SNAPSHOT_KEYS) {
      expect(k).not.toMatch(/user|email|phone|name|address/i);
    }
  });
});
