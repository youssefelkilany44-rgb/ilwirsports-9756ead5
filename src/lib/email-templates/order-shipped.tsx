/**
 * Order shipped email — sent when a physical order transitions to `shipped`.
 * Shows carrier, tracking number, 1-click tracking URL, and order summary.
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
import { BRAND, styles as s, deepLink } from "./_styles";
import type { TemplateEntry } from "./registry";

export interface OrderShippedProps {
  orderId: string;
  customerName?: string;
  carrier?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  itemsSummary?: string | null;
}

const CTA_STYLE: React.CSSProperties = {
  display: "inline-block",
  backgroundColor: "#f59e0b",
  color: "#090d0e",
  fontWeight: 700,
  fontSize: "14px",
  padding: "12px 22px",
  borderRadius: "9999px",
  textDecoration: "none",
};

const OrderShipped: React.FC<OrderShippedProps> = ({
  orderId,
  customerName = "there",
  carrier,
  trackingNumber,
  trackingUrl,
  itemsSummary,
}) => {
  const shortRef = orderId.slice(0, 8).toUpperCase();
  const orderHref = deepLink(`/orders?order=${encodeURIComponent(orderId)}`);
  const safeTrackHref =
    trackingUrl && /^https?:\/\//i.test(trackingUrl) ? trackingUrl : null;

  return (
    <Html>
      <Head />
      <Preview>Your ILWIR order #{shortRef} is on the way</Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.eyebrow}>{BRAND.name} · SHIPPING UPDATE</Text>
          <Heading style={s.h1}>Your order is on the way</Heading>
          <Text style={s.text}>
            Salam {customerName}, your order <strong>#{shortRef}</strong> has been handed to the
            courier.
          </Text>

          <Section style={s.card}>
            {itemsSummary ? (
              <Text style={s.text}>
                <strong>Items:</strong> {itemsSummary}
              </Text>
            ) : null}
            {carrier ? (
              <Text style={s.text}>
                <strong>Carrier:</strong> {carrier}
              </Text>
            ) : null}
            {trackingNumber ? (
              <Text style={s.text}>
                <strong>Tracking number:</strong> {trackingNumber}
              </Text>
            ) : null}
          </Section>

          <Section style={{ marginTop: "20px" }}>
            {safeTrackHref ? (
              <Link href={safeTrackHref} style={CTA_STYLE}>
                Track your parcel
              </Link>
            ) : null}
            <Text style={{ ...s.text, fontSize: "13px", color: "#94a3b8", marginTop: "12px" }}>
              You can also view live status updates anytime in{" "}
              <Link href={orderHref} style={{ color: "#34d399", textDecoration: "underline" }}>
                My Orders
              </Link>
              .
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
};

export const template: TemplateEntry = {
  component: OrderShipped,
  subject: (data) =>
    `Your ILWIR order #${String(data.orderId ?? "").slice(0, 8).toUpperCase()} has shipped`,
  displayName: "Order shipped",
  previewData: {
    orderId: "9383d36c-0000-0000-0000-000000000000",
    customerName: "Yusuf",
    carrier: "J&T Express",
    trackingNumber: "JT123456789MY",
    trackingUrl: "https://www.jtexpress.my/tracking/JT123456789MY",
    itemsSummary: "1 × ILWIR Obsidian Energy Kit (Size L)",
  },
};
