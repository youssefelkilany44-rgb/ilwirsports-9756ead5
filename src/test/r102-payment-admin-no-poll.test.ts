import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const admin = "src/components/admin/payments/";
const files = ["TelemetryHeader.tsx","TransactionStream.tsx","SecretCards.tsx","PaymentRecoveryOverview.tsx","ManualReviewQueue.tsx"];
describe("R102 payment administration is event-driven", () => {
 it.each(files)("does not perform recurring query polling in %s", file => {
  const source=readFileSync(admin+file,"utf8");
  expect(source.match(/refetchInterval:[^\n,]+/g)??[]).toEqual(["refetchInterval: false"]);
 });
 it("does not rerender the command center on a clock timer",()=>{
  expect(readFileSync(admin+"TelemetryHeader.tsx","utf8")).not.toContain("setInterval(");
 });
});
