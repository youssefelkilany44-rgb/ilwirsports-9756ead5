import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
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
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/70">
            Payments &amp; HitPay
          </p>
          <h1 className="mt-1 font-display text-2xl font-black text-foreground">Payments</h1>
        </div>
        <Link
          to="/admin/store/settings"
          className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:border-emerald-400/40"
        >
          DuitNow QR &amp; Store Payment Settings →
        </Link>
      </header>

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
