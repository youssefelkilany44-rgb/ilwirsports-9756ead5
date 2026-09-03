/**
 * Admin — STORE PASS H offers control panel + real performance view.
 * All writes go through server functions gated by has_role(admin).
 * Modularized per S-P02 (lines reduced from 1,170 to < 70).
 */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getStoreOffersAdmin,
  getOffersPerformance,
} from "@/lib/store-offers.functions";
import { PerformanceCard } from "./admin.store.offers/performance-card";
import { GwpSection } from "./admin.store.offers/gwp-section";
import { TiersSection } from "./admin.store.offers/tiers-section";
import { BannerSection } from "./admin.store.offers/banner-section";
import { PromoCodesSection } from "./admin.store.offers/promo-codes-section";

export const Route = createFileRoute("/admin/store/offers")({
  component: AdminOffersPage,
});

function AdminOffersPage() {
  const listFn = useServerFn(getStoreOffersAdmin);
  const perfFn = useServerFn(getOffersPerformance);

  const list = useQuery({ queryKey: ["admin-offers"], queryFn: () => listFn() });
  const perf = useQuery({ queryKey: ["admin-offers-perf"], queryFn: () => perfFn() });

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6 text-pearl">
      <div>
        <h1 className="font-display text-2xl font-bold">AOV boosters</h1>
        <p className="mt-1 text-sm text-mist">
          Gift with purchase (or Barakah contribution), volume tiers, and the sitewide promo banner.
          All discounts are computed on the server — the storefront only mirrors the display.
        </p>
      </div>

      <PerformanceCard data={perf.data} loading={perf.isLoading} />

      <GwpSection
        offers={list.data?.gwp_offers ?? []}
        suggested={list.data?.suggested}
        onChanged={() => list.refetch()}
      />

      <TiersSection tiers={list.data?.tiers ?? []} onChanged={() => list.refetch()} />

      <BannerSection banners={list.data?.banners ?? []} onChanged={() => list.refetch()} />

      <PromoCodesSection />
    </div>
  );
}
