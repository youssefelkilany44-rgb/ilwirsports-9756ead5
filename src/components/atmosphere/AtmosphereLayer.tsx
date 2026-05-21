import { useRouterState } from "@tanstack/react-router";
import { usePersonalMotivation } from "@/hooks/use-personal-motivation";

/**
 * Personalized atmosphere layer — static-premium edition.
 *
 * Historically rendered drifting motes, animated halos, sweeping light beams,
 * and a pulsing gold ring on every page in the app. That continuous motion
 * was the single biggest contributor to JS-thread load, dropped frames, and
 * tab-switch jank in ILWIR. Per the ILWIR motion policy ("no ambient/infinite
 * animations"), this component now renders a single static radial-gradient
 * wash tinted by the user's tier — zero animation, zero per-frame cost.
 */
export function AtmosphereLayer() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { data } = usePersonalMotivation("home");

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

  const tier = data?.tier ?? "Rookie";

  const accentA =
    tier === "Legend" || tier === "Champion"
      ? "color-mix(in oklab, var(--gold) 32%, transparent)"
      : "color-mix(in oklab, var(--emerald-glow) 28%, transparent)";
  const accentB =
    tier === "Legend"
      ? "color-mix(in oklab, var(--gold-soft) 24%, transparent)"
      : "color-mix(in oklab, var(--emerald-deep) 28%, transparent)";

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-[5]"
      style={{
        background: `radial-gradient(60% 40% at 20% 10%, ${accentA}, transparent 70%), radial-gradient(50% 35% at 85% 90%, ${accentB}, transparent 70%)`,
      }}
    />
  );
}
