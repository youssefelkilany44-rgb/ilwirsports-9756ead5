#!/usr/bin/env node
/**
 * T088 — structural regression guard: permanent session skeleton.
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
 * WHAT THIS GUARD PROTECTS
 * ------------------------
 * The route-integration invariant, stated independently of today's
 * identifiers:
 *
 *   I1  the route consumes the query error at its boundary
 *       (`isError` and `error` are destructured from useQuery)
 *   I2  every `*Skeleton` element rendered by the route is reachable
 *       only from a LOADING classification
 *   I3  the classification receives the inputs that make an indefinite
 *       skeleton impossible: loading, error, elapsed time and
 *       connectivity
 *   I4  no raw backend message reaches JSX
 *   I5  the classifier owns a settle deadline, and a settled error is
 *       decided before any loading fallback
 *
 * The guard is deliberately name-agnostic where it can be: it discovers
 * skeleton elements by shape (`<*Skeleton`), not by a hardcoded import,
 * so renaming a component does not silently disable protection.
 *
 * USAGE
 * -----
 *   node scripts/guard-session-detail-integration.mjs              # self-test, then check repo
 *   node scripts/guard-session-detail-integration.mjs --self-test  # negative controls only
 *   node scripts/guard-session-detail-integration.mjs --check      # repo files only
 *
 * Exit code 0 = invariant holds. Exit code 1 = regression.
 */
import { readFileSync, existsSync } from "node:fs";

export const ROUTE_PATH = "src/routes/sessions.$sessionId.tsx";
export const CLASSIFIER_PATH = "src/lib/session-detail-state.ts";

const compact = (src) => src.replace(/\s+/g, " ");

/**
 * Checks the route integration. Returns an array of violation codes with
 * human-readable detail. Empty array means the invariant holds.
 */
export function checkRouteSource(src) {
  const violations = [];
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

  return violations;
}

/** Checks the classifier module owns the settle deadline (I5). */
export function checkClassifierSource(src) {
  const violations = [];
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

/* ------------------------------------------------------------------ *
 * Negative controls.
 *
 * Each fixture reproduces one shape of the original defect. If the guard
 * stops detecting any of these, the guard itself has regressed and the
 * self-test fails loudly rather than reporting a false green.
 * ------------------------------------------------------------------ */

const GOOD_ROUTE = `
import { classifySessionDetail } from "@/lib/session-detail-state";
function Page() {
  const { data: rawData, isLoading, isError, error, refetch } = useQuery(opts);
  const detailState = classifySessionDetail({
    isLoading, isError, error, payload: rawData, hasLastGood, missStreak, online, msSinceMount,
  });
  if (!s) {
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

function runSelfTest() {
  let failures = 0;

  const goodRoute = checkRouteSource(GOOD_ROUTE);
  if (goodRoute.length > 0) {
    failures += 1;
    console.error("  FAIL positive control: compliant route reported violations:");
    for (const [code, detail] of goodRoute) console.error(`        ${code}: ${detail}`);
  } else {
    console.log("  ok   positive control: compliant route passes");
  }

  for (const fixture of BAD_ROUTES) {
    const codes = checkRouteSource(fixture.src).map(([code]) => code);
    if (!codes.includes(fixture.expect)) {
      failures += 1;
      console.error(
        `  FAIL negative control "${fixture.name}": expected ${fixture.expect}, got [${codes.join(", ") || "none"}]`,
      );
    } else {
      console.log(`  ok   detects: ${fixture.name}`);
    }
  }

  for (const fixture of BAD_CLASSIFIERS) {
    const codes = checkClassifierSource(fixture.src).map(([code]) => code);
    if (!codes.includes(fixture.expect)) {
      failures += 1;
      console.error(
        `  FAIL negative control "${fixture.name}": expected ${fixture.expect}, got [${codes.join(", ") || "none"}]`,
      );
    } else {
      console.log(`  ok   detects: ${fixture.name}`);
    }
  }

  return failures;
}

function runRepoCheck() {
  let failures = 0;

  for (const [path, checker] of [
    [ROUTE_PATH, checkRouteSource],
    [CLASSIFIER_PATH, checkClassifierSource],
  ]) {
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
