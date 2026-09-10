import * as React from 'react'
import { Section, Text } from '@react-email/components'
import { AuthDivider, AuthEmailShell, authStyles as s } from './_auth-shell'

interface ReauthenticationEmailProps {
  token: string
}

export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <AuthEmailShell
    preview="Your ILWIR verification code"
    eyebrow="Identity check"
  >
    <Text style={s.h1}>Confirm it&apos;s you</Text>
    <Text style={s.text}>Enter this code to confirm your identity.</Text>

    <Section style={s.ctaSection}>
      <Text style={s.codeBlock}>{token}</Text>
    </Section>

    <AuthDivider />

    <Text style={s.textMuted}>
      This code expires shortly. Never share it with anyone — ILWIR staff will
      never ask you for it.
    </Text>
    <Text style={s.textMuted}>
      If you didn&apos;t request this, you can safely ignore this email.
    </Text>
  </AuthEmailShell>
)

export default ReauthenticationEmail
