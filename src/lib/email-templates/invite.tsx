import * as React from "react";
import { Heading, Link, Text } from "@react-email/components";
import { AuthEmailShell, AuthPrimaryButton, authStyles as s } from "./_auth-shell";

interface InviteEmailProps {
  siteName: string;
  siteUrl: string;
  confirmationUrl: string;
}

export const InviteEmail = ({
  siteName,
  siteUrl,
  confirmationUrl,
}: InviteEmailProps) => (
  <AuthEmailShell
    preview={`You've been invited to ${siteName}`}
    eyebrow="You're invited"
  >
    <Heading style={s.h1}>Join the brotherhood.</Heading>
    <Text style={s.text}>
      You've been invited to join{" "}
      <Link href={siteUrl} style={s.link}>
        {siteName}
      </Link>
      . Accept below to create your account and step onto the pitch.
    </Text>
    <AuthPrimaryButton href={confirmationUrl} label="Accept invitation" />
    <Text style={s.textMuted}>
      If you weren't expecting this, you can safely ignore the email.
    </Text>
  </AuthEmailShell>
);

export default InviteEmail;
