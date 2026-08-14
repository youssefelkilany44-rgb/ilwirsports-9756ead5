import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useIsAdmin } from "@/lib/use-is-admin";
import { setSessionGolden } from "@/lib/admin.functions";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * Staff-only Golden Session override toggle (rendered on session detail).
 * Hidden completely for non-staff users.
 *
 * - Toggling ON sets is_golden=true + golden_source='admin' (auto picker
 *   will never override or unflag admin picks).
 * - Toggling OFF clears both flags; the city may be re-picked next weekly run.
 * - Every change writes an admin_audit_log row via the server fn.
 */
export function GoldenStaffToggle({
  sessionId,
  isGolden,
  goldenSource,
  onChanged,
}: {
  sessionId: string;
  isGolden: boolean;
  goldenSource: string | null;
  onChanged?: () => void;
}) {
  const isAdmin = useIsAdmin();
  const [busy, setBusy] = React.useState(false);
  const toggle = useServerFn(setSessionGolden);

  if (!isAdmin) return null;

  const next = !isGolden;
  const label = isGolden
    ? `Remove Golden${goldenSource ? ` (${goldenSource})` : ""}`
    : "Make Golden";

  async function onClick() {
    if (busy) return;
    setBusy(true);
    try {
      await toggle({ data: { sessionId, golden: next } });
      toast.success(next ? "Marked Golden ✨" : "Golden flag removed");
      onChanged?.();
    } catch (e) {
      toast.error((e as Error).message || "Failed to update");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] transition disabled:opacity-60",
        isGolden
          ? "border-gold/60 bg-gold/10 text-gold hover:bg-gold/15"
          : "border-border bg-card text-pearl hover:border-gold/40 hover:text-gold",
      )}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <DiamondIcon className="h-3.5 w-3.5" />
      )}
      <span className="hidden sm:inline">{isGolden ? "Remove Golden" : "Make Golden"}</span>
    </button>
  );
}
