import { ReactNode } from "react";
import { TopBar } from "./TopBar";
import { BarakahBackdrop } from "@/components/barakah/BarakahBackdrop";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: ReactNode }) {
  const barakah = useApp((s) => s.barakah);
  return (
    <div className={cn("relative flex min-h-dvh flex-col bg-background", barakah && "barakah")}>
      <BarakahBackdrop />
      <div className="relative z-10 flex flex-1 flex-col">
        <TopBar />
        {/* Reserve room for the globally-fixed BottomNav rendered from __root.tsx */}
        <main className="mx-auto w-full max-w-screen-sm flex-1 pb-[calc(var(--bottom-nav-h)+1.5rem)]">
          {children}
        </main>
      </div>
    </div>
  );
}
