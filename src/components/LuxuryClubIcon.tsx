import { useState } from "react";

/**
 * Premium 3D club crest icon.
 * - Idle: gentle float + glow pulse + shine sweep
 * - Hover: lift + brighter glow
 * - Click: spring press + gold burst ring
 */
export function LuxuryClubIcon({
  size = 44,
  pressed,
  onPress,
}: {
  size?: number;
  pressed?: boolean;
  onPress?: () => void;
}) {
  const [internal, setInternal] = useState(false);
  const isPressed = pressed ?? internal;

  return (
    <button
      type="button"
      aria-label="Explore clubs"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setInternal(true);
        onPress?.();
        setTimeout(() => setInternal(false), 650);
      }}
      style={{ width: size, height: size }}
      className="lux-icon relative grid place-items-center rounded-2xl outline-none"
    >
      {/* Burst ring on click */}
      <span
        aria-hidden
        className={
          "pointer-events-none absolute inset-0 rounded-2xl " +
          (isPressed ? "lux-burst-active" : "")
        }
      />

      {/* Floating + pressable crest */}
      <span
        aria-hidden
        className={"lux-float relative block " + (isPressed ? "lux-press" : "")}
        style={{ width: size * 0.78, height: size * 0.78 }}
      >
        <svg
          viewBox="0 0 64 64"
          width="100%"
          height="100%"
          className="drop-shadow-[0_6px_14px_rgba(16,185,129,0.45)]"
        >
          <defs>
            {/* Emerald body */}
            <radialGradient id="lux-body" cx="35%" cy="28%" r="80%">
              <stop offset="0%" stopColor="#7af0c1" />
              <stop offset="40%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#064e3b" />
            </radialGradient>
            {/* Gold rim */}
            <linearGradient id="lux-rim" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f5d27a" />
              <stop offset="50%" stopColor="#c9a14c" />
              <stop offset="100%" stopColor="#7a5a1e" />
            </linearGradient>
            {/* Top highlight */}
            <radialGradient id="lux-spec" cx="35%" cy="20%" r="35%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </radialGradient>
            {/* Shine sweep mask */}
            <linearGradient id="lux-shine" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(255,255,255,0)" />
              <stop offset="50%" stopColor="rgba(255,255,255,0.85)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
            <clipPath id="lux-clip">
              <path d="M32 4 L56 14 V32 C56 46 45 56 32 60 C19 56 8 46 8 32 V14 Z" />
            </clipPath>
          </defs>

          {/* Crest shield */}
          <g clipPath="url(#lux-clip)">
            <path
              d="M32 4 L56 14 V32 C56 46 45 56 32 60 C19 56 8 46 8 32 V14 Z"
              fill="url(#lux-body)"
            />
            {/* Faceted ridge for 3D feel */}
            <path
              d="M32 4 L32 60 M8 14 L56 14"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="0.6"
              fill="none"
            />
            {/* Specular highlight */}
            <ellipse cx="22" cy="16" rx="14" ry="9" fill="url(#lux-spec)" />
            {/* Animated shine sweep */}
            <rect
              className="lux-shine-sweep"
              x="-30"
              y="0"
              width="20"
              height="64"
              fill="url(#lux-shine)"
              transform="skewX(-18)"
            />
          </g>

          {/* Gold rim */}
          <path
            d="M32 4 L56 14 V32 C56 46 45 56 32 60 C19 56 8 46 8 32 V14 Z"
            fill="none"
            stroke="url(#lux-rim)"
            strokeWidth="1.6"
          />

          {/* Monogram star (club seal) */}
          <g transform="translate(32 34)">
            <path
              d="M0 -10 L2.7 -3.2 L10 -2.4 L4.4 2.4 L6 9.6 L0 5.8 L-6 9.6 L-4.4 2.4 L-10 -2.4 L-2.7 -3.2 Z"
              fill="url(#lux-rim)"
              stroke="rgba(0,0,0,0.25)"
              strokeWidth="0.4"
            />
          </g>
        </svg>
      </span>

      <style>{`
        .lux-icon {
          background: radial-gradient(circle at 30% 25%, rgba(16,185,129,0.22), rgba(16,185,129,0.06) 60%, transparent 75%);
          transition: transform 280ms cubic-bezier(.2,.8,.2,1), filter 280ms ease;
        }
        .lux-icon:hover { transform: translateY(-1px); filter: brightness(1.08); }
        .lux-icon:active { transform: translateY(0px) scale(0.96); }

        .lux-float {
          animation: lux-float 4.2s ease-in-out infinite;
          transform-origin: 50% 60%;
          will-change: transform;
        }
        @keyframes lux-float {
          0%, 100% { transform: translateY(0) rotate(-1.2deg); }
          50%      { transform: translateY(-2px) rotate(1.2deg); }
        }

        .lux-shine-sweep {
          animation: lux-shine 3.6s ease-in-out infinite;
        }
        @keyframes lux-shine {
          0%   { transform: translateX(0) skewX(-18deg); opacity: 0; }
          15%  { opacity: 1; }
          60%  { transform: translateX(95px) skewX(-18deg); opacity: 0.9; }
          100% { transform: translateX(120px) skewX(-18deg); opacity: 0; }
        }

        .lux-press {
          animation: lux-press 600ms cubic-bezier(.2,.9,.2,1.2);
        }
        @keyframes lux-press {
          0%   { transform: scale(1) rotate(0); }
          25%  { transform: scale(0.86) rotate(-4deg); }
          55%  { transform: scale(1.12) rotate(3deg); }
          100% { transform: scale(1) rotate(0); }
        }

        .lux-burst-active::before,
        .lux-burst-active::after {
          content: "";
          position: absolute;
          inset: 0;
          border-radius: 1rem;
          border: 2px solid rgba(201,161,76,0.9);
          animation: lux-burst 650ms ease-out forwards;
          pointer-events: none;
        }
        .lux-burst-active::after {
          border-color: rgba(122,240,193,0.85);
          animation-delay: 90ms;
        }
        @keyframes lux-burst {
          0%   { transform: scale(0.7); opacity: 0.9; }
          100% { transform: scale(1.7); opacity: 0; }
        }
      `}</style>
    </button>
  );
}
