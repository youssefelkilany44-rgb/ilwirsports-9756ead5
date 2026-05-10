import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { z } from "zod";

export const Route = createFileRoute("/checkout/success")({
  validateSearch: (s) =>
    z.object({ order_id: z.string().optional() }).parse(s),
  component: SuccessPage,
});

function SuccessPage() {
  const { order_id } = Route.useSearch();
  return (
    <div className="mx-auto max-w-md p-8 text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-emerald-400">
        <CheckCircle2 className="h-8 w-8" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold text-pearl">Order received</h1>
      <p className="mt-2 text-sm text-mist">
        We've recorded your payment. You'll be notified once it's confirmed.
      </p>
      {order_id && (
        <p className="mt-3 font-mono text-xs text-mist">Ref · {order_id.slice(0, 8)}</p>
      )}
      <div className="mt-6 flex flex-col gap-2">
        <Link to="/orders" className="rounded-full bg-pearl px-4 py-2 text-sm font-bold text-onyx">
          View my orders
        </Link>
        <Link to="/store" className="text-xs uppercase tracking-[0.2em] text-mist">
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
