import { createFileRoute, Outlet } from "@tanstack/react-router";
import { requireCompetitionStaffSession } from "@/lib/admin-guard";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";

export const Route = createFileRoute("/admin/leagues")({
  beforeLoad: ({ location }) => requireCompetitionStaffSession("admin.leagues.beforeLoad", location.pathname),
  head: () => ({
    meta: [{ title: "Leagues · ILWIR Admin" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  errorComponent: ({ error: rawError }) => {
    const { t } = useI18n();
    const message = rawError instanceof Error ? rawError.message : String(rawError);
    const denied = /forbidden/i.test(message);
    return (
      <main role="alert" className="mx-auto max-w-xl p-6 text-foreground">
        <h1 className="font-display text-xl font-bold">{t(denied ? "league.admin.restricted.title" : "league.admin.accessError.title")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t(denied ? "league.admin.restricted.body" : "league.admin.accessError.body")}</p>
      </main>
    );
  },
  component: () => <Outlet />,
});
