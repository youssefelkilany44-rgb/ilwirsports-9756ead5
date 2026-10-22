import { createFileRoute } from "@tanstack/react-router";
import { requireAdminSession } from "@/lib/admin-guard";
import { PromoCodesSection } from "./admin.store.offers/-promo-codes-section";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listDiscountCodes } from "@/lib/store-offers.functions";

export const Route = createFileRoute("/admin/promo-codes")({
  beforeLoad: ({ location }) => requireAdminSession("admin-promo-codes", location.pathname),
  head: () => ({ meta: [{ title: "Promo codes · ILWIR SPORTS Admin" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AdminPromoCodesPage,
});

export function AdminPromoCodesPage() {
  const list = useServerFn(listDiscountCodes);
  const query = useQuery({ queryKey: ["admin-discount-codes"], queryFn: () => list() });
  return <main className="mx-auto max-w-5xl space-y-5 p-4 text-pearl">
    <h1 className="font-display text-2xl font-bold">Promo codes</h1>
    {query.isPending ? <p role="status">Loading promo codes…</p> : query.isError ? <div role="alert">
      <p>Could not load promo codes. Your access may have changed.</p>
      <button className="min-h-11 rounded-lg border border-white/20 px-4 py-2" onClick={() => query.refetch()}>Retry promo codes</button>
    </div> : <PromoCodesSection />}
  </main>;
}
