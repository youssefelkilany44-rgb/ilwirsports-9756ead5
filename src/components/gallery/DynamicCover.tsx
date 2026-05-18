import { memo, useMemo } from "react";
import { sportIcon } from "@/lib/sport-icons";

/**
 * Deterministic premium cover for albums without an uploaded image.
 * Pure CSS — instant, zero network cost, themed with ILWIR emerald/gold.
 */

type Tone = "emerald" | "gold" | "indigo" | "ember" | "ocean" | "violet";

const TONES: Record<Tone, { from: string; via: string; to: string; accent: string }> = {
  emerald: { from: "#022c22", via: "#064e3b", to: "#0f6f55", accent: "#34d399" },
  gold: { from: "#1c1407", via: "#3a2a0a", to: "#6b4a14", accent: "#facc15" },
  indigo: { from: "#0b0e2a", via: "#1e1b4b", to: "#3730a3", accent: "#818cf8" },
  ember: { from: "#1a0a0a", via: "#3f1112", to: "#7c2d12", accent: "#fb923c" },
  ocean: { from: "#020617", via: "#0c2340", to: "#1e3a5f", accent: "#38bdf8" },
  violet: { from: "#1e0b2e", via: "#3b0764", to: "#6d28d9", accent: "#c4b5fd" },
};

function hash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const TYPE_TONE: Record<string, Tone> = {
  session: "emerald",
  tournament: "gold",
  club: "indigo",
  brotherhood: "ember",
  achievement: "gold",
  deen: "ocean",
};

export const DynamicCover = memo(function DynamicCover({
  seed,
  albumType,
  sport,
  title,
  className,
  itemCount,
}: {
  seed: string;
  albumType: string;
  sport?: string | null;
  title: string;
  className?: string;
  itemCount?: number;
}) {
  const { tone, angle, glyph } = useMemo(() => {
    const tones: Tone[] = ["emerald", "gold", "indigo", "ember", "ocean", "violet"];
    const baseTone = TYPE_TONE[albumType] ?? tones[hash(seed) % tones.length];
    const ang = (hash(seed + "a") % 180) + 90;
    const g = sport ? sportIcon(sport) : "✦";
    return { tone: TONES[baseTone], angle: ang, glyph: g };
  }, [seed, albumType, sport]);

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${className ?? ""}`}
      style={{
        background: `linear-gradient(${angle}deg, ${tone.from} 0%, ${tone.via} 55%, ${tone.to} 100%)`,
      }}
    >
      {/* radial accent glow */}
      <div
        aria-hidden
        className="absolute -right-8 -top-8 h-40 w-40 rounded-full opacity-50 blur-3xl"
        style={{ background: tone.accent }}
      />
      <div
        aria-hidden
        className="absolute -bottom-10 -left-10 h-32 w-32 rounded-full opacity-30 blur-3xl"
        style={{ background: tone.accent }}
      />
      {/* grid texture */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
        }}
      />
      {/* glyph */}
      <div className="absolute inset-0 grid place-items-center">
        <span
          className="select-none text-[68px] leading-none drop-shadow-[0_4px_18px_rgba(0,0,0,0.45)]"
          style={{ filter: "saturate(1.1)" }}
        >
          {glyph}
        </span>
      </div>
      {/* title bar */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3">
        <p
          className="text-[9px] uppercase tracking-[0.22em]"
          style={{ color: tone.accent }}
        >
          {albumType}
        </p>
        <h3 className="mt-0.5 line-clamp-1 font-display text-sm font-bold text-pearl">
          {title}
        </h3>
        {typeof itemCount === "number" && (
          <p className="mt-0.5 text-[9px] uppercase tracking-[0.18em] text-mist/80">
            {itemCount === 0 ? "No media yet" : `${itemCount} memor${itemCount === 1 ? "y" : "ies"}`}
          </p>
        )}
      </div>
    </div>
  );
});
