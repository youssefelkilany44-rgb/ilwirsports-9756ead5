/**
 * ILWIR Email Router — single-domain policy.
 *
 * ARCHITECTURE
 *   ALL email (auth + transactional) → Lovable Emails on updates.ilwirsports.app (MAIL_DOMAIN)
 *
 * Auth emails are delivered by Supabase Auth via the Lovable auth webhook
 * (`/lovable/email/auth/webhook`); transactional emails go through the
 * pgmq queue + `process-email-queue` dispatcher. Both use the same verified
 * sender domain so SPF/DKIM/DMARC alignment is uniform.
 *
 * The `assertRouting` / `categoryFor` helpers are retained for callers that
 * want to label sends by category (auth vs transactional) for analytics and
 * to keep the existing call-site contract, but they no longer enforce a
 * dual-domain split.
 */

export const MAIL_DOMAIN = "updates.ilwirsports.app" as const;
export const MAIL_FROM = `noreply@${MAIL_DOMAIN}` as const;

export type EmailCategory = "auth" | "transactional";
export type EmailProvider = "lovable";

/** Auth-category templates (rendered by the auth webhook). */
export const AUTH_TEMPLATES = new Set<string>([
  "signup",
  "magic-link",
  "recovery",
  "invite",
  "email-change",
  "reauthentication",
  "otp",
  "password-reset",
  "security-notification",
]);

/** Transactional/app templates (sent via the queue dispatcher). */
export const TRANSACTIONAL_TEMPLATES = new Set<string>([
  "session-confirmation",
  "session-prep",
  "session-arrival",
  "check-in-open",
  "session-thank-you",
  "session-cancelled",
  "session-rescheduled",
  "venue-update",
  "weather-alert",
  "host-announcement",
  "ramadan-adjustment",
  "reversal-failure-alert",
  "ops-job-monitor-alert",
  "order-receipt",
  "order-shipped",
  "payment-reminder",
  "product-review-request",
  "guest-welcome",
  "wishlist-back-in-stock",
  "wishlist-price-drop",
  "wishlist-low-stock",
  // Spec 023 review reminders (session-review/reminders.server.ts -> sendTransactionalEmailServer).
  // Registered so categoryFor() classifies them without the "unknown template" warning.
  "session-review-host",
  "session-review-player",
  "session-review-headsup",
  "article-agent-weekly",
]);

export class EmailRoutingError extends Error {
  readonly code = "EMAIL_ROUTING_VIOLATION";
  constructor(
    message: string,
    readonly details: {
      template: string;
      expectedProvider: EmailProvider;
      expectedDomain: string;
      attemptedProvider?: string;
      attemptedDomain?: string;
    },
  ) {
    super(message);
    this.name = "EmailRoutingError";
  }
}

export function categoryFor(templateName: string): EmailCategory {
  if (AUTH_TEMPLATES.has(templateName)) return "auth";
  if (TRANSACTIONAL_TEMPLATES.has(templateName)) return "transactional";
  console.warn(
    `[email-router] Unknown template "${templateName}" — defaulting to transactional. ` +
      `Register it in AUTH_TEMPLATES or TRANSACTIONAL_TEMPLATES in src/lib/email/router.ts.`,
  );
  return "transactional";
}

export function providerFor(_category: EmailCategory): EmailProvider {
  return "lovable";
}

export function domainFor(_category: EmailCategory): string {
  return MAIL_DOMAIN;
}

export function fromAddressFor(_category: EmailCategory): string {
  return MAIL_FROM;
}

/**
 * Verifies that a (template, from, provider) tuple matches the single-domain
 * policy. Throws EmailRoutingError if a caller tries to send from any domain
 * other than updates.ilwirsports.app or via any provider other than "lovable".
 */
export function assertRouting(input: {
  templateName: string;
  fromAddress?: string;
  provider: string;
}): void {
  if (input.provider !== "lovable") {
    const err = new EmailRoutingError(
      `Template "${input.templateName}" must be sent via lovable, got ${input.provider}.`,
      {
        template: input.templateName,
        expectedProvider: "lovable",
        expectedDomain: MAIL_DOMAIN,
        attemptedProvider: input.provider,
        attemptedDomain: input.fromAddress?.split("@")[1],
      },
    );
    console.error("[email-router] routing violation", err.details);
    throw err;
  }

  if (input.fromAddress) {
    const fromDomain = input.fromAddress.split("@")[1]?.toLowerCase();
    if (fromDomain !== MAIL_DOMAIN.toLowerCase()) {
      const err = new EmailRoutingError(
        `Template "${input.templateName}" must be sent from @${MAIL_DOMAIN}, got ${input.fromAddress}.`,
        {
          template: input.templateName,
          expectedProvider: "lovable",
          expectedDomain: MAIL_DOMAIN,
          attemptedProvider: input.provider,
          attemptedDomain: fromDomain,
        },
      );
      console.error("[email-router] routing violation", err.details);
      throw err;
    }
  }
}

export function resolveSender(templateName: string): {
  category: EmailCategory;
  provider: EmailProvider;
  domain: string;
  from: string;
} {
  const category = categoryFor(templateName);
  return {
    category,
    provider: "lovable",
    domain: MAIL_DOMAIN,
    from: MAIL_FROM,
  };
}
