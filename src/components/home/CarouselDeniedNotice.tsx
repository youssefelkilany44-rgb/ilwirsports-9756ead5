/**
 * Admin-only "carousel query denied" notice.
 *
 * Rendered by home-tab rails when their query errors with a permission /
 * RLS-related failure. Non-admin viewers see `null` (parent should show a
 * safe empty/loading state instead of leaking error details); admins see
 * the exact code + message so the regression is actionable.
 */
import { ShieldAlert } from "lucide-react";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { useI18n } from "@/lib/i18n";

function isPermissionError(err: unknown): boolean {
  if (!err) return false;
  const anyErr = err as { code?: string; status?: number; message?: string };
  if (anyErr.code === "42501" || anyErr.code === "PGRST301") return true;
  if (anyErr.status === 401 || anyErr.status === 403) return true;
  const msg = (anyErr.message ?? String(err)).toLowerCase();
  return (
    msg.includes("permission denied") || msg.includes("row-level security") || msg.includes("rls")
  );
}

export function CarouselDeniedNotice({ error, label }: { error: unknown; label: string }) {
  const { isAdmin } = useStaffLens();
  const { t } = useI18n();
  if (!isAdmin) return null;
  if (!isPermissionError(error)) return null;
  const anyErr = error as { code?: string; message?: string };
  return (
    <div
      role="status"
      className="mx-5 flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200"
    >
      <ShieldAlert className="mt-[1px] h-3.5 w-3.5 shrink-0" />
      <div>
        <p className="font-semibold">{t("home.permissionDenied", { label })}</p>
        <p className="mt-0.5 font-mono text-[10px] opacity-80">
          {anyErr.code ? `${anyErr.code}: ` : ""}
          {anyErr.message ?? t("home.queryFailed")}
        </p>
      </div>
    </div>
  );
}

export { isPermissionError };
