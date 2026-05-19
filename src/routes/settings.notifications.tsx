import { createFileRoute, redirect } from "@tanstack/react-router";
import { Bell, Users, MessageCircle, AtSign, MapPin, Moon, ShoppingBag, Award } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCategoryShell } from "@/components/settings/SettingsCategoryShell";

export const Route = createFileRoute("/settings/notifications")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Notifications · Settings — ILWIR" }] }),
  component: NotificationsSettingsPage,
});

function NotificationsSettingsPage() {
  return (
    <SettingsCategoryShell
      eyebrowKey="settings.eyebrow.alerts"
      titleKey="settings.section.notifications"
      groupTitleKey="settings.section.notifications"
      groupIcon={Bell}
      rows={[
        { icon: Bell, labelKey: "settings.row.notifSessions" },
        { icon: Users, labelKey: "settings.row.notifClubs" },
        { icon: MessageCircle, labelKey: "settings.row.notifMessages" },
        { icon: AtSign, labelKey: "settings.row.notifMentions" },
        { icon: MapPin, labelKey: "settings.row.notifNearby" },
        { icon: Moon, labelKey: "settings.row.notifSilent" },
        { icon: ShoppingBag, labelKey: "settings.row.notifDrops", soon: true },
        { icon: Award, labelKey: "settings.row.notifAch" },
      ]}
    />
  );
}
