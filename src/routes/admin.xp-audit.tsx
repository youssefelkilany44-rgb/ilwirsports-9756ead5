import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  RefreshCw,
  Search,
  Wrench,
  AlertTriangle,
  CheckCircle2,
  Download,
} from "lucide-react";
import { backfillMissionXp, getUserXpAudit } from "@/lib/admin/xp-audit.functions";
import { csvCell } from "@/lib/csv";

export const Route = createFileRoute("/admin/xp-audit")({
  head: () => ({
    meta: [{ title: "XP Audit · ILWIR Admin" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: AdminXpAuditPage,
});

function AdminXpAuditPage() {
  const auditFn = useServerFn(getUserXpAudit);
  const backfillFn = useServerFn(backfillMissionXp);

  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState<{
    kind: "id" | "handle" | "email";
    value: string;
  } | null>(null);

  const audit = useQuery({
    queryKey: ["admin-xp-audit", submitted],
    queryFn: () => {
      if (!submitted) return null as any;
      const arg: any = {};
      arg[submitted.kind === "id" ? "userId" : submitted.kind] = submitted.value;
      return auditFn({ data: arg });
    },
    enabled: !!submitted,
    staleTime: 0,
  });

  const dryRun = useMutation({
    mutationFn: () => backfillFn({ data: { dryRun: true, userId: audit.data?.user.id } }),
    onSuccess: (r: any) =>
      toast.success(
        `Dry run: ${r.missionsToInsert} missions · ${r.milestoneXpRows} milestones to backfill`,
      ),
    onError: (e: any) => toast.error(e?.message ?? "Backfill dry-run failed"),
  });

  const apply = useMutation({
    mutationFn: () => backfillFn({ data: { dryRun: false, userId: audit.data?.user.id } }),
    onSuccess: (r: any) => {
      toast.success(
        `Backfilled: ${r.insertedMissions} missions, ${r.insertedMilestoneXp} milestone XP`,
      );
      audit.refetch();
    },
    onError: (e: any) => toast.error(e?.message ?? "Backfill failed"),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = query.trim();
    if (!v) return;
    const kind = v.includes("@") ? "email" : /^[0-9a-f-]{36}$/i.test(v) ? "id" : "handle";
    setSubmitted({ kind, value: v });
  };

  const download = (filename: string, mime: string, content: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportJson = () => {
    if (!audit.data) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const slug = audit.data.user.username ?? audit.data.user.id;
    download(
      `xp-audit-${slug}-${stamp}.json`,
      "application/json",
      JSON.stringify(audit.data, null, 2),
    );
    toast.success("Exported JSON");
  };

  const exportCsv = () => {
    if (!audit.data) return;
    const d = audit.data;
    // Formula-neutralised, not just quoted: display names are user-controlled and
    // a leading =, +, - or @ would run when staff open this export.
    const esc = (v: any) => csvCell(v);
    const lines: string[] = [];
    lines.push("section,key,value");
    lines.push(`user,id,${esc(d.user.id)}`);
    lines.push(`user,username,${esc(d.user.username)}`);
    lines.push(`user,display_name,${esc(d.user.display_name)}`);
    lines.push(`canonical,xpTotal,${d.canonical.xpTotal}`);
    lines.push(`canonical,level,${d.canonical.level}`);
    lines.push(`canonical,xpIntoLevel,${d.canonical.xpIntoLevel}`);
    lines.push(`canonical,xpForNext,${d.canonical.xpForNext}`);
    lines.push(`counts,xpEventsCount,${d.xpEventsCount}`);
    lines.push(`counts,planCompletions,${d.planCompletions}`);
    lines.push(`counts,milestoneUnlocksRecorded,${d.milestoneUnlocksRecorded}`);
    lines.push(`counts,milestoneWeeksEarned,${d.milestoneWeeksEarned}`);
    lines.push(`anomalies,missingMissionXp,${d.anomalies.missingMissionXp}`);
    lines.push(`anomalies,missingMilestoneXp,${d.anomalies.missingMilestoneXp}`);
    lines.push(`anomalies,xpEventsAtLimit,${d.anomalies.xpEventsAtLimit}`);
    lines.push("");
    lines.push("by_reason,reason,count,sum_xp");
    for (const [r, v] of Object.entries(d.byReason) as [string, { count: number; sum: number }][]) {
      lines.push(`by_reason,${esc(r)},${v.count},${v.sum}`);
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const slug = d.user.username ?? d.user.id;
    download(`xp-audit-${slug}-${stamp}.csv`, "text/csv", lines.join("\n"));
    toast.success("Exported CSV");
  };

  return (
    <div className="p-5 md:p-8 space-y-6 text-foreground">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
            Diagnostics
          </p>
          <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold">
            <Activity className="h-5 w-5" /> XP audit
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Compare <code>xp_events</code> totals, computed level, and surface counts for any user.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => dryRun.mutate()}
            disabled={dryRun.isPending}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:border-emerald-400/40 disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" /> Dry-run backfill{" "}
            {audit.data ? "(this user)" : "(all users)"}
          </button>
          <button
            onClick={() => {
              if (
                !confirm(
                  "Apply backfill? This will insert missing XP rows from plan_item_completions.",
                )
              )
                return;
              apply.mutate();
            }}
            disabled={apply.isPending}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-700/40 bg-amber-900/20 px-3 py-1.5 text-xs text-amber-100 hover:border-amber-500/60 disabled:opacity-50"
          >
            <Wrench className="h-3.5 w-3.5" /> Apply backfill
          </button>
        </div>
      </header>

      <form onSubmit={submit} className="flex gap-2 max-w-xl">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="user UUID, username, or email"
          className="flex-1 rounded-md border border-border bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus:border-emerald-400/40 focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700/40 bg-emerald-900/30 px-3 py-2 text-xs hover:border-emerald-400/40"
        >
          <Search className="h-3.5 w-3.5" /> Audit
        </button>
      </form>

      {audit.isFetching && <p className="text-xs text-muted-foreground">Loading…</p>}
      {audit.error && (
        <p className="text-xs text-rose-300">Failed: {(audit.error as any)?.message}</p>
      )}

      {audit.data && (
        <>
          <Section title="User">
            <p className="text-sm">
              {audit.data.user.display_name ?? "—"}{" "}
              <span className="text-muted-foreground">@{audit.data.user.username ?? "—"}</span>
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">{audit.data.user.id}</p>
          </Section>

          <Section title="Canonical (matches /profile · /rewards · /admin)">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Total XP" value={audit.data.canonical.xpTotal} />
              <Stat label="Level" value={audit.data.canonical.level} />
              <Stat label="XP into level" value={audit.data.canonical.xpIntoLevel} />
              <Stat label="XP for next" value={audit.data.canonical.xpForNext} />
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {audit.data.xpEventsCount} xp_events rows · {audit.data.planCompletions} plan
              completions · {audit.data.milestoneUnlocksRecorded} milestone unlocks recorded ·{" "}
              {audit.data.milestoneWeeksEarned} milestone weeks earned
            </p>
          </Section>

          <Section title="Anomalies">
            {audit.data.anomalies.missingMissionXp === 0 &&
            audit.data.anomalies.missingMilestoneXp === 0 &&
            !audit.data.anomalies.xpEventsAtLimit ? (
              <p className="inline-flex items-center gap-1.5 text-sm text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> No anomalies detected
              </p>
            ) : (
              <ul className="space-y-1 text-sm text-amber-200">
                {audit.data.anomalies.missingMissionXp > 0 && (
                  <li className="flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" /> {audit.data.anomalies.missingMissionXp}{" "}
                    completions are missing a matching weekly_mission xp_event
                  </li>
                )}
                {audit.data.anomalies.missingMilestoneXp > 0 && (
                  <li className="flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" /> {audit.data.anomalies.missingMilestoneXp}{" "}
                    earned milestone weeks are missing weekly_milestone xp_event
                  </li>
                )}
                {audit.data.anomalies.xpEventsAtLimit && (
                  <li className="flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" /> xp_events query hit the 50k row cap —
                    totals may undercount.
                  </li>
                )}
                {audit.data.anomalies.planCompletionsAtLimit && (
                  <li className="flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" /> plan completion query hit the 50k row cap —
                    missing-mission checks may undercount.
                  </li>
                )}
                {audit.data.anomalies.milestoneUnlocksAtLimit && (
                  <li className="flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" /> milestone unlock query hit the 5k row cap —
                    missing-milestone checks may undercount.
                  </li>
                )}
              </ul>
            )}
          </Section>

          <Section title="Breakdown by reason">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
              {(Object.entries(audit.data.byReason) as [string, { count: number; sum: number }][])
                .sort((a, b) => b[1].sum - a[1].sum)
                .map(([reason, v]) => (
                  <div
                    key={reason}
                    className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-1.5"
                  >
                    <span className="font-mono text-xs">{reason}</span>
                    <span className="text-muted-foreground">
                      {v.count} × → <b className="text-foreground">{v.sum} XP</b>
                    </span>
                  </div>
                ))}
            </div>
          </Section>

          <Section title="Recent events">
            <ul className="divide-y divide-emerald-900/30 text-xs">
              {audit.data.recent.map((r: any, i: number) => (
                <li key={i} className="grid grid-cols-[80px_140px_1fr] gap-3 py-1.5">
                  <span className="font-mono text-muted-foreground">+{r.amount}</span>
                  <span className="font-mono text-muted-foreground">{r.reason}</span>
                  <span className="text-muted-foreground truncate">
                    {new Date(r.created_at).toLocaleString()} · {JSON.stringify(r.meta ?? {})}
                  </span>
                </li>
              ))}
            </ul>
          </Section>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => audit.refetch()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:border-emerald-400/40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${audit.isFetching ? "animate-spin" : ""}`} />{" "}
              Refresh
            </button>
            <button
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:border-emerald-400/40"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:border-emerald-400/40"
            >
              <Download className="h-3.5 w-3.5" /> Export JSON
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-3 text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-md border border-border bg-card px-3 py-2">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-xl font-bold text-foreground">{value}</p>
    </div>
  );
}

