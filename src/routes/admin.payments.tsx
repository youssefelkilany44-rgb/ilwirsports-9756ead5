import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { TabGuide } from "@/components/admin/TabGuide";
import { requireAdminSession } from "@/lib/admin-guard";
import { ManualReviewQueue } from "@/components/admin/payments/ManualReviewQueue";
import { TransactionStream } from "@/components/admin/payments/TransactionStream";
import { PaymentCommandCenter } from "@/components/admin/payments/PaymentCommandCenter";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/payments")({
  head: () => ({ meta: [{ title: "Admin · Payments — ILWIR" }] }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.payments.beforeLoad", location.pathname);
  },
  component: AdminPaymentsPage,
});

function AdminPaymentsPage() {
  const [tab, setTab] = useState<"operations" | "controls">("operations");

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-5 pb-24">
      <TabGuide tab="payments" />

      <div
        role="tablist"
        aria-label="Admin payments views"
        className="inline-flex rounded-2xl border border-border bg-card/70 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "operations"}
          onClick={() => setTab("operations")}
          className={cn(
            "cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition",
            tab === "operations"
              ? "bg-emerald-core/20 text-pearl shadow-sm"
              : "text-mist hover:text-pearl",
          )}
        >
          Review &amp; Transactions
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "controls"}
          onClick={() => setTab("controls")}
          className={cn(
            "cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition",
            tab === "controls"
              ? "bg-gold/20 text-gold shadow-sm"
              : "text-mist hover:text-pearl",
          )}
        >
          Environment &amp; 5×3 Matrix
        </button>
      </div>

      {tab === "operations" ? (
        <div className="space-y-8">
          <ManualReviewQueue />
          <div className="border-t border-border/60 pt-6">
            <TransactionStream />
          </div>
        </div>
      ) : (
        <PaymentCommandCenter />
      )}
    </div>
  );
}
