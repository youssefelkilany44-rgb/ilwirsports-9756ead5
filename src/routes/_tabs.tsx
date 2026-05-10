import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { AnimatePresence } from "framer-motion";
import { AppShell } from "@/components/layout/AppShell";
import { PageTransition } from "@/components/ui/page-transition";
import { FullPageLoader } from "@/components/ui/loading";

export const Route = createFileRoute("/_tabs")({
  component: TabsLayout,
  pendingComponent: () => (
    <AppShell>
      <FullPageLoader />
    </AppShell>
  ),
});

function TabsLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <AppShell>
      <AnimatePresence mode="wait" initial={false}>
        <PageTransition key={pathname}>
          <Outlet />
        </PageTransition>
      </AnimatePresence>
    </AppShell>
  );
}
