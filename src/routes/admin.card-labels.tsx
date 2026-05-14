/**
 * Admin · Card Labels — global override panel for session card text + icons.
 *
 * Edits are stored client-side in localStorage (per-device) and applied
 * live to every PremiumSessionCard via the `useCardLabels` / `useCardIcon`
 * hooks. A live preview lets admins see changes before saving.
 */
import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  DEFAULT_LABELS,
  DEFAULT_ICONS,
  ICON_NAMES,
  ICON_REGISTRY,
  resetCardSettings,
  saveCardSettings,
  useCardSettings,
  type CardLabels,
  type CardIcons,
  type IconName,
} from "@/lib/cardLabels";

export const Route = createFileRoute("/admin/card-labels")({
  head: () => ({ meta: [{ title: "Card Labels · Admin" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: CardLabelsAdmin,
});

const LABEL_FIELDS: { key: keyof CardLabels; title: string; help: string }[] = [
  { key: "ctaJoin", title: "Join CTA", help: "Public sessions — primary button text." },
  { key: "ctaWaitlist", title: "Waitlist CTA", help: "Shown when the session is full." },
  { key: "ctaRequest", title: "Request CTA", help: "Private / club sessions requiring approval." },
  { key: "aiPick", title: "AI Pick badge", help: "Recommended-for-you ribbon." },
  { key: "hostedBy", title: "Hosted-by prefix", help: "Renders before the host name." },
  { key: "playersSuffix", title: "Players suffix", help: 'Shown after the count, e.g. "3/14 Players".' },
  { key: "slotLeftSingular", title: "Slot left (1)", help: 'Used when exactly one seat remains.' },
  { key: "slotLeftPlural", title: "Slots left (n)", help: 'Used when 2+ seats remain.' },
  { key: "fullLabel", title: "Full label", help: "Shown beside the capacity bar when full." },
];

const ICON_FIELDS: { key: keyof CardIcons; title: string; help: string }[] = [
  { key: "date", title: "Date icon", help: "Beside the date in the title block." },
  { key: "time", title: "Time icon", help: "Beside the start/end time." },
  { key: "location", title: "Location icon", help: "Beside the venue name." },
  { key: "players", title: "Players icon", help: "Beside the capacity bar." },
  { key: "host", title: "Host icon", help: "Shown when viewer is the host." },
  { key: "aiPick", title: "AI Pick icon", help: "Inside the AI Pick ribbon." },
  { key: "cta", title: "CTA trailing icon", help: "Trails the primary button label." },
];

function CardLabelsAdmin() {
  const live = useCardSettings();
  const [labels, setLabels] = React.useState<CardLabels>(live.labels);
  const [icons, setIcons] = React.useState<CardIcons>(live.icons);
  const dirty =
    JSON.stringify(labels) !== JSON.stringify(live.labels) ||
    JSON.stringify(icons) !== JSON.stringify(live.icons);

  const setLabel = (k: keyof CardLabels, v: string) => setLabels((s) => ({ ...s, [k]: v }));
  const setIcon = (k: keyof CardIcons, v: IconName) => setIcons((s) => ({ ...s, [k]: v }));

  const onSave = () => {
    saveCardSettings({ labels, icons });
    toast.success("Card labels updated", { description: "Applied to every session card on this device." });
  };
  const onReset = () => {
    resetCardSettings();
    setLabels(DEFAULT_LABELS);
    setIcons(DEFAULT_ICONS);
    toast.message("Restored defaults");
  };
  const onRevert = () => {
    setLabels(live.labels);
    setIcons(live.icons);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 text-emerald-50">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Session Card Labels</h1>
          <p className="mt-1 text-sm text-emerald-200/70">
            Override every static label and icon shown on session cards across the app.
            Changes apply instantly on this device and persist across reloads.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onRevert}
            disabled={!dirty}
            className="rounded-md border border-emerald-400/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 disabled:opacity-40"
          >
            Revert
          </button>
          <button
            onClick={onReset}
            className="rounded-md border border-amber-400/30 px-3 py-1.5 text-xs font-semibold text-amber-200"
          >
            Restore defaults
          </button>
          <button
            onClick={onSave}
            disabled={!dirty}
            className="rounded-md bg-emerald-400 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-emerald-950 disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </header>

      <PreviewCard labels={labels} icons={icons} />

      <section className="rounded-2xl border border-emerald-400/15 bg-emerald-950/40 p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.18em] text-emerald-200/80">Labels</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {LABEL_FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200/70">{f.title}</span>
              <input
                value={labels[f.key]}
                onChange={(e) => setLabel(f.key, e.target.value)}
                className="mt-1 w-full rounded-md border border-emerald-400/15 bg-emerald-950/60 px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-300/60"
              />
              <span className="mt-1 block text-[10px] text-emerald-200/50">{f.help}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-emerald-400/15 bg-emerald-950/40 p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.18em] text-emerald-200/80">Icons</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {ICON_FIELDS.map((f) => {
            const Current = ICON_REGISTRY[icons[f.key]];
            return (
              <div key={f.key}>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200/70">{f.title}</span>
                <div className="mt-1 flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-md border border-emerald-400/15 bg-emerald-950/60">
                    <Current className="h-4 w-4 text-emerald-200" />
                  </span>
                  <select
                    value={icons[f.key]}
                    onChange={(e) => setIcon(f.key, e.target.value as IconName)}
                    className="flex-1 rounded-md border border-emerald-400/15 bg-emerald-950/60 px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-300/60"
                  >
                    {ICON_NAMES.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
                <span className="mt-1 block text-[10px] text-emerald-200/50">{f.help}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function PreviewCard({ labels, icons }: { labels: CardLabels; icons: CardIcons }) {
  const IconDate = ICON_REGISTRY[icons.date];
  const IconTime = ICON_REGISTRY[icons.time];
  const IconLocation = ICON_REGISTRY[icons.location];
  const IconPlayers = ICON_REGISTRY[icons.players];
  const IconHost = ICON_REGISTRY[icons.host];
  const IconAi = ICON_REGISTRY[icons.aiPick];
  const IconCta = ICON_REGISTRY[icons.cta];
  return (
    <div className="rounded-2xl border border-emerald-400/15 bg-zinc-950 p-5 text-pearl">
      <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-200/60">Preview</div>
      <div className="rounded-2xl border border-amber-400/20 bg-zinc-900 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-amber-300">
              <IconAi className="h-2.5 w-2.5" /> {labels.aiPick}
            </span>
            <h3 className="mt-1 text-[15px] font-bold text-pearl">⚽ Sunday Kickabout</h3>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-mist">
              <span className="inline-flex items-center gap-1"><IconDate className="h-3 w-3 text-amber-300" /> Sun 18 May</span>
              <span className="inline-flex items-center gap-1"><IconTime className="h-3 w-3 text-amber-300" /> 09:00 – 11:00</span>
            </p>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">3/14</span>
        </div>
        <p className="mt-3 inline-flex items-center gap-1 text-[11px] text-mist">
          <IconLocation className="h-3 w-3 text-amber-300" /> KLCC Park · KL
        </p>
        <p className="mt-1 inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-mist">
          <IconHost className="h-2.5 w-2.5 text-amber-300" /> {labels.hostedBy} <span className="text-pearl/80">JOOO</span>
        </p>
        <div className="mt-3 flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1 text-mist">
            <IconPlayers className="h-3 w-3 text-amber-300" /> 3/14 {labels.playersSuffix}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
            11 {labels.slotLeftPlural}
          </span>
        </div>
        <button
          type="button"
          className="mt-3 inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-amber-400 text-[12px] font-bold uppercase tracking-[0.22em] text-zinc-900"
        >
          {labels.ctaJoin} <IconCta className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
