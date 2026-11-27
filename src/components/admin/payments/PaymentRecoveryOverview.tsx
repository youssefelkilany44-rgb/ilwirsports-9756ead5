import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { adminMembershipKpis } from "@/lib/membership-admin.functions";
import {
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  HITPAY_ONLY_DOMAINS,
  type HitpayAdminSettingsView,
} from "@/lib/hitpay-settings.types";

const labels = { hitpay: "HitPay", whatsapp: "WhatsApp", duitnow: "DuitNow" };
const domains = {
  store: "Store",
  memberships: "Memberships",
  boosts: "Boost XP",
  flex_league: "Flex League",
  team_league: "Team League",
};
function flag(value: unknown) {
  return value === true
    ? "Configured enabled"
    : value === false
      ? "Configured disabled"
      : "Unknown";
}
function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : "Unavailable";
}
export function PaymentRecoveryOverview({ settings }: { settings: HitpayAdminSettingsView }) {
  const loadKpis = useServerFn(adminMembershipKpis);
  const kpi = useQuery({
    queryKey: ["admin-mem-kpi-recovery"],
    queryFn: () => loadKpis(),
    throwOnError: false,
    retry: false,
    placeholderData: undefined,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
  });
  const metrics: Record<string, unknown> | undefined =
    kpi.isSuccess &&
    !kpi.isError &&
    !kpi.isRefetchError &&
    !kpi.isFetching &&
    !kpi.isPlaceholderData
      ? kpi.data
      : undefined;
  const mode = settings.active_mode ?? settings.mode;
  const rules = settings.domain_rules ?? settings.domainRules;
  return (
    <div className="space-y-5" aria-label="Read-only payment overview">
      <div>
        <h4 className="font-semibold">HitPay environment</h4>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["sandbox", "live"] as const).map((target) => (
            <div key={target} className="rounded-lg border border-border p-3">
              <Button type="button" variant="outline" disabled className="w-full">
                {target === "sandbox" ? "Sandbox" : "Live"}
              </Button>
              <p className="mt-2 text-xs">
                {mode === target ? "Reported current mode" : "Not reported current mode"}
              </p>
              <p className="text-xs">
                API key:{" "}
                {settings.slots?.[target === "sandbox" ? "sandbox_api_key" : "live_api_key"]
                  ?.set === true
                  ? "Vault entry recorded"
                  : "Not verified"}
              </p>
              <p className="text-xs">
                Signing salt:{" "}
                {settings.slots?.[target === "sandbox" ? "sandbox_salt" : "live_salt"]?.set === true
                  ? "Vault entry recorded"
                  : "Not verified"}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Recorded credential metadata is not evidence that the provider is ready. No secrets are
          displayed.
        </p>
      </div>
      <div>
        <h4 className="font-semibold">Payment methods</h4>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {PAYMENT_RAILS.map((rail) => (
            <div key={rail} className="rounded-lg border border-border p-3">
              <p className="font-medium">{labels[rail]}</p>
              <p className="text-xs">{flag(settings.rails?.[rail]?.enabled)}</p>
              <Button type="button" variant="outline" size="sm" disabled className="mt-2">
                Change setting
              </Button>
            </div>
          ))}
        </div>
        <h4 className="mt-4 font-semibold">Payment methods by domain</h4>
        <div className="mt-2 space-y-2">
          {PAYMENT_DOMAINS.filter(
            (domain) => domain !== "flex_league" && domain !== "team_league",
          ).map((domain) => (
            <div key={domain} className="rounded-lg border border-border p-3">
              <p className="font-medium">{domains[domain]}</p>
              {(HITPAY_ONLY_DOMAINS as readonly string[]).includes(domain) && (
                <p className="text-xs text-muted-foreground">HitPay-only policy</p>
              )}
              <div className="mt-1 grid gap-1 text-xs sm:grid-cols-3">
                {PAYMENT_RAILS.map((rail) => (
                  <span key={rail}>
                    {labels[rail]}: {flag(rules?.[domain]?.[rail])}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h4 className="font-semibold">Membership activity</h4>
        <p className="text-xs text-muted-foreground">
          Recorded membership counts, not proof of settled recurring revenue.
        </p>
        {kpi.isFetching ? (
          <p role="status" className="text-xs">
            Refreshing membership counts...
          </p>
        ) : kpi.isError || kpi.isRefetchError ? (
          <p role="alert" className="text-xs">
            Membership metrics unavailable after refresh.
          </p>
        ) : null}
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            ["Plus active", count(metrics?.active_plus)],
            ["Pro active", count(metrics?.active_pro)],
            ["Elite active", count(metrics?.active_elite)],
            ["Past due", count(metrics?.past_due)],
            ["Pending intents", count(metrics?.pending_intents)],
            ["MRR", "Not reconciled"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border p-3">
              <p className="text-xs">{label}</p>
              <p className="font-semibold">{value}</p>
            </div>
          ))}
        </div>
        {(kpi.isError || kpi.isRefetchError) && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void kpi.refetch({ throwOnError: false });
            }}
          >
            Retry membership metrics
          </Button>
        )}
        <a href="/admin/memberships" className="mt-2 inline-block text-sm underline">
          Open membership administration
        </a>
      </div>
    </div>
  );
}
