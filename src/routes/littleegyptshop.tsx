import { createFileRoute, Outlet } from "@tanstack/react-router";
import { LesNotFound, LesErrorView } from "@/components/les/LesNotFound";
import { LesOfflineBanner, LesSkipLink } from "@/components/les/LesShell";

export const Route = createFileRoute("/littleegyptshop")({
  component: LesLayout,
  notFoundComponent: LesNotFound,
  errorComponent: ({ error, reset }) => {
    void error;
    return <LesErrorView onReload={reset} />;
  },
});

function LesLayout() {
  return (
    <>
      <LesSkipLink />
      <LesOfflineBanner />
      <Outlet />
    </>
  );
}
