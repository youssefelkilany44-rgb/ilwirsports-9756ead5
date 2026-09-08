/**
 * Admin Broadcast Center — `/admin/announcements`
 *
 * Compose a notification, pick an audience, schedule or send now, and watch
 * past campaigns. Audience builder is a thin UI over the four filters
 * (everyone / onboardedOnly / roles / sportIds) accepted by the
 * `previewAudience` and `createBroadcast` server fns.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  listBroadcasts,
  previewAudience,
  createBroadcast,
  cancelBroadcast,
  sendBroadcastNow,
  listSportsForBroadcast,
  type BroadcastAudience,
} from "@/lib/broadcasts.functions";
import { Megaphone, Send, Clock, Users, X, CheckCircle2, AlertTriangle, Loader2, CalendarClock, Filter } from "lucide-react";
import { toast } from "sonner";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/admin/announcements")({
  head: () => ({
    meta: [
      { title: "Broadcast Center · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AnnouncementsPage,
});

const ROLE_OPTIONS = ["admin", "moderator", "store_manager", "tournament_manager", "host"];

type FormState = {
  title: string;
  body: string;
  link: string;
  priority: number;
  scheduledFor: string;
  audience: BroadcastAudience;
};

const initialForm: FormState = {
  title: "",
  body: "",
  link: "",
  priority: 5,
  scheduledFor: "",
  audience: { everyone: true },
};

function AnnouncementsPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listBroadcasts);
  const sportsFn = useServerFn(listSportsForBroadcast);
  const previewFn = useServerFn(previewAudience);
  const createFn = useServerFn(createBroadcast);
  const sendNowFn = useServerFn(sendBroadcastNow);
  const cancelFn = useServerFn(cancelBroadcast);

  const [form, setForm] = useState<FormState>(initialForm);
  /**
   * Mass-send confirm arm. An `everyone` broadcast targets every profile, so
   * the first tap only arms (showing the live preview count) and the second
   * tap sends with `confirmMassSend: true`. The server enforces the flag —
   * this state is the estimate + preview + confirm step, not the boundary.
   */
  const [confirmArmed, setConfirmArmed] = useState(false);

  const list = useQuery({ queryKey: ["admin-broadcasts"], queryFn: () => listFn() });
  const sports = useQuery({ queryKey: ["admin-broadcast-sports"], queryFn: () => sportsFn() });

  const audienceForServer = useMemo<BroadcastAudience>(() => {
    const a: BroadcastAudience = {};
    if (form.audience.everyone) a.everyone = true;
    if (form.audience.onboardedOnly) a.onboardedOnly = true;
    if (form.audience.roles?.length) a.roles = form.audience.roles;
    if (form.audience.sportIds?.length) a.sportIds = form.audience.sportIds;
    return a;
  }, [form.audience]);

  const previewQ = useQuery({
    queryKey: ["admin-broadcast-preview", audienceForServer],
    queryFn: () => previewFn({ data: { audience: audienceForServer } }),
    staleTime: 5_000,
  });

  // Mirrors validateBroadcastAudience server-side (which stays authoritative):
  // a blank audience would resolve to every profile, so it can never submit.
  const audienceValid =
    !!audienceForServer.everyone ||
    !!audienceForServer.onboardedOnly ||
    (audienceForServer.roles?.length ?? 0) > 0 ||
    (audienceForServer.sportIds?.length ?? 0) > 0;
  const isMassSend = !!audienceForServer.everyone;

  const createMut = useMutation({
    mutationFn: (vars: { sendNow: boolean; confirmed: boolean }) =>
      createFn({
        data: {
          title: form.title.trim(),
          body: form.body.trim() || null,
          link: form.link.trim() || null,
          audience: audienceForServer,
          priority: form.priority,
          scheduledFor: form.scheduledFor ? new Date(form.scheduledFor).toISOString() : null,
          sendNow: vars.sendNow,
          confirmMassSend: vars.confirmed,
        },
      }),
    onSuccess: async (res, vars) => {
      toast.success(
        vars.sendNow
          ? `Queued for ${res.recipient_count} recipient(s). Dispatching now.`
          : `Saved (${res.status}). ${res.recipient_count} recipient(s).`,
      );
      if (vars.sendNow) {
        try {
          await sendNowFn({ data: { id: res.id } });
        } catch (e: any) {
          toast.error(`Dispatch failed: ${e?.message ?? e}`);
        }
      }
      setForm(initialForm);
      setConfirmArmed(false);
      qc.invalidateQueries({ queryKey: ["admin-broadcasts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to create"),
  });

  /** First tap arms the mass-send confirm; second tap sends. */
  const submit = (sendNow: boolean) => {
    if (isMassSend && !confirmArmed) {
      setConfirmArmed(true);
      return;
    }
    createMut.mutate({ sendNow, confirmed: isMassSend });
  };

  const disarm = () => setConfirmArmed(false);

  // A newly armed confirm names a specific audience estimate — re-picking
  // the audience disarms rather than sending to a count nobody reviewed.
  useEffect(() => {
    setConfirmArmed(false);
  }, [JSON.stringify(audienceForServer)]);

  const cancelMut = useMutation({
    mutationFn: (id: string) => cancelFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Cancelled");
      qc.invalidateQueries({ queryKey: ["admin-broadcasts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const toggleRole = (r: string) => {
    const set = new Set(form.audience.roles ?? []);
    set.has(r) ? set.delete(r) : set.add(r);
    setForm((f) => ({ ...f, audience: { ...f.audience, roles: [...set] } }));
  };
  const toggleSport = (id: string) => {
    const set = new Set(form.audience.sportIds ?? []);
    set.has(id) ? set.delete(id) : set.add(id);
    setForm((f) => ({ ...f, audience: { ...f.audience, sportIds: [...set] } }));
  };

  const canSubmit =
    form.title.trim().length > 0 && audienceValid && !createMut.isPending;

  return (
    <div className="p-5 md:p-8 lg:p-10 space-y-8">
      {/* Header */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-300/60 text-xs uppercase tracking-[0.2em]">
            <Megaphone className="h-3.5 w-3.5" /> Broadcast Center
          </div>
          <h1 className="mt-1 text-2xl md:text-3xl font-semibold text-foreground">
            Send an announcement
          </h1>
          <p className="mt-1 text-sm text-muted-foreground max-w-xl">
            Pushes flow through user preferences, quiet hours, and the 1/day admin cap. Audience
            filters AND-combine.
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-6">
        {/* Compose */}
        <div className="rounded-2xl border border-emerald-500/15 bg-card/80 backdrop-blur p-5 md:p-6 space-y-5">
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider text-emerald-300/60">Title</label>
            <input
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              maxLength={120}
              placeholder="🏆 Friday night opens at 7pm"
              className="w-full rounded-lg bg-card border border-emerald-500/15 px-3 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider text-emerald-300/60">Body</label>
            <textarea
              value={form.body}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
              rows={3}
              maxLength={500}
              placeholder="What players need to know."
              className="w-full rounded-lg bg-card border border-emerald-500/15 px-3 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-emerald-400/40 resize-none"
            />
            <div className="text-right text-[10px] text-muted-foreground">{form.body.length}/500</div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-xs uppercase tracking-wider text-emerald-300/60">
                Deep link (optional)
              </label>
              <input
                value={form.link}
                onChange={(e) => setForm((f) => ({ ...f, link: e.target.value }))}
                placeholder="/sessions or https://…"
                className="w-full rounded-lg bg-card border border-emerald-500/15 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs uppercase tracking-wider text-emerald-300/60">
                Priority (1–10)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: Number(e.target.value) || 5 }))}
                className="w-full rounded-lg bg-card border border-emerald-500/15 px-3 py-2 text-sm text-foreground"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider text-emerald-300/60 flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5" /> Schedule (optional — leave empty to send
              now)
            </label>
            <input
              type="datetime-local"
              value={form.scheduledFor}
              onChange={(e) => setForm((f) => ({ ...f, scheduledFor: e.target.value }))}
              className="w-full rounded-lg bg-card border border-emerald-500/15 px-3 py-2 text-sm text-foreground"
            />
          </div>

          {/* Audience builder */}
          <div className="rounded-xl border border-emerald-500/10 bg-card p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm text-foreground">
                <Filter className="h-4 w-4 text-emerald-400" /> Audience
              </div>
              <div className="flex items-center gap-1.5 text-xs text-emerald-300">
                <Users className="h-3.5 w-3.5" />
                {previewQ.isFetching ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <span className="font-mono">{previewQ.data?.count ?? 0}</span>
                )}
                <span className="text-muted-foreground">recipients</span>
              </div>
            </div>

            <Toggle
              label="Everyone (all profiles)"
              checked={!!form.audience.everyone}
              onChange={(v) =>
                setForm((f) => ({
                  ...f,
                  audience: v
                    ? { everyone: true, onboardedOnly: f.audience.onboardedOnly }
                    : { ...f.audience, everyone: false },
                }))
              }
            />
            <Toggle
              label="Onboarded only"
              checked={!!form.audience.onboardedOnly}
              onChange={(v) =>
                setForm((f) => ({ ...f, audience: { ...f.audience, onboardedOnly: v } }))
              }
            />

            {!form.audience.everyone && (
              <>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-emerald-300/50 mb-2">
                    Roles
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ROLE_OPTIONS.map((r) => {
                      const active = form.audience.roles?.includes(r);
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => toggleRole(r)}
                          className={
                            "px-2.5 py-1 rounded-full text-xs border transition " +
                            (active
                              ? "bg-emerald-400/20 border-emerald-400/60 text-foreground"
                              : "bg-card border-emerald-500/15 text-muted-foreground hover:border-emerald-400/30")
                          }
                        >
                          {r}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-emerald-300/50 mb-2">
                    Sports
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {(sports.data?.sports ?? []).map((s: any) => {
                      const active = form.audience.sportIds?.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggleSport(s.id)}
                          className={
                            "px-2.5 py-1 rounded-full text-xs border transition " +
                            (active
                              ? "bg-amber-400/20 border-amber-400/60 text-amber-100"
                              : "bg-card border-emerald-500/15 text-muted-foreground hover:border-amber-400/30")
                          }
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Actions */}
          {!audienceValid && form.title.trim().length > 0 && (
            <p className="text-xs text-amber-200/80" role="status">
              Pick an audience first — everyone, onboarded, a role, or a sport. A blank
              audience would target every profile.
            </p>
          )}
          {isMassSend && confirmArmed && (
            <div
              className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 space-y-2"
              role="alert"
            >
              <p className="text-sm text-amber-100">
                You are about to notify{" "}
                <span className="font-mono font-semibold">
                  {previewQ.isFetching ? "…" : (previewQ.data?.count ?? 0)}
                </span>{" "}
                profiles (everyone). This cannot be unsent — cancelling only stops
                campaigns still queued.
              </p>
              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  onClick={disarm}
                  className="px-3 py-1.5 rounded-lg bg-card border border-emerald-500/20 text-foreground text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-3 justify-end pt-1">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => submit(false)}
              className="px-4 py-2 rounded-lg bg-card border border-emerald-500/20 text-foreground text-sm disabled:opacity-50 hover:border-emerald-400/40"
            >
              {form.scheduledFor
                ? isMassSend && !confirmArmed
                  ? "Review mass send"
                  : "Schedule"
                : isMassSend && !confirmArmed
                  ? "Review mass send"
                  : "Save draft"}
            </button>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => submit(true)}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-emerald-500 text-emerald-950 text-sm font-medium flex items-center gap-2 disabled:opacity-50"
            >
              {createMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {isMassSend && !confirmArmed ? "Review mass send" : "Confirm mass send"}
            </button>
          </div>
        </div>

        {/* Preview card */}
        <div className="rounded-2xl border border-amber-300/20 bg-gradient-to-br from-amber-500/[0.04] to-transparent p-5 md:p-6">
          <div className="text-xs uppercase tracking-[0.2em] text-amber-200/60 flex items-center gap-1.5">
            <DiamondIcon className="h-3.5 w-3.5" /> Preview
          </div>
          <div className="mt-4 rounded-xl border border-emerald-500/15 bg-card p-4">
            <div className="text-sm font-semibold text-foreground line-clamp-2">
              {form.title || "Your title appears here"}
            </div>
            {form.body && (
              <div className="mt-1 text-sm text-foreground/70 whitespace-pre-wrap">
                {form.body}
              </div>
            )}
            <div className="mt-3 text-[10px] uppercase tracking-wider text-emerald-300/40">
              Priority {form.priority} · admin_broadcast
            </div>
          </div>
        </div>
      </div>

      {/* Past campaigns */}
      <div className="rounded-2xl border border-emerald-500/15 bg-card/80 backdrop-blur">
        <div className="px-5 py-4 border-b border-emerald-500/10 flex items-center justify-between">
          <div className="text-sm font-medium text-foreground">Recent campaigns</div>
          {list.isFetching && <Loader2 className="h-4 w-4 animate-spin text-emerald-300/60" />}
        </div>
        <div className="divide-y divide-emerald-500/5">
          {(list.data?.campaigns ?? []).length === 0 && !list.isLoading && (
            <div className="p-8 text-center text-sm text-muted-foreground">No campaigns yet.</div>
          )}
          {(list.data?.campaigns ?? []).map((c: any) => (
            <div key={c.id} className="px-5 py-4 flex items-start gap-4">
              <StatusBadge status={c.status} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-foreground truncate">{c.title}</div>
                {c.body && <div className="text-xs text-muted-foreground line-clamp-1">{c.body}</div>}
                <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-emerald-300/50">
                  <span className="flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {c.sent_count}/{c.recipient_count}
                  </span>
                  {c.skipped_count > 0 && <span>· {c.skipped_count} skipped</span>}
                  {c.scheduled_for && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(c.scheduled_for).toLocaleString()}
                    </span>
                  )}
                  {c.error && (
                    <span className="text-rose-300 flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" /> {c.error}
                    </span>
                  )}
                </div>
              </div>
              {(c.status === "draft" || c.status === "queued") && (
                <button
                  onClick={() => cancelMut.mutate(c.id)}
                  className="text-xs text-rose-300/80 hover:text-rose-200 px-2 py-1 rounded border border-rose-400/20 hover:border-rose-400/40"
                >
                  <X className="h-3 w-3 inline" /> Cancel
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <span className="text-sm text-foreground/80">{label}</span>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={
          "w-10 h-5 rounded-full transition relative " +
          (checked ? "bg-emerald-400" : "bg-emerald-500/15")
        }
      >
        <span
          className={
            "absolute top-0.5 h-4 w-4 rounded-full bg-emerald-950 transition-all " +
            (checked ? "left-[22px]" : "left-0.5")
          }
        />
      </button>
    </label>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { c: string; icon: any }> = {
    draft: { c: "bg-zinc-500/20 text-zinc-200 border-zinc-400/30", icon: Clock },
    queued: { c: "bg-amber-500/20 text-amber-100 border-amber-400/30", icon: Clock },
    sending: { c: "bg-sky-500/20 text-sky-100 border-sky-400/30", icon: Loader2 },
    sent: { c: "bg-emerald-500/20 text-foreground border-emerald-400/30", icon: CheckCircle2 },
    cancelled: { c: "bg-zinc-700/30 text-zinc-300 border-zinc-500/30", icon: X },
    failed: { c: "bg-rose-500/20 text-rose-100 border-rose-400/30", icon: AlertTriangle },
  };
  const v = map[status] ?? map.draft;
  const Icon = v.icon;
  return (
    <span
      className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] uppercase tracking-wider ${v.c}`}
    >
      <Icon className={"h-3 w-3" + (status === "sending" ? " animate-spin" : "")} />
      {status}
    </span>
  );
}
