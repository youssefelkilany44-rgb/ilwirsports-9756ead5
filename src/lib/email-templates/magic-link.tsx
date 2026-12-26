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
  token?: string | null
}

export const MagicLinkEmail = ({
  siteName,
  confirmationUrl,
  token,
}: MagicLinkEmailProps) => (
  <AuthEmailShell
    preview={`Your sign-in code for ${siteName}`}
    eyebrow="Secure sign in"
  >
    <Text style={s.h1}>Your sign-in code</Text>
    <Text style={s.text}>
      Use the code below — or the button — to sign in to {siteName}. New here?
      The same code creates your account. It works once and expires shortly.
    </Text>

    {token ? (
      <>
        <Text
          style={{
            margin: '18px 0 6px',
            textAlign: 'center' as const,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
            fontSize: '34px',
            fontWeight: 700,
            letterSpacing: '10px',
            color: '#0f1f18',
            background: '#eef7f1',
            border: '1px solid #cfe3d6',
            borderRadius: '12px',
            padding: '14px 18px 14px 28px',
          }}
        >
          {token}
        </Text>
        <Text style={s.textMuted}>
          Type this 6-digit code on the sign-in page, or tap the button below.
        </Text>
      </>
    ) : null}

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
      If you didn&apos;t request this, you can safely ignore this email.
    </Text>
  </AuthEmailShell>
)

export default MagicLinkEmail
