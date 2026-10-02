import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { createTournament } from "@/lib/tournaments.functions";
import { CompletionScene } from "@/components/ui/ilwir";
import { requireAuthClient } from "@/lib/require-auth-client";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/tournaments/new")({
  beforeLoad: async () => requireAuthClient(),
  validateSearch: (s: Record<string, unknown>) => {
    const raw = typeof s.clubId === "string" ? s.clubId.trim() : "";
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const valid = raw && UUID_RE.test(raw);
    return {
      clubId: valid ? raw : undefined,
      clubIdInvalid: !!raw && !valid,
    };
  },
  head: () => ({ meta: [{ title: "Create Tournament — ILWIR" }] }),
  component: () => (
    <FeatureGate feature="tournaments">
      <NewTournament />
    </FeatureGate>
  ),
});

function NewTournament() {
  const nav = useNavigate();
  const { clubId, clubIdInvalid } = Route.useSearch();
  const create = useServerFn(createTournament);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<"single_elim" | "round_robin">("single_elim");
  const [maxTeams, setMaxTeams] = useState(8);
  const [feeMyr, setFeeMyr] = useState(0);
  const [startsAt, setStartsAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ id: string; name: string } | null>(null);

  async function submit() {
    if (busy) return;
    if (name.trim().length < 2) return toast.error("Name too short");
    setBusy(true);
    try {
      const t = await create({
        data: {
          name: name.trim(),
          description: description.trim() || undefined,
          format,
          max_teams: maxTeams,
          fee_cents: Math.round(feeMyr * 100),
          starts_at: startsAt || undefined,
          club_id: clubId ?? null,
        },
      });
      toast.success("Tournament created");
      setDone({ id: t.id, name: name.trim() });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen pb-[calc(var(--bottom-nav-h)+7.5rem)]">
      <CompletionScene
        open={!!done}
        tone="mixed"
        eyebrow="Tournament live"
        title={done ? `${done.name} is set.` : ""}
        subtitle="The bracket is open. Invite teams and let the rivalry begin."
        icon={Trophy}
        autoCloseMs={1900}
        onDone={() =>
          done && nav({ to: "/tournaments/$tournamentId", params: { tournamentId: done.id } })
        }
      />
      <div className="px-4 pt-6 flex items-center gap-3">
        <BackButton fallbackTo="/compete" />
        <h1 className="text-xl font-semibold">Create Tournament</h1>
        {clubId ? (
          <span className="ml-auto rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            Club-organized
          </span>
        ) : null}
      </div>

      {clubIdInvalid && (
        <div
          data-testid="invalid-clubid-banner"
          className="mx-4 mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] text-amber-200"
        >
          The club link you used isn't valid. Creating this tournament as a personal event instead.
          Open the Club console and tap <span className="font-bold">New tournament</span> to attach
          it to a club.
        </div>
      )}

      <div className="px-4 mt-6 space-y-4">
        <Field label="Name">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl bg-card border border-border px-4 py-3"
            placeholder="Ramadan Cup 2026"
          />
        </Field>
        <Field label="Description">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className="w-full rounded-xl bg-card border border-border px-4 py-3"
          />
        </Field>
        <Field label="Format">
          <div className="grid grid-cols-2 gap-2">
            {(["single_elim", "round_robin"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFormat(f)}
                className={`rounded-xl border px-3 py-3 text-sm transition ${
                  format === f
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card"
                }`}
              >
                {f === "single_elim" ? "Single Elim" : "Round Robin"}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Max teams">
          <input
            type="number"
            min={2}
            max={64}
            value={maxTeams}
            onChange={(e) => setMaxTeams(parseInt(e.target.value) || 8)}
            className="w-full rounded-xl bg-card border border-border px-4 py-3"
          />
        </Field>
        <Field label="Entry fee (MYR)">
          <input
            type="number"
            min={0}
            value={feeMyr}
            onChange={(e) => setFeeMyr(parseFloat(e.target.value) || 0)}
            className="w-full rounded-xl bg-card border border-border px-4 py-3"
          />
        </Field>
        <Field label="Starts at">
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="w-full rounded-xl bg-card border border-border px-4 py-3"
          />
        </Field>
      </div>

      <div
        className="fixed inset-x-0 z-30 px-4 pt-4 border-t border-border/60 bg-background/85 backdrop-blur-xl"
        style={{
          bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))",
          paddingBottom: "max(var(--action-bar-pad-bottom), 1rem)",
          boxShadow: "var(--action-bar-shadow)",
        }}
      >
        <button
          onClick={submit}
          disabled={busy}
          className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2"
        >
          {busy && <Loader2 className="size-4 animate-spin" />} Create tournament
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5">{label}</div>
      {children}
    </label>
  );
}
