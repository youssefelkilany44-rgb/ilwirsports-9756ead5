import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  ORGANIZER_REQUIRED_MESSAGE,
  assertCanOrganize,
  loadCanOrganize,
} from "@/lib/organizer-capability";

/** Minimal stand-ins for the two Supabase clients the gate reads through. */
function callerClient(isAdmin: boolean, rpcError = false) {
  return {
    rpc: async (name: string, args: Record<string, unknown>) => {
      expect(name).toBe("has_role");
      expect(args).toEqual({ _user_id: "u1", _role: "admin" });
      return rpcError ? { data: null, error: new Error("boom") } : { data: isAdmin, error: null };
    },
  };
}

function adminClient(opts: { canOrganize?: boolean | null; clubCount?: number } = {}) {
  return {
    from(table: string) {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { can_organize: opts.canOrganize ?? null },
              }),
            }),
          }),
        };
      }
      if (table === "clubs") {
        return {
          select: () => ({
            eq: async () => ({ count: opts.clubCount ?? 0 }),
          }),
        };
      }
      throw new Error("unexpected table " + table);
    },
  };
}

describe("loadCanOrganize", () => {
  it("lets an admin organize and says so", async () => {
    const gate = await loadCanOrganize(callerClient(true), adminClient(), "u1");
    expect(gate).toEqual({ canOrganize: true, isAdmin: true, reason: "admin" });
  });

  it("lets an approved organizer through without admin rights", async () => {
    const gate = await loadCanOrganize(
      callerClient(false),
      adminClient({ canOrganize: true }),
      "u1",
    );
    expect(gate).toEqual({ canOrganize: true, isAdmin: false, reason: "organizer" });
  });

  it("lets a club owner run their own club's competitions", async () => {
    const gate = await loadCanOrganize(callerClient(false), adminClient({ clubCount: 2 }), "u1");
    expect(gate).toEqual({ canOrganize: true, isAdmin: false, reason: "club_owner" });
  });

  it("refuses an ordinary signed-in account", async () => {
    const gate = await loadCanOrganize(callerClient(false), adminClient(), "u1");
    expect(gate).toEqual({ canOrganize: false, isAdmin: false, reason: "none" });
  });

  it("fails closed when the admin role check errors", async () => {
    // A failed has_role RPC must not read as "is admin".
    const gate = await loadCanOrganize(callerClient(true, true), adminClient(), "u1");
    expect(gate.isAdmin).toBe(false);
    expect(gate.canOrganize).toBe(false);
  });

  it("does not treat a falsy can_organize as permission", async () => {
    const gate = await loadCanOrganize(
      callerClient(false),
      adminClient({ canOrganize: false }),
      "u1",
    );
    expect(gate.canOrganize).toBe(false);
  });
});

describe("assertCanOrganize", () => {
  it("returns the capability when allowed", async () => {
    await expect(
      assertCanOrganize(callerClient(false), adminClient({ canOrganize: true }), "u1"),
    ).resolves.toMatchObject({ reason: "organizer" });
  });

  it("throws the organizer message when refused", async () => {
    await expect(
      assertCanOrganize(callerClient(false), adminClient(), "u1"),
    ).rejects.toThrow(ORGANIZER_REQUIRED_MESSAGE);
  });
});

/**
 * Ratchet, not a snapshot: it asserts the property (every competition-creating
 * handler consults the gate), so a NEW creation path added later fails here
 * instead of quietly reopening the bypass.
 */
describe("competition creation is gated everywhere", () => {
  const FILES = [
    "src/lib/leagues.functions.ts",
    "src/lib/tournaments.functions.ts",
    "src/lib/organizer.functions.ts",
  ];

  it("every create* competition server function consults the organizer gate", () => {
    for (const file of FILES) {
      const source = readFileSync(file, "utf8");
      const creators = source
        .split("\n")
        .filter((line) => /^export const create(League|Tournament|Organizer)/.test(line.trim()));
      expect(creators.length, file + " has no creation handlers").toBeGreaterThan(0);
      expect(
        source.includes("assertCanOrganize") || source.includes("loadCanOrganize"),
        file + " creates competitions without consulting the organizer gate",
      ).toBe(true);
    }
  });

  it("keeps the rule in one module rather than re-implementing it per file", () => {
    // The duplicated-schema class of bug: fixing one copy leaves the other live.
    for (const file of FILES) {
      const source = readFileSync(file, "utf8");
      expect(
        source.includes("async function loadCanOrganize"),
        file + " re-implements the organizer rule instead of importing it",
      ).toBe(false);
    }
  });
});
