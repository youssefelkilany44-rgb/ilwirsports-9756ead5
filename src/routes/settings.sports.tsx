import { createFileRoute, redirect } from "@tanstack/react-router";
import { Trophy, Target, Footprints, Sparkles, Medal, History, CalendarCheck, HeartHandshake } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCategoryShell } from "@/components/settings/SettingsCategoryShell";

export const Route = createFileRoute("/settings/sports")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Sports Identity · Settings — ILWIR" }] }),
  component: SportsSettingsPage,
});

function SportsSettingsPage() {
  return (
    <SettingsCategoryShell
      eyebrowKey="settings.eyebrow.identity"
      titleKey="settings.section.sportsIdentity"
      groupTitleKey="settings.section.sportsIdentity"
      groupIcon={Trophy}
      rows={[
        { icon: Trophy, labelKey: "settings.row.skill" },
        { icon: Target, labelKey: "settings.row.positions" },
        { icon: Footprints, labelKey: "settings.row.foot" },
        { icon: Sparkles, labelKey: "settings.row.personality", soon: true },
        { icon: Medal, labelKey: "settings.row.badges" },
        { icon: History, labelKey: "settings.row.achievements" },
        { icon: CalendarCheck, labelKey: "settings.row.attendance" },
        { icon: HeartHandshake, labelKey: "settings.row.sportsmanship", soon: true },
      ]}
    />
  );
}
