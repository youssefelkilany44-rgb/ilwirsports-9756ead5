import { Link } from "@tanstack/react-router";

export type StatTone = "emerald" | "gold";

export interface GlobalProofTilesProps {
  /** Use `undefined` for "loading" (skeleton). Use `null` for "unavailable" (— fallback). */
  sessions: number | null | undefined;
  clubs: number | null | undefined;
  mvps: number | null | undefined;
}

interface TileConfig {
  label: string;
  raw: number | null | undefined;
  tone: StatTone;
  to: "/sessions" | "/clubs" | "/leaderboards";
  guide: string;
  icon: string;
}

/**
 * Global proof tiles for the Home screen.
 *
 * - `undefined` value → animated skeleton + `aria-busy="true"`.
 * - `null` / non-finite value → "—" fallback at 50% opacity, no glow.
 * - finite number → glowing display value.
 *
 * aria-label format:
 *   pending:   "{label} — loading {guide}"
 *   resolved:  "{displayValue} {label} — {guide}"
 */
export function GlobalProofTiles({ sessions, clubs, mvps }: GlobalProofTilesProps) {
  const tiles: TileConfig[] = [
    { label: "Sessions", raw: sessions, tone: "emerald", to: "/sessions", guide: "hosted worldwide", icon: "⚡" },
    { label: "Clubs", raw: clubs, tone: "emerald", to: "/clubs", guide: "active brotherhoods", icon: "🛡️" },
    { label: "MVPs", raw: mvps, tone: "gold", to: "/leaderboards", guide: "players honoured", icon: "👑" },
  ];

  return (
    <section
      className="mx-5 mt-5 grid grid-cols-3 gap-2.5"
      data-testid="global-proof-tiles"
    >
      {tiles.map((s) => {
        const hasValue = typeof s.raw === "number" && Number.isFinite(s.raw);
        const isPending = s.raw === undefined;
        const displayValue = hasValue ? String(s.raw) : "—";
        const ariaLabel = isPending
          ? `${s.label} — loading ${s.guide}`
          : `${displayValue} ${s.label} — ${s.guide}`;

        return (
          <Link
            key={s.label}
            to={s.to}
            aria-label={ariaLabel}
            aria-busy={isPending || undefined}
            data-testid={`stat-tile-${s.label.toLowerCase()}`}
            data-state={isPending ? "loading" : hasValue ? "ready" : "fallback"}
            className={
              "group relative flex min-h-11 flex-col items-center justify-center overflow-hidden rounded-2xl border p-3.5 text-center backdrop-blur-md " +
              "transition-all duration-300 ease-out touch-manipulation select-none " +
              "active:scale-[0.94] hover:-translate-y-1 " +
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
              (s.tone === "gold"
                ? "border-gold/35 bg-gradient-to-b from-[oklch(0.22_0.06_88_/_0.8)] to-card/70 shadow-[0_8px_28px_-8px_oklch(0.78_0.15_92_/_0.35),inset_0_1px_0_oklch(0.78_0.15_92_/_0.25)] hover:border-gold/55 focus-visible:ring-gold"
                : "border-emerald-core/35 bg-gradient-to-b from-[oklch(0.18_0.06_158_/_0.8)] to-card/70 shadow-[0_8px_28px_-8px_oklch(0.45_0.16_160_/_0.3),inset_0_1px_0_oklch(0.68_0.18_160_/_0.2)] hover:border-emerald-core/55 focus-visible:ring-emerald-core")
            }
          >
            <span
              aria-hidden
              className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full"
              style={{
                background: s.tone === "gold" ? "var(--gold)" : "var(--emerald-glow)",
                boxShadow:
                  s.tone === "gold"
                    ? "0 0 8px var(--gold), 0 0 16px oklch(0.78 0.15 92 / 0.4)"
                    : "0 0 8px var(--emerald-glow), 0 0 16px oklch(0.68 0.18 160 / 0.4)",
              }}
            />

            <span aria-hidden className="mb-1 text-[15px] leading-none">{s.icon}</span>

            {isPending ? (
              <span
                aria-hidden
                data-testid={`stat-skeleton-${s.label.toLowerCase()}`}
                className={
                  "my-1 h-[18px] w-10 rounded-md animate-pulse " +
                  (s.tone === "gold" ? "bg-gold/15" : "bg-emerald-core/15")
                }
              />
            ) : (
              <p
                data-testid={`stat-value-${s.label.toLowerCase()}`}
                className={
                  "font-display text-[22px] font-black leading-none tabular-nums " +
                  (s.tone === "gold" ? "text-gold" : "text-pearl") +
                  (hasValue ? "" : " opacity-50")
                }
                style={{
                  textShadow: hasValue
                    ? s.tone === "gold"
                      ? "0 0 20px oklch(0.78 0.15 92 / 0.6)"
                      : "0 0 20px oklch(0.68 0.18 160 / 0.5)"
                    : undefined,
                }}
              >
                {displayValue}
              </p>
            )}

            <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist/80">
              {s.label}
            </p>

            <p
              className={
                "mt-0.5 text-[9px] leading-tight " +
                (s.tone === "gold" ? "text-gold/55" : "text-emerald-glow/55")
              }
            >
              {s.guide}
            </p>
          </Link>
        );
      })}
    </section>
  );
}
