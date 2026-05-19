import { createFileRoute, redirect } from "@tanstack/react-router";
import { Download, Archive, Trash2, Lock, Bot, UserX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCategoryShell } from "@/components/settings/SettingsCategoryShell";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/settings/data")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Data & Security · Settings — ILWIR" }] }),
  component: DataSettingsPage,
});

function DataSettingsPage() {
  const { t } = useI18n();
  return (
    <SettingsCategoryShell
      eyebrowKey="settings.eyebrow.vault"
      titleKey="settings.section.data"
      groupTitleKey="settings.section.data"
      groupIcon={Lock}
      rows={[
        { icon: Download, labelKey: "settings.row.export", soon: true },
        { icon: Archive, labelKey: "settings.row.archive", soon: true },
        { icon: Trash2, labelKey: "settings.row.deleteData", soon: true },
        { icon: Lock, labelKey: "settings.row.privacyControls" },
        { icon: Bot, labelKey: "settings.row.aiData", soon: true },
      ]}
      extra={
        <button
          type="button"
          onClick={() => {
            // Deletion flow lives in a future modal; surface intent for now.
            alert(t("settings.row.deleteAccount") + " — " + t("settings.soon"));
          }}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/5 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-rose-300 transition hover:bg-rose-500/10"
        >
          <UserX className="h-4 w-4" />
          {t("settings.row.deleteAccount")}
        </button>
      }
    />
  );
}
