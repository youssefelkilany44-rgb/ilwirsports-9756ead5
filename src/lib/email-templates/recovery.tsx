import * as React from "react";
import { Heading, Text } from "@react-email/components";
import { AuthEmailShell, AuthPrimaryButton, authStyles as s } from "./_auth-shell";

interface RecoveryEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export const RecoveryEmail = ({
  siteName,
  confirmationUrl,
}: RecoveryEmailProps) => (
  <AuthEmailShell
    preview={`Reset your password for ${siteName}`}
    eyebrow="Password reset"
  >
    <Heading style={s.h1}>Reset your password.</Heading>
    <Text style={s.text}>
      We received a request to reset the password for your {siteName}{" "}
      account. Tap below to choose a new one.
    </Text>
    <AuthPrimaryButton href={confirmationUrl} label="Set new password" />
    <Text style={s.textMuted}>
      If you didn't request a reset, you can safely ignore this email — your
      password won't change.
    </Text>
  </AuthEmailShell>
);

export default RecoveryEmail;
