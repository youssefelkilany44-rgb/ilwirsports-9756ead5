/**
 * AdminSurfaceGuide — ONE reusable per-page guide.
 *
 * Reads all copy from ADMIN_OPERATIONS_REGISTRY via resolveAdminRoute /
 * findEntryById. Route files never hand-write guide bodies.
 *
 * Compact header by default; full operating guide inside a native <details>
 * (reduced-motion safe, no infinite animation, mobile-safe at 375px).
 *
 * Truth handling:
 *  - evidenceStatus="verified"           → shows exact registry evidence
 *  - sourceCategory="unverified" OR
 *    evidenceStatus="needs_live_proof"   → "Source verification pending"
 *  - actionTrace="read_only"             → "Read-only monitoring"
 *  - actionTrace="unverified"            → "Action verification pending"
 *  - classification="diagnostic"         → visible "Diagnostics" tag
 *  - classification="redirect"           → compact stub only, links canonical
 */
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowRight, Info, ShieldCheck } from "lucide-react";
import {
  findEntryById,
  resolveAdminRoute,
  type AdminRouteEntry,
} from "@/lib/admin-operations-registry";

interface Props {
  routePattern?: string;
  entryId?: string;
  /** Optional storage key hint (currently unused — <details> is native). */
  className?: string;
}

export function AdminSurfaceGuide({ routePattern, entryId, className }: Props) {
  const entry =
    (entryId ? findEntryById(entryId) : null) ??
    (routePattern ? resolveAdminRoute(routePattern) : null);

  if (!entry) {
    return (
      <section
        className={
          "mb-4 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-sm text-amber-100 " +
          (className ?? "")
        }
        aria-label="Guide missing"
      >
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4" />
          <span className="font-semibold">Registry entry missing</span>
        </div>
        <p className="mt-1 text-xs text-amber-200/80">
          No canonical registry entry for {routePattern ?? entryId ?? "this surface"}. Add one to
          <code className="mx-1 font-mono">src/lib/admin-operations-registry.ts</code>
          and open /admin/operations-coverage.
        </p>
      </section>
    );
  }

  return <GuideBody entry={entry} className={className} />;
}

function GuideBody({ entry, className }: { entry: AdminRouteEntry; className?: string }) {
  const isRedirect = entry.classification === "redirect";
  const isDiagnostic = entry.classification === "diagnostic";
  const sourcePending =
    entry.sourceCategory === "unverified" || entry.evidenceStatus === "needs_live_proof";
  const actionPending = entry.actionTrace === "unverified";

  // Redirect entries: compact stub only.
  if (isRedirect) {
    return (
      <section
        className={
          "mb-4 rounded-xl border border-sky-500/25 bg-sky-950/20 px-4 py-3 text-sm text-sky-100 " +
          (className ?? "")
        }
        aria-label={`${entry.title} — redirect notice`}
      >
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4" />
          <span className="font-semibold">Legacy alias · redirects to canonical route</span>
        </div>
        <p className="mt-1 text-xs text-sky-200/80">
          Canonical destination:{" "}
          <Link
            to={entry.canonicalRoute as never}
            className="font-mono text-sky-200 hover:text-white"
          >
            {entry.canonicalRoute}
          </Link>
        </p>
      </section>
    );
  }

  const sourceLine = sourcePending
    ? "Source verification pending"
    : `${humanSource(entry.sourceCategory)} · ${entry.exactInputSources[0] ?? "unnamed source"}`;

  const freshnessLine = sourcePending ? "Unknown" : humanFreshness(entry.freshnessModel);
  const actionLine = actionPending
    ? "Action verification pending"
    : entry.actionTrace === "read_only"
      ? "Read-only monitoring"
      : entry.actionTrace === "blocked"
        ? "Actions blocked"
        : "Actions audited";

  return (
    <details
      className={
        "group mb-4 rounded-xl border border-emerald-900/30 bg-emerald-950/25 text-emerald-100 " +
        (className ?? "")
      }
    >
      <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold tracking-tight text-emerald-50">{entry.title}</p>
            {entry.scope === "host_operator" && (
              <span className="rounded-full border border-sky-400/40 bg-sky-500/10 px-2 py-[1px] font-mono text-[9px] uppercase tracking-widest text-sky-200">
                Host operator
              </span>
            )}
            {isDiagnostic && (
              <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-[1px] font-mono text-[9px] uppercase tracking-widest text-amber-200">
                Diagnostics
              </span>
            )}
            {sourcePending && (
              <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-[1px] font-mono text-[9px] uppercase tracking-widest text-amber-200">
                Source pending
              </span>
            )}
            {!sourcePending && entry.evidenceStatus === "verified" && (
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-[1px] font-mono text-[9px] uppercase tracking-widest text-emerald-200">
                Verified
              </span>
            )}
          </div>

          <p className="mt-1 text-xs text-emerald-100/80">{entry.founderPurpose}</p>
          <dl className="mt-2 grid gap-x-4 gap-y-1 text-[11px] text-emerald-200/70 sm:grid-cols-3">
            <Kv k="Main source" v={sourceLine} />
            <Kv k="Freshness" v={freshnessLine} />
            <Kv k="Do next" v={entry.firstFounderAction} />
          </dl>
        </div>
        <span className="mt-0.5 shrink-0 rounded-md border border-emerald-500/30 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-emerald-200/80 group-open:hidden">
          Open guide
        </span>
        <span className="mt-0.5 hidden shrink-0 rounded-md border border-emerald-500/30 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-emerald-200/80 group-open:inline">
          Close
        </span>
      </summary>

      <div className="grid gap-3 border-t border-emerald-900/30 px-4 py-3 text-xs text-emerald-100/85 sm:grid-cols-2">
        <Block label="Purpose" body={entry.founderPurpose} />
        <Block
          label="Inputs (exact)"
          body={
            sourcePending
              ? "Source verification pending — do not treat this surface as verified truth."
              : entry.exactInputSources.length
                ? entry.exactInputSources.join(", ")
                : "None recorded."
          }
        />
        <Block
          label="Outputs"
          body={entry.outputs.length ? entry.outputs.join(", ") : "None recorded."}
        />
        <Block
          label="Actions"
          body={entry.actions.length ? entry.actions.join(", ") : "Read-only surface."}
        />
        <Block label="Who can act" body={entry.allowedRoles.join(", ")} />
        <Block
          label="Action audit"
          body={
            actionPending
              ? "Action verification pending — do not claim writes are audited."
              : entry.actionTrace === "read_only"
                ? "No writes — read-only monitoring."
                : (entry.auditDestination ?? "Audit destination not recorded.")
          }
        />
        <Block label="Freshness / tracking" body={humanFreshness(entry.freshnessModel)} />
        <Block label="Empty state means" body={entry.emptyMeaning} />
        <Block label="Amber / warning means" body={entry.warningMeaning} />
        <Block label="Red / failure means" body={entry.failureMeaning} />
        <Block label="Privacy & safety boundary" body={entry.privacyBoundary} />
        <Block label="Rollback / recovery" body={entry.rollbackOrRecovery} />
        {entry.dangerousActions.length > 0 && (
          <Block label="Dangerous actions" body={entry.dangerousActions.join(", ")} tone="warn" />
        )}
        {entry.accountEligibilityRule && (
          <Block label="Account eligibility rule" body={entry.accountEligibilityRule} />
        )}
        {entry.notes && <Block label="Registry note" body={entry.notes} tone="info" />}
        {entry.safeNextDrilldown && (
          <div className="sm:col-span-2">
            <Link
              to={entry.safeNextDrilldown as never}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 px-2.5 py-1 font-mono text-[11px] text-emerald-200 hover:border-emerald-300/60 hover:text-white"
            >
              Related next: {entry.safeNextDrilldown}
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        )}
      </div>
    </details>
  );
}

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[9px] uppercase tracking-widest text-emerald-300/60">{k}</dt>
      <dd className="truncate text-emerald-100/90">{v}</dd>
    </div>
  );
}

function Block({
  label,
  body,
  tone = "default",
}: {
  label: string;
  body: string;
  tone?: "default" | "warn" | "info";
}) {
  const border =
    tone === "warn"
      ? "border-amber-500/30 bg-amber-950/20 text-amber-100"
      : tone === "info"
        ? "border-sky-500/25 bg-sky-950/20 text-sky-100"
        : "border-emerald-900/40 bg-emerald-950/20 text-emerald-100/90";
  return (
    <div className={"rounded-md border px-3 py-2 " + border}>
      <p className="font-mono text-[9px] uppercase tracking-widest opacity-70">{label}</p>
      <p className="mt-0.5 text-[11px] leading-snug">{body}</p>
    </div>
  );
}

function humanSource(s: AdminRouteEntry["sourceCategory"]): string {
  switch (s) {
    case "account_truth":
      return "Account truth";
    case "browser_telemetry":
      return "Browser telemetry";
    case "provider_reported":
      return "Provider-reported";
    case "manually_entered":
      return "Manual configuration";
    case "derived":
      return "Derived";
    case "diagnostic":
      return "Diagnostic";
    case "external_configuration":
      return "External configuration";
    case "unverified":
    default:
      return "Unverified";
  }
}

function humanFreshness(f: AdminRouteEntry["freshnessModel"]): string {
  switch (f) {
    case "realtime":
      return "Realtime";
    case "polling":
      return "Polling";
    case "scheduled":
      return "Scheduled";
    case "provider_refresh":
      return "Provider refresh";
    case "manual":
      return "On demand / manual";
    case "static":
      return "Static";
    case "unknown":
    default:
      return "Unknown";
  }
}

export default AdminSurfaceGuide;
