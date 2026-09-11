/**
 * LANE B — /admin/competitions/new: the competition creation wizard.
 *
 * Stops the maze: the FIRST screen asks WHAT ARE YOU CREATING?
 * (FLEX LEAGUE / TEAM LEAGUE / TOURNAMENT), then guided steps
 * 1.TYPE 2.BASICS 3.FORMAT 4.SCHEDULE 5.REGISTRATION 6.REVIEW 7.PUBLISH —
 * only revealing fields relevant to the chosen format (visibility table in
 * `@/lib/competition-wizard`, the single source of truth).
 *
 * Safety notes:
 *  - Flex publish calls `createFlexLeague` (correct flex_singles/doubles
 *    format + seeded divisions), Team publish calls `createLeague`. Both
 *    create a DRAFT (never public, never charged). The season itself —
 *    entry fee, capacity, registration window, deadlines, level policy —
 *    is created afterwards in the league console + review queue; the wizard
 *    collects those values as DATA and this screen says so.
 *  - Tournament publish calls the existing `createTournament` behind an
 *    explicit irreversible-action confirmation (it opens immediately).
 *  - Entry fees collected here are DATA. The authoritative fee is resolved
 *    server-side by the existing payment rail at checkout; this screen
 *    promises no charge. HitPay stays sandbox; no credentials exist here.
 *
 * Accessibility: real radio inputs, labelled fields, error association via
 * aria-describedby + role=alert, focus moves to the step heading on change,
 * step changes announced via aria-live, ≥44px targets, one dominant action
 * per screen (mobile-first 375px).
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createLeague, createSeason } from "@/lib/leagues.functions";
import { createFlexLeague, createFlexSeason } from "@/lib/flex-leagues.functions";
import { createTournament } from "@/lib/tournaments.functions";
import {
  COMPETITION_KINDS,
  FIELD_WHY,
  KIND_BLURB,
  KIND_LABEL,
  WIZARD_STEPS,
  defaultDraftFor,
  fieldsForStep,
  isCompetitionKind,
  reviewReady,
  validateStep,
  type CompetitionKind,
  type WizardField,
  type WizardStep,
} from "@/lib/competition-wizard";
import { FLEX_SPORTS } from "@/lib/flex-journey";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/admin/competitions/new")({
  head: () => ({
    meta: [{ title: "New competition · ILWIR Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type Draft = Partial<Record<WizardField, string | number>>;

const FIELD_LABEL: Record<WizardField, string> = {
  name: "Competition name",
  sport: "Sport",
  city: "City",
  description: "Description",
  club_id: "Club (optional)",
  flex_mode: "Flex mode",
  level_policy: "Level policy",
  division_count: "Divisions",
  season_start: "Season start",
  season_end: "Season end",
  match_deadline_days: "Match deadline (days)",
  roster_min: "Minimum roster",
  roster_max: "Maximum roster",
  max_teams: "Maximum teams",
  home_away: "Home & away",
  fixture_policy: "Fixture policy",
  tournament_format: "Tournament format",
  seed_policy: "Seeding policy",
  max_entrants: "Maximum entrants",
  third_place_playoff: "Third-place playoff",
  entry_fee_cents: "Entry fee (MYR)",
  registration_open: "Registration opens",
  registration_close: "Registration closes",
  capacity: "Capacity",
  code_of_conduct: "Code of conduct",
};

const SPORT_CHOICES = [...FLEX_SPORTS, "football", "futsal", "basketball"] as const;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Slug for createFlexLeague (which takes it from the caller, unlike
 *  createLeague). Same shape as createLeague's internal slugify. */
function flexSlugFor(name: string): string {
  const base =
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "flex-league";
  return `${base}-${crypto.randomUUID().slice(0, 4)}`;
}

function Page() {
  const navigate = useNavigate();
  const createLeagueFn = useServerFn(createLeague);
  const createFlexLeagueFn = useServerFn(createFlexLeague);
  const createFlexSeasonFn = useServerFn(createFlexSeason);
  const createTeamSeasonFn = useServerFn(createSeason);
  const createTournamentFn = useServerFn(createTournament);
  const [kind, setKind] = useState<CompetitionKind | null>(null);
  const [step, setStep] = useState<WizardStep>(1);
  const [draft, setDraft] = useState<Draft>({});
  const [errors, setErrors] = useState<WizardField[]>([]);
  const [publishConfirmed, setPublishConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step, kind]);

  function set<K extends WizardField>(field: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((e) => e.filter((f) => f !== field));
  }

  function goNext() {
    if (!kind) return;
    const target = (step + 1) as WizardStep;
    if (step >= 1 && step <= 5) {
      const check = validateStep(kind, step, draft);
      if (!check.ok) {
        setErrors(check.missing);
        toast.error(`Missing: ${check.missing.map((f) => FIELD_LABEL[f]).join(", ")}`);
        return;
      }
    }
    if (step === 6) {
      const check = reviewReady(kind, draft);
      if (!check.ok) {
        setErrors(check.missing);
        toast.error("Review found missing fields — complete them first.");
        return;
      }
    }
    setErrors([]);
    setStep(target > 7 ? 7 : target);
  }

  function goBack() {
    setErrors([]);
    if (step === 2 && kind) {
      setStep(1);
      return;
    }
    setStep((step - 1 < 1 ? 1 : step - 1) as WizardStep);
  }

  async function publish() {
    if (!kind || busy) return;
    if (!publishConfirmed) {
      toast.error("Confirm the publish statement first.");
      return;
    }
    const check = reviewReady(kind, draft);
    if (!check.ok) {
      setErrors(check.missing);
      toast.error("Complete every required field before publishing.");
      return;
    }
    setBusy(true);
    try {
      const name = String(draft.name ?? "").trim();
      const sport = String(draft.sport ?? "").trim();
      const city = String(draft.city ?? "").trim();
      const dateIso = (value: unknown, endOfDay = false) => {
        if (!value) return null;
        return new Date(`${String(value)}T${endOfDay ? "23:59:59" : "00:00:00"}+08:00`).toISOString();
      };
      const seasonData = {
        name: `${name} · Season 1`,
        starts_at: dateIso(draft.season_start),
        ends_at: dateIso(draft.season_end, true),
        entry_fee_cents: Math.round(Number(draft.entry_fee_cents ?? 0) * 100),
        max_teams: Number(draft.max_teams ?? draft.capacity ?? 8),
        code_of_conduct_md: draft.code_of_conduct ? String(draft.code_of_conduct) : null,
      };
      if (kind === "tournament") {
        const t = await createTournamentFn({
          data: {
            name,
            description: draft.description ? String(draft.description) : undefined,
            format: draft.tournament_format === "round_robin" ? "round_robin" : "single_elim",
            max_teams: Number(draft.max_entrants ?? 8),
            fee_cents: Math.round(Number(draft.entry_fee_cents ?? 0) * 100),
            starts_at: draft.season_start ? String(draft.season_start) : undefined,
          },
        });
        toast.success("Tournament published.");
        navigate({
          to: "/tournaments/$tournamentId",
          params: { tournamentId: (t as { id: string }).id },
        });
      } else if (kind === "flex") {
        // Flex has its own creator (format flex_singles/flex_doubles +
        // seeded E/A/B/C/V divisions). Routing flex through createLeague
        // wrote format='team' — a ladder born as a team season. The season
        // itself (fee, capacity, registration window, deadlines) is still
        // created in the league console afterwards — see INTEGRATION NOTES.
        const clubRaw = draft.club_id ? String(draft.club_id).trim() : "";
        const row = await createFlexLeagueFn({
          data: {
            name,
            slug: flexSlugFor(name),
            sport,
            city: city || null,
            description: draft.description ? String(draft.description).trim() || null : null,
            club_id: UUID_RE.test(clubRaw) ? clubRaw : null,
            format: draft.flex_mode === "doubles" ? "flex_doubles" : "flex_singles",
          },
        });
        await createFlexSeasonFn({
          data: { league_id: row.leagueId, ...seasonData, status: "draft" },
        });
        toast.success("Flex draft created.");
        navigate({
          to: "/leagues/$leagueId/console",
          params: { leagueId: (row as { leagueId: string }).leagueId },
          search: { tab: undefined },
        });
      } else {
        const row = await createLeagueFn({
          data: {
            name,
            sport,
            city: city || null,
            description: draft.description ? String(draft.description).trim() || null : null,
          },
        });
        await createTeamSeasonFn({
          data: { league_id: row.id, ...seasonData, status: "draft" },
        });
        toast.success("Team season draft created.");
        navigate({
          to: "/leagues/$leagueId/console",
          params: { leagueId: (row as { id: string }).id },
          search: { tab: undefined },
        });
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const stepMeta = WIZARD_STEPS.find((s) => s.n === step)!;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <div className="flex items-center gap-3">
        <BackButton fallbackTo="/admin/competitions" />
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-emerald-glow">
             Admin · step {step} of 7 · {stepMeta.label}
          </p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 font-display text-2xl font-bold tracking-tight text-pearl outline-none"
          >
            {step === 1
              ? "What are you creating?"
              : `${kind ? KIND_LABEL[kind] : ""} — ${stepMeta.label}`}
          </h1>
        </div>
      </div>

      <ol aria-label="Progress" className="mt-4 flex gap-1.5" aria-live="polite">
        {WIZARD_STEPS.map((s) => (
          <li
            key={s.n}
            aria-current={s.n === step ? "step" : undefined}
            aria-label={`Step ${s.n}: ${s.label}${s.n < step ? " (done)" : s.n === step ? " (current)" : ""}`}
            className={`h-1.5 flex-1 rounded-full ${s.n <= step ? "bg-emerald-glow" : "bg-border"}`}
          />
        ))}
      </ol>

      <div aria-live="polite" className="sr-only">
         Step {step} of 7: {stepMeta.label}
      </div>

      {step === 1 ? (
        <fieldset className="mt-6">
          <legend className="sr-only">Competition type</legend>
          <div role="radiogroup" aria-label="Competition type" className="grid gap-3">
            {COMPETITION_KINDS.map((k) => (
              <label
                key={k}
                className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-2xl border p-4 ${
                  kind === k ? "border-emerald-glow bg-emerald-glow/10" : "border-border"
                }`}
              >
                <input
                  type="radio"
                  name="competition-kind"
                  value={k}
                  checked={kind === k}
                  onChange={() => {
                    if (isCompetitionKind(k)) {
                      setKind(k);
                      // Seed safe defaults (fee = 0 = free) without wiping
                      // values already typed for a previous kind choice.
                      setDraft((d) => defaultDraftFor(k, d));
                      setErrors([]);
                    }
                  }}
                  className="mt-1 size-5 accent-emerald-500"
                />
                <span>
                  <span className="block font-display text-lg font-bold text-pearl">
                    {KIND_LABEL[k]}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">
                    {KIND_BLURB[k]}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={() => kind && setStep(2)}
            disabled={!kind}
            className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-50"
          >
            Continue with {kind ? KIND_LABEL[kind] : "…"}{" "}
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </fieldset>
      ) : kind ? (
        <div className="mt-6">
           {step >= 2 && step <= 5 ? (
            <StepFields kind={kind} step={step} draft={draft} errors={errors} set={set} />
          ) : null}
           {step === 6 ? <Review kind={kind} draft={draft} /> : null}
           {step === 7 ? (
            <Publish
              kind={kind}
              draft={draft}
              confirmed={publishConfirmed}
              setConfirmed={setPublishConfirmed}
              busy={busy}
            />
          ) : null}

          {errors.length > 0 ? (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200"
            >
              Missing or invalid: {errors.map((f) => FIELD_LABEL[f]).join(", ")}.
            </div>
          ) : null}

          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={goBack}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-5 py-3 text-sm font-semibold"
            >
              <ArrowLeft className="size-4" aria-hidden /> Back
            </button>
            {step < 6 ? (
              <button
                type="button"
                onClick={goNext}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-3 font-semibold text-primary-foreground"
              >
                Continue <ArrowRight className="size-4" aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                onClick={publish}
                disabled={busy || !publishConfirmed}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-gold py-3 font-semibold text-black disabled:opacity-50"
              >
                {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {kind === "tournament" ? "Publish tournament" : "Create draft"}
              </button>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}

function FieldError({ id, show, text }: { id: string; show: boolean; text: string }) {
  if (!show) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs text-red-300">
      {text}
    </p>
  );
}

/** The "why" line under every label — what the value DOES, not just its name. */
function Why({ field }: { field: WizardField }) {
  return <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{FIELD_WHY[field]}</p>;
}

function StepFields({
  kind,
  step,
  draft,
  errors,
  set,
}: {
  kind: CompetitionKind;
  step: WizardStep;
  draft: Draft;
  errors: WizardField[];
  set: (field: WizardField, value: string | number) => void;
}) {
  const fields = fieldsForStep(kind, step);
  return (
    <div className="space-y-4">
      {fields.map((f) => {
        const errId = `field-${f}-error`;
        const hasError = errors.includes(f);
        const describedBy = hasError ? errId : undefined;
        if (f === "sport") {
          return (
            <div key={f}>
              <span
                id="field-sport-label"
                className="text-xs uppercase tracking-wider text-muted-foreground"
              >
                Sport
              </span>
              <Why field="sport" />
              <div
                role="radiogroup"
                aria-labelledby="field-sport-label"
                className="mt-2 grid grid-cols-3 gap-2"
              >
                {SPORT_CHOICES.map((s) => (
                  <label
                    key={s}
                    className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-xs capitalize ${
                      draft.sport === s
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    <input
                      type="radio"
                      name="sport"
                      value={s}
                      checked={draft.sport === s}
                      onChange={() => set("sport", s)}
                      className="sr-only"
                    />
                    {s}
                  </label>
                ))}
              </div>
              <FieldError id={errId} show={hasError} text="Choose a sport." />
            </div>
          );
        }
        if (
          f === "flex_mode" ||
          f === "tournament_format" ||
          f === "home_away" ||
          f === "third_place_playoff"
        ) {
          const options: Record<string, readonly { v: string; label: string }[]> = {
            flex_mode: [
              { v: "singles", label: "Singles" },
              { v: "doubles", label: "Doubles" },
            ],
            tournament_format: [
              { v: "single_elim", label: "Single elimination" },
              { v: "round_robin", label: "Round robin" },
            ],
            home_away: [
              { v: "single", label: "Single round" },
              { v: "home_away", label: "Home & away" },
            ],
            third_place_playoff: [
              { v: "no", label: "No" },
              { v: "yes", label: "Yes" },
            ],
          };
          return (
            <div key={f}>
              <span
                id={`field-${f}-label`}
                className="text-xs uppercase tracking-wider text-muted-foreground"
              >
                {FIELD_LABEL[f]}
              </span>
              <Why field={f} />
              <div
                role="radiogroup"
                aria-labelledby={`field-${f}-label`}
                aria-describedby={describedBy}
                className="mt-2 grid grid-cols-2 gap-2"
              >
                {options[f].map((o) => (
                  <label
                    key={o.v}
                    className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm ${
                      String(draft[f] ?? "") === o.v
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    <input
                      type="radio"
                      name={f}
                      value={o.v}
                      checked={String(draft[f] ?? "") === o.v}
                      onChange={() => set(f, o.v)}
                      className="sr-only"
                    />
                    {o.label}
                  </label>
                ))}
              </div>
              <FieldError id={errId} show={hasError} text={`${FIELD_LABEL[f]} is required.`} />
            </div>
          );
        }
        if (f === "description" || f === "code_of_conduct") {
          return (
            <div key={f}>
              <label
                htmlFor={`field-${f}`}
                className="text-xs uppercase tracking-wider text-muted-foreground"
              >
                {FIELD_LABEL[f]}
              </label>
              <Why field={f} />
              <textarea
                id={`field-${f}`}
                value={String(draft[f] ?? "")}
                onChange={(e) => set(f, e.target.value)}
                aria-describedby={describedBy}
                aria-invalid={hasError}
                rows={3}
                className="mt-2 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm"
              />
              <FieldError id={errId} show={hasError} text={`${FIELD_LABEL[f]} is required.`} />
            </div>
          );
        }
        const inputType =
          f === "season_start" ||
          f === "season_end" ||
          f === "registration_open" ||
          f === "registration_close"
            ? "date"
            : f === "entry_fee_cents" ||
                f === "capacity" ||
                f === "division_count" ||
                f === "match_deadline_days" ||
                f === "roster_min" ||
                f === "roster_max" ||
                f === "max_teams" ||
                f === "max_entrants"
              ? "number"
              : "text";
        return (
          <div key={f}>
            <label
              htmlFor={`field-${f}`}
              className="text-xs uppercase tracking-wider text-muted-foreground"
            >
              {FIELD_LABEL[f]}
              {f === "entry_fee_cents" ? " — recorded now, charged only at checkout" : ""}
            </label>
            <Why field={f} />
            <input
              id={`field-${f}`}
              type={inputType}
              min={inputType === "number" ? 0 : undefined}
              value={draft[f] === undefined ? "" : String(draft[f])}
              onChange={(e) =>
                set(f, inputType === "number" ? Number(e.target.value) : e.target.value)
              }
              aria-describedby={describedBy}
              aria-invalid={hasError}
              placeholder={
                f === "level_policy"
                  ? "e.g. self-rated 1.0–5.0, admin review"
                  : f === "seed_policy"
                    ? "e.g. ranked, then random draw"
                    : f === "fixture_policy"
                      ? "e.g. round robin, balanced home/away"
                      : undefined
              }
              className="mt-2 min-h-[44px] w-full rounded-xl border border-border bg-background px-4 py-3 text-sm"
            />
            <FieldError id={errId} show={hasError} text={`${FIELD_LABEL[f]} is required.`} />
          </div>
        );
      })}
    </div>
  );
}

function Review({ kind, draft }: { kind: CompetitionKind; draft: Draft }) {
  const check = reviewReady(kind, draft);
  const shown: WizardField[] = (["name", "sport", "city", "description"] as WizardField[]).concat(
    (
      [
        "flex_mode",
        "tournament_format",
        "roster_min",
        "roster_max",
        "max_teams",
        "max_entrants",
        "seed_policy",
      ] as WizardField[]
    ).filter((f) => draft[f] !== undefined && draft[f] !== ""),
  );
  return (
    <div className="rounded-2xl border border-border p-4">
      <h2 className="font-display text-lg font-bold text-pearl">Review — {KIND_LABEL[kind]}</h2>
      <dl className="mt-3 space-y-2 text-sm">
        {shown.map((f) => (
          <div key={f} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{FIELD_LABEL[f]}</dt>
            <dd className="text-right font-medium text-pearl">{String(draft[f] ?? "—")}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Entry fee</dt>
          <dd className="text-right font-medium text-pearl">
            {draft.entry_fee_cents ? `MYR ${draft.entry_fee_cents}` : "Free"}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Registration</dt>
          <dd className="text-right font-medium text-pearl">
            {String(draft.registration_open ?? "—")} → {String(draft.registration_close ?? "—")}
          </dd>
        </div>
      </dl>
      {!check.ok ? (
        <p role="alert" className="mt-3 text-sm text-red-300">
          Still missing: {check.missing.map((f) => FIELD_LABEL[f]).join(", ")}.
        </p>
      ) : null}
    </div>
  );
}

function Publish({
  kind,
  draft,
  confirmed,
  setConfirmed,
  busy,
}: {
  kind: CompetitionKind;
  draft: Draft;
  confirmed: boolean;
  setConfirmed: (v: boolean) => void;
  busy: boolean;
}) {
  const fee = Number(draft.entry_fee_cents ?? 0);
  return (
    <div className="rounded-2xl border border-gold/40 bg-gold/5 p-4">
      <h2 className="font-display text-lg font-bold text-pearl">Publish</h2>
      {kind === "tournament" ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Publishing opens “{String(draft.name)}” immediately — members can discover it and{" "}
          {fee > 0 ? "pay to enter via sandbox checkout" : "enter free"}. This cannot be undone
          silently.
        </p>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          This creates “{String(draft.name)}” as a DRAFT — invisible to members, no charges. Format,
          fixtures and publishing continue in the league console and review queue.
          {fee > 0 ? " The entry fee above is recorded; members are charged only at checkout." : ""}
        </p>
      )}
      <label className="mt-4 flex min-h-[44px] cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={busy}
          aria-describedby="publish-confirm-hint"
          className="mt-1 size-5 accent-yellow-500"
        />
        <span className="text-sm">
          {kind === "tournament"
            ? "Publish — members can discover and pay to enter"
            : "Create draft — I will publish from the console after review"}
        </span>
      </label>
      <p id="publish-confirm-hint" className="mt-1 text-xs text-muted-foreground">
        {kind === "tournament"
          ? "Irreversible without a matching close/cancel."
          : "Reversible: drafts never reach members."}{" "}
        <Link to="/admin/competitions" className="underline">
          Back to competitions ops
        </Link>
      </p>
    </div>
  );
}
