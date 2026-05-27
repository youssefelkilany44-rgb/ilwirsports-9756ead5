import * as React from "react";
import { Heading, Text } from "@react-email/components";
import { AuthEmailShell, AuthPrimaryButton, authStyles as s } from "./_auth-shell";

interface MagicLinkEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export const MagicLinkEmail = ({
  siteName,
  confirmationUrl,
}: MagicLinkEmailProps) => (
  <AuthEmailShell
    preview={`Your sign-in link for ${siteName}`}
    eyebrow="Sign-in link"
  >
    <Heading style={s.h1}>One tap to step inside.</Heading>
    <Text style={s.text}>
      Use the secure link below to sign in to {siteName}. The link expires
      shortly and can only be used once.
    </Text>
    <AuthPrimaryButton href={confirmationUrl} label="Sign in" />
    <Text style={s.textMuted}>
      If you didn't request this, you can safely ignore this email.
    </Text>
  </AuthEmailShell>
);

export default MagicLinkEmail;
