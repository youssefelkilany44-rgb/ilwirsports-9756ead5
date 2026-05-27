import * as React from "react";
import { Heading, Text } from "@react-email/components";
import { AuthEmailShell, authStyles as s } from "./_auth-shell";

interface ReauthenticationEmailProps {
  token: string;
}

export const ReauthenticationEmail = ({
  token,
}: ReauthenticationEmailProps) => (
  <AuthEmailShell
    preview="Your ILWIR Sports verification code"
    eyebrow="Verification code"
  >
    <Heading style={s.h1}>Confirm it's you.</Heading>
    <Text style={s.text}>Use the code below to confirm your identity:</Text>
    <div style={{ textAlign: "center", margin: "8px 0" }}>
      <span style={s.codeBlock}>{token}</span>
    </div>
    <Text style={s.textMuted}>
      This code expires shortly. If you didn't request it, you can safely
      ignore this email.
    </Text>
  </AuthEmailShell>
);

export default ReauthenticationEmail;
