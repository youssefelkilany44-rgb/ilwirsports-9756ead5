/**
 * PlayerCardArtwork — the pixel-perfect, fixed-size DOM the share/download
 * flow rasterizes to PNG via html-to-image.
 *
 * Two layouts share the same identity data:
 *   - aspect="square" → 1080×1080 (feed / chat)
 *   - aspect="story"  → 1080×1920 (Instagram / status)
 *
 * Pure presentation. No data fetching, no Framer. Static styling so
 * html-to-image captures a deterministic frame.
 */
import { TIER_VISUALS, type MembershipTier } from "@/lib/membership-perks";
import { TIER_THEME } from "@/lib/tier-theme";
import type { StatBlock } from "@/lib/athlete-stats.functions";
import ilwirEmblem from "@/assets/ilwir-sports-logo.png";

/**
 * Tier accent — derived from TIER_THEME (single source of truth).
 * Controls pillar icon color + emblem glow so the whole card "levels up".
 */
const TIER_ACCENT: Record<MembershipTier, { color: string; glow: string; soft: string }> = {
  free: {
    color: TIER_THEME.free.accentSolid,
    glow: TIER_THEME.free.glow,
    soft: "oklch(0.50 0.006 200 / 0.30)",
  },
  plus: {
    color: TIER_THEME.plus.accentSolid,
    glow: TIER_THEME.plus.glow,
    soft: "oklch(0.72 0.15 158 / 0.30)",
  },
  pro: {
    color: TIER_THEME.pro.accentSolid,
    glow: TIER_THEME.pro.glow,
    soft: "oklch(0.85 0.01 230 / 0.30)",
  },
  elite: {
    color: TIER_THEME.elite.accentSolid,
    glow: TIER_THEME.elite.glow,
    soft: "oklch(0.92 0.16 84 / 0.50)",
  },
};

/** Per-tier solid accent (hex) — used as always-visible text color + export fallback. */
const TIER_SOLID: Record<MembershipTier, string> = {
  free: TIER_THEME.free.accentSolid,
  plus: TIER_THEME.plus.accentSolid,
  pro: TIER_THEME.pro.accentSolid,
  elite: TIER_THEME.elite.accentSolid,
};

/**
 * Feature-detect background-clip:text support AND whether we're in an
 * export render (PNG rasterization). The export DOM sets
 * `data-export-mode="solid"` on the artwork root so we degrade gracefully
 * — gradient text otherwise comes out blank in the exported PNG.
 */
function supportsBgClipText(): boolean {
  if (typeof window === "undefined" || typeof CSS === "undefined") return false;
  try {
    return (
      CSS.supports("background-clip", "text") || CSS.supports("-webkit-background-clip", "text")
    );
  } catch {
    return false;
  }
}

/**
 * Per-tier "metallic foil" text fill + 3D bevel.
 * `exportSafe` forces solid tier color (no background-clip) so html-to-image
 * never produces blank text.
 */
function tierTextFx(tier: MembershipTier, opts?: { hero?: boolean; exportSafe?: boolean }) {
  const hero = opts?.hero;
  const solid = TIER_SOLID[tier];
  const glow = TIER_THEME[tier].glow;
  const bevel = hero
    ? `0 2px 0 rgba(255,255,255,0.35), 0 -1px 0 rgba(255,255,255,0.18), 0 6px 14px rgba(0,0,0,0.65), 0 0 36px ${glow}`
    : `0 1px 0 rgba(255,255,255,0.28), 0 2px 6px rgba(0,0,0,0.55), 0 0 14px ${glow}`;

  // Export-safe path: solid tier color, no background-clip, always visible.
  if (opts?.exportSafe || !supportsBgClipText()) {
    return {
      color: solid,
      WebkitTextFillColor: solid,
      textShadow: bevel,
      filter: `drop-shadow(0 2px 4px rgba(0,0,0,0.55)) drop-shadow(0 0 ${hero ? 18 : 8}px ${glow})`,
    } as React.CSSProperties;
  }

  // Foil gradient comes from TIER_THEME (Forged Ascension palette).
  const gradient = TIER_THEME[tier].textGradient || `linear-gradient(180deg, ${solid}, ${solid})`;
  return {
    // `color` is the fallback that wins if WebkitTextFillColor:transparent
    // is dropped (some rasterizers / older Safari). Never blank.
    color: solid,
    backgroundImage: gradient,
    WebkitBackgroundClip: "text" as const,
    backgroundClip: "text" as const,
    WebkitTextFillColor: "transparent" as const,
    textShadow: bevel,
    filter: `drop-shadow(0 2px 4px rgba(0,0,0,0.55)) drop-shadow(0 0 ${hero ? 18 : 8}px ${glow})`,
  } as React.CSSProperties;
}

const PILLARS: Array<{ key: string; label: string; path: string }> = [
  // IMAN — crescent + star
  {
    key: "IMAN",
    label: "IMAN",
    path: "M32 8a24 24 0 1 0 18 39.5A20 20 0 0 1 32 8zm15 8l2 5 5 2-5 2-2 5-2-5-5-2 5-2z",
  },
  // LEADERSHIP — crown
  { key: "LEAD", label: "LEADERSHIP", path: "M8 22l8 10 8-18 8 18 8-10 8 10v14H8zM8 44h48v6H8z" },
  // WORKRATE — lightning
  { key: "WORK", label: "WORKRATE", path: "M34 4 12 36h14l-4 24 24-34H32z" },
  // IKHLAS — heart
  {
    key: "IKH",
    label: "IKHLAS",
    path: "M32 56S6 40 6 22a14 14 0 0 1 26-7 14 14 0 0 1 26 7c0 18-26 34-26 34z",
  },
  // RESPECT — handshake / clasped hands (simplified shield+check)
  {
    key: "RESP",
    label: "RESPECT",
    path: "M32 4 8 14v18c0 14 11 24 24 28 13-4 24-14 24-28V14zm-3 36L18 29l4-4 7 7 15-15 4 4z",
  },
];

function PillarIcon({
  id,
  d,
  color,
  glow,
  size = 44,
}: {
  id: string;
  d: string;
  color: string;
  glow: string;
  size?: number;
}) {
  const gid = `pg-${id}`;
  const hid = `ph-${id}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      style={{ filter: `drop-shadow(0 3px 4px rgba(0,0,0,0.55)) drop-shadow(0 0 10px ${glow})` }}
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
          <stop offset="35%" stopColor={color} stopOpacity="1" />
          <stop offset="100%" stopColor={color} stopOpacity="0.55" />
        </linearGradient>
        <radialGradient id={hid} cx="35%" cy="20%" r="50%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.85)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </radialGradient>
      </defs>
      {/* Dark underlay for depth */}
      <path d={d} fill="rgba(0,0,0,0.55)" transform="translate(0.8 1.6)" />
      {/* Metallic body */}
      <path d={d} fill={`url(#${gid})`} stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
      {/* Top highlight (bevel) */}
      <path d={d} fill={`url(#${hid})`} />
    </svg>
  );
}

export type PlayerCardData = {
  name: string;
  handle: string;
  avatarUrl: string | null;
  level: number;
  tierName: string; // Rookie / Rising / ...
  totalXp: number;
  streakDays: number;
  bestRank: number | null;
  achievementsCount: number;
  pinnedBadges: Array<{ label: string; tier: "bronze" | "silver" | "gold" }>;
  stats: StatBlock[] | null; // null when private (other-user view)
  qrDataUrl: string | null;
  membershipTier: MembershipTier;
  /** Overall rating (computeOVR over the 6 stat axes). Null when stats hidden. */
  ovr?: number | null;
  /** Selected sports — rendered as chips under the identity row. */
  sports?: string[];
};

type Props = PlayerCardData & {
  aspect: "square" | "story";
  /**
   * When true, gradient text falls back to a solid tier color. The export
   * pipeline (html-to-image) should set this — foreignObject SVG
   * rasterization drops `-webkit-background-clip:text`, producing blank PNGs.
   */
  exportSafe?: boolean;
};

const SIZE = {
  square: { w: 1080, h: 1080 },
  story: { w: 1080, h: 1920 },
} as const;

function fmtXp(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}

function MiniRadar({ stats, size }: { stats: StatBlock[] | null; size: number }) {
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 36;
  const keys: Array<{ key: string; value: number }> =
    stats && stats.length === 6
      ? stats.map((s) => ({ key: s.key, value: s.value }))
      : ["ATT", "PAC", "STA", "ENG", "DIS", "IMM"].map((k) => ({ key: k, value: 55 }));
  const n = keys.length;
  const point = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    const rad = (v / 99) * r;
    return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
  };
  const ring = (frac: number) =>
    keys
      .map((_, i) => {
        const a = (Math.PI * 2 * i) / n - Math.PI / 2;
        return `${i === 0 ? "M" : "L"}${(cx + Math.cos(a) * r * frac).toFixed(1)},${(cy + Math.sin(a) * r * frac).toFixed(1)}`;
      })
      .join(" ") + " Z";
  const path =
    keys
      .map((s, i) => {
        const [x, y] = point(i, s.value);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ") + " Z";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ overflow: "visible" }}>
      <defs>
        <radialGradient id="cardRadarFill" cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor="oklch(0.78 0.17 156 / 0.55)" />
          <stop offset="100%" stopColor="oklch(0.78 0.12 82 / 0.18)" />
        </radialGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <path key={f} d={ring(f)} fill="none" stroke="oklch(0.78 0.12 82 / 0.22)" strokeWidth={1} />
      ))}
      {keys.map((_, i) => {
        const a = (Math.PI * 2 * i) / n - Math.PI / 2;
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={cx + Math.cos(a) * r}
            y2={cy + Math.sin(a) * r}
            stroke="oklch(0.78 0.12 82 / 0.18)"
            strokeWidth={1}
          />
        );
      })}
      <path d={path} fill="url(#cardRadarFill)" stroke="oklch(0.86 0.08 84)" strokeWidth={2} />
      {keys.map((s, i) => {
        const a = (Math.PI * 2 * i) / n - Math.PI / 2;
        const lx = cx + Math.cos(a) * (r + 22);
        const ly = cy + Math.sin(a) * (r + 22);
        return (
          <text
            key={s.key}
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{
              font: "700 18px ui-monospace, monospace",
              letterSpacing: "0.18em",
              fill: "oklch(0.86 0.10 84)",
            }}
          >
            {s.key}
          </text>
        );
      })}
    </svg>
  );
}

function StatPill({
  label,
  value,
  accent,
  compact,
}: {
  label: string;
  value: string;
  accent?: string;
  compact?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: compact ? "10px 14px" : "18px 22px",
        background: "linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.02))",
        border: "1px solid oklch(0.78 0.12 82 / 0.24)",
        borderRadius: compact ? 16 : 22,
        minWidth: compact ? 84 : 130,
        flex: compact ? 1 : undefined,
      }}
    >
      <div
        style={{
          font: `900 ${compact ? 26 : 36}px system-ui, -apple-system, sans-serif`,
          color: accent ?? "oklch(0.96 0.04 84)",
          letterSpacing: "-0.02em",
          textShadow: `0 1px 0 rgba(255,255,255,0.25), 0 2px 6px rgba(0,0,0,0.6), 0 0 12px ${accent ?? "oklch(0.88 0.16 84)"}`,
        }}
      >
        {value}
      </div>
      <div
        style={{
          marginTop: 4,
          font: `800 ${compact ? 10 : 12}px ui-monospace, monospace`,
          color: "oklch(0.92 0.06 84 / 0.95)",
          letterSpacing: "0.24em",
          textTransform: "uppercase",
          textShadow: "0 1px 2px rgba(0,0,0,0.7)",
        }}
      >
        {label}
      </div>
    </div>
  );
}

function Badge({ label, tier }: { label: string; tier: "bronze" | "silver" | "gold" }) {
  const color =
    tier === "gold"
      ? "oklch(0.88 0.16 84)"
      : tier === "silver"
        ? "oklch(0.82 0.02 240)"
        : "oklch(0.72 0.12 60)";
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "10px 16px",
        borderRadius: 999,
        border: `1.5px solid ${color}`,
        background: `color-mix(in oklab, ${color} 10%, transparent)`,
        font: "700 13px system-ui, sans-serif",
        color,
        letterSpacing: "0.04em",
      }}
    >
      <span style={{ width: 8, height: 8, borderRadius: 999, background: color }} />
      {label}
    </div>
  );
}

/** Tier-specific code-drawn ornaments + foil overlays. No image assets. */
function TierOrnaments({
  tier,
  accent,
}: {
  tier: MembershipTier;
  accent: { color: string; glow: string; soft: string };
}) {
  if (tier === "free") return null;

  // Corner flourish SVG — laurel/star ornament for elite, simple notches for pro
  const Corner = ({ pos, kind }: { pos: "tl" | "tr" | "bl" | "br"; kind: "notch" | "elite" }) => {
    const rot = pos === "tl" ? 0 : pos === "tr" ? 90 : pos === "br" ? 180 : 270;
    const place: React.CSSProperties = {
      position: "absolute",
      width: 84,
      height: 84,
      transform: `rotate(${rot}deg)`,
      ...(pos.includes("t") ? { top: 12 } : { bottom: 12 }),
      ...(pos.includes("l") ? { left: 12 } : { right: 12 }),
      pointerEvents: "none",
    };
    return (
      <svg style={place} viewBox="0 0 84 84" fill="none">
        {kind === "notch" ? (
          <path d="M4 28 L4 4 L28 4" stroke={accent.color} strokeWidth={2.5} fill="none" />
        ) : (
          <g stroke={accent.color} strokeWidth={2} fill="none">
            <path d="M6 32 L6 6 L32 6" />
            <path d="M14 6 Q22 14 14 22 M6 14 Q14 22 22 14" strokeWidth={1.5} />
            <circle cx="6" cy="6" r="3" fill={accent.color} />
            <path
              d="M18 4 L20 8 L24 8 L21 10 L22 14 L18 12 L14 14 L15 10 L12 8 L16 8 Z"
              fill={accent.color}
              stroke="none"
            />
          </g>
        )}
      </svg>
    );
  };

  return (
    <>
      {/* Foil sheen overlay */}
      {(tier === "pro" || tier === "elite" || tier === "plus") && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: 34,
            background:
              tier === "elite"
                ? "linear-gradient(135deg, oklch(0.92 0.16 84 / 0.18) 0%, transparent 30%, oklch(0.78 0.17 156 / 0.10) 55%, transparent 75%, oklch(0.92 0.16 84 / 0.16) 100%)"
                : tier === "pro"
                  ? "linear-gradient(120deg, oklch(0.94 0.012 230 / 0.18) 0%, transparent 40%, oklch(0.85 0.01 230 / 0.14) 60%, transparent 90%)"
                  : "linear-gradient(160deg, oklch(0.78 0.15 158 / 0.14) 0%, transparent 60%)",
            pointerEvents: "none",
            mixBlendMode: "screen",
          }}
        />
      )}

      {/* Double inner border for pro/elite */}
      {(tier === "pro" || tier === "elite") && (
        <div
          style={{
            position: "absolute",
            inset: 10,
            borderRadius: 28,
            border: `1px solid ${accent.color}`,
            opacity: tier === "elite" ? 0.7 : 0.45,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Corner ornaments */}
      {tier === "pro" && (
        <>
          <Corner pos="tl" kind="notch" />
          <Corner pos="tr" kind="notch" />
          <Corner pos="bl" kind="notch" />
          <Corner pos="br" kind="notch" />
        </>
      )}
      {tier === "elite" && (
        <>
          <Corner pos="tl" kind="elite" />
          <Corner pos="tr" kind="elite" />
          <Corner pos="bl" kind="elite" />
          <Corner pos="br" kind="elite" />
        </>
      )}

      {/* Plus seal */}
      {tier === "plus" && (
        <div
          style={{
            position: "absolute",
            top: 18,
            right: 18,
            width: 56,
            height: 56,
            borderRadius: 999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: `radial-gradient(circle, ${accent.soft}, ${accent.glow})`,
            border: `2px solid ${accent.color}`,
            boxShadow: `0 0 24px ${accent.glow}`,
            font: "900 32px system-ui",
            color: "oklch(0.18 0.02 160)",
            pointerEvents: "none",
          }}
        >
          +
        </div>
      )}

      {/* Pro / Elite crest */}
      {(tier === "pro" || tier === "elite") && (
        <div
          style={{
            position: "absolute",
            top: 24,
            right: 24,
            padding: "6px 14px",
            borderRadius: 999,
            border: `1.5px solid ${accent.color}`,
            background: `linear-gradient(135deg, ${accent.soft}, transparent)`,
            boxShadow: `0 0 20px ${accent.glow}`,
            font: "900 13px ui-monospace, monospace",
            letterSpacing: "0.32em",
            color: accent.color,
            pointerEvents: "none",
            textShadow: `0 0 12px ${accent.glow}`,
          }}
        >
          {tier === "elite" ? "♛ ELITE" : "PRO"}
        </div>
      )}
    </>
  );
}

export function PlayerCardArtwork(props: Props) {
  const { aspect, exportSafe } = props;
  const { w, h } = SIZE[aspect];
  const visuals = TIER_VISUALS[props.membershipTier];
  const accent = TIER_ACCENT[props.membershipTier];
  const tier = props.membershipTier;
  const isStory = aspect === "story";
  const fx = (hero?: boolean) => tierTextFx(tier, { hero, exportSafe });
  const radarSize = isStory ? 480 : 300;
  const innerPad = isStory ? 52 : 36;

  // Outer aura per tier — most luminous on elite
  const outerAura =
    tier === "elite"
      ? `inset 0 0 0 1px ${accent.color}, 0 0 80px ${accent.glow}, 0 0 160px oklch(0.92 0.18 84 / 0.35)`
      : tier === "pro"
        ? `inset 0 0 0 1px ${accent.color}, 0 0 60px ${accent.glow}`
        : tier === "plus"
          ? `0 0 40px ${accent.glow}`
          : "none";

  // Tier-specific background base layer (royal-gold radial for elite)
  const innerBase =
    tier === "elite"
      ? "radial-gradient(120% 80% at 50% 0%, oklch(0.28 0.08 84 / 0.55), oklch(0.10 0.01 240) 65%)"
      : tier === "pro"
        ? "radial-gradient(120% 80% at 50% 0%, oklch(0.22 0.01 230 / 0.55), oklch(0.08 0 0) 70%)"
        : "radial-gradient(120% 80% at 50% 0%, oklch(0.18 0.02 160 / 0.85), oklch(0.08 0 0) 70%)";

  return (
    <div
      style={{
        width: w,
        height: h,
        position: "relative",
        background:
          "radial-gradient(120% 80% at 50% -10%, oklch(0.22 0.04 160 / 0.55), transparent 60%), linear-gradient(180deg, oklch(0.14 0.01 240) 0%, oklch(0.10 0.01 240) 100%)",
        overflow: "hidden",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
        color: "oklch(0.95 0.02 84)",
      }}
    >
      {/* Tier frame */}
      <div
        style={{
          position: "absolute",
          inset: 22,
          borderRadius: 36,
          padding: tier === "elite" ? 3 : tier === "pro" ? 2.5 : 2,
          background: visuals.frame,
          boxShadow: outerAura,
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: 34,
            background: innerBase,
            padding: innerPad,
            display: "flex",
            flexDirection: "column",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {visuals.innerTint ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 34,
                background: visuals.innerTint,
                pointerEvents: "none",
              }}
            />
          ) : null}

          <TierOrnaments tier={tier} accent={accent} />

          {/* Top brand row — emblem + tier label */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              position: "relative",
              zIndex: 1,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: isStory ? 72 : 60,
                  height: isStory ? 72 : 60,
                  borderRadius: 16,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: `radial-gradient(60% 60% at 50% 50%, ${accent.soft}, transparent 70%)`,
                  filter: `drop-shadow(0 0 14px ${accent.glow})`,
                }}
              >
                <img
                  src={ilwirEmblem}
                  alt=""
                  crossOrigin="anonymous"
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
              </div>
              <div
                style={{
                  font: "900 24px ui-monospace, monospace",
                  letterSpacing: "0.36em",
                  ...fx(),
                }}
              >
                ILWIR
              </div>
            </div>
            <div
              style={{
                font: "700 12px ui-monospace, monospace",
                letterSpacing: "0.28em",
                color: "oklch(0.86 0.10 84 / 0.7)",
                textTransform: "uppercase",
              }}
            >
              {visuals.label} · Player Card
            </div>
          </div>

          {/* Identity */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: isStory ? 28 : 20,
              marginTop: isStory ? 56 : 22,
              position: "relative",
              zIndex: 1,
            }}
          >
            <div style={{ position: "relative", flexShrink: 0 }}>
              {props.membershipTier === "elite" && (
                <div
                  aria-hidden
                  style={{
                    position: "absolute",
                    left: "50%",
                    transform: "translateX(-50%)",
                    top: isStory ? -52 : -36,
                    fontSize: isStory ? 64 : 44,
                    lineHeight: 1,
                    filter:
                      "drop-shadow(0 4px 6px rgba(0,0,0,0.55)) drop-shadow(0 0 10px rgba(255,210,90,0.85))",
                    zIndex: 2,
                  }}
                >
                  👑
                </div>
              )}
              <div
                style={{
                  width: isStory ? 200 : 132,
                  height: isStory ? 200 : 132,
                  borderRadius: 999,
                  padding: 4,
                  background: visuals.frame,
                }}
              >
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: 999,
                    overflow: "hidden",
                    background: "oklch(0.10 0.01 160)",
                    padding: 3,
                    boxSizing: "border-box",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: 999,
                      overflow: "hidden",
                      background: "oklch(0.18 0.02 160)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {props.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={props.avatarUrl}
                        alt=""
                        crossOrigin="anonymous"
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          objectPosition: "50% 25%",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          font: `800 ${isStory ? 64 : 48}px system-ui`,
                          color: "oklch(0.88 0.16 84)",
                        }}
                      >
                        {(props.name?.[0] ?? "I").toUpperCase()}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  font: `900 ${isStory ? 68 : 46}px system-ui`,
                  letterSpacing: "-0.025em",
                  lineHeight: 1.02,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  ...fx(true),
                }}
              >
                {props.name}
              </div>
              <div
                style={{
                  marginTop: isStory ? 8 : 6,
                  font: `800 ${isStory ? 22 : 18}px ui-monospace, monospace`,
                  color: "oklch(0.92 0.10 84 / 0.95)",
                  letterSpacing: "0.06em",
                  textShadow: "0 1px 2px rgba(0,0,0,0.7)",
                }}
              >
                @{props.handle}
              </div>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                  marginTop: isStory ? 18 : 10,
                  padding: isStory ? "10px 16px" : "6px 12px",
                  borderRadius: 999,
                  border: `1.5px solid ${accent.color}`,
                  background: `linear-gradient(180deg, ${accent.soft}, transparent)`,
                  boxShadow: `0 4px 14px rgba(0,0,0,0.5), 0 0 18px ${accent.glow}`,
                  font: `900 ${isStory ? 17 : 14}px ui-monospace, monospace`,
                  letterSpacing: "0.2em",
                  textTransform: "uppercase",
                  ...fx(),
                }}
              >
                Lv {props.level} · {props.tierName}
              </div>
            </div>
          </div>

          {/* Sport tags */}
          {props.sports && props.sports.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: isStory ? 10 : 6,
                marginTop: isStory ? 28 : 10,
                position: "relative",
                zIndex: 1,
              }}
            >
              {props.sports.slice(0, 5).map((s) => (
                <span
                  key={s}
                  style={{
                    padding: isStory ? "8px 14px" : "5px 10px",
                    borderRadius: 999,
                    border: "1px solid oklch(0.78 0.17 156 / 0.45)",
                    background: "oklch(0.78 0.17 156 / 0.10)",
                    font: `700 ${isStory ? 13 : 11}px ui-monospace, monospace`,
                    letterSpacing: "0.16em",
                    textTransform: "uppercase",
                    color: "oklch(0.86 0.14 156)",
                  }}
                >
                  {s}
                </span>
              ))}
            </div>
          ) : null}

          {/* Stat pills */}
          <div
            style={{
              display: "flex",
              gap: isStory ? 14 : 8,
              marginTop: isStory ? 40 : 14,
              position: "relative",
              zIndex: 1,
            }}
          >
            <StatPill
              compact={!isStory}
              label="Total XP"
              value={fmtXp(props.totalXp)}
              accent="oklch(0.92 0.16 84)"
            />
            <StatPill
              compact={!isStory}
              label="Streak"
              value={`${props.streakDays}d`}
              accent="oklch(0.86 0.16 40)"
            />
            <StatPill
              compact={!isStory}
              label="Best Rank"
              value={props.bestRank ? `#${props.bestRank}` : "—"}
              accent="oklch(0.86 0.14 156)"
            />
            <StatPill
              compact={!isStory}
              label="Trophies"
              value={String(props.achievementsCount)}
              accent="oklch(0.94 0.04 84)"
            />
          </div>

          {/* OVR beside Radar — FIFA-style side-by-side, radar fully visible */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: isStory ? 36 : 14,
              marginTop: isStory ? 48 : 16,
              position: "relative",
              zIndex: 1,
            }}
          >
            {typeof props.ovr === "number" ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: isStory ? "24px 28px" : "12px 18px",
                  borderRadius: 28,
                  border: `2px solid ${accent.color}`,
                  background: `linear-gradient(160deg, ${accent.soft}, transparent 70%), radial-gradient(120% 80% at 50% 0%, oklch(0.16 0.02 160 / 0.85), oklch(0.08 0 0 / 0.92) 70%)`,
                  boxShadow: `0 12px 40px ${accent.glow}`,
                  minWidth: isStory ? 200 : 120,
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    font: `900 ${isStory ? 140 : 82}px system-ui`,
                    lineHeight: 0.95,
                    letterSpacing: "-0.045em",
                    ...fx(true),
                  }}
                >
                  {props.ovr}
                </div>
                <div
                  style={{
                    marginTop: 8,
                    font: "900 14px ui-monospace, monospace",
                    letterSpacing: "0.36em",
                    ...fx(),
                  }}
                >
                  OVR
                </div>
                <div
                  style={{
                    marginTop: 4,
                    font: "800 11px ui-monospace, monospace",
                    letterSpacing: "0.28em",
                    color: "oklch(0.92 0.10 84 / 0.9)",
                    textTransform: "uppercase",
                    textShadow: "0 1px 2px rgba(0,0,0,0.7)",
                  }}
                >
                  {visuals.label}
                </div>
              </div>
            ) : null}
            <MiniRadar stats={props.stats} size={radarSize} />
          </div>

          {/* 5 Pillars row — tier-themed icons + labels */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: isStory ? 16 : 6,
              marginTop: isStory ? 36 : 14,
              padding: isStory ? "20px 18px" : "10px 10px",
              borderRadius: 22,
              border: `1px solid ${accent.soft}`,
              background: "linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.01))",
              position: "relative",
              zIndex: 1,
            }}
          >
            {PILLARS.map((p) => (
              <div
                key={p.key}
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "flex-start",
                  gap: 8,
                }}
              >
                <PillarIcon
                  id={`${p.key}-${aspect}`}
                  d={p.path}
                  color={accent.color}
                  glow={accent.glow}
                  size={isStory ? 52 : 32}
                />
                <div
                  style={{
                    font: `900 ${isStory ? 13 : 11}px ui-monospace, monospace`,
                    letterSpacing: "0.22em",
                    textAlign: "center",
                    ...fx(),
                  }}
                >
                  {p.label}
                </div>
              </div>
            ))}
          </div>

          {/* Pinned badges */}
          {props.pinnedBadges.length > 0 ? (
            <div
              style={{
                display: "flex",
                gap: isStory ? 12 : 6,
                justifyContent: "center",
                flexWrap: "wrap",
                marginTop: isStory ? 40 : 12,
                position: "relative",
                zIndex: 1,
              }}
            >
              {props.pinnedBadges.slice(0, 3).map((b, i) => (
                <Badge key={i} label={b.label} tier={b.tier} />
              ))}
            </div>
          ) : null}

          {/* Spacer */}
          <div style={{ flex: 1 }} />

          {/* Footer brand */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: isStory ? 24 : 16,
              marginTop: isStory ? 0 : 14,
              position: "relative",
              zIndex: 1,
            }}
          >
            <div>
              <div
                style={{
                  font: `900 ${isStory ? 38 : 24}px system-ui`,
                  letterSpacing: "-0.015em",
                  ...fx(isStory),
                }}
              >
                No Ego. Just ILWIR.
              </div>
              <div
                style={{
                  marginTop: 6,
                  font: `800 ${isStory ? 14 : 11}px ui-monospace, monospace`,
                  letterSpacing: "0.24em",
                  color: "oklch(0.92 0.10 84 / 0.9)",
                  textTransform: "uppercase",
                  textShadow: "0 1px 2px rgba(0,0,0,0.7)",
                }}
              >
                ilwirsports.app/play
              </div>
            </div>
            {props.qrDataUrl ? (
              <div
                style={{
                  background: "oklch(0.96 0.02 84)",
                  padding: isStory ? 10 : 6,
                  borderRadius: 14,
                  width: isStory ? 140 : 92,
                  height: isStory ? 140 : 92,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={props.qrDataUrl}
                  alt=""
                  style={{ width: "100%", height: "100%", display: "block" }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
