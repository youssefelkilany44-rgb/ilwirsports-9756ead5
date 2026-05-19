import { createFileRoute, redirect } from "@tanstack/react-router";
import { Ban, EyeOff, Eye, Wifi, UserPlus, Bot, FileWarning, Gavel, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCategoryShell } from "@/components/settings/SettingsCategoryShell";

export const Route = createFileRoute("/settings/privacy")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Privacy & Safety · Settings — ILWIR" }] }),
  component: PrivacySettingsPage,
});

function PrivacySettingsPage() {
  return (
    <SettingsCategoryShell
      eyebrowKey="settings.eyebrow.safety"
      titleKey="settings.section.privacy"
      groupTitleKey="settings.section.privacy"
      groupIcon={ShieldAlert}
      rows={[
        { icon: Ban, labelKey: "settings.row.blocked" },
        { icon: EyeOff, labelKey: "settings.row.hiddenClubs", soon: true },
        { icon: Eye, labelKey: "settings.row.visibility" },
        { icon: Wifi, labelKey: "settings.row.online" },
        { icon: UserPlus, labelKey: "settings.row.invites" },
        { icon: Bot, labelKey: "settings.row.aiModeration", soon: true },
        { icon: FileWarning, labelKey: "settings.row.reportHistory" },
        { icon: Gavel, labelKey: "settings.row.appeal", soon: true },
        { icon: ShieldAlert, labelKey: "settings.row.safety" },
      ]}
    />
  );
}
