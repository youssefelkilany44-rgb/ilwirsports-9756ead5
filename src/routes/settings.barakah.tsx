import { createFileRoute, redirect } from "@tanstack/react-router";
import { Moon, BellRing, VolumeX, AlarmClock, CalendarDays, CloudMoon, Sparkles, Sun } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCategoryShell } from "@/components/settings/SettingsCategoryShell";

export const Route = createFileRoute("/settings/barakah")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Barakah · Settings — ILWIR" }] }),
  component: BarakahSettingsPage,
});

function BarakahSettingsPage() {
  return (
    <SettingsCategoryShell
      eyebrowKey="settings.eyebrow.experience"
      titleKey="settings.section.barakah"
      groupTitleKey="settings.section.barakah"
      groupIcon={Moon}
      rows={[
        { icon: Moon, labelKey: "settings.row.barakahMode" },
        { icon: BellRing, labelKey: "settings.row.islamicReminders" },
        { icon: VolumeX, labelKey: "settings.row.quietMode" },
        { icon: AlarmClock, labelKey: "settings.row.prayerAware" },
        { icon: CloudMoon, labelKey: "settings.row.ramadan", soon: true },
        { icon: CalendarDays, labelKey: "settings.row.friday", soon: true },
        { icon: Sparkles, labelKey: "settings.row.motion" },
        { icon: Sun, labelKey: "settings.row.glow", soon: true },
      ]}
    />
  );
}
