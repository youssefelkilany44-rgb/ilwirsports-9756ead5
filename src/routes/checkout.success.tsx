import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { z } from "zod";
import { CompletionScene, PremiumButton } from "@/components/ui/ilwir";
import { ReceiptStatusIndicator } from "@/components/ReceiptStatusIndicator";

export const Route = createFileRoute("/checkout/success")({
  validateSearch: (s) =>
    z.object({ order_id: z.string().optional() }).parse(s),
  component: SuccessPage,
});

function SuccessPage() {
  const { order_id } = Route.useSearch();
  const nav = useNavigate();
  return (
    <CompletionScene
      open
      tone="gold"
      eyebrow="Order received"
      title="Bismillah — your order is in."
      subtitle={
        order_id
          ? `Reference · ${order_id.slice(0, 8)}. We'll notify you once it's confirmed.`
          : "We've recorded your payment. We'll notify you once it's confirmed."
      }
      icon={Sparkles}
    >
      <div className="flex flex-col gap-3">
        {order_id ? <ReceiptStatusIndicator orderId={order_id} /> : null}
        <PremiumButton
          variant="gold"
          onClick={() => nav({ to: "/orders" })}
          className="w-full"
        >
          View my orders
        </PremiumButton>
        <PremiumButton
          variant="ghost"
          onClick={() => nav({ to: "/store" })}
          className="w-full"
        >
          Continue shopping
        </PremiumButton>
      </div>
    </CompletionScene>
  );
}
