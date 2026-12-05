/**
 * Cart: RECOVERY offer email template.
 * Sent 24h after cart abandonment (once per cart ever) with a single-use
 * 5% discount code and 48h expiry.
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
import { BRAND, styles as s } from "./_styles";
import type { TemplateEntry } from "./registry";

export interface CartRecoveryProps {
  productTitle: string;
  cartUrl: string;
  discountCode: string;
  discountPct: number;
  expiryHours: number;
  unsubscribeUrl: string;
}

const Email: React.FC<CartRecoveryProps> = ({
  productTitle,
  cartUrl,
  discountCode,
  discountPct,
  expiryHours,
  unsubscribeUrl,
}) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`Your ${productTitle} is waiting — ${discountPct}% off inside.`}</Preview>
    <Body style={s.body}>
      <Container style={s.container}>
        <Text style={s.eyebrow}>Still in your cart</Text>
        <Heading as="h1" style={s.h1}>
          {`${productTitle} is waiting.`}
        </Heading>
        <Text style={s.text}>
          {`Your item is saved and ready to ship. Complete your order within ${expiryHours} hours and take ${discountPct}% off with this single-use code:`}
        </Text>
        <Section style={s.card}>
          <Text style={s.metaRow}>
            {`${discountPct}% off · expires in ${expiryHours}h`}
          </Text>
          <Text
            style={{
              ...s.metaValue,
              fontSize: "22px",
              letterSpacing: "0.1em",
              fontFamily: "monospace",
              color: "#f7d774",
              margin: 0,
            }}
          >
            {discountCode}
          </Text>
        </Section>
        <Section style={{ marginTop: 24 }}>
          <Link href={cartUrl} style={s.buttonPrimary}>
            Complete your order
          </Link>
        </Section>
        <Text style={s.footer}>{BRAND.signature}</Text>
        <Text style={s.motto}>
          {BRAND.motto} · {BRAND.url}
        </Text>
        <Text style={s.footer}>
          <Link href={unsubscribeUrl} style={{ color: "rgba(180,200,190,0.6)" }}>
            Manage alerts or unsubscribe
          </Link>
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `Your ${d?.productTitle ?? "ILWIR cart"} is waiting — ${d?.discountPct ?? 5}% off inside`,
  displayName: "Cart · Recovery offer",
  previewData: {
    productTitle: "ILWIR Home Kit 2026",
    cartUrl: "https://ilwirsports.app/cart",
    discountCode: "COMEBACK-7K9M2P",
    discountPct: 5,
    expiryHours: 48,
    unsubscribeUrl: "https://ilwirsports.app/account/notifications",
  },
} satisfies TemplateEntry;

export default Email;
