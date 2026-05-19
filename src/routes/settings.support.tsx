import { createFileRoute, redirect } from "@tanstack/react-router";
import { LifeBuoy, MessageSquare, HelpCircle, BookOpen, FileText, ShieldCheck, FileWarning, UserX, Inbox } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCategoryShell } from "@/components/settings/SettingsCategoryShell";
import { useIsAdmin } from "@/lib/use-is-admin";

export const Route = createFileRoute("/settings/support")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Support & Legal · Settings — ILWIR" }] }),
  component: SupportSettingsPage,
});

function SupportSettingsPage() {
  const isAdmin = useIsAdmin();
  const rows = [
    { icon: FileWarning, labelKey: "settings.row.reports", to: "/my-reports" as any },
    { icon: HelpCircle, labelKey: "settings.row.faq", to: "/settings/support/faq" as any },
    { icon: LifeBuoy, labelKey: "settings.row.help", to: "/settings/support/faq" as any },
    { icon: MessageSquare, labelKey: "settings.row.contact", to: "/settings/support/contact" as any },
    { icon: BookOpen, labelKey: "settings.row.guidelines", to: "/guidelines" as any },
    { icon: ShieldCheck, labelKey: "settings.row.privacyPolicy", to: "/privacy" as any },
    { icon: FileText, labelKey: "settings.row.terms", to: "/terms" as any },
    { icon: UserX, labelKey: "settings.row.deletionGuide", to: "/settings/data/delete" as any },
  ];
  if (isAdmin) {
    rows.splice(4, 0, { icon: Inbox, labelKey: "settings.row.contact", to: "/admin/support" as any, hint: "Admin inbox" } as any);
  }
  return (
    <SettingsCategoryShell
      eyebrowKey="settings.eyebrow.help"
      titleKey="settings.section.support"
      groupTitleKey="settings.section.support"
      groupIcon={LifeBuoy}
      basePath="/settings/support"
      rows={rows}
    />
  );
}
