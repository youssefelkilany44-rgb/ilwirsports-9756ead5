import { describe, it, expect } from "vitest";
import {
  classifySessionDetail,
  SESSION_DETAIL_SETTLE_DEADLINE_MS,
  GET_SESSION_DETAIL_ERROR_CODES,
  type ClassifySessionDetailInput,
  type SessionDetailState,
} from "@/lib/session-detail-state";

/** A sane default input: online, freshly mounted, nothing resolved yet. */
function baseInput(over: Partial<ClassifySessionDetailInput> = {}): ClassifySessionDetailInput {
  return {
    isLoading: true,
    isError: false,
    error: null,
    payload: undefined,
    hasLastGood: false,
    missStreak: 0,
    online: true,
    msSinceMount: 0,
    ...over,
  };
}

const PRE = 500; // ms, comfortably before the settle deadline
const POST = SESSION_DETAIL_SETTLE_DEADLINE_MS + 1; // just past the deadline

describe("classifySessionDetail — happy paths", () => {
  it("returns LOADED when the payload carries a session", () => {
    const s = classifySessionDetail(
      baseInput({ isLoading: false, payload: { session: { id: "x" } }, msSinceMount: PRE }),
    );
    expect(s.kind).toBe("LOADED");
  });

  it("returns LOADING while fetching before the settle deadline", () => {
    const s = classifySessionDetail(baseInput({ isLoading: true, msSinceMount: PRE }));
    expect(s.kind).toBe("LOADING");
  });

  it("returns STALE_SERVING when a prior good snapshot exists and the latest is null", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        hasLastGood: true,
        payload: { session: null, error: "QUERY_FAILED" },
        missStreak: 3,
        msSinceMount: POST,
      }),
    );
    expect(s.kind).toBe("STALE_SERVING");
  });
});

describe("classifySessionDetail — the closed error set from T080", () => {
  it("NOT_FOUND at missStreak 1 pre-deadline settles to NOT_FOUND at once (24 Dec)", () => {
    // A cancelled or missing session is an expected state, not a server failure:
    // the detail read answers NOT_FOUND and the page shows "This session isn't
    // here" straight away — no skeleton wait that the deadline could turn into
    // the temporary-problem card.
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        payload: { session: null, error: "NOT_FOUND" },
        missStreak: 1,
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("NOT_FOUND");
  });

  it("NOT_FOUND with no miss yet still settles immediately", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: true,
        payload: { session: null, error: "NOT_FOUND" },
        missStreak: 0,
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("NOT_FOUND");
  });

  it("NOT_FOUND at missStreak 2 becomes NOT_FOUND", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        payload: { session: null, error: "NOT_FOUND" },
        missStreak: 2,
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("NOT_FOUND");
  });

  it("NOT_FOUND at missStreak 1 POST-deadline becomes NOT_FOUND (no eternal skeleton)", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        payload: { session: null, error: "NOT_FOUND" },
        missStreak: 1,
        msSinceMount: POST,
      }),
    );
    expect(s.kind).toBe("NOT_FOUND");
  });

  it("QUERY_FAILED online -> RETRYABLE_ERROR with the code as errorId", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        payload: { session: null, error: "QUERY_FAILED" },
        missStreak: 1,
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("RETRYABLE_ERROR");
    expect((s as Extract<SessionDetailState, { kind: "RETRYABLE_ERROR" }>).errorId).toBe(
      "QUERY_FAILED",
    );
  });

  it("SERVICE_FAILED online -> RETRYABLE_ERROR", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        payload: { session: null, error: "SERVICE_FAILED" },
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("RETRYABLE_ERROR");
  });

  it("QUERY_FAILED offline -> OFFLINE", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        online: false,
        payload: { session: null, error: "QUERY_FAILED" },
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("OFFLINE");
  });

  it("CONFIG_MISSING -> TERMINAL_ERROR (retry is futile)", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        payload: { session: null, error: "CONFIG_MISSING" },
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("TERMINAL_ERROR");
  });

  it("maps every enumerated code to a settled (non-LOADING, non-LOADED) state past the deadline", () => {
    for (const code of GET_SESSION_DETAIL_ERROR_CODES) {
      const s = classifySessionDetail(
        baseInput({
          isLoading: false,
          payload: { session: null, error: code },
          missStreak: 2,
          msSinceMount: POST,
        }),
      );
      expect(["NOT_FOUND", "RETRYABLE_ERROR", "TERMINAL_ERROR", "OFFLINE"]).toContain(s.kind);
    }
  });

  it("an unknown/unrecognised code -> TERMINAL_ERROR, never LOADING", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        payload: { session: null, error: "SOME_FUTURE_CODE" },
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("TERMINAL_ERROR");
  });
});

describe("classifySessionDetail — thrown query + deadline backstop", () => {
  it("isError online -> RETRYABLE_ERROR", () => {
    const s = classifySessionDetail(
      baseInput({ isLoading: false, isError: true, error: new Error("boom"), msSinceMount: PRE }),
    );
    expect(s.kind).toBe("RETRYABLE_ERROR");
  });

  it("isError offline -> OFFLINE", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        isError: true,
        online: false,
        error: new Error("net"),
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("OFFLINE");
  });

  it("isError errorId includes a supabase-style code when present", () => {
    const s = classifySessionDetail(
      baseInput({
        isLoading: false,
        isError: true,
        error: { code: "PGRST301" },
        msSinceMount: PRE,
      }),
    );
    expect(s.kind).toBe("RETRYABLE_ERROR");
    expect((s as Extract<SessionDetailState, { kind: "RETRYABLE_ERROR" }>).errorId).toBe(
      "REQUEST_FAILED:PGRST301",
    );
  });

  it("deadline exceeded with nothing resolved and still 'loading' -> RETRYABLE_ERROR", () => {
    const s = classifySessionDetail(
      baseInput({ isLoading: true, payload: undefined, msSinceMount: POST }),
    );
    expect(s.kind).toBe("RETRYABLE_ERROR");
    expect((s as Extract<SessionDetailState, { kind: "RETRYABLE_ERROR" }>).errorId).toBe(
      "SETTLE_DEADLINE",
    );
  });

  it("deadline exceeded while offline -> OFFLINE", () => {
    const s = classifySessionDetail(
      baseInput({ isLoading: true, online: false, payload: undefined, msSinceMount: POST }),
    );
    expect(s.kind).toBe("OFFLINE");
  });
});

describe("guard_no_indefinite_skeleton — the structural negative control", () => {
  // The purpose of this test is unmistakable: once the settle deadline has
  // passed and there is no last-known-good snapshot, NO input combination may
  // resolve to LOADING. If a future edit reintroduces the indefinite-skeleton
  // defect, this sweep fails.
  it("never returns LOADING past the settle deadline when hasLastGood is false", () => {
    const payloads: Array<ClassifySessionDetailInput["payload"]> = [
      undefined,
      { session: null },
      { session: null, error: "NOT_FOUND" },
      { session: null, error: "QUERY_FAILED" },
      { session: null, error: "SERVICE_FAILED" },
      { session: null, error: "CONFIG_MISSING" },
      { session: null, error: "TOTALLY_UNKNOWN" },
      { session: { id: "present" } },
    ];
    for (const isLoading of [true, false]) {
      for (const isError of [true, false]) {
        for (const online of [true, false]) {
          for (const missStreak of [0, 1, 2, 5]) {
            for (const payload of payloads) {
              const s = classifySessionDetail(
                baseInput({
                  isLoading,
                  isError,
                  online,
                  missStreak,
                  payload,
                  hasLastGood: false,
                  msSinceMount: SESSION_DETAIL_SETTLE_DEADLINE_MS + 1,
                }),
              );
              expect(s.kind).not.toBe("LOADING");
            }
          }
        }
      }
    }
  });
});
