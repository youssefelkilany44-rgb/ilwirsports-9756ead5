import { motion } from "framer-motion";
import { useRouterState } from "@tanstack/react-router";
import { usePersonalMotivation } from "@/hooks/use-personal-motivation";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useIsScrolling } from "@/hooks/use-is-scrolling";

/**
 * Personalized sports-energy atmosphere layer.
 *
 * Rotates ambient ecosystem visuals (motes, beams, pulse rings, gold sparks)
 * based on the user's engagement level (tier / Lv) and respects the user's
 * reduced-motion preference automatically.
 *
 * Mounted globally in AppShell — sits behind all content, above the pillars
 * backdrop, never blocks input.
 */
export function AtmosphereLayer() {
  // All hooks MUST run on every render — never put an early `return null`
  // before a hook call, or React throws #310 ("rendered fewer hooks…")
  // when the early-return condition flips between renders (e.g. navigating
  // from /home to /login).
  const { reduced } = useMotionPreference();
  const isScrolling = useIsScrolling();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { data } = usePersonalMotivation("home");

  // Hide on admin / onboarding / auth surfaces (now AFTER all hooks).
  if (
    path.startsWith("/admin") ||
    path.startsWith("/onboarding") ||
    path.startsWith("/login") ||
    path.startsWith("/auth") ||
    path.startsWith("/forgot-password") ||
    path.startsWith("/reset-password")
  ) {
    return null;
  }

  const level = data?.level ?? 1;
  const tier = data?.tier ?? "Rookie";

  // Engagement intensity 0..3 — rotates which premium layers are active.
  const intensity =
    level >= 20 ? 3 : level >= 12 ? 2 : level >= 6 ? 1 : 0;

  // Tier accent rotation: emerald → emerald+gold → gold-dominant.
  const accentA =
    tier === "Legend" || tier === "Champion"
      ? "color-mix(in oklab, var(--gold) 32%, transparent)"
      : "color-mix(in oklab, var(--emerald-glow) 28%, transparent)";
  const accentB =
    tier === "Legend"
      ? "color-mix(in oklab, var(--gold-soft) 24%, transparent)"
      : "color-mix(in oklab, var(--emerald-deep) 28%, transparent)";

  // Static-premium: always render the calm gradient only. No drifting motes,
  // no animated halos, no light beams. (Used to branch on reduced-motion /
  // scroll; that branch is now the only branch — animation has been removed
  // globally per the ILWIR motion policy.)
  void reduced; void isScrolling; void intensity;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-[5]"
      style={{
        background: `radial-gradient(60% 40% at 20% 10%, ${accentA}, transparent 70%), radial-gradient(50% 35% at 85% 90%, ${accentB}, transparent 70%)`,
      }}
    />
  );


  // Mote count scales with intensity.
  const moteCount = [4, 6, 9, 12][intensity];
  const motes = Array.from({ length: moteCount }, (_, i) => i);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-[5] overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* Drifting accent halos */}
      <motion.div
        className="absolute -left-[10%] -top-[10%] h-[55vmin] w-[55vmin] rounded-full"
        style={{
          background: `radial-gradient(circle at center, ${accentA}, transparent 70%)`,
          filter: "blur(24px)",
          willChange: "transform, opacity",
        }}
        animate={{ x: [0, 40, -20, 0], y: [0, 30, -10, 0], opacity: [0.55, 0.85, 0.6, 0.55] }}
        transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute -bottom-[12%] -right-[10%] h-[50vmin] w-[50vmin] rounded-full"
        style={{
          background: `radial-gradient(circle at center, ${accentB}, transparent 70%)`,
          filter: "blur(28px)",
          willChange: "transform, opacity",
        }}
        animate={{ x: [0, -30, 20, 0], y: [0, -20, 10, 0], opacity: [0.5, 0.8, 0.55, 0.5] }}
        transition={{ duration: 26, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Floating motes — count rises with engagement */}
      {motes.map((i) => {
        const left = ((i * 113) % 100) + Math.sin(i) * 4;
        const dur = 14 + ((i * 7) % 12);
        const delay = (i * 1.7) % 8;
        const size = 2 + (i % 3);
        const gold = i % 3 === 0 && intensity >= 2;
        return (
          <motion.span
            key={i}
            className="absolute rounded-full"
            style={{
              left: `${left}%`,
              bottom: `-4%`,
              width: size,
              height: size,
              background: gold
                ? "color-mix(in oklab, var(--gold-soft) 90%, transparent)"
                : "color-mix(in oklab, var(--emerald-glow) 80%, transparent)",
              boxShadow: gold
                ? "0 0 10px color-mix(in oklab, var(--gold-soft) 70%, transparent)"
                : "0 0 8px color-mix(in oklab, var(--emerald-glow) 70%, transparent)",
              willChange: "transform, opacity",
            }}
            animate={{ y: ["0vh", "-110vh"], opacity: [0, 0.9, 0] }}
            transition={{ duration: dur, repeat: Infinity, ease: "linear", delay }}
          />
        );
      })}

      {/* Vanguard+ : sweeping light beam */}
      {intensity >= 2 && (
        <motion.div
          className="absolute -top-1/3 left-1/2 h-[150vh] w-[18vmin] -translate-x-1/2"
          style={{
            background:
              "linear-gradient(180deg, transparent, color-mix(in oklab, var(--emerald-glow) 14%, transparent), transparent)",
            filter: "blur(10px)",
            mixBlendMode: "screen",
            willChange: "transform, opacity",
          }}
          animate={{ rotate: [-12, 12, -12], opacity: [0.35, 0.6, 0.35] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
        />
      )}

      {/* Champion+ : gold pulse ring (rare, slow) */}
      {intensity >= 3 && (
        <motion.div
          className="absolute left-1/2 top-1/2 rounded-full border"
          style={{
            width: "30vmin",
            height: "30vmin",
            translateX: "-50%",
            translateY: "-50%",
            borderColor: "color-mix(in oklab, var(--gold-soft) 35%, transparent)",
            willChange: "transform, opacity",
          }}
          animate={{ scale: [0.6, 2.2], opacity: [0.55, 0] }}
          transition={{ duration: 9, repeat: Infinity, ease: "easeOut" }}
        />
      )}
    </div>
  );
}
