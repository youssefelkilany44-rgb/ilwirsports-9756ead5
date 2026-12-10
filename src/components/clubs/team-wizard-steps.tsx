/**
 * team-wizard-steps.tsx — 8-step definitions for Club-scoped Team creation wizard (FR-117–FR-119c, T127–T131).
 *
 * Implements WizardStep<TeamDraft>[] for use with <WizardShell />.
 * Guarantees:
 *  - T128 (FR-119c): Step 1 opens on eligible season selection. When NO eligible season exists,
 *    it displays an honest empty state with a clear CTA to explore leagues, NEVER an empty selector.
 *  - Step 2: Confirm sport and competition format.
 *  - Step 3: Name the team (min 2, max 60).
 *  - Step 4: Confirm club identity (links team to the club).
 *  - Step 5: Captain and manager assignment.
 *  - Step 6 (T130, FR-119): Per-sport roster rules enforced before advancing (football 11v11, futsal 5v5, etc.).
 *  - Step 7 (T131, FR-119a): Renders FeeBreakdown with tier discount and earned tier badge.
 *  - Step 8 (T129, FR-118): Review and submit through season registration.
 */

import React from "react";
import type { WizardStep } from "@/lib/wizard/WizardShell";
import type { TeamDraft } from "@/lib/team-wizard.schema";
import { DEFAULT_CONDUCT_MARKDOWN } from "@/lib/league-conduct";
import { validateRosterSize, rosterRule } from "@/lib/roster-rules";
import { competitionFee, type FeeBreakdown as FeeBreakdownModel } from "@/lib/competition-pricing";
import { FeeBreakdown } from "@/components/payments/FeeBreakdown";
import { sportIcon } from "@/lib/sport-icons";
import { leagueFormatLabel } from "@/lib/competition-format";
import type { MembershipTier } from "@/lib/membership-perks";
import { Link } from "@tanstack/react-router";
import { Trophy, Users, Shield, Plus, Trash2, Calendar, AlertCircle, CheckCircle2 } from "lucide-react";

export type EligibleSeason = {
  id: string;
  name: string;
  status: string;
  entry_fee_cents: number | null;
  max_teams: number | null;
  currency?: string | null;
  // The season's own conduct text, if the organizer wrote one; the effective
  // text falls back to the shared default in `src/lib/league-conduct.ts`.
  code_of_conduct_md?: string | null;
  league: {
    id: string;
    name: string;
    sport: string;
    format: string;
    city?: string | null;
    currency?: string | null;
  };
};

export type TeamRosterCandidate = {
  id: string;
  display_name: string | null;
  username: string | null;
};

export function createTeamWizardSteps({
  club,
  seasons,
  rosterCandidates,
  userTier,
  currentUserId,
  currentUserName,
  t,
}: {
  club: { id: string; name: string; slug?: string; logo_url?: string | null; sport_name?: string | null; region?: string | null };
  seasons: EligibleSeason[];
  rosterCandidates: TeamRosterCandidate[];
  userTier: MembershipTier;
  currentUserId: string;
  currentUserName: string;
  t: (key: string, params?: Record<string, string | number>) => string;
}): WizardStep<TeamDraft>[] {
  return [
    // ── Step 1: Season Selection (T128 / FR-119c) ─────────────────────
    {
      title: t("twz.title.season"),
      render: ({ data, update }) => {
        // T128 / FR-119c: Honest state when no seasons exist — NEVER an empty selector
        if (!seasons || seasons.length === 0) {
          return (
            <div className="space-y-4 text-center py-6">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-card border border-border text-mist">
                <Calendar className="h-7 w-7" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-pearl">
                  {t("twz.season.emptyTitle")}
                </h3>
                <p className="mt-1.5 text-xs text-mist leading-relaxed max-w-sm mx-auto">
                  {t("twz.season.emptyBody")}
                </p>
              </div>
              <div className="pt-2 flex justify-center gap-3">
                <Link
                  to="/leagues"
                  className="rounded-full bg-gradient-emerald px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
                >
                  {t("twz.season.explore")}
                </Link>
                <Link
                  to="/clubs/$clubId"
                  params={{ clubId: club.id }}
                  className="rounded-full border border-border px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.22em] text-mist hover:text-pearl"
                >
                  {t("twz.season.return")}
                </Link>
              </div>
            </div>
          );
        }

        return (
          <div className="space-y-3">
            <p className="text-xs text-mist">
              {t("twz.season.hint", { club: club.name })}
            </p>
            <div className="space-y-2.5">
              {seasons.map((s) => {
                const selected = data.season_id === s.id;
                const icon = sportIcon(s.league.sport);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      update({
                        season_id: s.id,
                        sport_slug: s.league.sport,
                        format: s.league.format as any,
                        club_id: club.id,
                        club_name: club.name,
                      });
                    }}
                    className={`w-full flex items-center justify-between rounded-2xl border p-4 text-left transition-all ${
                      selected
                        ? "border-emerald-core bg-emerald-core/10 shadow-emerald-soft"
                        : "border-border bg-card/60 hover:border-mist/30"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{icon}</span>
                      <div>
                        <p className="font-display text-sm font-bold text-pearl">{s.league.name} · {s.name}</p>
                        <p className="text-xs text-mist">
                          {leagueFormatLabel(s.league.format)} {s.league.city ? `· ${s.league.city}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-semibold text-pearl">
                        {s.entry_fee_cents && s.entry_fee_cents > 0
                          ? `${s.currency || "MYR"} ${(s.entry_fee_cents / 100).toFixed(2)}`
                          : t("twz.season.freeEntry")}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      },
      validate: (data) => {
        if (!seasons || seasons.length === 0) {
          return t("twz.season.errNoSeasons");
        }
        if (!data.season_id) return t("twz.season.errSelect");
        return null;
      },
    },

    // ── Step 2: Sport & Format ────────────────────────────────────────
    {
      title: t("twz.title.format"),
      render: ({ data }) => {
        const selectedSeason = seasons.find((s) => s.id === data.season_id);
        const sport = selectedSeason?.league.sport || data.sport_slug || "Sport";
        const format = selectedSeason?.league.format || data.format || "team";
        const icon = sportIcon(sport);
        const rule = rosterRule(sport);

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="flex items-center gap-3">
                <span className="text-3xl">{icon}</span>
                <div>
                  <h3 className="font-display text-base font-bold text-pearl capitalize">{sport}</h3>
                  <p className="text-xs text-emerald-glow font-semibold">{leagueFormatLabel(format)}</p>
                </div>
              </div>
              <div className="mt-4 border-t border-border/60 pt-3 text-xs text-mist space-y-1">
                <p><strong className="text-pearl">{t("twz.format.rosterReq")}</strong> {rule.label}</p>
                <p><strong className="text-pearl">{t("twz.format.minPlayers")}</strong> {t("twz.format.minValue", { min: rule.min })}</p>
                <p><strong className="text-pearl">{t("twz.format.maxRoster")}</strong> {t("twz.format.maxValue", { max: rule.max })}</p>
              </div>
            </div>
            <p className="text-xs text-mist/80">
              {t("twz.format.note")}
            </p>
          </div>
        );
      },
    },

    // ── Step 3: Team Name ─────────────────────────────────────────────
    {
      title: t("twz.title.name"),
      render: ({ data, update }) => {
        return (
          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                {t("twz.name.label")} <span className="text-emerald-glow">*</span>
              </label>
              <input
                type="text"
                value={data.team_name ?? ""}
                onChange={(e) => update({ team_name: e.target.value })}
                placeholder={t("twz.name.ph", { club: club.name })}
                maxLength={60}
                className="mt-1 w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-mist">
                {t("twz.name.hint")}
              </p>
            </div>
          </div>
        );
      },
      validate: (data) => {
        if (!data.team_name || data.team_name.trim().length < 2) {
          return t("twz.name.errShort");
        }
        if (data.team_name.length > 60) return t("twz.name.errLong");
        return null;
      },
    },

    // ── Step 4: Confirm Club Identity ─────────────────────────────────
    {
      title: t("twz.title.club"),
      render: () => {
        return (
          <div className="space-y-4">
            <p className="text-xs text-mist">
              {t("twz.club.hint")}
            </p>
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="flex items-center gap-3">
                {club.logo_url ? (
                  <img src={club.logo_url} alt={club.name} className="h-12 w-12 rounded-xl object-cover border border-border" />
                ) : (
                  <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-emerald text-primary-foreground font-display font-bold text-base">
                    <Shield className="h-6 w-6" />
                  </div>
                )}
                <div>
                  <h3 className="font-display text-base font-bold text-pearl">{club.name}</h3>
                  <p className="text-xs text-mist">{club.region || t("twz.club.verifiedFallback")}</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-emerald-glow">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{t("twz.club.sanctioned")}</span>
            </div>
          </div>
        );
      },
    },

    // ── Step 5: Captain & Manager ─────────────────────────────────────
    {
      title: t("twz.title.captain"),
      render: ({ data, update }) => {
        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-gold text-onyx font-bold">
                  <Shield className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-pearl">{t("twz.captain.title", { name: currentUserName || t("twz.captain.you") })}</p>
                  <p className="text-[11px] text-mist">{t("twz.captain.sub")}</p>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                {t("twz.captain.managerLabel")}
              </label>
              <input
                type="text"
                value={data.manager_name ?? ""}
                onChange={(e) => update({ manager_name: e.target.value })}
                placeholder={t("twz.captain.managerPh")}
                maxLength={60}
                className="mt-1 w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
            </div>
          </div>
        );
      },
    },

    // ── Step 6: Invite Players & Roster Size (T130 / FR-050) ───────────
    {
      title: t("twz.title.roster"),
      render: ({ data, update }) => {
        const selectedSeason = seasons.find((s) => s.id === data.season_id);
        const sport = selectedSeason?.league.sport || data.sport_slug || "football";
        const rule = rosterRule(sport);

        const players = data.player_ids ?? [];
        const count = players.length + 1; // +1 for the captain
        const rosterError = validateRosterSize(sport, count);
        const available = rosterCandidates.filter(
          (candidate) => candidate.id !== currentUserId && !players.includes(candidate.id),
        );

        const addPlayer = (playerId: string) => {
          if (count >= rule.max) return;
          update({ player_ids: [...players, playerId] });
        };

        const removePlayer = (playerId: string) => {
          update({ player_ids: players.filter((id) => id !== playerId) });
        };

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-pearl">{t("twz.roster.requirement", { sport: rule.sport })}</p>
                  <p className="text-[11px] text-mist">{t("twz.roster.ruleSummary", { label: rule.label, min: rule.min, max: rule.max })}</p>
                </div>
                <div className={`px-3 py-1 rounded-full text-xs font-bold ${
                  rosterError ? "bg-rose-500/20 text-rose-300 border border-rose-500/30" : "bg-emerald-core/20 text-emerald-glow border border-emerald-core/30"
                }`}>
                  {t("twz.roster.count", { count, min: rule.min })}
                </div>
              </div>
            </div>

            {/* Captain slot */}
            <div className="flex items-center justify-between rounded-xl border border-gold/30 bg-gold/5 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-pearl">{currentUserName || t("twz.roster.captainYou")}</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-gold">{t("twz.roster.captainBadge")}</span>
            </div>

            {/* Additional players — real club-member identities only. */}
            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                {t("twz.roster.addMembers")}
              </p>
              {available.length === 0 ? (
                <p className="rounded-xl border border-border bg-card/40 p-3 text-xs text-mist">
                  {t("twz.roster.emptyMembers")}
                </p>
              ) : (
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                  {available.map((candidate) => (
                    <button
                      key={candidate.id}
                      type="button"
                      onClick={() => addPlayer(candidate.id)}
                      disabled={count >= rule.max}
                      className="flex min-h-11 w-full items-center justify-between rounded-xl border border-border bg-card/40 px-3.5 py-2 text-left text-xs disabled:opacity-50"
                    >
                      <span className="text-pearl">
                        {candidate.display_name || candidate.username || t("twz.roster.playerFallback")}
                      </span>
                      <span className="inline-flex items-center gap-1 text-emerald-glow">
                        <Plus className="h-3.5 w-3.5" /> {t("twz.roster.add")}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {players.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {players.map((playerId) => {
                  const player = rosterCandidates.find((candidate) => candidate.id === playerId);
                  return (
                    <div key={playerId} className="flex min-h-11 items-center justify-between rounded-xl border border-border bg-card/40 px-3.5 py-2 text-xs">
                      <span className="text-pearl">
                        {player?.display_name || player?.username || t("twz.roster.playerFallback")}
                      </span>
                      <button
                        type="button"
                        onClick={() => removePlayer(playerId)}
                        aria-label={t("twz.roster.removeAria", { name: player?.display_name || player?.username || t("twz.roster.playerFallbackShort") })}
                        className="grid size-8 place-items-center rounded-full text-mist hover:bg-muted hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {rosterError && (
              <p className="text-xs text-rose-400 flex items-center gap-1.5" role="alert">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {rosterError}
              </p>
            )}
          </div>
        );
      },
      validate: (data) => {
        const selectedSeason = seasons.find((s) => s.id === data.season_id);
        const sport = selectedSeason?.league.sport || data.sport_slug || "football";
        const count = (data.player_ids?.length ?? 0) + 1;
        return validateRosterSize(sport, count);
      },
    },

    // ── Step 7: Fee Review (T131 / FR-119a / FR-032) ───────────────────
    {
      title: t("twz.title.fees"),
      render: ({ data }) => {
        const selectedSeason = seasons.find((s) => s.id === data.season_id);
        const basePrice = selectedSeason?.entry_fee_cents ?? 0;
        const leagueName = selectedSeason?.league.name ?? t("twz.fees.leagueFallback");
        const seasonName = selectedSeason?.name ?? t("twz.fees.seasonFallback");
        const currency = selectedSeason?.currency || selectedSeason?.league.currency || "MYR";

        const fee: FeeBreakdownModel = competitionFee({
          item: t("twz.fees.item", { name: data.team_name || t("twz.fees.teamFallback") }),
          context: `${leagueName} · ${seasonName}`,
          basePriceCents: basePrice,
          tier: userTier,
          recipient: "ILWIR",
          currency,
        });

        return (
          <div className="space-y-4">
            <p className="text-xs text-mist">
              {t("twz.fees.hint")}
            </p>
            <div className="rounded-3xl border border-border bg-card p-5">
              <FeeBreakdown fee={fee} />
            </div>
            <p className="text-[11px] text-mist leading-relaxed text-center">
              {t("twz.fees.note")}
            </p>
          </div>
        );
      },
    },

    // ── Step 8: Submit for Season Approval (T129 / FR-118) ─────────────
    {
      title: t("twz.title.submit"),
      render: ({ data, update }) => {
        const selectedSeason = seasons.find((s) => s.id === data.season_id);
        const feeCents = selectedSeason?.entry_fee_cents ?? 0;
        const effectiveConduct =
          selectedSeason?.code_of_conduct_md?.trim() || DEFAULT_CONDUCT_MARKDOWN;

        return (
          <div className="space-y-4">
            <div className="rounded-3xl border border-emerald-core/30 bg-card p-5 shadow-emerald-soft">
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-emerald text-primary-foreground">
                  <Trophy className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-pearl">{data.team_name}</h3>
                  <p className="text-xs text-mist">{t("twz.submit.representing", { club: club.name })}</p>
                </div>
              </div>

              <div className="mt-4 border-t border-border/60 pt-3 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-mist">{t("twz.submit.seasonLabel")}</span>
                  <span className="font-semibold text-pearl">{selectedSeason?.league.name} · {selectedSeason?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-mist">{t("twz.submit.captainLabel")}</span>
                  <span className="font-semibold text-pearl">{currentUserName || t("twz.captain.you")}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-mist">{t("twz.submit.rosterCount")}</span>
                  <span className="font-semibold text-pearl">{t("twz.submit.players", { count: (data.player_ids?.length ?? 0) + 1 })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-mist">{t("twz.submit.entryStatus")}</span>
                  <span className="font-semibold text-emerald-glow">
                    {feeCents === 0 ? t("twz.submit.freeAuto") : t("twz.submit.pending")}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-border bg-card p-4">
              <div className="flex items-start gap-3">
                <input
                  id="team-conduct-accept"
                  type="checkbox"
                  checked={data.conduct_accepted === true}
                  onChange={(e) => update({ conduct_accepted: e.target.checked })}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-core"
                  aria-label={t("twz.submit.conductAria")}
                />
                <label
                  htmlFor="team-conduct-accept"
                  className="cursor-pointer text-xs leading-relaxed text-mist"
                >
                  {t("twz.submit.conductBefore")}{" "}
                  <span className="font-semibold text-pearl">
                    {data.team_name || t("twz.submit.myTeam")}
                  </span>
                  .
                </label>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
                  {t("twz.submit.readConduct")}
                </summary>
                <div className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-border bg-background p-3 text-[11px] leading-relaxed text-mist">
                  {effectiveConduct}
                </div>
              </details>
            </div>

            <p className="text-[11px] text-mist/80 text-center">
              {t("twz.submit.note")}
            </p>
          </div>
        );
      },
    },
  ];
}
