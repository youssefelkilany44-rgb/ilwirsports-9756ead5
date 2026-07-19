import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { createLeague } from "@/lib/leagues.functions";
import { useUserId } from "@/hooks/use-user-id";
import { BackButton } from "@/components/navigation/BackButton";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/leagues/new")({
  validateSearch: (s: Record<string, unknown>) => {
    const raw = typeof s.clubId === "string" ? s.clubId.trim() : "";
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const valid = raw && UUID_RE.test(raw);
    return {
      clubId: valid ? raw : undefined,
      clubIdInvalid: !!raw && !valid,
    };
  },
  head: () => ({ meta: [{ title: "Create League — ILWIR" }] }),
  component: NewLeague,
});

const SPORTS = ["futsal", "football", "basketball", "volleyball"] as const;

function NewLeague() {
  const { t } = useI18n();
  const uid = useUserId();
  const navigate = useNavigate();
  const { clubId, clubIdInvalid } = Route.useSearch();
  const create = useServerFn(createLeague);

  const [name, setName] = useState("");
  const [sport, setSport] = useState<(typeof SPORTS)[number]>("futsal");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  if (!uid) {
    return (
      <div className="min-h-screen grid place-items-center p-6 text-center">
        <div>
          <p className="text-sm text-muted-foreground mb-3">{t("leagues.new.signInBody")}</p>
          <Link to="/login" className="text-primary text-sm font-medium">
            {t("leagues.new.signIn")}
          </Link>
        </div>
      </div>
    );
  }

  async function submit() {
    if (name.trim().length < 2) return toast.error(t("leagues.new.nameRequired"));
    setBusy(true);
    try {
      const row = await create({
        data: {
          name: name.trim(),
          sport,
          city: city.trim() || null,
          description: description.trim() || null,
          club_id: clubId ?? null,
        },
      });
      toast.success(t("leagues.new.created"));
      navigate({
        to: "/leagues/$leagueId/console",
        params: { leagueId: row.id },
        search: { tab: undefined },
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <div className="px-4 pt-6 flex items-center gap-3">
        <BackButton fallbackTo="/compete" />
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
            {t("leagues.new.organizer")}
          </p>
          <h1 className="text-xl font-semibold inline-flex items-center gap-2">
            <Trophy className="size-5" /> {t("leagues.new.title")}
          </h1>
        </div>
        {clubId ? (
          <span className="ml-auto rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            {t("leagues.new.clubOrganized")}
          </span>
        ) : null}
      </div>
      {clubIdInvalid && (
        <div
          data-testid="invalid-clubid-banner"
          className="mx-4 mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] text-amber-200"
        >
          {t("leagues.new.invalidClub")}
        </div>
      )}
      <div className="px-4 mt-6 space-y-4">
        <label className="block">
          <span className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("leagues.new.name")}
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("leagues.new.namePlaceholder")}
            className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("leagues.new.sport")}
          </span>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {SPORTS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSport(s)}
                className={`rounded-xl border px-3 py-2 text-xs capitalize ${sport === s ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
              >
                {s}
              </button>
            ))}
          </div>
        </label>
        <label className="block">
          <span className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("leagues.new.city")}
          </span>
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("leagues.new.description")}
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
          />
        </label>
        <button
          onClick={submit}
          disabled={busy}
          className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy && <Loader2 className="size-4 animate-spin" />} {t("leagues.new.create")}
        </button>
      </div>
    </div>
  );
}
