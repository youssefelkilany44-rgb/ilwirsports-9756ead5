import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Full-matrix static guards for session creation / joining / sharing.
 *
 * Verifies — without a database — that every ILWIR sport, every session type
 * (public / private-access / club / unlisted × free / paid × golden boost),
 * the honest Join vs Request-to-Join CTA split, and the share engine's data
 * contract stay wired end-to-end. If someone drops an invariant these fail.
 */

function src(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}
function sql(file: string): string {
  return readFileSync(resolve(process.cwd(), "supabase/migrations", file), "utf8");
}

const SESSIONS_FN = "src/lib/sessions.functions.ts";
const SHARE_POSTER = "src/lib/share-poster.ts";
const SHARE_SHEET = "src/components/sessions/ShareSheet.tsx";
const DETAIL = "src/routes/sessions.$sessionId.tsx";
const ACTION_BAR = "src/components/sessions/SessionDetailActionBar.tsx";
const CTA = "src/lib/session-cta.ts";
const ACCESS = "src/lib/session-access.ts";

describe("multi-sport matrix — every ILWIR sport exists & renders", () => {
  it("the 9 flagship sports are seeded in migrations (futsal…volleyball)", () => {
    const base = sql("20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql");
    const extra = sql("20260511144325_05f7b742-6b00-4b29-a603-a58c1793103c.sql");
    const all = `${base}\n${extra}`;
    for (const s of [
      "futsal",
      "football",
      "padel",
      "tennis",
      "badminton",
      "pickleball",
      "running",
      "basketball",
      "volleyball",
    ]) {
      expect(all).toContain(`'${s}'`);
    }
  });

  it("creation validates against a fixed sport enum, never free-text", () => {
    // sport_id is a uuid FK into sports — schema-enforced, not client-trusted.
    expect(src(SESSIONS_FN)).toMatch(/sport_id:\s*z\.string\(\)\.uuid\(\)/);
  });

  it("share renderer carries sport-aware theming hooks", () => {
    expect(src(SHARE_POSTER)).toContain("export function sportPalette(");
    expect(src(SHARE_POSTER)).toContain("export function sportEmoji(");
    expect(src(SHARE_SHEET)).toContain("function sportEmoji(");
  });
});

describe("session type matrix — visibility × access × payment", () => {
  it("visibility enum covers public/private/club/unlisted", () => {
    expect(src(SESSIONS_FN)).toMatch(
      /visibility:\s*z\.enum\(\["public",\s*"private",\s*"club",\s*"unlisted"\]\)/,
    );
  });

  it("access axis covers open vs private (host approval)", () => {
    expect(src(SESSIONS_FN)).toMatch(/access:\s*z\.enum\(\["open",\s*"private"\]\)/);
  });

  it("paid sessions carry fee_cents; free = zero-fee default", () => {
    expect(src(SESSIONS_FN)).toMatch(/fee_cents/);
    // SQL truth: sessions.fee_cents defaults to 0 (free)
    expect(sql("20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql")).toContain(
      "fee_cents integer not null default 0",
    );
  });

  it("golden sessions exist: membership tier bonus migration is present", () => {
    const golden = sql("20260823140000_golden_session_tier_bonus.sql");
    expect(golden).toContain("'golden_tier_bonus'");
    // Never compounds with purchased boosts.
    expect(golden.toLowerCase()).toMatch(/never double-boost|exclusion/);
  });

  it("private access requires host approval server-side (not just UI)", () => {
    // The rule is enforced inside the join_session RPC itself — a UI-only gate
    // would be bypassable by calling the RPC directly. The exact business rule
    // string lives in the SQL migration, not in the TS layer.
    expect(
      sql("20260915100000_join_session_current_gender_and_kicked_guard.sql"),
    ).toMatch(/RAISE EXCEPTION 'Host approval required to join this private session'/);
    // The TS layer only CLASSIFIES the server error; it never invents the decision.
    expect(src(ACCESS)).toMatch(/includes\("host approval required"\)/);
    // Pure mirror agrees: only 'approved' grants private access
    expect(src(ACCESS)).toMatch(
      /return opts\.requestStatus === "approved"/,
    );
  });

  it("discovery never leaks private/unlisted sessions", () => {
    expect(src(ACCESS)).toContain('DISCOVERABLE_VISIBILITIES: ReadonlyArray<Visibility> = ["public", "club"]');
  });
});

describe("Join vs Request to Join — honest CTA contract", () => {
  it("direct-join branch reads Join, never Request to Join (in labels)", () => {
    const cta = src(CTA);
    expect(cta).toContain('"Join session"');
    expect(cta).toContain('"Join waitlist"');
    // Only the doc-comment explains the rule; no label says Request to Join.
    expect(cta.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*/g, "")).not.toMatch(
      /[Rr]equest to [Jj]oin/,
    );
  });

  it("approval-gated sessions render the request-access branch", () => {
    // T084 extraction: the CTA branches live in SessionDetailActionBar, which
    // the route imports and renders. Assert copy where it lives + the wiring.
    const bar = src(ACTION_BAR);
    expect(bar).toContain("needsApproval");
    expect(bar).toContain('"Request access"');
    expect(bar).toContain("Withdraw request");
    expect(src(DETAIL)).toContain("SessionDetailActionBar");
  });

  it("invite-gated (blocked) viewers get invite-required copy + host contact", () => {
    const bar = src(ACTION_BAR);
    expect(bar).toContain("Invite required");
    expect(bar).toContain("Request access from host");
    expect(src(DETAIL)).toContain("SessionDetailActionBar");
  });
});

describe("share engine — WhatsApp/copy links carry real data", () => {
  it("WhatsApp caption includes title, venue, spots remaining, fee, directions", () => {
    const sheet = src(SHARE_SHEET);
    // spots-remaining line builder
    expect(sheet).toMatch(/spots?\s+left|spots open/);
    // entry fee line
    expect(sheet).toMatch(/Entry \$\{\(fee \/ 100\)|Free to play/);
    // maps deep link emitted only when venue known
    expect(sheet).toContain("google.com/maps/search/?api=1&query=");
    // clean title + venue lines
    expect(sheet).toContain("${session.title}");
    expect(sheet).toContain("📍 ${venue}");
  });

  it("never fabricates: facts emit only when values are known", () => {
    const sheet = src(SHARE_SHEET);
    expect(sheet).toContain("Venue TBA"); // explicit unknown marker
    expect(sheet).toMatch(/typeof spotsLeft === "number"/);
  });

  it("canonical share URLs use premium shapes — never raw UUIDs for public", () => {
    const routes = src("src/lib/routes.ts");
    expect(routes).toContain("buildSessionShareUrl");
    expect(routes).toMatch(/if \(slug\) return buildJoinUrl\(slug\)/);
    expect(routes).toMatch(/if \(code\) return buildInviteUrl\(code\)/);
  });

  it("non-public shares route through signed /invite/<CODE>, minted host-side", () => {
    expect(src(SHARE_SHEET)).toContain("ensureSessionShareInvite");
    expect(src(SESSIONS_FN)).toContain("export const ensureSessionShareInvite");
  });

  it("dynamic OG metadata serves SportsEvent JSON-LD + og tags on locale routes", () => {
    const og = src("src/routes/$locale.session.$slug.tsx");
    expect(og).toContain('"@type": "SportsEvent"');
    expect(og).toContain('property: "og:title"');
    expect(og).toContain('property: "og:image"');
    expect(og).toContain('eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode"');
  });

  it("prayer-safe timing surfaces on the session detail page (no fabrication)", () => {
    const callout = src("src/components/sessions/PrayerAwareCallout.tsx");
    expect(callout).toContain("getVenuePrayerContext");
    // Honest-copy rule encoded in the component header.
    expect(callout).toMatch(/Never claim "prayer space at venue"/);
  });
});
