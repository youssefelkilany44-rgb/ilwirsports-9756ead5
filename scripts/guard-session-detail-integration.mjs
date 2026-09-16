#!/usr/bin/env node
/**
 * T088 — structural regression guard for the session detail experience.
 *
 * WHAT FAILED ORIGINALLY
 * ----------------------
 * /sessions/$sessionId rendered a skeleton from a loading-ish condition
 * while never consuming the query's `isError` / `error`. A settled
 * failure therefore fell through to an indefinite skeleton: no error
 * state, no retry, no exit. T082 fixed the route and T081 added a pure
 * classifier test — but a pure classifier test cannot stop the ROUTE
 * from drifting back to rendering a skeleton on a settled failure.
 *
 * WHAT ELSE FAILED (2026-09-16)
 * -----------------------------
 * A whole-file write of the route was silently truncated at ~80 KB and
 * committed. The file ended mid-JSX on `text-[11px] text-m`, with no
 * closing tags and no closing component. Nothing in CI could have caught
 * it before `tsc`, and CI had no runner. Source completeness is now part
 * of this guard: it is cheap, it needs no toolchain, and it fails loudly.
 *
 * WHAT THIS GUARD PROTECTS
 * ------------------------
 *   I1  the route consumes the query error at its boundary
 *   I2  every `*Skeleton` the route renders is reachable only from LOADING
 *   I3  the classification receives loading, error, elapsed time and
 *       connectivity
 *   I4  no raw backend message reaches JSX
 *   I5  the classifier owns a settle deadline, and a settled error is
 *       decided before any loading fallback
 *   I6  every checked source file is structurally complete (not truncated)
 *   I7  AUTH_REQUIRED comes from real auth state and carries a sign-in
 *       redirect that preserves the session deep link and invite (T084)
 *   I8  "Invite required" renders only from a positively established
 *       denial, never from an unknown or in-flight access probe (T085)
 *
 * The guard is name-agnostic where it can be: it discovers skeleton
 * elements by shape (`<*Skeleton`), not by a hardcoded import, so renaming
 * a component does not silently disable protection.
 *
 * USAGE
 * -----
 *   node scripts/guard-session-detail-integration.mjs              # self-test, then check repo
 *   node scripts/guard-session-detail-integration.mjs --self-test  # negative controls only
 *   node scripts/guard-session-detail-integration.mjs --check      # repo files only
 *
 * Exit code 0 = invariants hold. Exit code 1 = regression.
 */
import { readFileSync, existsSync } from "node:fs";

export const ROUTE_PATH = "src/routes/sessions.$sessionId.tsx";
export const CLASSIFIER_PATH = "src/lib/session-detail-state.ts";
export const ACTION_BAR_PATH = "src/components/sessions/SessionDetailActionBar.tsx";
export const ACCESS_GATE_PATH = "src/lib/session-access-gate.ts";
export const RECOVERY_PATH = "src/components/sessions/SessionDetailParts.tsx";

/** Files that must always be structurally complete (I6). */
export const COMPLETENESS_PATHS = [
  ROUTE_PATH,
  CLASSIFIER_PATH,
  ACTION_BAR_PATH,
  ACCESS_GATE_PATH,
  RECOVERY_PATH,
];

/**
 * A truncated file loses many brackets at once. Prose, regexes and odd
 * characters in comments can cost one or two. Only the former is a defect,
 * so the counter needs a margin — a guard that cries wolf gets deleted.
 */
const BRACKET_IMBALANCE_TOLERANCE = 3;

const compact = (src) => src.replace(/\s+/g, " ");

/**
 * Removes comments, double-quoted strings and template literals so that
 * bracket counting is not confused by punctuation inside text.
 *
 * Order matters: strings are removed BEFORE line comments, otherwise a
 * URL such as "https://…" inside a string would swallow the rest of the
 * line. Single quotes are deliberately left alone — in TSX, apostrophes
 * appear in prose ("player's") far more often than as string delimiters.
 */
function sanitizeForBrackets(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/`(?:\\.|[^`\\])*`/g, '""')
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/\/\/[^\n]*/g, " ");
}

/**
 * I6 — source completeness. Detects the truncated-write failure mode:
 * a file that ends on a partial token, or whose brackets do not balance.
 */
export function checkSourceComplete(src, label = "file") {
  const violations = [];

  if (src.trim().length === 0) {
    violations.push(["SOURCE_EMPTY", `${label} is empty`]);
    return violations;
  }

  const trimmed = src.replace(/\s+$/, "");
  const lastChar = trimmed.slice(-1);
  if (!["}", ")", ";", "]"].includes(lastChar)) {
    const tail = trimmed.slice(-60).replace(/\n/g, "\\n");
    violations.push([
      "SOURCE_TRUNCATED",
      `${label} ends on \`${lastChar}\` rather than a closing token — the write was cut off. Tail: …${tail}`,
    ]);
  }

  const sanitized = sanitizeForBrackets(src);
  for (const [open, close, name] of [
    ["{", "}", "braces"],
    ["(", ")", "parentheses"],
  ]) {
    const opens = sanitized.split(open).length - 1;
    const closes = sanitized.split(close).length - 1;
    const diff = Math.abs(opens - closes);
    if (diff >= BRACKET_IMBALANCE_TOLERANCE) {
      violations.push([
        "SOURCE_UNBALANCED",
        `${label} has ${opens} \`${open}\` and ${closes} \`${close}\` (${name} differ by ${diff}); the file is incomplete or malformed`,
      ]);
    }
  }

  // An unterminated JSX attribute on the final line is the exact shape of
  // the 2026-09-16 truncation (`className="text-[11px] text-m`).
  const lastLine = trimmed.split("\n").pop() ?? "";
  const quotes = (lastLine.match(/"/g) ?? []).length;
  if (quotes % 2 === 1) {
    violations.push([
      "SOURCE_TRUNCATED",
      `${label} ends with an unterminated quoted value: ${lastLine.trim().slice(-60)}`,
    ]);
  }

  return violations;
}

/**
 * Checks the route integration. Returns an array of violation codes with
 * human-readable detail. Empty array means the invariant holds.
 */
export function checkRouteSource(src) {
  const violations = [...checkSourceComplete(src, ROUTE_PATH)];
  const one = compact(src);

  // I1 — error consumed at the route boundary.
  const destructure = one.match(/const\s*\{([^}]*)\}\s*=\s*useQuery/);
  if (!destructure) {
    violations.push([
      "ROUTE_QUERY_NOT_DESTRUCTURED",
      "no `const { ... } = useQuery` found; the guard cannot prove the error is consumed",
    ]);
  } else {
    const bound = destructure[1];
    const has = (token) =>
      bound
        .split(",")
        .map((part) => part.split(":").pop().trim())
        .includes(token);
    if (!has("isError")) {
      violations.push([
        "ROUTE_ERROR_NOT_CONSUMED",
        "useQuery result does not destructure `isError`; a settled failure cannot be distinguished from loading",
      ]);
    }
    if (!has("error")) {
      violations.push([
        "ROUTE_ERROR_NOT_CONSUMED",
        "useQuery result does not destructure `error`; the failure cannot be classified",
      ]);
    }
  }

  // I3 — the classifier is used, and used with the inputs that make an
  // indefinite skeleton impossible.
  const callAt = one.indexOf("classifySessionDetail(");
  if (callAt === -1) {
    violations.push([
      "ROUTE_CLASSIFIER_MISSING",
      "route does not call classifySessionDetail; loading/error state is being decided ad hoc again",
    ]);
  } else {
    const callSite = one.slice(callAt, callAt + 600);
    for (const input of ["isLoading", "isError", "error", "msSinceMount", "online"]) {
      if (!callSite.includes(input)) {
        violations.push([
          "ROUTE_CLASSIFIER_INPUTS_INCOMPLETE",
          `classifySessionDetail is called without \`${input}\`; the deadline/connectivity backstop is incomplete`,
        ]);
      }
    }
  }

  // I2 — every skeleton element is reachable only from LOADING.
  const skeletonPattern = /<([A-Za-z0-9_]*Skeleton)/g;
  let match;
  let skeletonCount = 0;
  while ((match = skeletonPattern.exec(one)) !== null) {
    skeletonCount += 1;
    const window = one.slice(Math.max(0, match.index - 240), match.index);
    if (!window.includes("LOADING")) {
      violations.push([
        "ROUTE_SKELETON_UNGUARDED",
        `<${match[1]}> is rendered from a branch that is not a LOADING classification; a settled failure can fall through to an indefinite skeleton`,
      ]);
    }
  }
  if (skeletonCount === 0) {
    // Not a failure: a route with no skeleton cannot strand the user.
    // Recorded so a silent removal is visible in CI output.
    process.env.GUARD_VERBOSE &&
      console.log("  note: no skeleton element found in route (invariant trivially holds)");
  }

  // I4 — no raw backend message in JSX.
  for (const leak of ["{error.message", "{error?.message", "{err.message", "{e.message"]) {
    if (one.includes(leak)) {
      violations.push([
        "ROUTE_RAW_ERROR_LEAK",
        `raw backend text is rendered via \`${leak}\`; users must never see transport or database messages`,
      ]);
    }
  }

  // I7 — AUTH_REQUIRED must be told by the auth layer, and must carry a
  // deep link back to this session (with any invite) after sign-in.
  if (one.includes("AUTH_REQUIRED")) {
    if (!/useAuth\s*\(/.test(one) && !/authBoot/.test(one)) {
      violations.push([
        "ROUTE_AUTH_STATE_NOT_REAL",
        "AUTH_REQUIRED is rendered but the route never reads real auth state (useAuth / authBoot); the payload error set does not contain UNAUTHORIZED, so this state would be guesswork",
      ]);
    }
    if (!one.includes("signInRedirect")) {
      violations.push([
        "ROUTE_SIGNIN_REDIRECT_MISSING",
        "AUTH_REQUIRED is rendered without a signInRedirect; a signed-out player loses the session deep link after sign-in",
      ]);
    }
  }
  if (one.includes("signInRedirect") && !one.includes("sessionSignInRedirect")) {
    violations.push([
      "ROUTE_SIGNIN_REDIRECT_UNVERIFIED",
      "the sign-in redirect is hand-built instead of using sessionSignInRedirect; the ?invite= token is not guaranteed to survive",
    ]);
  }

  return violations;
}

/** Checks the classifier module owns the settle deadline (I5). */
export function checkClassifierSource(src) {
  const violations = [...checkSourceComplete(src, CLASSIFIER_PATH)];
  const one = compact(src);

  if (!one.includes("SETTLE_DEADLINE")) {
    violations.push([
      "CLASSIFIER_DEADLINE_MISSING",
      "no settle-deadline constant; a query that never settles would classify as LOADING forever",
    ]);
  }
  if (!one.includes("pastDeadline")) {
    violations.push([
      "CLASSIFIER_DEADLINE_UNUSED",
      "the settle deadline is never evaluated; LOADING has no upper bound",
    ]);
  }

  // A settled error must be decided before any loading fallback.
  const errorAt = one.indexOf("isError");
  const loadingReturn = one.indexOf('kind: "LOADING"');
  if (errorAt !== -1 && loadingReturn !== -1 && errorAt > loadingReturn) {
    violations.push([
      "CLASSIFIER_ORDER_REGRESSION",
      "a LOADING result is produced before `isError` is examined; a settled failure can be reported as loading",
    ]);
  }

  return violations;
}

/**
 * I8 — the join CTA must not turn an unknown access state into a denial.
 * The original defect was `hasInvite: accessState?.hasInvite ?? false`,
 * which rendered "Invite required" whenever the access probe was still in
 * flight or had failed.
 */
export function checkActionBarSource(src) {
  const violations = [...checkSourceComplete(src, ACTION_BAR_PATH)];
  const one = compact(src);

  if (!one.includes("Invite required")) return violations;

  if (!one.includes("resolveSessionAccessGate")) {
    violations.push([
      "CTA_DENIAL_WITHOUT_GATE",
      'the CTA can render "Invite required" without resolving the access gate; a failed or in-flight probe would be shown to the player as a denial',
    ]);
    return violations;
  }

  if (!/const\s+blocked\s*=\s*gate\s*===\s*"INVITE_REQUIRED"/.test(one)) {
    violations.push([
      "CTA_DENIAL_NOT_GATED",
      'the denial branch is not derived from `gate === "INVITE_REQUIRED"`; only a positively established denial may be rendered',
    ]);
  }

  if (!one.includes('gate === "CHECKING"') && !one.includes("checking")) {
    violations.push([
      "CTA_CHECKING_STATE_MISSING",
      "there is no in-flight state for the access probe; the player sees either a false denial or a CTA that cannot succeed",
    ]);
  }

  return violations;
}

/** The pure gate must never deny without data (T085 invariant, at source). */
export function checkAccessGateSource(src) {
  const violations = [...checkSourceComplete(src, ACCESS_GATE_PATH)];
  const one = compact(src);

  if (!one.includes("INVITE_REQUIRED")) {
    violations.push([
      "GATE_CONTRACT_MISSING",
      "the access gate no longer models INVITE_REQUIRED; the CTA has nothing to resolve against",
    ]);
    return violations;
  }
  if (!one.includes("hasData")) {
    violations.push([
      "GATE_DENIAL_WITHOUT_DATA",
      "the gate does not consider whether the probe returned data; an unknown state could resolve to a denial",
    ]);
  }
  if (!one.includes("UNKNOWN")) {
    violations.push([
      "GATE_UNKNOWN_STATE_MISSING",
      "the gate has no UNKNOWN state; a failed probe must not collapse into ALLOWED or INVITE_REQUIRED",
    ]);
  }

  return violations;
}

/* ------------------------------------------------------------------ *
 * Negative controls.
 *
 * Each fixture reproduces one shape of a real defect. If the guard stops
 * detecting any of these, the guard itself has regressed and the
 * self-test fails loudly rather than reporting a false green.
 * ------------------------------------------------------------------ */

const GOOD_ROUTE = `
import { useAuth } from "@/lib/auth";
import { sessionSignInRedirect } from "@/lib/session-access-gate";
import { classifySessionDetail } from "@/lib/session-detail-state";
function Page() {
  const { user: authUser, loading: authLoading } = useAuth();
  const signInRedirect = sessionSignInRedirect({ sessionId, invite });
  const { data: rawData, isLoading, isError, error, refetch } = useQuery(opts);
  const detailState = classifySessionDetail({
    isLoading, isError, error, payload: rawData, hasLastGood, missStreak, online, msSinceMount,
  });
  if (!s) {
    if (!authLoading && !authUser) {
      return <SessionDetailRecovery kind="AUTH_REQUIRED" signInRedirect={signInRedirect} />;
    }
    switch (detailState.kind) {
      case "LOADING":
        return <SessionDetailSkeleton />;
      default:
        return <SessionDetailRecovery kind={detailState.kind} onRetry={handleRetry} />;
    }
  }
}
`;

const BAD_ROUTES = [
  {
    name: "error never destructured (the original defect)",
    expect: "ROUTE_ERROR_NOT_CONSUMED",
    src: `
import { classifySessionDetail } from "@/lib/session-detail-state";
function Page() {
  const { data: rawData, isLoading, refetch } = useQuery(opts);
  const detailState = classifySessionDetail({ isLoading, isError: false, error: null, payload: rawData, online, msSinceMount });
  if (!s) {
    switch (detailState.kind) {
      case "LOADING": return <SessionDetailSkeleton />;
    }
  }
}
`,
  },
  {
    name: "skeleton rendered straight from isLoading",
    expect: "ROUTE_SKELETON_UNGUARDED",
    src: `
import { classifySessionDetail } from "@/lib/session-detail-state";
function Page() {
  const { data: rawData, isLoading, isError, error, refetch } = useQuery(opts);
  const detailState = classifySessionDetail({ isLoading, isError, error, payload: rawData, online, msSinceMount });
  if (isLoading || !s) return <SessionDetailSkeleton />;
}
`,
  },
  {
    name: "classifier bypassed entirely",
    expect: "ROUTE_CLASSIFIER_MISSING",
    src: `
function Page() {
  const { data, isLoading, isError, error } = useQuery(opts);
  if (!data) return <SessionDetailSkeleton />;
}
`,
  },
  {
    name: "deadline and connectivity inputs dropped",
    expect: "ROUTE_CLASSIFIER_INPUTS_INCOMPLETE",
    src: `
import { classifySessionDetail } from "@/lib/session-detail-state";
function Page() {
  const { data: rawData, isLoading, isError, error } = useQuery(opts);
  const detailState = classifySessionDetail({ isLoading, isError, error, payload: rawData });
  if (!s) {
    switch (detailState.kind) {
      case "LOADING": return <SessionDetailSkeleton />;
      default: return <SessionDetailRecovery kind={detailState.kind} />;
    }
  }
}
`,
  },
  {
    name: "raw backend message rendered to the user",
    expect: "ROUTE_RAW_ERROR_LEAK",
    src: `
import { classifySessionDetail } from "@/lib/session-detail-state";
function Page() {
  const { data: rawData, isLoading, isError, error, refetch } = useQuery(opts);
  const detailState = classifySessionDetail({ isLoading, isError, error, payload: rawData, online, msSinceMount });
  if (!s) {
    switch (detailState.kind) {
      case "LOADING": return <SessionDetailSkeleton />;
      default: return <p>{error.message}</p>;
    }
  }
}
`,
  },
  {
    name: "AUTH_REQUIRED guessed without real auth state",
    expect: "ROUTE_AUTH_STATE_NOT_REAL",
    src: `
import { classifySessionDetail } from "@/lib/session-detail-state";
import { sessionSignInRedirect } from "@/lib/session-access-gate";
function Page() {
  const { data: rawData, isLoading, isError, error, refetch } = useQuery(opts);
  const signInRedirect = sessionSignInRedirect({ sessionId, invite });
  const detailState = classifySessionDetail({ isLoading, isError, error, payload: rawData, online, msSinceMount });
  if (!s) {
    switch (detailState.kind) {
      case "LOADING": return <SessionDetailSkeleton />;
      default: return <SessionDetailRecovery kind="AUTH_REQUIRED" signInRedirect={signInRedirect} />;
    }
  }
}
`,
  },
  {
    name: "sign-in redirect hand-built, invite can be dropped",
    expect: "ROUTE_SIGNIN_REDIRECT_UNVERIFIED",
    src: `
import { useAuth } from "@/lib/auth";
import { classifySessionDetail } from "@/lib/session-detail-state";
function Page() {
  const { user: authUser, loading: authLoading } = useAuth();
  const signInRedirect = "/sessions/" + sessionId;
  const { data: rawData, isLoading, isError, error, refetch } = useQuery(opts);
  const detailState = classifySessionDetail({ isLoading, isError, error, payload: rawData, online, msSinceMount });
  if (!s) {
    if (!authLoading && !authUser) return <SessionDetailRecovery kind="AUTH_REQUIRED" signInRedirect={signInRedirect} />;
    switch (detailState.kind) {
      case "LOADING": return <SessionDetailSkeleton />;
      default: return <SessionDetailRecovery kind={detailState.kind} />;
    }
  }
}
`,
  },
  {
    name: "route committed truncated mid-attribute (2026-09-16 incident)",
    expect: "SOURCE_TRUNCATED",
    src: `
import { useAuth } from "@/lib/auth";
import { sessionSignInRedirect } from "@/lib/session-access-gate";
import { classifySessionDetail } from "@/lib/session-detail-state";
function Page() {
  const { user: authUser, loading: authLoading } = useAuth();
  const signInRedirect = sessionSignInRedirect({ sessionId, invite });
  const { data: rawData, isLoading, isError, error, refetch } = useQuery(opts);
  const detailState = classifySessionDetail({ isLoading, isError, error, payload: rawData, online, msSinceMount });
  if (!s) {
    switch (detailState.kind) {
      case "LOADING": return <SessionDetailSkeleton />;
      default: return <SessionDetailRecovery kind={detailState.kind} />;
    }
  }
  return (
    <div>
      <span className="text-center text-[11px] text-m`,
  },
];

const BAD_CLASSIFIERS = [
  {
    name: "settle deadline removed",
    expect: "CLASSIFIER_DEADLINE_MISSING",
    src: `export function classifySessionDetail(i) { if (i.isError) return { kind: "RETRYABLE_ERROR" }; return { kind: "LOADING" }; }`,
  },
  {
    name: "loading decided before error",
    expect: "CLASSIFIER_ORDER_REGRESSION",
    src: `const SESSION_DETAIL_SETTLE_DEADLINE_MS = 10000;
export function classifySessionDetail(i) {
  const pastDeadline = i.msSinceMount > SESSION_DETAIL_SETTLE_DEADLINE_MS;
  if (i.isLoading) return { kind: "LOADING" };
  if (i.isError) return { kind: "RETRYABLE_ERROR" };
}`,
  },
];

const GOOD_ACTION_BAR = `
import { resolveSessionAccessGate } from "@/lib/session-access-gate";
export function Bar(props) {
  const gate = resolveSessionAccessGate({
    isLoading: props.accessLoading,
    isError: props.accessError,
    hasData: props.accessState != null,
    inviteRequired: !access.allowed && access.reason === "invite_required",
  });
  const blocked = gate === "INVITE_REQUIRED";
  const checking = gate === "CHECKING";
  return checking ? <Button disabled>Checking access</Button> : blocked ? <Button disabled>Invite required</Button> : <Button>Join</Button>;
}
`;

const BAD_ACTION_BARS = [
  {
    name: "denial computed straight from a nullish access probe (the T085 defect)",
    expect: "CTA_DENIAL_WITHOUT_GATE",
    src: `
export function Bar(props) {
  const access = evaluateSessionAccess({ hasInvite: props.accessState?.hasInvite ?? false });
  const blocked = !access.allowed && access.reason === "invite_required";
  return blocked ? <Button disabled>Invite required</Button> : <Button>Join</Button>;
}
`,
  },
  {
    name: "gate imported but the denial ignores it",
    expect: "CTA_DENIAL_NOT_GATED",
    src: `
import { resolveSessionAccessGate } from "@/lib/session-access-gate";
export function Bar(props) {
  const gate = resolveSessionAccessGate({ isLoading: false, isError: false, hasData: true, inviteRequired: true });
  const blocked = !access.allowed && access.reason === "invite_required";
  const checking = gate === "CHECKING";
  return blocked ? <Button disabled>Invite required</Button> : <Button>Join</Button>;
}
`,
  },
];

const GOOD_GATE = `
export type SessionAccessGate = "ALLOWED" | "INVITE_REQUIRED" | "CHECKING" | "UNKNOWN";
export function resolveSessionAccessGate({ isLoading, isError, hasData, inviteRequired }) {
  if (hasData) return inviteRequired ? "INVITE_REQUIRED" : "ALLOWED";
  if (isError) return "UNKNOWN";
  if (isLoading) return "CHECKING";
  return "UNKNOWN";
}
`;

const BAD_GATES = [
  {
    name: "gate denies without consulting whether data arrived",
    expect: "GATE_DENIAL_WITHOUT_DATA",
    src: `export function resolveSessionAccessGate({ inviteRequired }) { return inviteRequired ? "INVITE_REQUIRED" : "ALLOWED"; }`,
  },
];

function expectClean(label, violations, state) {
  if (violations.length > 0) {
    state.failures += 1;
    console.error(`  FAIL positive control: ${label} reported violations:`);
    for (const [code, detail] of violations) console.error(`        ${code}: ${detail}`);
  } else {
    console.log(`  ok   positive control: ${label} passes`);
  }
}

function expectDetects(fixtures, checker, state) {
  for (const fixture of fixtures) {
    const codes = checker(fixture.src).map(([code]) => code);
    if (!codes.includes(fixture.expect)) {
      state.failures += 1;
      console.error(
        `  FAIL negative control "${fixture.name}": expected ${fixture.expect}, got [${codes.join(", ") || "none"}]`,
      );
    } else {
      console.log(`  ok   detects: ${fixture.name}`);
    }
  }
}

function runSelfTest() {
  const state = { failures: 0 };

  expectClean("compliant route", checkRouteSource(GOOD_ROUTE), state);
  expectClean("compliant action bar", checkActionBarSource(GOOD_ACTION_BAR), state);
  expectClean("compliant access gate", checkAccessGateSource(GOOD_GATE), state);

  expectDetects(BAD_ROUTES, checkRouteSource, state);
  expectDetects(BAD_CLASSIFIERS, checkClassifierSource, state);
  expectDetects(BAD_ACTION_BARS, checkActionBarSource, state);
  expectDetects(BAD_GATES, checkAccessGateSource, state);

  return state.failures;
}

function runRepoCheck() {
  let failures = 0;

  const checkers = [
    [ROUTE_PATH, checkRouteSource],
    [CLASSIFIER_PATH, checkClassifierSource],
    [ACTION_BAR_PATH, checkActionBarSource],
    [ACCESS_GATE_PATH, checkAccessGateSource],
  ];

  for (const [path, checker] of checkers) {
    if (!existsSync(path)) {
      console.error(`  FAIL ${path} is missing; the session reliability contract has no owner`);
      failures += 1;
      continue;
    }
    const violations = checker(readFileSync(path, "utf8"));
    if (violations.length === 0) {
      console.log(`  ok   ${path}`);
    } else {
      failures += violations.length;
      console.error(`  FAIL ${path}`);
      for (const [code, detail] of violations) console.error(`        ${code}: ${detail}`);
    }
  }

  // Files with no behavioural contract of their own still must not be
  // truncated — that is how the session route broke on 2026-09-16.
  const covered = new Set(checkers.map(([path]) => path));
  for (const path of COMPLETENESS_PATHS) {
    if (covered.has(path)) continue;
    if (!existsSync(path)) {
      console.error(`  FAIL ${path} is missing`);
      failures += 1;
      continue;
    }
    const violations = checkSourceComplete(readFileSync(path, "utf8"), path);
    if (violations.length === 0) {
      console.log(`  ok   ${path} (completeness)`);
    } else {
      failures += violations.length;
      console.error(`  FAIL ${path}`);
      for (const [code, detail] of violations) console.error(`        ${code}: ${detail}`);
    }
  }

  return failures;
}

const arg = process.argv[2] ?? "";
const selfTestOnly = arg === "--self-test";
const checkOnly = arg === "--check";

let failures = 0;

if (!checkOnly) {
  console.log("session-detail guard — self-test (negative controls)");
  failures += runSelfTest();
}

if (!selfTestOnly) {
  console.log("session-detail guard — repository invariant");
  failures += runRepoCheck();
}

if (failures > 0) {
  console.error(`\nsession-detail guard FAILED with ${failures} problem(s).`);
  process.exit(1);
}

console.log("\nsession-detail guard passed.");
