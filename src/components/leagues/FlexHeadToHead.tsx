/**
 * Spec 023 T19 / FR-018 — head-to-head card. Renders only the real numbers passed in.
 * Sets won is derived from the passed set scores with the existing setWinner helper.
 */
import { setWinner, type SetScore } from "@/lib/flex-set-score";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

type Props = {
  nameA: string;
  nameB: string;
  sets: SetScore[] | null | undefined;
  winnerSide: "a" | "b" | null | undefined;
  className?: string;
};

export function FlexHeadToHead({ nameA, nameB, sets, winnerSide, className }: Props) {
  const { t } = useI18n();
  const list = Array.isArray(sets) ? sets : [];
  const setsWonA = list.filter((s) => setWinner(s) === "a").length;
  const setsWonB = list.filter((s) => setWinner(s) === "b").length;

  return (
    <section
      aria-label={t("leagues.flex.h2h.label")}
      className={cn("mx-4 mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4", className)}
    >
      <h2 className="mb-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {t("leagues.flex.h2h.label")}
      </h2>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="min-w-0 text-left">
          <div className="truncate text-[13px] font-semibold text-pearl">{nameA}</div>
          {winnerSide === "a" ? (
            <div className="text-[10px] font-semibold uppercase tracking-wider text-gold">
              {t("leagues.flex.h2h.winner")}
            </div>
          ) : null}
        </div>
        <div
          className="flex items-center gap-2 font-display text-lg font-bold text-pearl"
          aria-label={t("leagues.flex.h2h.setsWon")}
        >
          <span data-testid="h2h-sets-a">{setsWonA}</span>
          <span aria-hidden="true" className="text-muted-foreground">
            –
          </span>
          <span data-testid="h2h-sets-b">{setsWonB}</span>
        </div>
        <div className="min-w-0 text-right">
          <div className="truncate text-[13px] font-semibold text-pearl">{nameB}</div>
          {winnerSide === "b" ? (
            <div className="text-[10px] font-semibold uppercase tracking-wider text-gold">
              {t("leagues.flex.h2h.winner")}
            </div>
          ) : null}
        </div>
      </div>
      {list.length > 0 ? (
        <ol className="mt-4 flex flex-col gap-1.5 border-t border-white/8 pt-3">
          {list.map((s, i) => (
            <li
              key={i}
              data-testid={`h2h-set-${i}`}
              className="flex items-center justify-center gap-2 text-[13px] tabular-nums text-pearl"
            >
              <span className="w-8 text-right">{s.a}</span>
              <span aria-hidden="true" className="text-muted-foreground">
                –
              </span>
              <span className="w-8 text-left">{s.b}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 border-t border-white/8 pt-3 text-center text-[12px] text-muted-foreground">
          {t("leagues.flex.h2h.noSets")}
        </p>
      )}
    </section>
  );
}
