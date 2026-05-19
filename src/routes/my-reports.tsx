import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, Flag, Loader2, CheckCircle2, Clock, XCircle, Eye } from "lucide-react";
import { listMyReports, type MyReport } from "@/lib/gallery";
import { toast } from "sonner";

export const Route = createFileRoute("/my-reports")({
  head: () => ({
    meta: [
      { title: "Your Reports — ILWIR" },
      {
        name: "description",
        content:
          "Track the status of the moderation reports you've submitted to the ILWIR team.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: MyReportsPage,
});

const FILTERS: Array<{ key: "all" | MyReport["status"]; label: string }> = [
  { key: "all", label: "All" },
  { key: "open", label: "Received" },
  { key: "reviewing", label: "Reviewing" },
  { key: "resolved", label: "Resolved" },
  { key: "dismissed", label: "Dismissed" },
];

const STATUS_META: Record<
  MyReport["status"],
  { label: string; icon: React.ElementType; tone: string }
> = {
  open: {
    label: "Received",
    icon: CheckCircle2,
    tone: "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow",
  },
  reviewing: {
    label: "Reviewing",
    icon: Eye,
    tone: "border-amber-300/50 bg-amber-400/15 text-amber-200",
  },
  resolved: {
    label: "Action taken",
    icon: CheckCircle2,
    tone: "border-emerald-glow/60 bg-emerald-glow/20 text-emerald-glow",
  },
  dismissed: {
    label: "Dismissed",
    icon: XCircle,
    tone: "border-mist/40 bg-card/40 text-mist",
  },
};

function MyReportsPage() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [rows, setRows] = useState<MyReport[] | null>(null);

  useEffect(() => {
    setRows(null);
    listMyReports(filter === "all" ? undefined : filter)
      .then(setRows)
      .catch((e) => {
        toast.error((e as Error).message);
        setRows([]);
      });
  }, [filter]);

  const counts = useMemo(() => {
    const m: Record<string, number> = { all: rows?.length ?? 0 };
    rows?.forEach((r) => {
      m[r.status] = (m[r.status] ?? 0) + 1;
    });
    return m;
  }, [rows]);

  return (
    <div
      className="min-h-screen bg-onyx text-pearl"
      style={{
        paddingBottom: "calc(var(--bottom-nav-h, 4.5rem) + env(safe-area-inset-bottom) + 1.5rem)",
      }}
    >
      <header
        className="relative overflow-hidden border-b border-border/40"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.5rem)" }}
      >
        <div
          aria-hidden
          className="absolute -top-20 right-[-15%] h-60 w-60 rounded-full bg-emerald-core/20 blur-3xl"
        />
        <div className="relative flex items-center justify-between px-4 py-3">
          <Link
            to="/_tabs/profile"
            className="grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-card/70 text-pearl backdrop-blur"
            aria-label="Back"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <h1 className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-mist">
            Your Reports
          </h1>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
            <Flag className="h-4 w-4" />
          </span>
        </div>
        <div className="relative px-5 pb-5 pt-2">
          <h2 className="font-display text-2xl font-bold leading-tight text-pearl">
            Every report counts.
          </h2>
          <p className="mt-1.5 max-w-[40ch] text-[13px] text-mist">
            We received your reports. Track their progress below — our moderation team reviews
            each submission with care.
          </p>
        </div>
      </header>

      <nav
        className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-3"
        aria-label="Report status filter"
      >
        {FILTERS.map((f) => {
          const active = filter === f.key;
          const n = counts[f.key] ?? 0;
          return (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${
                active
                  ? "border-emerald-core/70 bg-emerald-core/15 text-emerald-glow"
                  : "border-border/50 bg-card/50 text-mist hover:text-pearl"
              }`}
            >
              {f.label}
              {n > 0 && (
                <span
                  className={`grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-bold ${
                    active ? "bg-emerald-glow/20 text-emerald-glow" : "bg-card text-mist"
                  }`}
                >
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-4 pt-1">
        {rows === null && (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-mist" />
          </div>
        )}

        {rows && rows.length === 0 && (
          <div className="mx-2 my-10 rounded-3xl border border-border/50 bg-card/40 p-8 text-center">
            <Flag className="mx-auto mb-3 h-7 w-7 text-mist" />
            <p className="font-display text-base font-semibold text-pearl">
              {filter === "all" ? "No reports yet" : `No ${filter} reports`}
            </p>
            <p className="mt-1 text-[12px] text-mist">
              When you flag inappropriate content, you'll see it here with live status updates.
            </p>
          </div>
        )}

        <div className="space-y-3">
          {(rows ?? []).map((r, i) => {
            const meta = STATUS_META[r.status];
            const Icon = meta.icon;
            return (
              <motion.article
                key={r.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden rounded-3xl border border-border/60 bg-card/60 shadow-elegant"
              >
                <header className="flex items-start justify-between gap-3 border-b border-border/40 bg-onyx/40 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-display text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
                      {r.target_type.replace(/_/g, " ")}
                    </p>
                    <p className="mt-0.5 line-clamp-1 font-display text-sm font-bold text-pearl">
                      {prettyReason(r.reason)}
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.14em] ${meta.tone}`}
                  >
                    <Icon className="h-3 w-3" />
                    {meta.label}
                  </span>
                </header>
                <div className="space-y-2 px-4 py-3">
                  {r.details && (
                    <p className="text-[12px] leading-relaxed text-pearl/85">"{r.details}"</p>
                  )}
                  {r.resolution_note && (
                    <p className="rounded-2xl border border-emerald-core/30 bg-emerald-core/10 px-3 py-2 text-[12px] leading-snug text-emerald-glow/90">
                      <span className="font-bold uppercase tracking-[0.14em]">Moderator: </span>
                      {r.resolution_note}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-mist">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDate(r.created_at)}
                    </span>
                    {r.status !== "open" && r.updated_at !== r.created_at && (
                      <span>Updated {formatDate(r.updated_at)}</span>
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function prettyReason(reason: string): string {
  return reason
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
