import { PaymentConfigurationPanel } from "@/components/admin/payments/PaymentConfigurationPanel";
import { createFileRoute } from "@tanstack/react-router";
import { TabGuide } from "@/components/admin/TabGuide";
import { requireAdminSession } from "@/lib/admin-guard";
import { ManualReviewQueue } from "@/components/admin/payments/ManualReviewQueue";
import { TransactionStream } from "@/components/admin/payments/TransactionStream";

export const Route = createFileRoute("/admin/payments")({
  head: () => ({ meta: [{ title: "Admin · Payments — ILWIR" }] }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.payments.beforeLoad", location.pathname);
  },
  component: AdminPaymentsPage,
});

function AdminPaymentsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 p-5 pb-24">
      <TabGuide tab="payments" />
      <PaymentConfigurationPanel />
      <ManualReviewQueue />
      <div className="border-t border-border/60 pt-6">
        <TransactionStream />
      </div>
    </div>
  );
}
