import * as React from 'react'
import { Link, Text } from '@react-email/components'
import {
  AuthDivider,
  AuthEmailShell,
  AuthPrimaryButton,
  authStyles as s,
} from './_auth-shell'

interface EmailChangeEmailProps {
  siteName: string
  // oldEmail is the user's current address (HookData.OldEmail). For the
  // NEW-recipient half of a secure email_change fanout, `email` equals the
  // recipient (NEW), so the "from" line must render oldEmail to read
  // "from OLD to NEW" instead of "from NEW to NEW".
  oldEmail: string
  email: string
  newEmail: string
  confirmationUrl: string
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
    <Text style={s.h1}>Confirm your email change</Text>
    <Text style={s.text}>
      You asked to change the email on your {siteName} account from{' '}
      <strong>{oldEmail}</strong> to <strong>{newEmail}</strong>.
    </Text>

    <AuthPrimaryButton href={confirmationUrl} label="Confirm change" />

    <AuthDivider />

    <Text style={s.textMuted}>
      Button not working? Paste this link into your browser:
      <br />
      <Link href={confirmationUrl} style={s.link}>
        {confirmationUrl}
      </Link>
    </Text>
    <Text style={s.textMuted}>
      If you didn&apos;t request this change, secure your account immediately.
    </Text>
  </AuthEmailShell>
)

export default EmailChangeEmail
