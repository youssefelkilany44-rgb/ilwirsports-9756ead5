/**
 * Membership receipt template — fires on activation and on each renewal charge.
 * Also reused for the T-3 renewal reminder via `mode` ("receipt" | "reminder-renew" | "reminder-end").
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

export interface MembershipReceiptProps {
  mode?:
    | "receipt"
    | "reminder-renew"
    | "reminder-end"
    | "reminder-gift"
    | "gift"
    | "trial";
  gifterName?: string;
  tierLabel?: string;
  amountFormatted?: string;
  cycleLabel?: string;
  periodStart?: string;
  periodEnd?: string;
  reference?: string;
}

const MembershipReceipt: React.FC<MembershipReceiptProps> = ({
  mode = "receipt",
  gifterName = "",
  tierLabel = "ILWIR",
  amountFormatted = "—",
  cycleLabel = "Monthly",
  periodStart = "—",
  periodEnd = "—",
  reference = "—",
}) => {
  const isReminderRenew = mode === "reminder-renew";
  const isReminderEnd = mode === "reminder-end";
  const isReminderGift = mode === "reminder-gift";
  const isTrial = mode === "trial";
  const isGift = mode === "gift" || isTrial || isReminderGift;

  const eyebrow = isTrial
    ? "Free trial"
    : mode === "gift"
      ? "Membership gift"
      : isReminderGift || isReminderEnd
        ? "Membership ending soon"
        : isReminderRenew
          ? "Renewal reminder"
          : "Receipt";

  const title = isTrial
    ? `Your ${tierLabel} free trial has started`
    : mode === "gift"
      ? `${tierLabel} was gifted to you`
      : isReminderGift
        ? `Your ${tierLabel} membership ends in 3 days`
        : isReminderRenew
          ? `Your ${tierLabel} renews in 3 days`
          : isReminderEnd
            ? `Your ${tierLabel} ends in 3 days`
            : `Thank you — ${tierLabel} is active`;

  const lead = isTrial
    ? `Runs until ${periodEnd}. No charge and no auto-renew.`
    : mode === "gift"
      ? `From ${gifterName || "the ILWIR team"}. Runs until ${periodEnd}. No charge and no auto-renew.`
      : isReminderGift
        ? `Ends ${periodEnd}. Nothing is charged when it ends.`
        : isReminderRenew
          ? `Your ILWIR ${tierLabel} renews on ${periodEnd} for ${amountFormatted}. No action needed.`
          : isReminderEnd
            ? `Your ILWIR ${tierLabel} ends on ${periodEnd}. Resubscribe anytime to keep your features.`
            : `Your ILWIR ${tierLabel} is active. A receipt copy is also saved in Billing.`;

  const ctaHref = deepLink("/membership/billing");
  const ctaLabel = isGift ? "View membership" : isReminderEnd ? "Resubscribe" : "View billing";

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{title}</Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.brandRow}>{BRAND.name}</Text>
          <Section style={s.card}>
            <Text style={s.eyebrow}>{eyebrow}</Text>
            <Heading style={s.h1}>{title}</Heading>
            <Text style={s.emphasis}>{lead}</Text>

            <hr style={s.divider} />

            <Text style={s.metaRow}>Tier</Text>
            <Text style={s.metaValue}>
              {tierLabel} · {cycleLabel}
            </Text>

            {isGift ? (
              <>
                <Text style={s.metaRow}>Runs until</Text>
                <Text style={s.metaValue}>{periodEnd}</Text>

                <Text style={s.metaRow}>Amount</Text>
                <Text style={s.metaValue}>No charge</Text>
              </>
            ) : (
              <>
                <Text style={s.metaRow}>Amount</Text>
                <Text style={s.metaValue}>{amountFormatted}</Text>

                <Text style={s.metaRow}>Billing period</Text>
                <Text style={s.metaValue}>
                  {periodStart} → {periodEnd}
                </Text>

                <Text style={s.metaRow}>Reference</Text>
                <Text style={s.metaValue}>{reference}</Text>
              </>
            )}

            <Section style={{ textAlign: "center", margin: "26px 0 6px" }}>
              <Link href={ctaHref} style={s.buttonPrimary}>
                {ctaLabel}
              </Link>
            </Section>
          </Section>
          <Text style={s.motto}>{BRAND.motto}</Text>
          <Text style={s.footer}>
            {BRAND.tagline}
            <br />
            <Link href={BRAND.url} style={{ color: "rgba(212,175,55,0.7)" }}>
              ilwirsports.app
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: MembershipReceipt,
  subject: (data: Record<string, any>) => {
    const tier = (data?.tierLabel as string) || "ILWIR";
    if (data?.mode === "trial") return `Your ${tier} free trial has started`;
    if (data?.mode === "gift") return `${tier} was gifted to you`;
    if (data?.mode === "reminder-gift") return `Your ${tier} membership ends in 3 days`;
    if (data?.mode === "reminder-renew") return `Your ${tier} renews in 3 days`;
    if (data?.mode === "reminder-end") return `Your ${tier} ends in 3 days`;
    return `Receipt — ${tier} is active`;
  },
  displayName: "Membership receipt / reminder",
  previewData: {
    mode: "receipt",
    tierLabel: "Pro",
    amountFormatted: "RM39.00",
    cycleLabel: "Monthly",
    periodStart: "16 Jun 2026",
    periodEnd: "16 Jul 2026",
    reference: "hitpay_rec_abc123",
  },
} satisfies TemplateEntry;
