import * as React from "react";
import { Heading, Text } from "@react-email/components";
import { AuthEmailShell, AuthPrimaryButton, authStyles as s } from "./_auth-shell";

interface SignupEmailProps {
  siteName: string;
  siteUrl: string;
  recipient: string;
  confirmationUrl: string;
}

export const SignupEmail = ({
  siteName,
  recipient,
  confirmationUrl,
}: SignupEmailProps) => (
  <AuthEmailShell
    preview={`Confirm your email for ${siteName}`}
    eyebrow="Confirm your email"
  >
    <Heading style={s.h1}>Welcome to ILWIR Sports.</Heading>
    <Text style={s.text}>
      You're one tap away. Confirm <strong>{recipient}</strong> to activate
      your account and join the movement.
    </Text>
    <AuthPrimaryButton href={confirmationUrl} label="Verify email" />
    <Text style={s.textMuted}>
      If you didn't create an account, you can safely ignore this email.
    </Text>
  </AuthEmailShell>
);

export default SignupEmail;
