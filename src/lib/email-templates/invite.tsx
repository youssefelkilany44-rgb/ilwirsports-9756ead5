import * as React from 'react'
import { Link, Text } from '@react-email/components'
import {
  AuthDivider,
  AuthEmailShell,
  AuthPrimaryButton,
  authStyles as s,
} from './_auth-shell'

interface InviteEmailProps {
  siteName: string
  siteUrl: string
  confirmationUrl: string
}

export const InviteEmail = ({
  siteName,
  siteUrl,
  confirmationUrl,
}: InviteEmailProps) => (
  <AuthEmailShell
    preview={`You've been invited to join ${siteName}`}
    eyebrow="Invitation"
  >
    <Text style={s.h1}>You&apos;ve been invited</Text>
    <Text style={s.text}>
      You&apos;ve been invited to join{' '}
      <Link href={siteUrl} style={s.link}>
        {siteName}
      </Link>
      . Accept below to set up your account.
    </Text>

    <AuthPrimaryButton href={confirmationUrl} label="Accept invitation" />

    <AuthDivider />

    <Text style={s.textMuted}>
      Button not working? Paste this link into your browser:
      <br />
      <Link href={confirmationUrl} style={s.link}>
        {confirmationUrl}
      </Link>
    </Text>
    <Text style={s.textMuted}>
      If you weren&apos;t expecting this invitation, you can safely ignore this
      email.
    </Text>
  </AuthEmailShell>
)

export default InviteEmail
