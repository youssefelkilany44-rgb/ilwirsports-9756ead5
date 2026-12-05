/**
 * Vitest coverage for acceptAdminInvite error categorization.
 *
 * Mocks supabaseAdmin so we can deterministically drive each invite state:
 *   - INVITE_NOT_FOUND       — no row matches the token
 *   - INVITE_USED            — row.used_at is set
 *   - INVITE_EXPIRED         — row.expires_at < now
 *   - INVITE_EMAIL_MISMATCH  — user email ≠ invite.email
 *   - INVITE_EMAIL_UNVERIFIED — user email matches but is not verified
 *     (security: an auto-confirmed sign-up must not be enough to claim a
 *     staff role from a leaked invite link)
 *   - happy path             — returns { ok: true, role }
 *
 * The error `code` field is the contract the invite route + the E2E spec
 * depend on. Guarding it at the unit level means we don't have to spin up
 * a live DB to catch a regression.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type InviteRow = {
  id: string;
  token: string;
  email: string;
  role: string;
  used_at: string | null;
  used_by: string | null;
  expires_at: string;
};

let invitesById: Record<string, InviteRow> = {};
let invitesByToken: Record<string, InviteRow> = {};
let userById: Record<
  string,
  { id: string; email: string; email_confirmed_at: string | null } | null
> = {};
let userRolesInserts: any[] = [];
let inviteUpdates: any[] = [];

function makeInvitesQuery() {
  let mode: "select" | "update" = "select";
  let updates: any = null;
  let whereToken: string | null = null;
  let whereId: string | null = null;
  const applyUpdate = () => {
    const row = whereId ? invitesById[whereId] : null;
    if (row && updates) Object.assign(row, updates);
    inviteUpdates.push({ id: whereId, ...updates });
    return { data: row ?? null, error: null };
  };
  const q: any = {
    select: () => q,
    update: (vals: any) => {
      mode = "update";
      updates = vals;
      return q;
    },
    eq: (col: string, val: string) => {
      if (col === "token") whereToken = val;
      if (col === "id") whereId = val;
      return q;
    },
    maybeSingle: async () => {
      if (mode === "update") return applyUpdate();
      const row = whereToken ? invitesByToken[whereToken] : null;
      return { data: row ?? null, error: null };
    },
    // The update path awaits `.eq(...)` directly without `.maybeSingle()`.
    then: (resolve: any, reject: any) => {
      if (mode === "update") return Promise.resolve(applyUpdate()).then(resolve, reject);
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    },
  };
  return q;
}

function makeUserRolesQuery() {
  let inserted: any = null;
  const q: any = {
    insert: (vals: any) => {
      inserted = vals;
      userRolesInserts.push(vals);
      return q;
    },
    select: () => q,
    maybeSingle: async () => ({ data: inserted, error: null }),
  };
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "admin_invites") return makeInvitesQuery();
      if (table === "user_roles") return makeUserRolesQuery();
      // Catch-all so unrelated module-load probes don't crash.
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        insert: () => ({
          select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
        update: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
    },
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: userById[id] ?? null },
          error: null,
        }),
        listUsers: async () => ({ data: { users: [] }, error: null }),
      },
    },
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { _types: undefined, server: () => ({}) },
}));

// Fresh-chain stub — avoids validator leakage across server fns inside
// admin.functions.ts (the same trick admin-venue-signals-access.test.ts uses).
vi.mock("@tanstack/react-start", () => {
  const createServerFn = () => {
    const chain: any = {
      _validator: null,
      middleware: () => chain,
      inputValidator: (v: any) => {
        chain._validator = v;
        return chain;
      },
      handler:
        (fn: any) =>
        (args: any = {}) =>
          fn({
            data: chain._validator ? chain._validator(args.data ?? {}) : args.data,
            context: args.context ?? { userId: "user-1", supabase: {} },
          }),
    };
    return chain;
  };
  return { createServerFn };
});

function seedInvite(over: Partial<InviteRow> = {}): InviteRow {
  const inv: InviteRow = {
    id: "inv-1",
    token: "valid-token-1234",
    email: "invitee@example.com",
    role: "admin",
    used_at: null,
    used_by: null,
    expires_at: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
    ...over,
  };
  invitesById[inv.id] = inv;
  invitesByToken[inv.token] = inv;
  return inv;
}

async function callAccept(token: string, userId = "user-1") {
  const mod: any = await import("@/lib/admin.functions");
  return mod.acceptAdminInvite({ data: { token }, context: { userId, supabase: {} } });
}

beforeEach(() => {
  invitesById = {};
  invitesByToken = {};
  userById = {
    "user-1": {
      id: "user-1",
      email: "invitee@example.com",
      email_confirmed_at: "2026-01-01T00:00:00Z",
    },
  };
  userRolesInserts = [];
  inviteUpdates = [];
});

describe("acceptAdminInvite — categorized error codes", () => {
  it("INVITE_NOT_FOUND when token has no matching row", async () => {
    await expect(callAccept("ghost-token-1234")).rejects.toMatchObject({
      code: "INVITE_NOT_FOUND",
    });
  });

  it("INVITE_USED when used_at is set", async () => {
    seedInvite({ used_at: new Date().toISOString(), used_by: "someone-else" });
    await expect(callAccept("valid-token-1234")).rejects.toMatchObject({
      code: "INVITE_USED",
    });
  });

  it("INVITE_EXPIRED when expires_at is in the past", async () => {
    seedInvite({ expires_at: new Date(Date.now() - 60_000).toISOString() });
    await expect(callAccept("valid-token-1234")).rejects.toMatchObject({
      code: "INVITE_EXPIRED",
    });
  });

  it("INVITE_EMAIL_MISMATCH when signed-in email ≠ invite.email", async () => {
    seedInvite({ email: "someone-else@example.com" });
    await expect(callAccept("valid-token-1234")).rejects.toMatchObject({
      code: "INVITE_EMAIL_MISMATCH",
    });
  });

  it("INVITE_EMAIL_UNVERIFIED when the matching email is not verified", async () => {
    seedInvite();
    userById["user-1"] = {
      id: "user-1",
      email: "invitee@example.com",
      email_confirmed_at: null,
    };
    await expect(callAccept("valid-token-1234")).rejects.toMatchObject({
      code: "INVITE_EMAIL_UNVERIFIED",
    });
    // The attack path: no role may be inserted for an unproven address.
    expect(userRolesInserts).toHaveLength(0);
  });

  it("happy path: returns { ok: true, role } and marks invite used", async () => {
    seedInvite();
    const out = await callAccept("valid-token-1234");
    expect(out).toMatchObject({ ok: true, role: "admin" });
    expect(userRolesInserts).toHaveLength(1);
    expect(userRolesInserts[0]).toMatchObject({ user_id: "user-1", role: "admin" });
    expect(inviteUpdates.at(-1)).toMatchObject({ id: "inv-1", used_by: "user-1" });
    expect(inviteUpdates.at(-1)!.used_at).toEqual(expect.any(String));
  });
});
