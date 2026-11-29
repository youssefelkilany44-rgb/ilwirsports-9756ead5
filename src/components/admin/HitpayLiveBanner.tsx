/**
 * C2-05 · sitewide LIVE warning for admins.
 *
 * Shown above every /admin page while HitPay is in live mode, so an admin never works in a live store without
 * knowing it. It reads the same admin-guarded query as the settings panel (cached), renders nothing for a sandbox
 * store, and renders nothing when the read fails: the banner is a warning, never a second error surface.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { getHitpayAdminSettings } from "@/lib/hitpay-settings.functions";
import { HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";

export function HitpayLiveBanner() {
  const load = useServerFn(getHitpayAdminSettings);
  const { data } = useQuery({
    queryKey: HITPAY_SETTINGS_QUERY_KEY,
    queryFn: () => load(),
    retry: false,
    staleTime: 30_000,
  });

  if (!data || data.mode !== "live") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-red-700 px-4 py-2 text-center text-sm font-semibold text-white"
    >
      <span>LIVE PAYMENTS ON. HitPay is taking real money.</span>
      <Link
        to="/admin/store/settings"
        className="inline-flex min-h-11 items-center underline underline-offset-4"
      >
        Manage HitPay
      </Link>
    </div>
  );
}
