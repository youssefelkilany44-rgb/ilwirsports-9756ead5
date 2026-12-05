/**
 * Abandoned payment reminder. Transactional: sent ONCE, ~25 minutes into the
 * 30-minute reservation, to the buyer who started a HitPay payment and did not
 * finish. The button opens the buyer's own HitPay payment page (valid until the
 * reservation ends). No discount, no invented urgency: the deadline is real.
 */
import * as React from "react";
import { Body, Container, Head, Heading, Html, Link, Section, Text } from "@react-email/components";
import { Preview } from "./_preheader";
import { BRAND, styles as s } from "./_styles";
import type { TemplateEntry } from "./registry";

export interface PaymentReminderProps {
  orderNumber: string;
  payUrl: string;
  totalFormatted?: string;
  minutesLeft?: number;
  customerName?: string;
}

const Email: React.FC<PaymentReminderProps> = ({ orderNumber, payUrl, totalFormatted, minutesLeft, customerName }) => {
  const left = Math.max(1, Math.round(minutesLeft ?? 5));
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{`Your ILWIR order is held for about ${left} more minutes.`}</Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.eyebrow}>Payment not finished</Text>
          <Heading as="h1" style={s.h1}>{`Your order is still held for you.`}</Heading>
          <Text style={s.text}>
            {`${customerName?.trim() ? `${customerName.trim()}, y` : "Y"}ou started paying for order #${orderNumber}${totalFormatted ? ` (${totalFormatted})` : ""} but the payment did not go through. We are holding your items for about ${left} more minutes. After that they return to the shelf.`}
          </Text>
          <Section style={{ marginTop: 24 }}>
            <Link href={payUrl} style={s.buttonPrimary}>Finish your payment</Link>
          </Section>
          <Text style={s.text}>
            {"If you already paid, or chose not to buy, you can ignore this email. It is a one-time reminder."}
          </Text>
          <Text style={s.footer}>{BRAND.signature}</Text>
          <Text style={s.motto}>{BRAND.motto} · {BRAND.url}</Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => `Your ILWIR order #${d?.orderNumber ?? ""} is still held, finish your payment`,
  displayName: "Order · Payment reminder",
  previewData: {
    orderNumber: "36D08D7F",
    payUrl: "https://securecheckout.hit-pay.com/payment-request/example",
    totalFormatted: "RM 49.00",
    minutesLeft: 5,
    customerName: "Aisha",
  },
} satisfies TemplateEntry;

export default Email;
