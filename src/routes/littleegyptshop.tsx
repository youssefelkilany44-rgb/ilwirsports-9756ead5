import { useEffect } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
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

/** Arabic and Urdu read right to left. The app locks document direction to ltr
 * globally, so the shop sets it for its own pages and puts it back on leave. */
function LesDirectionSync() {
  const { locale } = useI18n();
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("dir") ?? "ltr";
    root.setAttribute("dir", locale === "ar" || locale === "ur" ? "rtl" : "ltr");
    return () => {
      root.setAttribute("dir", previous);
    };
  }, [locale]);
  return null;
}

function LesLayout() {
  return (
    <>
      <LesDirectionSync />
      <LesSkipLink />
      <LesOfflineBanner />
      <Outlet />
    </>
  );
}
