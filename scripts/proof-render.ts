import { render } from "@react-email/components";
import * as React from "react";
import { template } from "@/lib/email-templates/membership-receipt";

async function go(mode: string) {
  const html = await render(
    React.createElement(template.component, {
      mode,
      tierLabel: "ILWIR Pro",
      amountFormatted: "RM 39.00",
      cycleLabel: "Monthly",
      periodStart: "16 Jun 2026",
      periodEnd: "16 Jul 2026",
      reference: "hp_proof-activation-1781638957637",
    }),
    { plainText: true },
  );
  console.log(`--- ${mode} (plain text) ---\n${html}\n`);
  console.log(
    `subject: ${typeof template.subject === "function" ? template.subject({ mode, tierLabel: "ILWIR Pro" }) : template.subject}\n`,
  );
}
await go("receipt");
await go("reminder-renew");
await go("reminder-end");
