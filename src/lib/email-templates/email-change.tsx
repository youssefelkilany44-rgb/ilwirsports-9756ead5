import * as React from "react";
import { Heading, Link, Text } from "@react-email/components";
import { AuthEmailShell, AuthPrimaryButton, authStyles as s } from "./_auth-shell";

interface EmailChangeEmailProps {
  siteName: string;
  // oldEmail is the user's current address (HookData.OldEmail). For the
  // NEW-recipient half of a secure email_change fanout, `email` equals the
  // recipient (NEW), so the "from" line must render oldEmail to read
  // "from OLD to NEW" instead of "from NEW to NEW".
  oldEmail: string;
  email: string;
  newEmail: string;
  confirmationUrl: string;
}

export const EmailChangeEmail = ({
  siteName,
  oldEmail,
  newEmail,
  confirmationUrl,
}: EmailChangeEmailProps) => (
  <AuthEmailShell
    preview={`Confirm your email change for ${siteName}`}
    eyebrow="Email change"
  >
    <Heading style={s.h1}>Confirm your new email.</Heading>
    <Text style={s.text}>
      You asked to change your {siteName} address from{" "}
      <Link href={`mailto:${oldEmail}`} style={s.link}>
        {oldEmail}
      </Link>{" "}
      to{" "}
      <Link href={`mailto:${newEmail}`} style={s.link}>
        {newEmail}
      </Link>
      . Confirm below to make the switch.
    </Text>
    <AuthPrimaryButton href={confirmationUrl} label="Confirm change" />
    <Text style={s.textMuted}>
      If you didn't request this, secure your account immediately.
    </Text>
  </AuthEmailShell>
);

export default EmailChangeEmail;
