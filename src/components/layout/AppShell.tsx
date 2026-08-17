import { ReactNode, useEffect, lazy, Suspense } from "react";
import { useRouterState, ClientOnly } from "@tanstack/react-router";
import { TopBar } from "./TopBar";
import { BarakahBackdrop } from "@/components/barakah/BarakahBackdrop";
import { PillarsBackdrop } from "@/components/feature/PillarsBackdrop";
import { AtmosphereLayer } from "@/components/atmosphere/AtmosphereLayer";
import { MilestoneCelebrations } from "@/components/atmosphere/MilestoneCelebrations";
import { LevelUpTakeover } from "@/components/profile/LevelUpTakeover";
import { useApp } from "@/lib/store";
import { useFeatureFlags, FEATURE_KEYS } from "@/lib/feature-flags";
import { rememberTab } from "@/lib/last-tab";
import { cn } from "@/lib/utils";

// Client-only lazy mount: the companion touches Web Speech / matchMedia /
// crypto.randomUUID. Guarding it with ClientOnly + lazy() removes it from
// the SSR tree entirely so it can never introduce a hydration mismatch.
const FloatingAskPill = lazy(() =>
  import("@/components/ask-ilwir/FloatingAskPill").then((m) => ({ default: m.FloatingAskPill })),
);

function accentForPath(path: string): string {
  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/onboarding")) return "onboarding";
  if (path.startsWith("/sessions")) return "sessions";
  if (path.startsWith("/chats")) return "chats";
  if (path.startsWith("/clubs")) return "clubs";
  if (path.startsWith("/deen")) return "deen";
  if (path.startsWith("/store") || path.startsWith("/cart") || path.startsWith("/checkout"))
    return "store";
  if (path.startsWith("/profile") || path.startsWith("/orders")) return "profile";
  return "home";
}

export function AppShell({ children }: { children: ReactNode }) {
  const barakah = useApp((s) => s.barakah);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const accent = accentForPath(path);
  const isAdmin = accent === "admin";
  const flags = useFeatureFlags();

  useEffect(() => {
    const enabledMap = FEATURE_KEYS.reduce<Record<string, boolean>>((acc, k) => {
      acc[k] = flags[k]?.enabled !== false;
      return acc;
    }, {});
    rememberTab(path, enabledMap);
  }, [path, flags]);

  return (
    <div
      dir="ltr"
      data-tab-accent={accent}
      className={cn(
        "relative flex min-h-dvh flex-col bg-background",
        barakah && "barakah",
        isAdmin && "admin-shell",
      )}
    >
      <BarakahBackdrop />
      {!isAdmin && <PillarsBackdrop />}
      {!isAdmin && <AtmosphereLayer />}
      {!isAdmin && <MilestoneCelebrations />}
      {!isAdmin && <LevelUpTakeover />}
      <div className="relative z-10 flex flex-1 flex-col">
        <TopBar />
        <main
          // Responsive width ramp. The app is mobile-first (max-w-screen-sm),
          // but components throughout already carry md:/lg: multi-column
          // layouts. Tailwind breakpoints are VIEWPORT-based, so on desktop
          // those layouts fire even though the shell used to stay 640px —
          // crushing content (e.g. the PDP kit chooser wrapping letter-by-
          // letter). Widening the shell on larger viewports gives those
          // existing responsive layouts the room they were designed for.
          // Nav + sticky bars share this exact ramp (see BottomNav /
          // StickyBottomLayout / SafeBottomContainer) so they stay aligned.
          className="mx-auto w-full max-w-screen-sm md:max-w-2xl lg:max-w-4xl xl:max-w-5xl flex-1"
          style={{ paddingBottom: "calc(var(--bottom-nav-h) + var(--kb-inset, 0px) + 1.5rem)" }}
        >
          {children}
        </main>
      </div>
      <ClientOnly fallback={null}>
        <Suspense fallback={null}>
          <FloatingAskPill />
        </Suspense>
      </ClientOnly>
    </div>
  );
}
