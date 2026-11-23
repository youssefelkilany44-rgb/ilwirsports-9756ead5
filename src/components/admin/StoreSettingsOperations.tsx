import { Link } from "@tanstack/react-router";
import { Activity, Bell, CreditCard, History, Megaphone, Package, Truck, Tags } from "lucide-react";

/**
 * A01/A15 operational entry points, NOT a readiness dashboard. A route link
 * does not assert verified payment credentials, an applied tax rate, or an
 * accepted publication. Permission-sensitive destinations wait for staff role
 * evidence; the destination's own server guard remains authoritative.
 */
export function StoreSettingsOperations({
  roles,
  checkingRoles,
}: {
  roles: readonly string[];
  checkingRoles: boolean;
}) {
  const merchant = roles.some((role) => ["admin", "super_admin", "store_manager"].includes(role));
  const admin = roles.some((role) => ["admin", "super_admin"].includes(role));
  const common = [
    {
      label: "Shipping rates",
      to: "/admin/shipping" as const,
      details: "Review the region rates used by checkout.",
      icon: Truck,
    },
    {
      label: "Inventory & products",
      to: "/admin/store/products" as const,
      details: "Review SKUs, availability and publication.",
      icon: Package,
    },
    {
      label: "Offers & promotions",
      to: "/admin/store/offers" as const,
      details: "Review saved offers; promotion eligibility remains server-controlled.",
      icon: Tags,
    },
    {
      label: "Catalog versions",
      to: "/admin/store/versions" as const,
      details: "Preview approved snapshots. Unsafe rollback is locked.",
      icon: History,
    },
  ];
  const adminLinks = [
    {
      label: "Payment health",
      to: "/admin/payments-health" as const,
      details: "Inspect gateway and payment readiness without displaying secrets.",
      icon: CreditCard,
    },
    {
      label: "Notifications",
      to: "/admin/notifications" as const,
      details: "Inspect notification delivery and monitoring.",
      icon: Bell,
    },
    {
      label: "Campaigns",
      to: "/admin/notifications/campaigns" as const,
      details: "Review scheduled and sent communication campaigns.",
      icon: Megaphone,
    },
    {
      label: "Store health",
      to: "/admin/store/health" as const,
      details: "Inspect current checks; unknown is not healthy.",
      icon: Activity,
    },
  ];
  return (
    <section
      aria-label="Store operations"
      className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-foreground">Store operations</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Open the actual administration tools. Their readiness and permissions are checked on
            each destination.
          </p>
        </div>
        {checkingRoles && (
          <span role="status" className="text-xs text-muted-foreground">
            Checking access…
          </span>
        )}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2" role="list">
        {merchant &&
          common.map((item) => (
            <div role="listitem" key={item.to}>
              <Link
                to={item.to}
                className="flex min-h-16 items-start gap-3 rounded-xl border border-border bg-background/40 p-3 text-foreground transition-colors hover:border-emerald-400/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
              >
                <item.icon
                  className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{item.label}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                    {item.details}
                  </span>
                </span>
              </Link>
            </div>
          ))}
        {admin &&
          adminLinks.map((item) => (
            <div role="listitem" key={item.to}>
              <Link
                to={item.to}
                className="flex min-h-16 items-start gap-3 rounded-xl border border-border bg-background/40 p-3 text-foreground transition-colors hover:border-emerald-400/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
              >
                <item.icon
                  className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{item.label}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                    {item.details}
                  </span>
                </span>
              </Link>
            </div>
          ))}
      </div>
      <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-3 text-xs text-muted-foreground">
        <strong className="text-amber-200">Taxes and publication:</strong> Tax calculations remain
        under the authoritative checkout quote; no verified standalone tax editor is exposed here.
        Draft and scheduled product publication remains in the catalog workflow. Gateway presence
        does not mean a live payment is enabled.
      </p>
      {!checkingRoles && !merchant && (
        <p role="alert" className="mt-2 text-xs text-rose-200">
          Store administration permission could not be verified. No privileged shortcuts are
          displayed.
        </p>
      )}
    </section>
  );
}
