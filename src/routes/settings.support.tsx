import { createFileRoute, redirect } from "@tanstack/react-router";
import { LifeBuoy, MessageSquare, HelpCircle, BookOpen, FileText, ShieldCheck, FileWarning, UserX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCategoryShell } from "@/components/settings/SettingsCategoryShell";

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
  return (
    <SettingsCategoryShell
      eyebrowKey="settings.eyebrow.help"
      titleKey="settings.section.support"
      groupTitleKey="settings.section.support"
      groupIcon={LifeBuoy}
      rows={[
        { icon: FileWarning, labelKey: "settings.row.reports" },
        { icon: LifeBuoy, labelKey: "settings.row.help", soon: true },
        { icon: MessageSquare, labelKey: "settings.row.contact", soon: true },
        { icon: HelpCircle, labelKey: "settings.row.faq", soon: true },
        { icon: BookOpen, labelKey: "settings.row.guidelines", soon: true },
        { icon: ShieldCheck, labelKey: "settings.row.privacyPolicy" },
        { icon: FileText, labelKey: "settings.row.terms" },
        { icon: UserX, labelKey: "settings.row.deletionGuide", soon: true },
      ]}
    />
  );
}
