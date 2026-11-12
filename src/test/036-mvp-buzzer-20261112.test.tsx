import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  FULL_TIME_BUZZER, FULL_TIME_BUZZER_DURATION_MS,
  fullTimeBlastStarts, fireFullTimeBuzzer,
} from "@/lib/arena-engine";

const read = (p: string) => readFileSync(p, "utf8");

describe("Spec036 A87 three long full-time signals", () => {
  it("spaces three long blasts with quiet gaps and bounds total delay", () => {
    const starts = fullTimeBlastStarts();
    expect(starts).toHaveLength(3);
    expect(starts[0]).toBe(0);
    expect(starts[1]).toBeCloseTo(1.55);
    expect(starts[2]).toBeCloseTo(3.1);
    expect(FULL_TIME_BUZZER.blastSeconds).toBeGreaterThanOrEqual(1);
    expect(FULL_TIME_BUZZER.gapSeconds).toBeGreaterThanOrEqual(0.2);
    expect(FULL_TIME_BUZZER_DURATION_MS).toBeGreaterThanOrEqual(4300);
    expect(FULL_TIME_BUZZER_DURATION_MS).toBeLessThan(6000);
  });

  it("schedules six harmonically paired oscillators, three at each precise start", () => {
    const starts: number[] = [];
    const stops: number[] = [];
    const param = () => ({
      value: 0,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    });
    const fakeAc = {
      state: "running", currentTime: 0, destination: {},
      createGain: vi.fn(() => ({ gain: param(), connect: vi.fn((node: unknown) => node) })),
      createOscillator: vi.fn(() => ({
        type: "", frequency: param(),
        connect: vi.fn((node: unknown) => node),
        start: vi.fn((at: number) => starts.push(at)),
        stop: vi.fn((at: number) => stops.push(at)),
      })),
      createBiquadFilter: vi.fn(() => ({ type: "", frequency: param(), Q: param(), gain: param(), connect: vi.fn((node: unknown) => node) })),
      createDynamicsCompressor: vi.fn(() => ({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect: vi.fn((node: unknown) => node) })),
    };
    const before = (window as any).AudioContext;
    (window as any).AudioContext = function() { return fakeAc; };
    try {
      fireFullTimeBuzzer("siren", 0.8);
      expect(fakeAc.createOscillator).toHaveBeenCalledTimes(6);
      const sorted = starts.sort((a, b) => a - b);
      expect(sorted).toHaveLength(6);
      [0, 0, 1.55, 1.55, 3.1, 3.1].forEach((expected, i) => expect(sorted[i]).toBeCloseTo(expected, 6));
      expect(stops).toHaveLength(6);
      expect(stops.every((time) => time > 1.2)).toBe(true);
      expect(fakeAc.createDynamicsCompressor).toHaveBeenCalledTimes(1);
    } finally {
      (window as any).AudioContext = before;
    }
  });

  it("uses the same three-blast engine on the standalone and hosted countdown-to-zero", () => {
    const standalone = read("src/components/arena/StandaloneArenaPage.tsx");
    const hosted = read("src/routes/sessions_.$sessionId.arena.tsx");
    expect(standalone).toContain("if (left <= 0)");
    expect(standalone).toContain("fireFullTimeBuzzer(s.buzzer");
    expect(standalone).toContain("FULL_TIME_BUZZER_DURATION_MS");
    expect(hosted).toContain("remaining === 0");
    expect(hosted).toContain("fireFullTimeBuzzer((state.buzzer as any)");
    expect(hosted).toContain("FULL_TIME_BUZZER_DURATION_MS");
  });
});

describe("Spec036 A86 separate ballot and review-attendance claim", () => {
  it("allows signed-in public voters without a QR scan and checks nominee + duplicate ID", () => {
    const server = read("src/lib/session-wrapup.functions.ts");
    const card = read("src/components/sessions/SessionWrapupCard.tsx");
    expect(server).toContain("loadMvpNomineeRoll");
    expect(server).toContain('s.visibility !== "public"');
    expect(server).toContain('from("session_mvp_votes").insert');
    expect(server).toContain('error.code === "23505"');
    expect(server).toContain("accepted.has(winner)");
    expect(card).toContain("const eligible = data.can_vote && !hasVoted");
    expect(card).not.toContain("Get scanned in next time to vote");
  });

  it("needs explicit joined-player self-attestation; never auto-verifies or awards attendance", () => {
    const server = read("src/lib/session-reviews.functions.ts");
    const form = read("src/components/reviews/SessionReviewForm.tsx");
    expect(server).toContain('data.claim_attendance === true && state.kind === "member" && state.viewerMembership === "joined"');
    expect(server).toContain('from("session_attendance_claims").upsert');
    expect(server).toContain("attendanceClaimed");
    expect(form).toContain('data-testid="review-attendance-claim"');
    expect(form).toContain("This does not automatically grant attendance XP");
  });
});


describe("Spec036 public guest review and claim authority", () => {
  it("allows anonymous review only behind CAPTCHA, ended/public-session checks and DB rate limits", () => {
    const server = read("src/lib/session-reviews.functions.ts");
    const start = server.indexOf("export const submitGuestSessionReview =");
    const end = server.indexOf("const PUBLIC_REVIEW_COLUMNS", start);
    const guest = server.slice(start, end);
    expect(start).toBeGreaterThan(0);
    expect(guest).not.toContain(".middleware([requireSupabaseAuth])");
    expect(guest).toContain("verifyTurnstile(");
    expect(guest).toContain('guestSession.visibility !== "public"');
    expect(guest).toContain('guestSession.status === "cancelled"');
    expect(guest).toContain('rpc(');
    expect(guest).toContain('"submit_guest_session_review"');
    expect(guest).toContain("hashGuestEmail(");
    expect(guest).toContain("hashIp(");
  });
});
