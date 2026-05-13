import { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { TopBar } from "./TopBar";
import { BarakahBackdrop } from "@/components/barakah/BarakahBackdrop";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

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
  const intensity = useApp((s) => s.barakahIntensity);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const accent = accentForPath(path);
  const isAdmin = accent === "admin";

  return (
    <div
      data-tab-accent={accent}
      data-barakah-intensity={barakah ? intensity : "off"}
      className={cn(
        "relative flex min-h-dvh flex-col bg-background",
        barakah && "barakah",
        isAdmin && "admin-shell",
      )}
    >
      <BarakahBackdrop />
      <div className="relative z-10 flex flex-1 flex-col">
        <TopBar />
        <main className="mx-auto w-full max-w-screen-sm flex-1 pb-[calc(var(--bottom-nav-h)+1.5rem)]">
          {children}
        </main>
      </div>
    </div>
  );
}
