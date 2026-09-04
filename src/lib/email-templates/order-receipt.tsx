/**
 * Order receipt email — sent after a paid order (guest or member).
 * Includes a magic link so guests can log in and track the order.
 */
import * as React from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { BRAND, styles as s, deepLink } from "./_styles";
import type { TemplateEntry } from "./registry";

export interface OrderReceiptProps {
  orderId: string;
  totalFormatted?: string;
  currency?: string;
  itemsSummary?: string;
  shippingName?: string;
  magicLink?: string;
  isGuest?: boolean;
}

const OrderReceipt: React.FC<OrderReceiptProps> = ({
  orderId,
  totalFormatted = "—",
  currency = "MYR",
  itemsSummary = "Your ILWIR order",
  shippingName = "there",
  magicLink,
  isGuest = false,
}) => {
  const trackHref = magicLink ?? deepLink("/orders");
  const shortRef = orderId.slice(0, 8).toUpperCase();
  const curUpper = (currency || "MYR").toUpperCase();
  const displayTotal =
    totalFormatted !== "—" && totalFormatted.includes(curUpper)
      ? totalFormatted
      : totalFormatted !== "—"
        ? `${curUpper} ${totalFormatted}`
        : "—";

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>
        Bismillah — order {shortRef} confirmed · {displayTotal}
      </Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.eyebrow}>Order confirmed</Text>
          <Heading as="h1" style={{ color: "#f7d774", margin: "6px 0 14px", fontSize: 22 }}>
            Alhamdulillah, {shippingName}.
          </Heading>
          <Text style={s.text}>
            Your ILWIR order <b style={{ color: "#f7d774" }}>#{shortRef}</b> is in. We'll ship it
            soon and email you tracking as soon as it moves.
          </Text>

          <Section style={s.card}>
            <Text style={s.eyebrow}>Summary</Text>
            <Text style={s.text}>{itemsSummary}</Text>
            <Text style={s.emphasis}>
              Total · {displayTotal}
            </Text>
          </Section>

          {isGuest && magicLink ? (
            <Section style={{ marginTop: 24 }}>
              <Text style={s.text}>
                We've set up an ILWIR account for you so you can track this order. Tap the button
                below — no password required.
              </Text>
              <Link href={trackHref} style={s.buttonPrimary}>
                Track my order
              </Link>
            </Section>
          ) : (
            <Section style={{ marginTop: 24 }}>
              <Link href={trackHref} style={s.buttonPrimary}>
                View order
              </Link>
            </Section>
          )}

          <Text style={s.footer}>{BRAND.signature}</Text>
          <Text style={s.motto}>
            {BRAND.motto} · {BRAND.url}
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: OrderReceipt,
  subject: (d: Record<string, any>) =>
    `ILWIR order #${String(d?.orderId ?? "")
      .slice(0, 8)
      .toUpperCase()} confirmed`,
  displayName: "Order receipt",
  previewData: {
    orderId: "00000000-0000-0000-0000-000000000000",
    totalFormatted: "129.00",
    currency: "MYR",
    itemsSummary: "ILWIR Home Kit × 1",
    shippingName: "Yusuf",
    isGuest: true,
    magicLink: "https://ilwirsports.app/auth/callback",
  },
} satisfies TemplateEntry;

export default OrderReceipt;
