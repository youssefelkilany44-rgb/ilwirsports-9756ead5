/**
 * SessionsCreateFab — Sessions discovery "Host" floating action.
 *
 * Thin wrapper around the shared FloatingActionButton so positioning,
 * shadow and scroll behavior stay consistent with other FABs (e.g. clubs).
 *
 * `hidden` lets parents suppress it contextually (e.g. while the filter
 * sheet is open) so it never competes with other UI near the tabs.
 *
 * When global Barakah Mode is ON, the FAB gets a breathing emerald
 * pulse + soft idle float for a luxurious sporty feel.
 */
import { Plus } from "lucide-react";
import { FloatingActionButton } from "@/components/layout/FloatingActionButton";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

export function SessionsCreateFab({ hidden = false }: { hidden?: boolean }) {
  const barakah = useApp((s) => s.barakah);
  return (
    <FloatingActionButton
      to="/sessions/new"
      icon={<Plus className="h-6 w-6" strokeWidth={2.4} />}
      label="Host"
      ariaLabel="Host a new session"
      hidden={hidden}
      compact
      className={cn(barakah && "barakah-fab-wrap")}
    />
  );
}
