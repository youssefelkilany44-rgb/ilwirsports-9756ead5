import * as React from 'react'
import { Link, Text } from '@react-email/components'
import {
  AuthDivider,
  AuthEmailShell,
  AuthPrimaryButton,
  authStyles as s,
} from './_auth-shell'

interface SignupEmailProps {
  siteName: string
  siteUrl: string
  recipient: string
  confirmationUrl: string
}

export const SignupEmail = ({
  siteName,
  siteUrl,
  recipient,
  confirmationUrl,
}: SignupEmailProps) => (
  <AuthEmailShell
    preview={`Confirm your email for ${siteName}`}
    eyebrow="Account verification"
  >
    <Text style={s.h1}>Confirm your email</Text>
    <Text style={s.text}>
      Welcome to{' '}
      <Link href={siteUrl} style={s.link}>
        {siteName}
      </Link>
      . Confirm <strong>{recipient}</strong> to activate your account.
    </Text>

    <AuthPrimaryButton href={confirmationUrl} label="Verify email" />

    <AuthDivider />

    <Text style={s.textMuted}>
      Button not working? Paste this link into your browser:
      <br />
      <Link href={confirmationUrl} style={s.link}>
        {confirmationUrl}
      </Link>
    </Text>
    <Text style={s.textMuted}>
      If you didn&apos;t create an account, you can safely ignore this email.
    </Text>
  </AuthEmailShell>
)

export default SignupEmail
