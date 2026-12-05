/**
 * Guest welcome email — sent after a stealth account is created following
 * a paid guest order. Includes a magic link to activate the account.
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

export interface GuestWelcomeProps {
  shippingName?: string;
  magicLink?: string;
  secureOrderLink?: boolean;
  needsEmailSignIn?: boolean;
  hasExistingAccount?: boolean;
}

const GuestWelcome: React.FC<GuestWelcomeProps> = ({
  shippingName = "there",
  magicLink,
  secureOrderLink = false,
  needsEmailSignIn = false,
  hasExistingAccount = false,
}) => {
  const href = magicLink ?? deepLink("/orders");
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>
        {secureOrderLink
          ? "Your paid ILWIR order is ready to view securely"
          : needsEmailSignIn || hasExistingAccount
            ? "Sign in to view your ILWIR order"
            : "Welcome to ILWIR — activate your account"}
      </Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.eyebrow}>{hasExistingAccount ? "Welcome back" : "Welcome to ILWIR"}</Text>
          <Heading as="h1" style={{ color: "#f7d774", margin: "6px 0 14px", fontSize: 22 }}>
            {secureOrderLink || needsEmailSignIn
              ? `Your order is ready, ${shippingName}.`
              : hasExistingAccount
                ? `As-Salāmu 'Alaykum, ${shippingName}.`
                : `Bismillah, ${shippingName}.`}
          </Heading>
          <Text style={s.text}>
            {secureOrderLink
              ? "Your order is available through a private receipt link. Open it to view; request a sign-in link from the receipt page whenever you need one."
              : needsEmailSignIn
                ? "Your order is ready. Sign in on ILWIR with this email to view your orders. If you have not set a password yet, choose Forgot password to set one."
                : hasExistingAccount
                  ? "You already have an ILWIR account under this email. Tap below to sign in and view your new order."
                  : "Your ILWIR account is ready. No password needed — tap below to activate and track your order."}
          </Text>
          <Section style={{ marginTop: 20 }}>
            <Link href={href} style={s.buttonPrimary}>
              {secureOrderLink
                ? "View order securely"
                : needsEmailSignIn || hasExistingAccount
                  ? "Sign in to view order"
                  : "Activate my account"}
            </Link>
          </Section>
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
  component: GuestWelcome,
  subject: (d: Record<string, any>) =>
    d?.secureOrderLink
      ? "Your ILWIR order is ready to view securely"
      : d?.needsEmailSignIn || d?.hasExistingAccount
        ? "Sign in to view your ILWIR order"
        : "Welcome to ILWIR — activate your account",
  displayName: "Guest welcome",
  previewData: {
    shippingName: "Yusuf",
    magicLink: "https://ilwirsports.app/auth/callback",
    hasExistingAccount: false,
  },
} satisfies TemplateEntry;

export default GuestWelcome;
