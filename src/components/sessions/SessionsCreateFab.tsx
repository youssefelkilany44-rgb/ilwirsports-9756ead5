/**
 * SessionsCreateFab — Sessions discovery "Host" floating action.
 *
 * Thin wrapper around the shared FloatingActionButton so positioning,
 * shadow and scroll behavior stay consistent with other FABs (e.g. clubs).
 *
 * `hidden` lets parents suppress it contextually (e.g. while the filter
 * sheet is open) so it never competes with other UI near the tabs.
 */
import { Plus } from "lucide-react";
import { FloatingActionButton } from "@/components/layout/FloatingActionButton";
import { useI18n } from "@/lib/i18n";

export function SessionsCreateFab({ hidden = false }: { hidden?: boolean }) {
  const { t } = useI18n();
  return (
    <FloatingActionButton
      to="/sessions/new"
      icon={<Plus className="h-6 w-6" strokeWidth={2.4} />}
      label={t("sessions.host.label")}
      // Accessible name matches the empty-state CTA ("Host a session") so
      // screen readers and QA probes announce one consistent destination.
      ariaLabel={t("sessions.empty.fallback.cta")}
      hidden={hidden}
      compact
    />
  );
}
