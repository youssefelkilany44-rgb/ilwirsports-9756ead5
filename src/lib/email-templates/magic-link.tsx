import * as React from 'react'
import { Link, Text } from '@react-email/components'
import {
  AuthDivider,
  AuthEmailShell,
  AuthPrimaryButton,
  authStyles as s,
} from './_auth-shell'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
}

export const MagicLinkEmail = ({
  siteName,
  confirmationUrl,
}: MagicLinkEmailProps) => (
  <AuthEmailShell
    preview={`Your login link for ${siteName}`}
    eyebrow="Secure sign in"
  >
    <Text style={s.h1}>Your login link</Text>
    <Text style={s.text}>
      Use the link below to sign in to {siteName}. It works once and expires
      shortly.
    </Text>

    <AuthPrimaryButton href={confirmationUrl} label="Sign in" />

    <AuthDivider />

    <Text style={s.textMuted}>
      Button not working? Paste this link into your browser:
      <br />
      <Link href={confirmationUrl} style={s.link}>
        {confirmationUrl}
      </Link>
    </Text>
    <Text style={s.textMuted}>
      If you didn&apos;t request this link, you can safely ignore this email.
    </Text>
  </AuthEmailShell>
)

export default MagicLinkEmail
