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
  const wanted = locale === "ar" || locale === "ur" ? "rtl" : "ltr";
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("dir", wanted);
    // The shared i18n effect writes dir="ltr" for every locale, which lands
    // after this one and left the LES page reading left-to-right in Arabic
    // until a reload. LES owns its direction while it is mounted, so re-assert
    // it whenever anything else rewrites the attribute.
    const observer = new MutationObserver(() => {
      if (root.getAttribute("dir") !== wanted) root.setAttribute("dir", wanted);
    });
    observer.observe(root, { attributes: true, attributeFilter: ["dir"] });
    return () => {
      observer.disconnect();
      root.setAttribute("dir", "ltr");
    };
  }, [wanted]);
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
