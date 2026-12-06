import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrderEmailStatus, type ReceiptLog } from "@/components/admin/OrderEmailStatus";

const html = (receiptLog: ReceiptLog) =>
  renderToStaticMarkup(
    <OrderEmailStatus
      delivery={{ state: "ready", jobs: [] }}
      receiptLog={receiptLog}
      orderStatus="paid"
      isGuest={false}
      isFetching={false}
      checkedAt={Date.now()}
      onRefresh={async () => "ready"}
      onRetry={() => {}}
      retryPending={false}
    />,
  );

describe("free-claim receipt log on the order email panel", () => {
  it("shows a sent receipt", () => {
    const out = html({ state: "ready", rows: [{ status: "sent", created_at: "2026-12-05T08:00:00Z" }] });
    expect(out).toContain("Receipt sent");
  });
  it("says so when none is recorded, and when the log is unreadable", () => {
    expect(html({ state: "ready", rows: [] })).toContain("No receipt is recorded");
    expect(html({ state: "unavailable", rows: [] })).toContain("could not be read");
  });
  it("paid orders show no free-claim block", () => {
    expect(html({ state: "not_applicable", rows: [] })).not.toContain("free-claim-receipt-log");
  });
});
