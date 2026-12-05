/**
 * Refund-reversal-failure admin alert.
 *
 * Sent (rate-limited via idempotencyKey = reversal-fail-<orderId>) when a
 * refund completed but `create_order_refund_reversal` failed to write the
 * negative commission row — meaning organizer_earnings may overstate until
 * the reversal is replayed manually.
 */
import * as React from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Section,
  Text,
} from "@react-email/components";
import { Preview } from "./_preheader";
import type { TemplateEntry } from "./registry";

export interface ReversalFailureAlertProps {
  orderId: string;
  paymentId?: string;
  reason?: string;
  adminUrl?: string;
}

const Email: React.FC<ReversalFailureAlertProps> = ({
  orderId,
  paymentId = "—",
  reason = "unknown",
  adminUrl = "https://ilwirsports.app/admin",
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Refund reversal failed for order {orderId.slice(0, 8)}</Preview>
    <Body style={{ backgroundColor: "#ffffff", fontFamily: "Arial, sans-serif", margin: 0 }}>
      <Container style={{ padding: "24px", maxWidth: 560 }}>
        <Heading style={{ color: "#b91c1c", fontSize: 20, margin: 0 }}>
          Refund reversal failed
        </Heading>
        <Text style={{ marginTop: 16, color: "#111827", fontSize: 14, lineHeight: 1.6 }}>
          An order was refunded, but the commission-reversal write did not land. Organizer earnings
          may overstate until this is replayed.
        </Text>
        <Section
          style={{
            marginTop: 16,
            padding: 16,
            borderRadius: 10,
            background: "#fef2f2",
            border: "1px solid #fecaca",
          }}
        >
          <Text style={{ margin: 0, fontSize: 13, color: "#7f1d1d" }}>
            <strong>Order:</strong> {orderId}
          </Text>
          <Text style={{ margin: "6px 0 0", fontSize: 13, color: "#7f1d1d" }}>
            <strong>Payment:</strong> {paymentId}
          </Text>
          <Text style={{ margin: "6px 0 0", fontSize: 13, color: "#7f1d1d" }}>
            <strong>Reason:</strong> {reason}
          </Text>
        </Section>
        <Text style={{ marginTop: 20, fontSize: 13 }}>
          <Link href={adminUrl} style={{ color: "#b91c1c", fontWeight: 600 }}>
            Open admin console →
          </Link>
        </Text>
        <Text style={{ marginTop: 24, fontSize: 11, color: "#6b7280" }}>
          You are receiving this because you are an ILWIR admin. Opt out in Profile → Notifications
          → Refund alerts.
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `[ILWIR] Refund reversal failed — order ${String(d.orderId ?? "").slice(0, 8)}`,
  displayName: "Reversal failure alert",
  previewData: {
    orderId: "00000000-0000-0000-0000-000000000abc",
    paymentId: "pay_123",
    reason: "RPC timeout",
    adminUrl: "https://ilwirsports.app/admin",
  },
} satisfies TemplateEntry;
