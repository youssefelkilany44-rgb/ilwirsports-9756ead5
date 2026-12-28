import * as React from 'react'
import { render } from '@react-email/render'
import { EmailAPIError, sendLovableEmail } from '@lovable.dev/email-js'
import { TEMPLATES } from './registry'

// Server-only. Prefers Resend (RESEND_API_KEY) when configured. The legacy
// Lovable managed email API is only kept as a fallback for environments that
// still set LOVABLE_API_KEY and no Resend key.

export const SITE_NAME = "ILWIRSPORTS.APP"
// Legacy Lovable sender subdomain (kept exported for the marketing transport).
export const SENDER_DOMAIN = "updates.ilwirsports.app"
export const FROM_DOMAIN = "updates.ilwirsports.app"
// Resend-verified sending domain in the account that owns RESEND_API_KEY.
// (send.ilwirsports.app is verified in the support@ilwirsports.app account;
// auth.ilwirsports.app is verified in a different Resend account and the
// Worker's key cannot send from it - Resend returns 403 domain not verified.)
export const RESEND_FROM_DOMAIN = "send.ilwirsports.app"
export const RESEND_FROM = `${SITE_NAME} <noreply@${RESEND_FROM_DOMAIN}>`

export type SendTemplateEmailResult =
  | { sent: true }
  | { sent: false; reason: 'recipient_suppressed' }

export interface SendTemplateEmailOptions {
  templateData?: Record<string, any>
  /** Dedupes retries of the same logical send; defaults to a random UUID (no dedupe). */
  idempotencyKey?: string
  replyTo?: string
}

async function sendViaResend(args: {
  apiKey: string
  to: string
  subject: string
  html: string
  text: string
  idempotencyKey: string
  replyTo?: string
}): Promise<SendTemplateEmailResult> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${args.apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': args.idempotencyKey,
    },
    body: JSON.stringify({
      from: process.env['EMAIL_FROM']?.trim() || RESEND_FROM,
      to: [args.to],
      subject: args.subject,
      html: args.html,
      text: args.text,
      ...(args.replyTo ? { reply_to: args.replyTo } : {}),
    }),
  })
  let body: any = null
  try {
    body = await res.json()
  } catch {
    body = null
  }
  if (!res.ok) {
    const message = String(body?.message || body?.error || `HTTP ${res.status}`)
    if ((res.status === 403 || res.status === 422) && /suppress|blacklist|unsubscrib/i.test(message)) {
      return { sent: false, reason: 'recipient_suppressed' }
    }
    throw new Error(`Resend ${res.status}: ${message}`)
  }
  if (!body?.id) throw new Error('Resend returned no message id')
  return { sent: true }
}

/**
 * Renders a registered template and sends it. Uses Resend when
 * RESEND_API_KEY is configured (the Worker has it set on every deploy); the
 * Lovable managed API is a legacy fallback only.
 */
export async function sendTemplateEmail(
  templateName: string,
  to: string,
  options: SendTemplateEmailOptions = {}
): Promise<SendTemplateEmailResult> {
  const template = TEMPLATES[templateName]
  if (!template) {
    throw new Error(
      `Template '${templateName}' not found. Available: ${Object.keys(TEMPLATES).join(', ')}`
    )
  }

  // Template-level `to` takes precedence — notification templates always
  // send to their fixed address.
  const recipient = template.to || to
  if (!recipient) {
    throw new Error('Recipient is required (the template defines no fixed recipient)')
  }

  const templateData = options.templateData ?? {}
  const element = React.createElement(template.component, templateData)
  const html = await render(element)
  const text = await render(element, { plainText: true })
  const subject =
    typeof template.subject === 'function'
      ? template.subject(templateData)
      : template.subject

  const resendKey = process.env['RESEND_API_KEY']?.trim()
  if (resendKey) {
    return sendViaResend({
      apiKey: resendKey,
      to: recipient,
      subject,
      html,
      text,
      idempotencyKey: options.idempotencyKey || crypto.randomUUID(),
      replyTo: options.replyTo,
    })
  }

  const apiKey = process.env['LOVABLE_API_KEY']
  if (!apiKey) {
    throw new Error('Email transport is not configured: RESEND_API_KEY is missing')
  }

  try {
    await sendLovableEmail(
      {
        to: recipient,
        from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
        sender_domain: SENDER_DOMAIN,
        subject,
        html,
        text,
        purpose: 'transactional',
        label: templateName,
        idempotency_key: options.idempotencyKey || crypto.randomUUID(),
        reply_to: options.replyTo,
      },
      { apiKey, sendUrl: process.env['LOVABLE_SEND_URL'] }
    )
  } catch (error) {
    if (error instanceof EmailAPIError && error.code === 'recipient_suppressed') {
      return { sent: false, reason: 'recipient_suppressed' }
    }
    throw error
  }

  return { sent: true }
}
