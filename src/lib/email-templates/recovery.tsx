import * as React from 'react'
import { Link, Text } from '@react-email/components'
import {
  AuthDivider,
  AuthEmailShell,
  AuthPrimaryButton,
  authStyles as s,
} from './_auth-shell'

interface RecoveryEmailProps {
  siteName: string
  confirmationUrl: string
}

export const RecoveryEmail = ({
  siteName,
  confirmationUrl,
}: RecoveryEmailProps) => (
  <AuthEmailShell
    preview={`Reset your password for ${siteName}`}
    eyebrow="Password reset"
  >
    <Text style={s.h1}>Reset your password</Text>
    <Text style={s.text}>
      We received a request to reset the password for your {siteName} account.
      Choose a new one below. This link expires shortly.
    </Text>

    <AuthPrimaryButton href={confirmationUrl} label="Reset password" />

    <AuthDivider />

    <Text style={s.textMuted}>
      Button not working? Paste this link into your browser:
      <br />
      <Link href={confirmationUrl} style={s.link}>
        {confirmationUrl}
      </Link>
    </Text>
    <Text style={s.textMuted}>
      If you didn&apos;t request this, no changes have been made and you can
      ignore this email.
    </Text>
  </AuthEmailShell>
)

export default RecoveryEmail
