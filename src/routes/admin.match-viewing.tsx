import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ExternalLink, Plus, Trash2, Tv } from "lucide-react";
import { toast } from "sonner";
import {
  deleteMatchViewingEntry,
  listMatchViewingAdmin,
  upsertMatchViewingEntry,
} from "@/lib/match-viewing.functions";
import {
  MATCH_VIEWING_LABELS,
  viewingLinkLabel,
  type MatchViewingEntry,
  type MatchViewingLinkKind,
} from "@/lib/match-viewing";
import { MATCH_CENTRE_COMPETITIONS } from "@/lib/match-centre";

export const Route = createFileRoute("/admin/match-viewing")({
  component: MatchViewingAdminPage,
});

type Draft = {
  id?: string;
  competition_id: string;
  country_code: string;
  country_name_en: string;
  country_name_ar: string;
  broadcaster_name_en: string;
  broadcaster_name_ar: string;
  link_kind: MatchViewingLinkKind;
  platform_en: string;
  platform_ar: string;
  url: string;
  match_id: string;
  verified: boolean;
  active: boolean;
  last_checked_on: string;
  notes: string;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyDraft(): Draft {
  return {
    competition_id: "4829",
    country_code: "EG",
    country_name_en: "Egypt",
    country_name_ar: "مصر",
    broadcaster_name_en: "",
    broadcaster_name_ar: "",
    link_kind: "channel",
    platform_en: "",
    platform_ar: "",
    url: "",
    match_id: "",
    verified: false,
    active: true,
    last_checked_on: todayIso(),
    notes: "",
  };
}

function draftFromRow(row: MatchViewingEntry): Draft {
  return {
    id: row.id,
    competition_id: row.competition_id ?? "",
    country_code: row.country_code,
    country_name_en: row.country_name_en,
    country_name_ar: row.country_name_ar,
    broadcaster_name_en: row.broadcaster_name_en,
    broadcaster_name_ar: row.broadcaster_name_ar,
    link_kind: row.link_kind,
    platform_en: row.platform_en ?? "",
    platform_ar: row.platform_ar ?? "",
    url: row.url,
    match_id: row.match_id ?? "",
    verified: row.verified,
    active: row.active,
    last_checked_on: row.last_checked_on,
    notes: row.notes ?? "",
  };
}

function competitionName(competitionId: string | null): string {
  if (!competitionId) return "All competitions";
  return (
    MATCH_CENTRE_COMPETITIONS.find((c) => c.id === competitionId)?.name.en ??
    competitionId
  );
}

function MatchViewingAdminPage() {
  const list = useServerFn(listMatchViewingAdmin);
  const upsert = useServerFn(upsertMatchViewingEntry);
  const del = useServerFn(deleteMatchViewingEntry);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(emptyDraft);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["match-viewing-admin"],
    queryFn: () => list({}),
  });

  const save = useMutation({
    mutationFn: (d: Draft) => {
      if (!d.url.trim().startsWith("https://")) {
        throw new Error("Only https:// links are allowed");
      }
      if (d.link_kind === "live_event" && !d.match_id.trim()) {
        throw new Error("A live_event link needs the match id it belongs to");
      }
      return upsert({
        data: {
          id: d.id,
          competition_id: d.competition_id.trim() || null,
          country_code: d.country_code.trim().toUpperCase(),
          country_name_en: d.country_name_en.trim(),
          country_name_ar: d.country_name_ar.trim(),
          broadcaster_name_en: d.broadcaster_name_en.trim(),
          broadcaster_name_ar: d.broadcaster_name_ar.trim(),
          link_kind: d.link_kind,
          platform_en: d.platform_en.trim(),
          platform_ar: d.platform_ar.trim(),
          url: d.url.trim(),
          match_id: d.link_kind === "live_event" ? d.match_id.trim() : null,
          verified: d.verified,
          active: d.active,
          last_checked_on: d.last_checked_on,
          notes: d.notes.trim() || null,
        } as any,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["match-viewing-admin"] });
      setDraft(emptyDraft());
      toast.success("Viewing directory entry saved");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to save viewing directory entry");
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["match-viewing-admin"] });
      toast.success("Viewing directory entry deleted");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to delete viewing directory entry");
    },
  });

  const rows = (data ?? []) as MatchViewingEntry[];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="flex items-start gap-3">
        <Tv className="mt-1 h-5 w-5 text-foreground" aria-hidden="true" />
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">
            Match Centre — Where to Watch
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Admin-managed viewing directory for <code>/match-centre</code>. Only{" "}
            <strong>verified + active</strong> rows are public. General channel links
            always render as “{MATCH_VIEWING_LABELS.visitBroadcaster.en} /{" "}
            {MATCH_VIEWING_LABELS.visitBroadcaster.ar}”. “{MATCH_VIEWING_LABELS.watchMatch.en} /{" "}
            {MATCH_VIEWING_LABELS.watchMatch.ar}” appears only for a verified{" "}
            <code>live_event</code> row tied to one match id and the visitor’s selected
            viewing country. Never add unlicensed streams or paid subscription offers.
          </p>
        </div>
      </div>

      <section className="mt-6 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-sm uppercase tracking-widest text-muted-foreground/80">
          {draft.id ? "Edit entry" : "Add entry"}
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-xs text-muted-foreground">
            Competition
            <select
              value={draft.competition_id}
              onChange={(e) => setDraft({ ...draft, competition_id: e.target.value })}
              className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
            >
              <option value="">All competitions</option>
              {MATCH_CENTRE_COMPETITIONS.map((competition) => (
                <option key={competition.id} value={competition.id}>
                  {competition.name.en} ({competition.id})
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1 text-xs text-muted-foreground">
            Link kind
            <select
              value={draft.link_kind}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  link_kind: e.target.value as MatchViewingLinkKind,
                })
              }
              className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
            >
              <option value="channel">channel — broadcaster page / app</option>
              <option value="live_event">live_event — verified link for one match</option>
            </select>
          </label>

          <label className="grid gap-1 text-xs text-muted-foreground">
            Country code (ISO 2 letters)
            <input
              value={draft.country_code}
              onChange={(e) =>
                setDraft({ ...draft, country_code: e.target.value.toUpperCase() })
              }
              maxLength={2}
              placeholder="EG"
              className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-xs text-muted-foreground">
              Country name (EN)
              <input
                value={draft.country_name_en}
                onChange={(e) => setDraft({ ...draft, country_name_en: e.target.value })}
                className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Country name (AR)
              <input
                dir="rtl"
                value={draft.country_name_ar}
                onChange={(e) => setDraft({ ...draft, country_name_ar: e.target.value })}
                className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-xs text-muted-foreground">
              Broadcaster (EN)
              <input
                value={draft.broadcaster_name_en}
                onChange={(e) =>
                  setDraft({ ...draft, broadcaster_name_en: e.target.value })
                }
                placeholder="ON Sport"
                className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Broadcaster (AR)
              <input
                dir="rtl"
                value={draft.broadcaster_name_ar}
                onChange={(e) =>
                  setDraft({ ...draft, broadcaster_name_ar: e.target.value })
                }
                placeholder="أون سبورت"
                className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-xs text-muted-foreground">
              Platform (EN)
              <input
                value={draft.platform_en}
                onChange={(e) => setDraft({ ...draft, platform_en: e.target.value })}
                placeholder="YouTube / Android app"
                className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Platform (AR)
              <input
                dir="rtl"
                value={draft.platform_ar}
                onChange={(e) => setDraft({ ...draft, platform_ar: e.target.value })}
                placeholder="يوتيوب"
                className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </label>
          </div>

          <label className="grid gap-1 text-xs text-muted-foreground md:col-span-2">
            Official URL (https only)
            <input
              dir="ltr"
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
              placeholder="https://www.youtube.com/@ONSporteg"
              className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
            />
          </label>

          {draft.link_kind === "live_event" ? (
            <label className="grid gap-1 text-xs text-muted-foreground">
              Match id (TheSportsDB event id)
              <input
                dir="ltr"
                value={draft.match_id}
                onChange={(e) => setDraft({ ...draft, match_id: e.target.value })}
                placeholder="2561191"
                className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </label>
          ) : null}

          <label className="grid gap-1 text-xs text-muted-foreground">
            Last checked (YYYY-MM-DD)
            <input
              type="date"
              value={draft.last_checked_on}
              onChange={(e) =>
                setDraft({ ...draft, last_checked_on: e.target.value })
              }
              className="min-h-11 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
            />
          </label>

          <div className="flex flex-wrap items-center gap-5 md:col-span-2">
            <label className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={draft.verified}
                onChange={(e) => setDraft({ ...draft, verified: e.target.checked })}
                className="h-5 w-5"
              />
              Verified official link
            </label>
            <label className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                className="h-5 w-5"
              />
              Active (shown publicly when verified)
            </label>
          </div>

          <label className="grid gap-1 text-xs text-muted-foreground md:col-span-2">
            Internal notes (not shown publicly)
            <textarea
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              rows={2}
              className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => save.mutate(draft)}
            disabled={save.isPending}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500/20 px-4 py-2 text-sm font-medium text-foreground ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {save.isPending ? "Saving…" : draft.id ? "Save changes" : "Add entry"}
          </button>
          {draft.id ? (
            <button
              type="button"
              onClick={() => setDraft(emptyDraft())}
              className="min-h-11 rounded-xl border border-border px-4 py-2 text-sm text-muted-foreground"
            >
              Cancel edit
            </button>
          ) : null}
        </div>
      </section>

      <div className="mt-6 space-y-3">
        {isLoading && (
          <p className="text-sm text-muted-foreground">Loading viewing directory…</p>
        )}
        {isError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm">
            <p>Viewing directory could not be loaded. No entries were changed.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 min-h-11 rounded-lg border border-rose-400/40 px-3 text-xs"
            >
              Try again
            </button>
          </div>
        )}
        {!isLoading && !isError && rows.length === 0 && (
          <p className="text-sm text-muted-foreground">No viewing directory entries yet.</p>
        )}
        {!isLoading &&
          !isError &&
          rows.map((row) => (
            <div
              key={row.id}
              className="rounded-2xl border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">
                    {row.broadcaster_name_en}{" "}
                    <span className="font-normal text-muted-foreground">
                      ({row.broadcaster_name_ar})
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.country_name_en} ({row.country_code}) ·{" "}
                    {competitionName(row.competition_id)} · {row.link_kind}
                    {row.platform_en ? ` · ${row.platform_en}` : ""}
                  </p>
                  <p className="mt-1 break-all text-xs text-muted-foreground">
                    {row.url}
                    {row.match_id ? ` · match ${row.match_id}` : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                    <span
                      className={
                        row.verified
                          ? "rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-foreground"
                          : "rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-foreground"
                      }
                    >
                      {row.verified ? "verified" : "unverified"}
                    </span>
                    <span
                      className={
                        row.active
                          ? "rounded-full border border-border px-2 py-0.5 text-foreground"
                          : "rounded-full border border-border px-2 py-0.5 text-muted-foreground"
                      }
                    >
                      {row.active ? "active" : "inactive"}
                    </span>
                    <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                      checked {row.last_checked_on}
                    </span>
                    <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                      button: {viewingLinkLabel(row, "en")}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={row.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-emerald-500/10 px-3 text-xs text-foreground ring-1 ring-emerald-400/30"
                  >
                    Open <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setDraft(draftFromRow(row))}
                    className="min-h-11 rounded-lg bg-emerald-500/10 px-3 text-xs text-foreground ring-1 ring-emerald-400/30"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    onClick={() => {
                      if (window.confirm(`Delete ${row.broadcaster_name_en} — ${row.url}?`)) {
                        remove.mutate(row.id);
                      }
                    }}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-rose-500/10 p-2 text-rose-600 ring-1 ring-rose-400/30 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}
