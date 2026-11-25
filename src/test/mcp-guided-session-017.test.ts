/**
 * Spec 017 FR-017-24..28 — guided MCP session creation, host on roster,
 * joiner QR window, generic-write guard. Built from the 2026-10-07 incident:
 * Gemini created "Seri Riana Residence Futsal" with admin_insert, so the host
 * was never seated and the share/roster flow was wrong.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("guided creation asks every wizard step and never defaults", () => {
  it("an empty request returns every question in wizard order with choices", async () => {
    const { missingSteps } = await import("@/lib/session-create-guide");
    const q = missingSteps({}, null);
    const fields = q.map((x) => x.field);
    for (const f of ["title", "sport", "start_at", "end_at", "venue", "venue_type", "capacity", "host_plays", "fee_mode", "game_template", "gender", "min_skill", "visibility"]) {
      expect(fields, f).toContain(f);
    }
    expect(q.find((x) => x.field === "gender")?.choices?.map((c) => c.value)).toEqual(["mixed", "men", "women"]);
    expect(q.find((x) => x.field === "fee_mode")?.choices?.map((c) => c.value)).toEqual(["free", "fixed", "split"]);
  });

  it("the incident request still has open questions (no silent defaults)", async () => {
    const { missingSteps } = await import("@/lib/session-create-guide");
    // "9–10pm at Seri Riana today, futsal, include the host, 16 players"
    const q = missingSteps(
      { sport: "Futsal", start_at: "2026-10-08T21:00", end_at: "2026-10-08T22:00", venue_name: "Seri Riana Residence", lat: 3.19, lng: 101.73, capacity: 16, host_plays: true },
      "Futsal",
    );
    const fields = q.map((x) => x.field);
    expect(fields).toContain("venue"); // not confirmed by the host yet
    expect(fields).toContain("fee_mode");
    expect(fields).toContain("gender");
    expect(fields).toContain("play_format");
    expect(q.find((x) => x.field === "play_format")?.choices?.map((c) => c.value)).toEqual(["4v4", "5v5", "6v6"]);
  });

  it("paid answers require price and a DuitNow QR", async () => {
    const { missingSteps } = await import("@/lib/session-create-guide");
    const q = missingSteps({ fee_mode: "fixed" }, null).map((x) => x.field);
    expect(q).toContain("fee_myr");
    expect(q).toContain("payment_qr_url");
  });

  it("maps answers exactly like the app wizard", async () => {
    const { genderToDb, perPlayerCents } = await import("@/lib/session-create-guide");
    expect(genderToDb("men")).toBe("male");
    expect(genderToDb("women")).toBe("female");
    expect(genderToDb("mixed")).toBe("any");
    expect(perPlayerCents("fixed", 15, 10)).toBe(1500);
    expect(perPlayerCents("split", 100, 3)).toBe(3334); // rounds UP like perHeadCents
    expect(perPlayerCents("free", 50, 10)).toBe(0);
  });

  it("the tool returns needs_input before any write and confirms with a bound token", () => {
    const src = read("src/lib/mcp/tools/host-create-session.ts");
    expect(src).toContain('status: "needs_input"');
    expect(src.indexOf("missingSteps(input, sportName)")).toBeLessThan(src.indexOf("createSessionCore(sb, userId"));
    expect(src).toContain("include_host: input.host_plays!");
    expect(src).toContain("host_on_roster: hostSeated");
  });
});

describe("generic admin tools can't write sessions", () => {
  it("sessions + rosters + attendance + payments + flex are protected", async () => {
    const { isProtectedSessionTable } = await import("@/lib/mcp/tools/_store-catalog-guard");
    for (const t of ["sessions", "session_participants", "participant_payments", "flex_matches", "Sessions"]) {
      expect(isProtectedSessionTable(t), t).toBe(true);
    }
    expect(isProtectedSessionTable("venues")).toBe(false);
    for (const f of ["admin-insert.ts", "admin-update.ts", "admin-delete.ts"]) {
      expect(read(`src/lib/mcp/tools/${f}`)).toContain('"session_guard_required"');
    }
  });
});

describe("host is on the roster; joiners get a real QR state", () => {
  it("roster reports host seat and offers host_seat_myself", () => {
    const ops = read("src/lib/session-host-ops.server.ts");
    expect(ops).toContain("host_on_roster: hostOnRoster");
    expect(ops).toContain("is_host: row.user_id === session.host_id");
    expect(ops).toContain("const hostOnRoster = players.some((player) => player.is_host);");
    expect(ops).toContain("host_note: hostPlays && !hostOnRoster ? HOST_NOT_ON_ROSTER_NOTE : null");
    expect(read("src/lib/session-host-roster.ts")).toContain(
      "Use host_seat_myself to take your spot.",
    );
    expect(read("src/lib/mcp/tools/host-seat-myself.ts")).toContain('sb.rpc("join_session"');
  });
  it("attendance pass reports the check-in window instead of an empty credential", () => {
    const fn = read("src/lib/attendance.functions.ts");
    expect(fn).toContain("checkin_window: window");
    expect(fn).toContain("checkin_opens_at: opensAt");
    const ui = read("src/components/sessions/QrAttendancePass.tsx");
    expect(ui).toContain("<CheckinWindowPass");
    expect(ui).toContain("Your check-in QR unlocks 30 min before kickoff");
  });
  it("join tool returns session link, payment step and check-in guidance", () => {
    const j = read("src/lib/mcp/tools/join-session-with-confirmation.ts");
    expect(j).toContain("session_link: sessionUrl");
    expect(j).toContain("check_in:");
    expect(j).toContain("never to look up a roster");
  });
});

describe("connector playbook", () => {
  it("tells assistants to use the guided tool, confirm locations and never guess", () => {
    const idx = read("src/lib/mcp/index.ts");
    expect(idx).toContain("instructions: ILWIR_MCP_INSTRUCTIONS");
    expect(idx).toContain("never admin_insert");
    expect(idx).toContain("Is this the location?");
    expect(idx).toContain("never pick an answer yourself");
  });
});
