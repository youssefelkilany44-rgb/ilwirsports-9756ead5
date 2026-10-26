/**
 * SessionsCreateFab — Sessions discovery "Host" floating action.
 *
 * Thin wrapper around the shared FloatingActionButton so positioning,
 * shadow and scroll behavior stay consistent with other FABs (e.g. clubs).
 *
 * `hidden` lets parents suppress it contextually. The Sessions page passes
 * only the filter-sheet state, so the create button is always there on the
 * tab, including when the list is empty (023: the empty state is the best
 * moment to ask someone to host).
 *
 * `premium` opts into the 023 motion treatment (breathing ring, light sweep,
 * spring press, rotating "+"). Only this FAB uses it; clubs are unchanged.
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
      premium
    />
  );
}
