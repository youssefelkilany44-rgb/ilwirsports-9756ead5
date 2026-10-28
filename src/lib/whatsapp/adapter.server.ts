/**
 * 026 T052 — the one HTTP call this app makes to WhatsApp.
 *
 * The Cloud API request shape is fixed by Meta: a POST to
 * `/{version}/{phone-number-id}/messages` carrying a template name, a language
 * code and the ordered body parameters. This module builds exactly that and
 * turns every outcome into a small closed result — it never throws, so one
 * recipient can never fail a batch.
 *
 * It deliberately does not know about policy, opt-in or the cap, and it never
 * logs or returns the recipient number: the caller holds the number, and a
 * provider error body can echo it, so the result carries only a status code and
 * a classification.
 *
 * `fetchImpl` is injectable so the test can assert the exact request without a
 * network call.
 */
export type WhatsAppTemplate = {
  /** Template name as approved in the WhatsApp Business account, e.g. `session_review_request`. */
  name: string;
  /** BCP-47 language code of the approved translation, e.g. `en` or `ms`. */
  languageCode: string;
  /** Ordered body parameters: `{{1}}`, `{{2}}`, `{{3}}`. */
  parameters: readonly string[];
};

export type WhatsAppAdapterConfig = {
  phoneNumberId: string;
  accessToken: string;
  graphVersion: string;
};

export type WhatsAppAdapterFailure =
  | "unauthorized"
  | "rate_limited"
  | "rejected"
  | "server_error"
  | "network";

export type WhatsAppAdapterResult =
  | { ok: true; providerMessageId: string | null }
  | { ok: false; code: WhatsAppAdapterFailure; retryable: boolean; httpStatus: number | null };

const DEFAULT_GRAPH_VERSION = "v21.0";

/** Retry only what the provider says is worth retrying. */
const RETRYABLE: Record<WhatsAppAdapterFailure, boolean> = {
  unauthorized: false,
  rate_limited: true,
  rejected: false,
  server_error: true,
  network: true,
};

function failure(code: WhatsAppAdapterFailure, httpStatus: number | null): WhatsAppAdapterResult {
  return { ok: false, code, retryable: RETRYABLE[code], httpStatus };
}

function classify(status: number): WhatsAppAdapterFailure {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "server_error";
  return "rejected";
}

/** The Cloud API endpoint for one text-template message. */
export function whatsappMessagesUrl(config: WhatsAppAdapterConfig): string {
  const version = config.graphVersion.trim() || DEFAULT_GRAPH_VERSION;
  return `https://graph.facebook.com/${version}/${config.phoneNumberId}/messages`;
}

/** The request body Meta expects for a template with body parameters. */
export function whatsappTemplatePayload(to: string, template: WhatsAppTemplate) {
  return {
    messaging_product: "whatsapp" as const,
    recipient_type: "individual" as const,
    to,
    type: "template" as const,
    template: {
      name: template.name,
      language: { code: template.languageCode },
      components: [
        {
          type: "body" as const,
          parameters: template.parameters.map((text) => ({ type: "text" as const, text })),
        },
      ],
    },
  };
}

export async function sendWhatsAppTemplate(
  config: WhatsAppAdapterConfig,
  to: string,
  template: WhatsAppTemplate,
  fetchImpl: typeof fetch = fetch,
): Promise<WhatsAppAdapterResult> {
  let response: Response;
  try {
    response = await fetchImpl(whatsappMessagesUrl(config), {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(whatsappTemplatePayload(to, template)),
    });
  } catch {
    return failure("network", null);
  }

  if (!response.ok) return failure(classify(response.status), response.status);

  // A 2xx without a message id is still a send; the id is only used for status
  // callbacks, so its absence is not an error.
  try {
    const body = (await response.json()) as { messages?: { id?: string }[] };
    const id = body?.messages?.[0]?.id;
    return { ok: true, providerMessageId: typeof id === "string" && id ? id : null };
  } catch {
    return { ok: true, providerMessageId: null };
  }
}
