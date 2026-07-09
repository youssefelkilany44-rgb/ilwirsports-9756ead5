import { ReactNode, useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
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
import { FloatingAskPill } from "@/components/ask-ilwir/FloatingAskPill";

function accentForPath(path: string): string {
  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/onboarding")) return "onboarding";
  if (path.startsWith("/sessions")) return "sessions";
  if (path.startsWith("/chats")) return "chats";
  if (path.startsWith("/clubs")) return "clubs";
  if (path.startsWith("/deen")) return "deen";
  if (path.startsWith("/store") || path.startsWith("/cart") || path.startsWith("/checkout")) return "store";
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
          className="mx-auto w-full max-w-screen-sm flex-1"
          style={{ paddingBottom: "calc(var(--bottom-nav-h) + var(--kb-inset, 0px) + 1.5rem)" }}
        >
          {children}
        </main>
      </div>
      <FloatingAskPill />
    </div>
  );
}
