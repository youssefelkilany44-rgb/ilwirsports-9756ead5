/**
 * Shared shell for every ILWIR auth email. White body bg, ILWIR
 * brand row, eyebrow, headline, body slot, primary CTA, motto, footer.
 */
import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Link,
  Section,
  Text,
} from "@react-email/components";
import { Preview } from "./_preheader";
import { BRAND, authStyles as s } from "./_auth-styles";

export function AuthEmailShell({
  preview,
  eyebrow,
  children,
}: {
  preview: string;
  eyebrow: string;
  children: React.ReactNode;
}) {
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={s.body}>
        <Container style={s.container}>
          <Text style={s.brandRow}>{BRAND.name}</Text>
          <Section style={s.card}>
            <Text style={s.eyebrow}>{eyebrow}</Text>
            {children}
          </Section>
          <Text style={s.motto}>{BRAND.motto}</Text>
          <Text style={s.footer}>
            {BRAND.tagline}
            <br />
            <Link href={BRAND.url} style={s.footerLink}>
              ilwirsports.app
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export function AuthPrimaryButton({ href, label }: { href: string; label: string }) {
  return (
    <Section style={s.ctaSection}>
      <Button style={s.buttonPrimary} href={href}>
        {label}
      </Button>
    </Section>
  );
}

export function AuthDivider() {
  return <Hr style={s.divider} />;
}

export { BRAND, s as authStyles };
