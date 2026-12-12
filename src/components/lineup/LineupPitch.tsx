/**
 * Spec 023 T13 (FR-016) + LINEUP-PREMIUM: one team's pitch, drawn from the formation geometry.
 *
 * Pure presentation: props in, `onPick` / `onMineTap` out. Geometry comes from
 * `src/lib/lineup/formations.ts`; nothing is redefined here. Text mirrors in RTL,
 * the pitch does not (slot x/y are physical left/top percentages).
 *
 * Each filled slot is a 56px badge: the player's photo inside their membership tier ring
 * (AvatarTier, the same ring the rest of the app uses), or the initial when there is no photo.
 * Empty slots are dashed rings with "+". The viewer's own slot glows emerald and, when `onMineTap`
 * is given, opens the release / move actions.
 *
 * `anonymous` replaces every player name with "Taken" and draws no photo or tier (guest preview).
 * Guests never get pick buttons (`canPick`).
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Clock3 } from "lucide-react";
import {
  FORMATIONS,
  formationsFor,
  type Formation,
  type FormationSlot,
} from "@/lib/lineup/formations";
import {
  TONE_CLASSES,
  teamTone,
  type LineupSpot,
  type LineupView,
} from "@/components/lineup/types";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { useI18n } from "@/lib/i18n";

export type LineupPitchMode = "view" | "pick";

export type LineupPitchProps = {
  view: LineupView;
  teamIndex: number;
  mode: LineupPitchMode;
  /** Guests get false: no buttons are drawn, whatever the mode. */
  canPick?: boolean;
  /** Replace every name with "Taken", and draw no photo or tier. */
  anonymous?: boolean;
  /** Sport and format name, for example "Futsal" and "5v5". Optional. */
  sport?: string | null;
  format?: string | null;
  /** Local selection awaiting confirmation; never reserves server-side space. */
  selected?: { teamIndex: number; slot: string } | null;
  onPick?: (teamIndex: number, slot: string) => void;
  /** The viewer tapped their own filled spot. Makes that badge a button. */
  onMineTap?: (teamIndex: number, slot: string) => void;
  /** A102: selected fee-tier labels; omitted for standard games and guests. */
  halvesBadges?: Record<string, string>;
  /** Host or admin only: a Move action on each filled token. Gets the team, slot and player id. */
  onHostTap?: (teamIndex: number, slot: string, userId: string) => void;
};

/** Obsidian turf: a soft graphite vignette. The faint stripes are an SVG pattern, never bright green. */
const FIELD_BACKGROUND =
  "radial-gradient(120% 85% at 50% 30%, #1d2026 0%, #0e1014 58%, #060709 100%)";

/** The badge size in px. Matches the 56px brief and the AvatarTier size. */
const BADGE = 56;

/** One slot block: meta row (position + package), the badge, then up to two name lines. */
const SLOT_BLOCK = 106;

/** Vertical room a row needs before the next one starts, gap included. */
const ROW_PITCH = 132;

/** The narrowest plate that still holds the longest single word at 11px (58px) plus padding. */
const MIN_FULL_NAME_PLATE = 62;

/** Centre-to-centre distance between the closest two slots in a row, in px. */
export function rowMinGapPx(xs: readonly number[], fieldWidth: number): number {
  const sorted = [...xs].sort((a, b) => a - b);
  let min = 100;
  for (let i = 1; i < sorted.length; i += 1) min = Math.min(min, sorted[i] - sorted[i - 1]);
  return (min / 100) * fieldWidth;
}

/**
 * A team sheet names a player by surname when the row is tight. Five players
 * across a 320px phone leave 55px per plate, which cannot hold "Muhammad" on one
 * line; the surname can, and a sheet is written that way anyway. Rows with room
 * keep the full name.
 */
export function sheetNameForRow(full: string, xs: readonly number[], fieldWidth: number): string {
  const plate = Math.max(56, Math.min(132, rowMinGapPx(xs, fieldWidth) - 4));
  if (plate >= MIN_FULL_NAME_PLATE) return full;
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : (full ?? "");
}

/** Display-only abbreviations; the RPC and existing lineup rows keep their stable slot keys. */
export function lineupPitchAbbreviation(sport: string | null | undefined, slotKey: string, full: string): string {
  // The session API can send either "futsal" or "Futsal" (sometimes the
  // pitch resolves its sport from the stable slot keys alone). Never mutate
  // ALA / ALA2 / PIVO in storage: shorten only the painted position label.
  const futsal: Record<string, string> = {
    PIVO: "ST", ALA: "LW", ALA2: "RW", FIXO: "DF", FIXO2: "DF", GK: "GK",
  };
  const knownFutsalSlot = slotKey === "ALA" || slotKey === "ALA2" || slotKey === "PIVO" || slotKey === "FIXO" || slotKey === "FIXO2";
  return (sport?.trim().toLowerCase() === "futsal" || knownFutsalSlot)
    ? (futsal[slotKey] ?? full)
    : full;
}


/**
 * The formation to draw. Prefers the sport and format when given. Otherwise it
 * searches every format for the name, and picks the candidate whose slot keys
 * cover the most stored spots (so "1-2-1" resolves to futsal when the keys say so).
 */
function resolveFormation(
  view: LineupView,
  sport?: string | null,
  format?: string | null,
): Formation | null {
  const spotKeys = new Set(view.spots.map((s) => s.slot).filter((k) => k !== "SUB"));
  // The API sometimes stores sports in lowercase; formation catalog keys
  // are display-cased. Match case-insensitively without changing stored data.
  const rawSport = sport ?? view.sport;
  const canonicalSport = Object.keys(FORMATIONS).find(
    (key) => key.toLowerCase() === rawSport?.trim().toLowerCase(),
  ) ?? rawSport;
  let candidates: Formation[] = formationsFor(canonicalSport, format ?? view.format).filter(
    (f) => f.name === view.formation,
  );
  if (candidates.length === 0) {
    candidates = [];
    for (const bySport of Object.values(FORMATIONS)) {
      for (const list of Object.values(bySport)) {
        for (const f of list) if (f.name === view.formation) candidates.push(f);
      }
    }
  }
  if (candidates.length === 0) return null;
  const covered = (f: Formation) => f.slots.filter((s) => spotKeys.has(s.key)).length;
  return [...candidates].sort((a, b) => covered(b) - covered(a))[0] ?? null;
}

/** Ordinal of a slot among slots that share its role, for the list text. */
function roleOrdinals(slots: readonly FormationSlot[]): Map<string, number> {
  const seen = new Map<string, number>();
  const out = new Map<string, number>();
  for (const s of slots) {
    const n = (seen.get(s.role) ?? 0) + 1;
    seen.set(s.role, n);
    out.set(s.key, n);
  }
  return out;
}

export function LineupPitch({
  view,
  teamIndex,
  mode,
  canPick = false,
  anonymous = false,
  sport,
  format,
  selected,
  onPick,
  onMineTap,
  onHostTap,
  halvesBadges,
}: LineupPitchProps) {
  const { t } = useI18n();
  const turfId = useId();
  const formation = resolveFormation(view, sport, format);
  const team = view.teams.find((candidate) => candidate.index === teamIndex);
  const teamName = team?.name ?? t("sessions.lineup.teamFallback", { n: teamIndex + 1 });
  const tone = TONE_CLASSES[teamTone(team?.color)];
  const pickable = mode === "pick" && canPick && typeof onPick === "function";
  const displaySport = sport ?? view.sport;

  const teamSpots = view.spots.filter((s) => s.teamIndex === teamIndex);
  const bySlot = new Map<string, LineupSpot>();
  for (const s of teamSpots) if (s.slot !== "SUB") bySlot.set(s.slot, s);
  const bench = teamSpots.filter((s) => s.slot === "SUB");
  const benchCap = view.positionLimits.SUB ?? null;
  const benchFull = benchCap !== null && bench.length >= benchCap;
  const benchTotal = benchCap ?? bench.length + 1;
  const benchOpen = Math.max(0, benchTotal - bench.length);

  const slots = formation?.slots ?? [];
  const ordinals = roleOrdinals(slots);
  const mine = view.mySpot;
  const isMine = (key: string) => mine?.teamIndex === teamIndex && mine.slot === key;

  const nameOf = (s: LineupSpot) => (anonymous ? t("sessions.lineup.taken") : s.displayName);
  const tickText = (s: LineupSpot) => (s.tick ? `${s.tick.symbol} ${s.tick.label}` : "");
  const subPrefix = t("sessions.lineup.sub");
  const openLower = t("sessions.lineup.openLower");

  const listItems: string[] = [
    ...slots.map((slot) => {
      const head = `${t("sessions.lineup.slotPrefix")} ${slot.role} ${ordinals.get(slot.key)}`;
      const spot = bySlot.get(slot.key);
      if (!spot) return `${head} — ${openLower}`;
      return `${head} — ${[nameOf(spot), tickText(spot)].filter(Boolean).join(" ")}`;
    }),
    ...bench.map(
      (s, i) => `${subPrefix} ${i + 1} — ${[nameOf(s), tickText(s)].filter(Boolean).join(" ")}`,
    ),
    ...Array.from(
      { length: benchOpen },
      (_, i) => `${subPrefix} ${bench.length + i + 1} — ${openLower}`,
    ),
  ];

  // Package label for a spot, or "" when the session has no fee tiers / is a guest view.
  const halvesOf = (s: LineupSpot) => (anonymous ? "" : (halvesBadges?.[s.userId] ?? "").trim());

  // T1/T2: rows are spaced by the blocks themselves. Raw y decides row order only.
  // Rows cluster by proximity (8% of the pitch), not by exact y, so a back four
  // drawn at y 74/76 paints as one line instead of two staggered ones.
  const rows = useMemo(() => {
    const groups: { y: number; slots: FormationSlot[] }[] = [];
    for (const slot of [...slots].sort((a, b) => a.y - b.y)) {
      const last = groups[groups.length - 1];
      if (last && Math.abs(slot.y - last.y) <= 8) {
        last.slots.push(slot);
        last.y = (last.y * (last.slots.length - 1) + slot.y) / last.slots.length;
      } else {
        groups.push({ y: slot.y, slots: [slot] });
      }
    }
    return groups;
  }, [slots]);

  // The sheet grows with the format: never shorter than the 3/4 field, always
  // tall enough for one block per row. Width is measured, height follows.
  const [fieldWidth, setFieldWidth] = useState(0);
  const widthForMath = fieldWidth > 0 ? fieldWidth : 360;
  const fieldHeight = Math.max(Math.round((widthForMath * 4) / 3), rows.length * ROW_PITCH);
  const vbH = Math.max(133, Math.round((100 * fieldHeight) / widthForMath));

  const rowsRef = useRef<HTMLDivElement | null>(null);
  const [cardH, setCardH] = useState(SLOT_BLOCK);
  useEffect(() => {
    const layer = rowsRef.current;
    if (!layer) return;
    const measure = () => {
      let tallest = 0;
      layer.querySelectorAll<HTMLElement>("[data-pitch-slot]").forEach((el) => {
        tallest = Math.max(tallest, el.getBoundingClientRect().height);
      });
      if (tallest > 0) setCardH((prev) => (Math.abs(prev - tallest) > 1 ? tallest : prev));

      // 2c: every slot is one block centred on its x. The block takes half the
      // measured gap to its nearest neighbour on the same row, less 8px of air, so
      // two players can never share pixels and a full name gets the widest plate
      // that still fits. Centres come from the slot's own x, so setting a width
      // cannot feed back into the next measurement.
      const pitch = layer.getBoundingClientRect();
      if (pitch.width > 0) {
        setFieldWidth((prev) => (Math.abs(prev - pitch.width) > 1 ? pitch.width : prev));
      }
      layer.querySelectorAll<HTMLElement>("[data-pitch-row]").forEach((row) => {
        const cards = [...row.querySelectorAll<HTMLElement>("[data-pitch-slot]")];
        const centres = cards
          .map((c) => pitch.left + ((Number(c.dataset.x) || 0) / 100) * pitch.width)
          .sort((a, b) => a - b);
        cards.forEach((card) => {
          const centre = pitch.left + ((Number(card.dataset.x) || 0) / 100) * pitch.width;
          const i = centres.indexOf(centre);
          const leftGap = i > 0 ? centre - centres[i - 1] : (centre - pitch.left) * 2;
          const rightGap = i < centres.length - 1 ? centres[i + 1] - centre : (pitch.right - centre) * 2;
          // 4px of air between two plates, not 8: the badges keep 16px between
          // them, and the 4px buys the longest single word (58px at 11px DM Sans)
          // the room to stay whole instead of breaking mid-word.
          card.style.width = `${Math.max(56, Math.min(132, Math.min(leftGap, rightGap) - 4))}px`;
        });
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(layer);
    layer.querySelectorAll("[data-pitch-slot]").forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [slots, halvesBadges, anonymous]);
  const interactiveMine = !!onMineTap;

  return (
    <div className="-mx-3" data-lineup-pitch data-team={teamIndex}>
      <div
        data-pitch-field
        className="relative mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-white/10 shadow-[inset_0_0_70px_rgba(0,0,0,0.75),0_18px_40px_-18px_rgba(0,0,0,0.9)]"
        style={{
          backgroundColor: "#0e1014",
          backgroundImage: FIELD_BACKGROUND,
          height: fieldHeight,
          // Hard stop against the viewport: the sheet may run into the page padding, never past the screen.
          maxWidth: "min(28rem, calc(100vw - 1rem))",
        }}
        aria-hidden={mode === "view" && !interactiveMine && !onHostTap ? true : undefined}
      >
        {/*
          Pitch markings are graphics, not text: the paint is declared on the
          <g> as an explicit stroke colour rather than a `text-*` utility, so
          the WCAG text-contrast gate does not read a decorative 20%-alpha
          line as body copy (and so a future theme can't recolour the field).
        */}
        <svg
          viewBox={`0 0 100 ${vbH}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <pattern id={turfId} width="100" height={vbH / 6} patternUnits="userSpaceOnUse">
              <rect width="100" height={vbH / 12} fill="rgba(255,255,255,0.03)" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="100" height={vbH} fill={`url(#${turfId})`} />
          <g fill="none" stroke="oklch(0.97 0.005 90 / 0.2)" strokeWidth="0.6" vectorEffect="non-scaling-stroke">
            <rect x="2" y="2" width="96" height={vbH - 4} />
            <line x1="2" y1={vbH / 2} x2="98" y2={vbH / 2} />
            <circle cx="50" cy={vbH / 2} r={Math.min(12, vbH * 0.09)} />
            <rect x="30" y="2" width="40" height={vbH * 0.12} />
            <rect x="30" y={vbH - 2 - vbH * 0.12} width="40" height={vbH * 0.12} />
          </g>
        </svg>

        <div
          ref={rowsRef}
          data-pitch-rows
          className="absolute inset-0 flex flex-col justify-between"
          style={{ paddingTop: cardH / 2, paddingBottom: cardH / 2 }}
        >
          {rows.map(({ y, slots: rowSlots }) => (
            <div key={y} data-pitch-row={y} className="relative h-0">
              {rowSlots.map((slot) => {
          const spot = bySlot.get(slot.key);
          const mineHere = isMine(slot.key);
          if (spot) {
            const name = nameOf(spot);
            const shortLabel = lineupPitchAbbreviation(displaySport, slot.key, slot.label);
            // A proof scan awaiting host approval is still pending, even when
            // its source tick is a checkmark. Preserve payment-tick semantics.
            const pendingTick = !!spot.tick && (spot.tick.symbol === "⏳" || /pending|awaiting|needed/i.test(spot.tick.label));
            const badge = anonymous ? (
              <span
                aria-hidden="true"
                className="grid place-items-center rounded-full border border-white/20 bg-onyx text-base text-pearl"
                style={{ width: BADGE, height: BADGE }}
              >
                ·
              </span>
            ) : (
              <AvatarTier
                userId={spot.userId || null}
                avatarUrl={spot.avatarUrl ?? null}
                displayName={spot.displayName}
                tier={asDisplayTier(spot.tier ?? "free")}
                size={BADGE}
                noOpen
              />
            );
            // AvatarTier renders a block <div>. Do not wrap it in an inline <span>:
            // invalid nesting splits the node during SSR hydration and leaves an
            // orphaned pill-shaped glow underneath the portrait.
            const mineBadge = mineHere ? (
              <div
                data-my-player-ring
                className="relative inline-grid shrink-0 place-items-center rounded-full shadow-[0_0_0_2px_var(--emerald-glow),0_0_24px_-2px_var(--emerald-glow)]"
              >
                {badge}
              </div>
            ) : (
              badge
            );
            return (
              <div
                key={slot.key}
                data-pitch-slot={slot.key}
                data-state="filled"
                data-mine={mineHere ? "true" : undefined}
                data-x={slot.x}
                className="absolute flex flex-col items-center gap-1"
                style={{ left: `${slot.x}%`, top: "50%", transform: "translate(-50%, -50%)", width: 96 }}
              >
                <div className="flex w-full items-center justify-center">
                  <span
                    title={halvesOf(spot) !== "" ? `${slot.label} · playing ${halvesOf(spot)}` : slot.label}
                    aria-label={`${slot.label} · ${shortLabel}`}
                    className="flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-full border border-white/25 bg-[rgba(0,0,0,0.62)] px-1.5 py-[1px] text-[9px] font-bold uppercase leading-none tracking-[0.14em] text-[#e2e8f0]"
                  >
                    <span className="truncate">{shortLabel}</span>
                    {halvesOf(spot) !== "" && (
                      <span
                        data-split-halves-badge
                        title={`Playing ${halvesOf(spot) === "FULL" ? "the full match" : halvesOf(spot)}`}
                        className="shrink-0 font-black tracking-wide text-[#6ee7b7]"
                      >
                        {halvesOf(spot)}
                      </span>
                    )}
                  </span>
                </div>
                <div className="relative inline-flex shrink-0 items-center justify-center">
                  {/* The host taps the portrait itself. A floating MOVE chip obscures
                      the avatar and can cover the GK/name at the pitch edge. */}
                  {onHostTap ? (
                    <button
                      type="button"
                      onClick={() => onHostTap(teamIndex, slot.key, spot.userId)}
                      aria-label={t("sessions.lineup.host.moveLabel", { name: spot.displayName })}
                      title={`Move ${spot.displayName} — choose a position`}
                      className="relative z-10 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-safe:transition-transform motion-safe:active:scale-95"
                    >
                      {mineBadge}
                    </button>
                  ) : mineHere && interactiveMine ? (
                    <button
                      type="button"
                      aria-label={t("sessions.lineup.mine.tapLabel", {
                        slot: slot.label,
                        team: teamName,
                      })}
                      onClick={() => onMineTap?.(teamIndex, slot.key)}
                      className="rounded-full motion-safe:transition-transform motion-safe:active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      {mineBadge}
                    </button>
                  ) : (
                    mineBadge
                  )}
                  {spot.tick && (
                    <span
                      data-lineup-tick
                      data-tick-status={pendingTick ? "pending" : "confirmed"}
                      title={spot.tick.label}
                      aria-hidden="true"
                      className={`pointer-events-none absolute -right-0.5 -top-0.5 z-30 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#0b0d10] ring-1 ring-black/80 ${pendingTick ? "text-[#fcd34d] motion-safe:animate-[bounce_2.2s_ease-in-out_infinite]" : "text-[#6ee7b7]"}`}
                    >
                      {pendingTick
                        ? <Clock3 className="h-4 w-4" strokeWidth={3} />
                        : <Check className="h-4 w-4" strokeWidth={3.5} />}
                    </span>
                  )}
                </div>
                <span
                  data-pitch-pill
                  title={name}
                  className="w-full text-center text-[11px] font-semibold leading-[1.15] text-[#ffffff] [overflow-wrap:break-word] [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]"
                  style={{
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {sheetNameForRow(name, rowSlots.map((s) => s.x), widthForMath)}
                </span>
                {/* Host interaction is part of the 56px photo; no overlay hides faces. */}
              </div>
            );
          }
          const selectedHere = pickable && selected?.teamIndex === teamIndex && selected.slot === slot.key;
          const shortLabel = lineupPitchAbbreviation(displaySport, slot.key, slot.label);
          return (
            <div
              key={slot.key}
              data-pitch-slot={slot.key}
              data-state="open"
              data-selected={selectedHere ? "true" : undefined}
              data-mine={mineHere ? "true" : undefined}
              data-x={slot.x}
              className="absolute flex flex-col items-center gap-1"
              style={{ left: `${slot.x}%`, top: "50%", transform: "translate(-50%, -50%)", width: 96 }}
            >
              <span
                title={slot.label}
                aria-label={`${slot.label} · ${shortLabel}`}
                className={selectedHere ? "rounded-full border border-[rgba(52,211,153,0.6)] bg-[rgba(2,44,34,0.8)] px-1.5 py-[1px] text-[9px] font-bold uppercase leading-none tracking-[0.14em] text-[#a7f3d0] motion-safe:animate-[pulse_1.5s_ease-in-out_1]" : "rounded-full border border-white/20 bg-[rgba(0,0,0,0.55)] px-1.5 py-[1px] text-[9px] font-semibold uppercase leading-none tracking-[0.14em] text-[#e2e8f0]"}
              >
                {shortLabel}
              </span>
              {pickable ? (
                <button
                  type="button"
                  aria-label={t("sessions.lineup.pickIn", { slot: slot.label, team: teamName })}
                  onClick={() => onPick?.(teamIndex, slot.key)}
                  aria-pressed={selectedHere}
                  style={{ width: BADGE, height: BADGE }}
                  className={selectedHere
                    ? "grid min-h-11 min-w-11 place-items-center rounded-full border-2 border-solid border-[#34d399] bg-[rgba(16,185,129,0.30)] text-xl font-bold text-[#a7f3d0] shadow-[0_0_0_3px_rgba(52,211,153,0.18),0_0_24px_rgba(16,185,129,0.35)] motion-safe:animate-[pulse_1.5s_ease-in-out_1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
                    : "grid min-h-11 min-w-11 place-items-center rounded-full border-2 border-dashed border-[rgba(255,255,255,0.45)] bg-[rgba(0,0,0,0.30)] text-xl text-[#ffffff] motion-safe:transition-colors motion-safe:active:scale-95 hover:border-[#fcd34d] hover:text-[#fcd34d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fcd34d]"}
                >
                  <span aria-hidden="true">{selectedHere ? "✓" : "+"}</span>
                </button>
              ) : (
                <span
                  style={{ width: BADGE, height: BADGE }}
                  className="grid place-items-center rounded-full border-2 border-dashed border-[rgba(255,255,255,0.45)] bg-[rgba(0,0,0,0.30)] text-[10px] font-medium text-[#e2e8f0]"
                >
                  {t("sessions.lineup.open")}
                </span>
              )}
            </div>
          );
              })}
            </div>
          ))}
        </div>
      </div>

      <p className="mt-2 flex items-center justify-center gap-2 text-[10px] uppercase tracking-[0.22em] text-mist">
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
        <span className={tone.text}>{teamName}</span>
      </p>

      {teamSpots.length === 0 && (
        <p className="mt-3 text-center text-xs text-mist">{t("sessions.lineup.empty")}</p>
      )}

      {benchCap !== null && benchCap > 0 && (
        <div className="mt-4" data-lineup-bench>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <p className="text-center text-[10px] uppercase tracking-[0.25em] text-mist">
            {t("sessions.lineup.bench")}
            {benchCap !== null ? ` (${bench.length}/${benchCap})` : ""}
          </p>
          {interactiveMine && mine?.teamIndex === teamIndex && mine.slot !== "SUB" && !benchFull && (
              <button
                type="button"
                aria-label="Move to bench"
                onClick={() => onMineTap?.(teamIndex, mine.slot)}
                className="min-h-11 min-w-11 rounded-full border border-white/15 bg-white/[0.04] px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-pearl motion-safe:transition-colors hover:border-emerald-core/50 hover:text-emerald-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              >
                Move to bench
              </button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {bench.map((s, i) => {
            const isMyBenchSpot =
              mine?.teamIndex === teamIndex &&
              mine.slot === "SUB" &&
              (!mine.userId || mine.userId === s.userId);
            const canBringOn = (isMyBenchSpot && interactiveMine) || (Boolean(onHostTap) && !anonymous);
            return (
              <div
                key={`${s.userId}-${i}`}
                data-bench-slot="SUB"
                data-state="filled"
                data-mine={isMyBenchSpot ? "true" : undefined}
                className="flex min-h-11 min-w-11 flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-pearl"
              >
                <div className="flex items-center gap-1.5">
                  <span className="max-w-[88px] truncate font-medium">{nameOf(s)}</span>
                  {!anonymous && halvesBadges?.[s.userId] && (
                    <span data-split-halves-badge className="rounded-full border border-emerald-400/40 bg-emerald-950/70 px-1.5 py-0.5 text-[9px] font-black text-emerald-100">
                      {halvesBadges[s.userId]}
                    </span>
                  )}
                  {s.tick && (
                    <span aria-hidden="true" className="text-[10px]">
                      {s.tick.symbol}
                    </span>
                  )}
                </div>
                {canBringOn && (
                  <button
                    type="button"
                    aria-label={isMyBenchSpot ? "Bring on" : `Bring ${nameOf(s)} on`}
                    onClick={() => {
                      if (isMyBenchSpot && onMineTap) onMineTap(teamIndex, "SUB");
                      else if (onHostTap) onHostTap(teamIndex, "SUB", s.userId);
                    }}
                    className="min-h-11 min-w-11 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-glow motion-safe:transition-colors hover:bg-emerald-core/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                  >
                    Bring on
                  </button>
                )}
              </div>
            );
          })}
          {!benchFull &&
            Array.from({ length: benchOpen }, (_, i) =>
              pickable ? (
                <button
                  key={`open-${i}`}
                  type="button"
                  data-bench-slot="SUB"
                  data-state="open"
                  aria-label={t("sessions.lineup.pickBench", {
                    n: bench.length + i + 1,
                    team: teamName,
                  })}
                  onClick={() => onPick?.(teamIndex, "SUB")}
                  aria-pressed={selected?.teamIndex === teamIndex && selected.slot === "SUB"}
                  className={selected?.teamIndex === teamIndex && selected.slot === "SUB"
                    ? "min-h-11 min-w-11 rounded-2xl border-2 border-emerald-glow bg-emerald-core/25 px-3 text-lg font-black text-emerald-glow focus-visible:ring-2 focus-visible:ring-emerald-glow"
                    : "min-h-11 min-w-11 rounded-2xl border border-dashed border-pearl/40 px-3 text-lg text-pearl motion-safe:transition-colors hover:border-gold hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"}
                >
                  <span aria-hidden="true">{selected?.teamIndex === teamIndex && selected.slot === "SUB" ? "✓" : "+"}</span>
                </button>
              ) : (
                <span
                  key={`open-${i}`}
                  data-bench-slot="SUB"
                  data-state="open"
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-2xl border border-dashed border-pearl/30 px-2 text-[11px] text-mist"
                >
                  {t("sessions.lineup.open")}
                </span>
              ),
            )}
        </div>
      </div>
      )}

      <ul aria-label={`${t("sessions.lineup.listLabel")}, ${teamName}`} className="sr-only">
        {listItems.map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ul>
    </div>
  );
}
