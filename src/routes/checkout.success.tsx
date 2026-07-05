import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Sparkles, Mail } from "lucide-react";
import { z } from "zod";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CompletionScene, PremiumButton } from "@/components/ui/ilwir";
import { ReceiptStatusIndicator } from "@/components/ReceiptStatusIndicator";
import { getOrderByToken, resendGuestSignInLink } from "@/lib/guest-checkout.functions";

export const Route = createFileRoute("/checkout/success")({
  validateSearch: (s) =>
    z
      .object({
        order_id: z.string().optional(),
        token: z.string().uuid().optional(),
      })
      .parse(s),
  component: SuccessPage,
});

function SuccessPage() {
  const { order_id, token } = Route.useSearch();
  const nav = useNavigate();

  // Guest receipt: signed-token read, no auth required.
  const fetchByToken = useServerFn(getOrderByToken);
  const isGuestView = !!(order_id && token);
  const guestOrder = useQuery({
    queryKey: ["guest-order", order_id, token],
    enabled: isGuestView,
    queryFn: () => fetchByToken({ data: { order_id: order_id!, token: token! } }),
    staleTime: 60_000,
    retry: 1,
  });

  const ref = order_id ? order_id.slice(0, 8) : null;

  if (isGuestView) {
    return <GuestReceiptView orderId={order_id!} token={token!} guestOrder={guestOrder} ref_={ref} onStore={() => nav({ to: "/store" })} />;
  }


  // Signed-in view (existing behaviour).
  return (
    <CompletionScene
      open
      tone="gold"
      eyebrow="Order received"
      title="Bismillah — your order is in."
      subtitle={
        order_id
          ? `Reference · ${ref}. We'll notify you once it's confirmed.`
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
