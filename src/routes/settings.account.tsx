import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  User, KeyRound, Smartphone, Fingerprint, ShieldCheck, Link2, MonitorSmartphone,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCategoryShell } from "@/components/settings/SettingsCategoryShell";

export const Route = createFileRoute("/settings/account")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Account · Settings — ILWIR" }] }),
  component: AccountSettingsPage,
});

function AccountSettingsPage() {
  return (
    <SettingsCategoryShell
      eyebrowKey="settings.eyebrow.account"
      titleKey="settings.section.account"
      groupTitleKey="settings.section.account"
      groupIcon={User}
      rows={[
        { icon: User, labelKey: "settings.row.editProfile", to: "/onboarding" as any },
        { icon: KeyRound, labelKey: "settings.row.changePassword", to: "/settings/account/change-password" as any },
        { icon: MonitorSmartphone, labelKey: "settings.row.sessions", to: "/settings/account/sessions" as any },
        { icon: Link2, labelKey: "settings.row.connected", to: "/settings/account/connections" as any },
        { icon: Smartphone, labelKey: "settings.row.devices", soon: true },
        { icon: Fingerprint, labelKey: "settings.row.biometric", soon: true },
        { icon: ShieldCheck, labelKey: "settings.row.twoFactor", soon: true },
      ]}
    />
  );
}
