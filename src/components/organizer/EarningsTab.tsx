import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getOrganizerEarnings } from "@/lib/payouts.functions";
import { Card } from "@/components/ui/card";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Info } from "lucide-react";

function rm(cents: number) {
  return `RM ${(cents / 100).toFixed(2)}`;
}

/**
 * Earnings tab for league/tournament console pages.
 * Reads aggregated earnings for the current organizer.
 * Note: scoping to a single competition would require a separate server fn;
 * this v1 shows the organizer's full earnings rolled-up.
 */
export function EarningsTab() {
  const fetchEarnings = useServerFn(getOrganizerEarnings);
  const { data, isLoading } = useQuery({
    queryKey: ["organizer-earnings", "self"],
    queryFn: () => fetchEarnings({ data: {} }),
  });

  if (isLoading || !data) {
    return <div className="p-4 text-sm text-muted-foreground">Loading earnings…</div>;
  }

  const thisMonthKey = (() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  })();
  const thisMonth = data.monthly.find((m: any) => m.month === thisMonthKey);
  const maxNet = Math.max(1, ...data.monthly.map((m: any) => m.net));

  return (
    <div className="space-y-4 p-4">
      <Card className="p-6">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">
          This period · net
        </div>
        <div className="mt-1 text-4xl font-bold">{rm(thisMonth?.net ?? 0)}</div>
        <div className="mt-1 text-sm text-muted-foreground">
          Gross {rm(thisMonth?.gross ?? 0)} · ILWIR fee {rm(thisMonth?.commission ?? 0)} ·{" "}
          {thisMonth?.count ?? 0} entries
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Lifetime gross</div>
          <div className="text-lg font-semibold">{rm(data.lifetime_gross)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">ILWIR fee</div>
          <div className="text-lg font-semibold">{rm(data.lifetime_commission)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Net to you</div>
          <div className="text-lg font-semibold">{rm(data.lifetime_net)}</div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-sm font-medium">Last 12 months · net</div>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 text-xs">
                <Info className="mr-1 h-3 w-3" /> Commission
              </Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>How is commission calculated?</SheetTitle>
              </SheetHeader>
              <div className="mt-4 space-y-2 text-sm">
                <p>
                  ILWIR is the merchant of record. We collect the full entry fee and keep a small
                  platform fee, then pay the rest to you.
                </p>
                <ul className="ml-4 list-disc">
                  <li>Free tier: 10% platform fee</li>
                  <li>Pro tier: 8% platform fee</li>
                  <li>Elite tier: 5% platform fee</li>
                </ul>
                <p className="text-muted-foreground">
                  Your rate is locked at the moment each entry is paid.
                </p>
              </div>
            </SheetContent>
          </Sheet>
        </div>
        <div className="flex h-32 items-end gap-1">
          {data.monthly.map((m: any) => (
            <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
              <div
                className="w-full rounded-t bg-primary/70"
                style={{ height: `${Math.max(4, (m.net / maxNet) * 100)}%` }}
                title={`${m.month}: ${rm(m.net)}`}
              />
              <div className="text-[9px] text-muted-foreground">{m.month.slice(5)}</div>
            </div>
          ))}
          {data.monthly.length === 0 && (
            <div className="flex-1 text-center text-xs text-muted-foreground">No earnings yet</div>
          )}
        </div>
      </Card>

      <Card className="p-4">
        <div className="text-sm">
          <span className="text-muted-foreground">Unbatched earnings: </span>
          <span className="font-semibold">{rm(data.unbatched_net_cents)}</span>
          <span className="text-muted-foreground"> · Pending payout: </span>
          <span className="font-semibold">{rm(data.pending_payout_cents)}</span>
        </div>
        <a
          href="/me/organizing/payouts"
          className="mt-2 inline-block text-xs text-primary underline"
        >
          View all payouts →
        </a>
      </Card>
    </div>
  );
}
