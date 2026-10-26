/**
 * Spec 023 T19 / FR-018 — Flex match path (read-only visual).
 *
 * Maps the REAL Flex lifecycle onto five steps. Only statuses that exist in the
 * database CHECK constraints are mapped:
 *  - flex_matches.status: proposed, accepted, attended, reported, confirmed, disputed, void
 *  - flex_match_results.status: pending_confirm, confirmed, disputed, auto_confirmed
 * Anything else returns null and renders the neutral state. No status is invented here.
 */
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export const FLEX_MATCH_STEPS = [
  "proposed",
  "accepted",
  "attended",
  "reported",
  "confirmed",
] as const;
export type FlexStepIndex = 0 | 1 | 2 | 3 | 4;
export type FlexPathTone = "active" | "done" | "disputed" | "void";
export type FlexPath = { step: FlexStepIndex; tone: FlexPathTone };

const MATCH_MAP: Record<string, FlexPath> = {
  proposed: { step: 0, tone: "active" },
  accepted: { step: 1, tone: "active" },
  attended: { step: 2, tone: "active" },
  reported: { step: 3, tone: "active" },
  confirmed: { step: 4, tone: "done" },
  disputed: { step: 3, tone: "disputed" },
  void: { step: 0, tone: "void" },
};

const RESULT_MAP: Record<string, FlexPath> = {
  pending_confirm: { step: 3, tone: "active" },
  confirmed: { step: 4, tone: "done" },
  auto_confirmed: { step: 4, tone: "done" },
  disputed: { step: 3, tone: "disputed" },
};

const has = (map: Record<string, FlexPath>, key: string) =>
  Object.prototype.hasOwnProperty.call(map, key);

/** Returns the one step for a real status pair, or null for anything unknown (neutral state). */
export function flexPathFor(
  matchStatus: string | null | undefined,
  resultStatus: string | null | undefined,
): FlexPath | null {
  if (!matchStatus || !has(MATCH_MAP, matchStatus)) return null;
  if (resultStatus) {
    if (!has(RESULT_MAP, resultStatus)) return null;
    return { ...RESULT_MAP[resultStatus] };
  }
  return { ...MATCH_MAP[matchStatus] };
}

type Props = {
  matchStatus: string | null | undefined;
  resultStatus?: string | null;
  className?: string;
};

export function FlexMatchPath({ matchStatus, resultStatus = null, className }: Props) {
  const path = flexPathFor(matchStatus, resultStatus);
  const { t } = useI18n();
  const label = t("leagues.flex.path.label");
  const stepLabels = [
    t("leagues.flex.path.proposed"),
    t("leagues.flex.path.accepted"),
    t("leagues.flex.path.played"),
    t("leagues.flex.path.reported"),
    t("leagues.flex.path.confirmed"),
  ];

  return (
    <div className={cn("rounded-2xl border border-white/10 bg-white/[0.03] p-4", className)}>
      <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </div>
      <ol className="grid grid-cols-5 gap-1" aria-label={label}>
        {stepLabels.map((stepLabel, i) => {
          const isCurrent = path !== null && i === path.step;
          const isDone = path !== null && i < path.step;
          const isDisputed = isCurrent && path?.tone === "disputed";
          const isVoid = isCurrent && path?.tone === "void";
          return (
            <li
              key={stepLabel}
              aria-current={isCurrent ? "step" : undefined}
              className="flex min-w-0 flex-col items-center gap-1.5 text-center"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-7 place-items-center rounded-full border text-[11px] font-bold",
                  isDone && "border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow",
                  isCurrent && !isDisputed && !isVoid && "border-gold/60 bg-gold/10 text-gold",
                  isDisputed && "border-red-400/50 bg-red-500/10 text-red-300",
                  isVoid && "border-white/20 text-muted-foreground",
                  !isDone && !isCurrent && "border-white/15 text-muted-foreground",
                )}
              >
                {isDone ? "✓" : i + 1}
              </span>
              <span
                className={cn(
                  "text-[10px] leading-tight",
                  isCurrent ? "font-semibold text-pearl" : "text-muted-foreground",
                )}
              >
                {stepLabel}
              </span>
            </li>
          );
        })}
      </ol>
      {path === null ? (
        <p role="status" className="mt-3 text-center text-[12px] text-muted-foreground">
          {t("leagues.flex.path.unknown")}
        </p>
      ) : path.tone === "disputed" ? (
        <p className="mt-3 text-center text-[12px] text-red-300">
          {t("leagues.flex.path.disputed")}
        </p>
      ) : path.tone === "void" ? (
        <p className="mt-3 text-center text-[12px] text-muted-foreground">
          {t("leagues.flex.path.voided")}
        </p>
      ) : null}
    </div>
  );
}
