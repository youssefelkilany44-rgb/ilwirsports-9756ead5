/**
 * LANE B (AUTH + SESSION STATE) convergence regressions — final convergence.
 *
 * Every defect below was RE-VERIFIED present on 8bc6043 by ROOT. Each describe
 * pins the fix TWICE where possible:
 *   (1) static source assertion — the exact code shape must survive refactors;
 *   (2) behavioural simulation — the state-machine SPEC the code implements.
 *
 * Participant-status truth (from supabase/migrations enum history):
 *   joined | waitlist | left | kicked | attended
 * There is deliberately NO 'confirmed' / 'cancelled' participant status —
 * those live on other tables. `left` / `kicked` rows are HISTORY, never
 * membership.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROUTES_DIR = join(__dirname, "..", "routes");
const LIB_DIR = join(__dirname, "..", "lib");
const COMP_DIR = join(__dirname, "..", "components");

const read = (dir: string, file: string) => readFileSync(join(dir, file), "utf-8");

/* ── 1. onboarding profiles 42501: UPDATE (row exists) / INSERT (legacy) ── */

describe("conv-B/1 onboarding profiles write is RLS-safe (no upsert 42501)", () => {
  const src = read(ROUTES_DIR, "onboarding.tsx");

  it("updates the trigger-created row instead of upserting", () => {
    expect(src).toMatch(/\.from\("profiles"\)\.update\(/);
    expect(src).toMatch(/\.update\(profilePatch\)\.eq\("id", userId\)/);
  });

  it("no client upsert into profiles remains", () => {
    expect(src).not.toMatch(/\.from\("profiles"\)\.upsert\(/);
  });

  it("keeps an INSERT backstop for legacy rows predating the auth trigger", () => {
    // `existing` is selected earlier in finish(); falsy => row missing.
    expect(src).toMatch(/const \{ data: existing \} = await supabase/);
    expect(src).toMatch(/\.from\("profiles"\)\.insert\(\{ id: userId, \.\.\.profilePatch \}\)/);
  });

  it("writes only columns the self-UPDATE policy covers (no RLS widening)", () => {
    // onboarded/phone ship in the base table, gender added 20260629171806,
    // display_name/avatar_url seeded by handle_new_user. Row policy is
    // id = auth.uid() with no column carve-outs — nothing new may appear here
    // without a matching migration + policy review.
    const patch = src.match(/const profilePatch = \{[\s\S]*?\n    \};/);
    expect(patch, "profilePatch block missing").toBeTruthy();
    for (const col of ["onboarded", "gender", "phone", "avatar_url", "display_name"]) {
      expect(patch![0]).toContain(col);
    }
    expect(patch![0]).not.toMatch(/is_verified|role|stripe_|suspended/);
  });
});

/* ── 2. admin.login must never nuke a legit session ── */

describe("conv-B/2 staff gate preserves non-staff sessions", () => {
  const src = read(ROUTES_DIR, "admin.login.tsx");

  it("contains zero signOut calls", () => {
    expect(src).not.toMatch(/auth\.signOut/);
  });

  it("keeps audit logging on every denial path", () => {
    const attempts = src.match(/recordAttempt\(/g) ?? [];
    // success + access_denied + role_check_failed + oauth-effect denial
    expect(attempts.length).toBeGreaterThanOrEqual(4);
    expect(src).toContain("access_denied");
  });

  it("bounces non-staff to the app instead of destroying the session", () => {
    expect(src).toMatch(/navigate\(\{ to: "\/" as any \}\)/);
  });

  it("names the denial staff-only (auditable UX, not a silent kick)", () => {
    expect(src.toLowerCase()).toContain("staff only");
  });
});

/* ── 3. LegalConsentGate route exemption ── */

describe("conv-B/3 consent modal never hijacks onboarding/login", () => {
  const src = readFileSync(join(COMP_DIR, "legal", "LegalConsentGate.tsx"), "utf-8");

  it("reads the current route from router state (no new deps)", () => {
    expect(src).toMatch(/useRouterState.*@tanstack\/react-router|from "@tanstack\/react-router"/);
    expect(src).toMatch(/useRouterState\(\{ select: \(s\) => s\.location\.pathname \}\)/);
  });

  it("exempts exactly /login, /onboarding and /onboarding/*", () => {
    expect(src).toContain('pathname === "/login"');
    expect(src).toContain('pathname === "/onboarding"');
    expect(src).toContain('pathname.startsWith("/onboarding/")');
  });

  it("skips the consent fetch on exempt routes", () => {
    expect(src).toMatch(/if \(!userId \|\| isAuthFlowPath\) return;/);
  });

  it("never renders the modal on exempt routes, even with stale pending state", () => {
    expect(src).toMatch(/!isAuthFlowPath && pending/);
  });
});

/* ── 4. session leave→reload→rejoin state machine ── */

describe("conv-B/4 canonical membership predicates live in attendance.functions", () => {
  const src = read(LIB_DIR, "attendance.functions.ts");

  it("exports ACTIVE_PARTICIPANT_STATUSES = joined/attended/waitlist", () => {
    expect(src).toMatch(
      /ACTIVE_PARTICIPANT_STATUSES = \["joined", "attended", "waitlist"\]/,
    );
    expect(src).toMatch(/export function isActiveParticipantStatus/);
    expect(src).toMatch(/export function isOccupiedSeatStatus/);
  });

  it("QR pass maps departed rows to not_joined (hidden), waitlist stays waitlist", () => {
    expect(src).toMatch(/part\.status === "waitlist" \? \("waitlist" as const\) : \("not_joined" as const\)/);
  });

  it("host roster count uses the occupied-seat predicate", () => {
    expect(src).toMatch(/isOccupiedSeatStatus\(p\.status\)/);
  });
});

describe("conv-B/4 detail page counts only active rows as membership", () => {
  const src = read(ROUTES_DIR, "sessions.$sessionId.tsx");

  it("myPart matches joined/attended/waitlist explicitly", () => {
    expect(src).toMatch(
      /const myPart = participants\.find\(\s*\(p\) =>\s*p\.user_id === me\?\.id &&\s*\(p\.status === "joined" \|\| p\.status === "attended" \|\| p\.status === "waitlist"\)/,
    );
  });

  it("no bare user_id-only membership lookup remains", () => {
    expect(src).not.toMatch(/participants\.find\(\(p\) => p\.user_id === me\?\.id\)/);
  });
});

describe("conv-B/4 chat inbox excludes departed rows", () => {
  const src = read(ROUTES_DIR, "_tabs.chats.tsx");
  const sql = read(join(__dirname, "..", "..", "supabase", "migrations"), "20260926150000_chat_inbox_pages.sql");
  const participantFilter = sql.match(/p\.status IN \(([^)]+)\)/)?.[1];

  it("uses the paged inbox RPC with exactly joined/attended membership", () => {
    expect(src).toContain('rpc("get_my_chat_inbox_page"');
    expect(sql).toContain("p.user_id = actor");
    expect(participantFilter).toBe("'joined','attended'");
  });

  it("kicked/left are not inbox-membership statuses", () => {
    // Assert on the filter expression itself (not surrounding comments).
    expect(participantFilter).toBeDefined();
    expect(participantFilter).not.toMatch(/kicked|left|waitlist/);
  });
});

/* ── 4b. kicked rejoin blocked (Astra blocker 3, integration fix) ── */

describe("conv-B/4b kicked membership is host-reversible only", () => {
  it("joinSession wrapper refuses before calling the RPC", () => {
    const src = read(LIB_DIR, "sessions.functions.ts");
    expect(src).toMatch(/myExisting\?\.status === "kicked"/);
    expect(src).toMatch(/error: "KICKED"/);
    expect(src).toContain("You were removed from this session.");
    // The early return precedes the join_session call.
    const guard = src.indexOf("KICKED");
    const rpc = src.indexOf('rpc("join_session"');
    expect(guard).toBeGreaterThan(0);
    expect(rpc).toBeGreaterThan(guard);
  });

  it("sessions info page also refuses before the direct RPC", () => {
    const src = readFileSync(join(ROUTES_DIR, "sessions_.$sessionId.info.tsx"), "utf-8");
    expect(src).toContain('myStatus === "kicked"');
    expect(src).toContain("You were removed from this session.");
    const guard = src.indexOf('myStatus === "kicked"');
    const rpc = src.indexOf('rpc("join_session"');
    expect(guard).toBeGreaterThan(0);
    expect(rpc).toBeGreaterThan(guard);
  });

  it("owner migration pins the DB-level guard on join_session", () => {
    const mig = readFileSync(
      join(
        __dirname,
        "..",
        "..",
        "supabase",
        "drafts",
        "pending-owner-review",
        "20260909120000_join_session_no_kicked_reactivation.DRAFT.sql",
      ),
      "utf-8",
    );
    expect(mig).toContain("CREATE OR REPLACE FUNCTION public.join_session");
    expect(mig).toMatch(/IF _existing = 'kicked' THEN/);
    expect(mig).toContain("You were removed from this session");
    expect(mig).toContain("NOT APPLIED");
  });
});

/**
 * Behavioural SPEC mirror. These functions restate the exact predicates the
 * sources above implement (see line pointers in messages) so the full
 * join/pending/waitlist/promote/joined/attended/left/rejoin/kicked/cancelled
 * matrix executes even though the UI/server modules aren't importable in
 * vitest (server-only bundle boundary).
 */
type PStatus =
  | "joined"
  | "waitlist"
  | "left"
  | "kicked"
  | "attended"
  | "cancelled"
  | "pending";

const isActiveMember = (s: PStatus) => s === "joined" || s === "attended" || s === "waitlist";
const occupiesSeat = (s: PStatus) => s === "joined" || s === "attended";
const qrReason = (s: PStatus | null): "eligible" | "waitlist" | "not_joined" =>
  s === null ? "not_joined" : s === "joined" || s === "attended" ? "eligible" : s === "waitlist" ? "waitlist" : "not_joined";
// join_session RPC semantic: existing joined/attended/waitlist short-circuits;
// join_session RPC semantic: existing joined/attended/waitlist short-circuits;
// left/cancelled/absent rows are overwritten by capacity check; KICKED refuses
// (Astra blocker 3 — kicked is a moderation action, owner: host unkick only).
const rpcJoin = (existing: PStatus | null, seatsTaken: number, capacity: number) => {
  if (existing === "joined" || existing === "attended" || existing === "waitlist") return existing;
  if (existing === "kicked") return "blocked" as const;
  return seatsTaken < capacity ? "joined" : "waitlist";
};

describe("conv-B/4 membership coherence matrix", () => {
  it.each([
    ["joined", true],
    ["attended", true],
    ["waitlist", true],
    ["left", false],
    ["kicked", false],
    ["cancelled", false],
    ["pending", false],
  ] as const)("status=%s active-member=%s", (status, expected) => {
    expect(isActiveMember(status)).toBe(expected);
  });

  it.each([
    ["joined", true],
    ["attended", true],
    ["waitlist", false],
    ["left", false],
    ["kicked", false],
  ] as const)("status=%s occupies-seat=%s", (status, expected) => {
    expect(occupiesSeat(status as PStatus)).toBe(expected);
  });

  it("leave→reload shows Join (not a Leave no-op loop)", () => {
    // participants payload after reload still carries the left row;
    // narrowed myPart finds no ACTIVE row => Join CTA branch.
    const participants = [{ user_id: "u1", status: "left" as PStatus }];
    const myPart = participants.find((p) => p.user_id === "u1" && isActiveMember(p.status));
    expect(myPart).toBeUndefined();
  });

  it("left→rejoin overwrites via the RPC upsert path; kicked is BLOCKED", () => {
    expect(rpcJoin("left", 3, 10)).toBe("joined");
    expect(rpcJoin("left", 10, 10)).toBe("waitlist");
    // Astra blocker 3: a kick is a moderation removal — rejoining must be
    // refused by the wrapper AND (after owner applies the migration) by the
    // join_session RPC itself.
    expect(rpcJoin("kicked", 2, 10)).toBe("blocked");
    expect(rpcJoin(null, 0, 10)).toBe("joined");
  });

  it("waitlist promotion keeps intent; attended/joined short-circuit", () => {
    expect(rpcJoin("waitlist", 9, 10)).toBe("waitlist");
    expect(rpcJoin("joined", 10, 10)).toBe("joined");
    expect(rpcJoin("attended", 10, 10)).toBe("attended");
  });

  it("QR-pass reason coherence across the lifecycle", () => {
    expect(qrReason(null)).toBe("not_joined");
    expect(qrReason("joined")).toBe("eligible");
    expect(qrReason("attended")).toBe("eligible");
    expect(qrReason("waitlist")).toBe("waitlist");
    expect(qrReason("left")).toBe("not_joined");
    expect(qrReason("kicked")).toBe("not_joined");
    expect(qrReason("cancelled")).toBe("not_joined");
  });
});

/* ── 5. /signup alias → /login?tab=signup ── */

describe("conv-B/5 /signup resolves to the signup tab (no 404)", () => {
  it("signup route file exists as a hard redirect to /login tab=signup", () => {
    const p = join(ROUTES_DIR, "signup.tsx");
    expect(existsSync(p), "src/routes/signup.tsx missing").toBe(true);
    const src = readFileSync(p, "utf-8");
    expect(src).toMatch(/createFileRoute\("\/signup"\)/);
    expect(src).toMatch(/throw redirect\(\{ to: "\/login", search: \{ tab: "signup" \}/);
  });

  it("login validateSearch accepts the tab param", () => {
    const src = read(ROUTES_DIR, "login.tsx");
    expect(src).toMatch(/tab\?: Tab/);
    expect(src).toMatch(/t === "signin" \|\| t === "signup"/);
  });

  it("login initialises and tracks the tab from search", () => {
    const src = read(ROUTES_DIR, "login.tsx");
    expect(src).toMatch(/useState<Tab>\(search\.tab \?\? "signin"\)/);
    expect(src).toMatch(/if \(search\.tab === "signin" \|\| search\.tab === "signup"\) setTab\(search\.tab\)/);
  });

  it("generated router mounts /signup", () => {
    const tree = readFileSync(join(__dirname, "..", "routeTree.gen.ts"), "utf-8");
    expect(tree).toContain("/signup");
  });
});
