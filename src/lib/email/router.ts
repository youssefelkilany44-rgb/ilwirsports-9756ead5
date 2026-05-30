/**
 * ILWIR Email Router — provider separation enforcement.
 *
 * ARCHITECTURE
 *   Auth emails       → Resend            (auth.ilwirsports.app)
 *   Transactional     → Lovable Emails    (mail.ilwirsports.app)
 *
 * INVARIANTS (enforced at runtime, will throw)
 *   1. Auth-category mail MUST NOT use the mail.* subdomain.
 *   2. Transactional-category mail MUST NOT use the auth.* subdomain.
 *   3. Auth mail is delivered via Supabase Auth's configured SMTP
 *      (Resend) — application code does not send auth mail directly.
 *   4. Transactional mail is delivered via Lovable Emails only.
 *
 * Any cross-routing attempt throws `EmailRoutingError` and is logged
 * so the Admin → Email Health dashboard can surface the violation.
 */

export const AUTH_DOMAIN = "auth.ilwirsports.app" as const;
export const MAIL_DOMAIN = "mail.ilwirsports.app" as const;

export const AUTH_FROM = `noreply@${AUTH_DOMAIN}` as const;
export const MAIL_FROM = `noreply@${MAIL_DOMAIN}` as const;

export type EmailCategory = "auth" | "transactional";
export type EmailProvider = "resend" | "lovable";

/** Templates that may ONLY be sent through Resend on auth.ilwirsports.app */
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

/** Templates that may ONLY be sent through Lovable Emails on mail.ilwirsports.app */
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
  "mvp-announcement",
  "ramadan-adjustment",
  "club-invitation",
  "tournament-invitation",
  "store-order",
  "payment-confirmation",
  "weekly-summary",
  "admin-announcement",
]);

export class EmailRoutingError extends Error {
  readonly code = "EMAIL_ROUTING_VIOLATION";
  constructor(
    message: string,
    readonly details: {
      template: string;
      expectedProvider: EmailProvider;
      expectedDomain: string;
      attemptedProvider?: EmailProvider;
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
  // Unknown templates default to transactional but we surface a warning.
  // Add to one of the sets above to make routing explicit.
  console.warn(
    `[email-router] Unknown template "${templateName}" — defaulting to transactional. ` +
      `Register it in AUTH_TEMPLATES or TRANSACTIONAL_TEMPLATES in src/lib/email/router.ts.`,
  );
  return "transactional";
}

export function providerFor(category: EmailCategory): EmailProvider {
  return category === "auth" ? "resend" : "lovable";
}

export function domainFor(category: EmailCategory): string {
  return category === "auth" ? AUTH_DOMAIN : MAIL_DOMAIN;
}

export function fromAddressFor(category: EmailCategory): string {
  return category === "auth" ? AUTH_FROM : MAIL_FROM;
}

/**
 * Throws EmailRoutingError if the (template, from, provider) tuple violates
 * the dual-domain contract. Call this at every send site — both the
 * Lovable transactional route and any auth-mail integration code.
 */
export function assertRouting(input: {
  templateName: string;
  fromAddress?: string;
  provider: EmailProvider;
}): void {
  const expectedCategory = categoryFor(input.templateName);
  const expectedProvider = providerFor(expectedCategory);
  const expectedDomain = domainFor(expectedCategory);

  if (input.provider !== expectedProvider) {
    const err = new EmailRoutingError(
      `Template "${input.templateName}" must be sent via ${expectedProvider}, got ${input.provider}.`,
      {
        template: input.templateName,
        expectedProvider,
        expectedDomain,
        attemptedProvider: input.provider,
        attemptedDomain: input.fromAddress?.split("@")[1],
      },
    );
    console.error("[email-router] routing violation", err.details);
    throw err;
  }

  if (input.fromAddress) {
    const fromDomain = input.fromAddress.split("@")[1]?.toLowerCase();
    const allowedDomain = expectedDomain.toLowerCase();
    if (fromDomain !== allowedDomain) {
      const err = new EmailRoutingError(
        `Template "${input.templateName}" must be sent from @${expectedDomain}, got ${input.fromAddress}.`,
        {
          template: input.templateName,
          expectedProvider,
          expectedDomain,
          attemptedProvider: input.provider,
          attemptedDomain: fromDomain,
        },
      );
      console.error("[email-router] routing violation", err.details);
      throw err;
    }
  }
}

/**
 * Convenience: derive the canonical From address + provider for a template.
 * Use this in higher-level helpers when you want the router to be the
 * single source of truth.
 */
export function resolveSender(templateName: string): {
  category: EmailCategory;
  provider: EmailProvider;
  domain: string;
  from: string;
} {
  const category = categoryFor(templateName);
  return {
    category,
    provider: providerFor(category),
    domain: domainFor(category),
    from: fromAddressFor(category),
  };
}
