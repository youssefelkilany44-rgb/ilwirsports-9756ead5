import { memo } from "react";

/**
 * EmberDriftAtmosphere
 * Subtle ambient layer for the Sessions experience.
 * - Emerald + amber radial glows
 * - Drifting gold "motes" (pure CSS keyframes)
 * - pointer-events: none, respects prefers-reduced-motion
 *
 * Renders absolutely inside its nearest positioned parent. Place at the top
 * of a `relative` page wrapper with `overflow-hidden`.
 */
function EmberDriftAtmosphereImpl() {
  return (
    <>
      <style>{`
        @keyframes ember-drift-a {
          0%   { transform: translate3d(0, 0, 0) scale(1); opacity: .55; }
          50%  { transform: translate3d(8vw, -4vh, 0) scale(1.05); opacity: .8; }
          100% { transform: translate3d(0, 0, 0) scale(1); opacity: .55; }
        }
        @keyframes ember-drift-b {
          0%   { transform: translate3d(0, 0, 0) scale(1); opacity: .35; }
          50%  { transform: translate3d(-6vw, 5vh, 0) scale(1.08); opacity: .55; }
          100% { transform: translate3d(0, 0, 0) scale(1); opacity: .35; }
        }
        @keyframes ember-mote-rise {
          0%   { transform: translate3d(0, 6vh, 0); opacity: 0; }
          15%  { opacity: .55; }
          85%  { opacity: .35; }
          100% { transform: translate3d(2vw, -110vh, 0); opacity: 0; }
        }
        .ember-layer { will-change: transform, opacity; }
        @media (prefers-reduced-motion: reduce) {
          .ember-layer, .ember-mote { animation: none !important; }
        }
      `}</style>

      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        {/* Emerald top glow */}
        <div
          className="ember-layer absolute -top-[18%] -left-[20%] h-[55vh] w-[80vw] rounded-full blur-[110px]"
          style={{
            background:
              "radial-gradient(closest-side, color-mix(in oklab, var(--emerald-glow) 22%, transparent), transparent 70%)",
            animation: "ember-drift-a 18s ease-in-out infinite",
          }}
        />
        {/* Amber bottom glow */}
        <div
          className="ember-layer absolute bottom-[8%] -right-[15%] h-[45vh] w-[65vw] rounded-full blur-[100px]"
          style={{
            background:
              "radial-gradient(closest-side, color-mix(in oklab, var(--gold) 14%, transparent), transparent 72%)",
            animation: "ember-drift-b 22s ease-in-out infinite",
          }}
        />
        {/* Drifting gold motes */}
        {MOTES.map((m, i) => (
          <span
            key={i}
            className="ember-mote absolute block rounded-full"
            style={{
              left: m.left,
              bottom: "-2vh",
              width: m.size,
              height: m.size,
              background:
                "radial-gradient(circle, color-mix(in oklab, var(--gold-soft) 90%, transparent) 0%, transparent 70%)",
              boxShadow:
                "0 0 6px color-mix(in oklab, var(--gold) 60%, transparent)",
              animation: `ember-mote-rise ${m.dur}s linear ${m.delay}s infinite`,
              opacity: 0,
            }}
          />
        ))}
      </div>
    </>
  );
}

const MOTES = [
  { left: "8%",  size: "3px", dur: 22, delay: 0 },
  { left: "22%", size: "2px", dur: 28, delay: 6 },
  { left: "38%", size: "3px", dur: 26, delay: 2 },
  { left: "52%", size: "2px", dur: 30, delay: 9 },
  { left: "66%", size: "3px", dur: 24, delay: 4 },
  { left: "80%", size: "2px", dur: 32, delay: 12 },
  { left: "92%", size: "3px", dur: 26, delay: 7 },
];

export const EmberDriftAtmosphere = memo(EmberDriftAtmosphereImpl);
