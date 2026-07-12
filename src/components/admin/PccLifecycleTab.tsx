/**
 * Player Command Sheet — Account Lifecycle panel.
 *
 * Read-only aggregation of EXISTING lifecycle sources:
 *   • profiles.created_at
 *   • profiles_private.deletion_requested_at (30-day grace)
 *   • user_suspensions (active / historic)
 *   • account_classifications (real / internal / test / needs_classification)
 *   • get_profile_integrity_report() (orphaned profile row)
 *
 * NO hard-delete controls. NO direct auth-user deletion path. NO new deletion
 * system. Cancelling a pending deletion request is a self-serve action the
 * player performs by signing in — this panel points staff at the existing
 * account-lifecycle workflow rather than exposing a casual delete/cancel
 * button.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  ShieldAlert,
  UserX,
} from "lucide-react";
import { getPlayerLifecycle } from "@/lib/admin-player-command.functions";

function fmt(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function PccLifecycleTab({ userId }: { userId: string }) {
  const fn = useServerFn(getPlayerLifecycle);
  const q = useQuery({
    queryKey: ["pcc-lifecycle", userId],
    queryFn: () => fn({ data: { userId } }),
  });

  if (q.isLoading) {
    return (
      <div className="py-6 text-center text-xs text-emerald-200/50">Loading account lifecycle…</div>
    );
  }
  if (q.isError) {
    return (
      <div className="rounded border border-red-900/40 bg-red-950/30 p-3 text-xs text-red-200">
        Could not load lifecycle: {(q.error as any)?.message ?? "unknown error"}
      </div>
    );
  }
  const d = q.data!;

  const stateChip = (() => {
    switch (d.state) {
      case "orphaned_profile":
        return {
          icon: <UserX className="h-3 w-3" />,
          label: "Orphaned profile",
          cls: "border-amber-900/60 bg-amber-950/40 text-amber-100",
        };
      case "deletion_requested":
        return {
          icon: <Clock className="h-3 w-3" />,
          label: "Deletion requested",
          cls: "border-red-900/60 bg-red-950/40 text-red-100",
        };
      case "suspended":
        return {
          icon: <ShieldAlert className="h-3 w-3" />,
          label: "Suspended",
          cls: "border-red-900/60 bg-red-950/40 text-red-100",
        };
      default:
        return {
          icon: <CheckCircle2 className="h-3 w-3" />,
          label: "Active",
          cls: "border-emerald-900/40 bg-emerald-950/40 text-emerald-100",
        };
    }
  })();

  return (
    <div className="mt-4 space-y-3">
      {/* Canonical state chip */}
      <div
        className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold ${stateChip.cls}`}
      >
        {stateChip.icon}
        <span>Account state · {stateChip.label}</span>
      </div>

      {/* Account identity block */}
      <div className="rounded-md border border-emerald-900/40 bg-emerald-950/30 p-3 text-xs">
        <div className="mb-2 font-semibold uppercase tracking-wide text-emerald-200/60">
          Account (source: profiles / account_classifications)
        </div>
        <dl className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
          <Row k="Profile row" v={d.account.profile_exists ? "present" : "missing"} />
          <Row k="Private row" v={d.account.has_private_row ? "present" : "missing"} />
          <Row k="Created" v={fmt(d.account.created_at)} />
          <Row k="Account kind" v={d.classification.account_kind ?? "needs_classification"} />
          <Row k="Classified at" v={fmt(d.classification.classified_at)} />
          <Row k="Classification reason" v={d.classification.reason ?? "—"} />
        </dl>
      </div>

      {/* Deletion */}
      <div className="rounded-md border border-emerald-900/40 bg-emerald-950/30 p-3 text-xs">
        <div className="mb-2 font-semibold uppercase tracking-wide text-emerald-200/60">
          Deletion request (source: profiles_private.deletion_requested_at)
        </div>
        {d.deletion.requested ? (
          <div className="space-y-1 text-red-100">
            <div>
              Requested at: <span className="font-mono">{fmt(d.deletion.requested_at)}</span>
            </div>
            <div>
              Grace ends: <span className="font-mono">{fmt(d.deletion.grace_ends_at)}</span>
            </div>
            <div>
              Days remaining: <span className="font-semibold">{d.deletion.days_remaining}</span> /{" "}
              {d.deletion.grace_days}
            </div>
            <div className="mt-2 rounded border border-amber-900/50 bg-amber-950/30 p-2 text-[11px] text-amber-100/90">
              <div className="mb-1 flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3 w-3" /> Staff guidance
              </div>
              The player recovers the account by signing in during the 30-day grace window (
              <code>cancelAccountDeletion</code>, self-serve). Staff must NOT introduce a casual
              cancel-for-user button here. If policy-driven staff-side cancellation is required, use
              the existing account-lifecycle workflow — Auth identity deletion cascades profile data
              and is intentionally not exposed on this panel.
            </div>
          </div>
        ) : (
          <div className="text-emerald-200/60">No pending deletion request.</div>
        )}
      </div>

      {/* Suspension */}
      <div className="rounded-md border border-emerald-900/40 bg-emerald-950/30 p-3 text-xs">
        <div className="mb-2 font-semibold uppercase tracking-wide text-emerald-200/60">
          Suspension (source: user_suspensions)
        </div>
        {d.suspension.active ? (
          <div className="space-y-0.5 text-red-100">
            <div>
              Suspended at:{" "}
              <span className="font-mono">{fmt(d.suspension.active.suspended_at)}</span>
            </div>
            <div>Reason: {d.suspension.active.reason ?? "—"}</div>
            <div className="text-[11px] text-emerald-200/60">
              History rows: {d.suspension.history_count}. Lift/apply from the Safety panel — audited
              via <code>admin_audit_log</code>.
            </div>
          </div>
        ) : (
          <div className="text-emerald-200/60">
            No active suspension. History rows: {d.suspension.history_count}.
          </div>
        )}
      </div>

      {/* Orphan / integrity */}
      <div className="rounded-md border border-emerald-900/40 bg-emerald-950/30 p-3 text-xs">
        <div className="mb-2 font-semibold uppercase tracking-wide text-emerald-200/60">
          Profile integrity (source: get_profile_integrity_report)
        </div>
        {d.integrity.orphaned ? (
          <div className="space-y-1 text-amber-100">
            <div className="flex items-center gap-1 font-semibold">
              <UserX className="h-3 w-3" /> Orphaned profile — no auth.users identity
            </div>
            <div className="text-[11px] text-emerald-200/70">
              This is a data-integrity condition, not an account kind. Related rows (safe counts
              only):
            </div>
            <ul className="ml-4 list-disc text-[11px] text-emerald-100/80">
              <li>Sessions: {d.integrity.related_sessions ?? 0}</li>
              <li>Participations: {d.integrity.related_participations ?? 0}</li>
              <li>Support threads: {d.integrity.related_support_threads ?? 0}</li>
            </ul>
            <div className="text-[11px] text-emerald-200/60">
              No PII is surfaced here. Remediation is handled through the existing account-lifecycle
              workflow only.
            </div>
          </div>
        ) : (
          <div className="text-emerald-200/60">
            Profile row has a matching auth identity — not orphaned.
          </div>
        )}
      </div>

      {/* Actions — read-only + pointer to canonical workflow. */}
      <div className="rounded-md border border-emerald-900/40 bg-emerald-950/20 p-3 text-xs">
        <div className="mb-2 flex items-center gap-1 font-semibold uppercase tracking-wide text-emerald-200/60">
          <Info className="h-3 w-3" /> Available actions
        </div>
        <ul className="ml-4 list-disc space-y-1 text-emerald-100/80">
          <li>Review deletion request — read-only above.</li>
          <li>
            Open the canonical account-lifecycle workflow for policy actions:{" "}
            <Link
              to={"/admin/audit-log" as any}
              search={{ q: userId } as any}
              className="inline-flex items-center gap-1 text-emerald-300 underline underline-offset-2"
            >
              audit trail for this user <ExternalLink className="h-3 w-3" />
            </Link>
            .
          </li>
        </ul>
        <p className="mt-2 text-[11px] text-emerald-200/60">
          No hard-delete control is exposed here. Auth identity deletion may cascade profile data
          and is intentionally out of scope for the Player Command Sheet.
        </p>
      </div>

      {/* Trace */}
      <div className="rounded-md border border-emerald-900/30 bg-emerald-950/20 p-2 text-[11px] text-emerald-200/60">
        Sources: {d.sources.join(" · ")}
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-1">
      <dt className="text-emerald-200/50">{k}:</dt>
      <dd className="text-emerald-100/90">{v}</dd>
    </div>
  );
}
