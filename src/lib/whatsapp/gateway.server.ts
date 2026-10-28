/**
 * 026 T052 — the send gateway.
 *
 * The gateway owns the connector question: is a WhatsApp Business number linked
 * to this deployment at all? Until the owner links it (026 T057) the answer is
 * no, and every call returns `not_configured` without touching the network.
 * That is the normal state of this feature today, not an error.
 *
 * Env names (confirmed with the owner at T057):
 *   WHATSAPP_PHONE_NUMBER_ID  the Business number's Cloud API id
 *   WHATSAPP_ACCESS_TOKEN     a permanent system-user token
 *   WHATSAPP_GRAPH_VERSION    optional, defaults to v21.0
 *   WHATSAPP_WEBHOOK_VERIFY_TOKEN  only the receiver (T054) needs this
 *
 * Nothing here logs a recipient number or a message body, and the result never
 * carries either.
 */
import {
  sendWhatsAppTemplate,
  type WhatsAppAdapterConfig,
  type WhatsAppAdapterFailure,
  type WhatsAppTemplate,
} from "@/lib/whatsapp/adapter.server";

export type WhatsAppGatewayResult =
  | { status: "sent"; providerMessageId: string | null }
  | { status: "not_configured" }
  | { status: "failed"; code: WhatsAppAdapterFailure; retryable: boolean };

function env(name: string): string {
  const value = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return typeof value === "string" ? value.trim() : "";
}

/** The connector config, or null when any send-side value is missing. */
export function whatsappConnectorConfig(): WhatsAppAdapterConfig | null {
  const phoneNumberId = env("WHATSAPP_PHONE_NUMBER_ID");
  const accessToken = env("WHATSAPP_ACCESS_TOKEN");
  if (!phoneNumberId || !accessToken) return null;
  return { phoneNumberId, accessToken, graphVersion: env("WHATSAPP_GRAPH_VERSION") || "v21.0" };
}

export function whatsappConnectorConfigured(): boolean {
  return whatsappConnectorConfig() !== null;
}

export async function deliverWhatsAppTemplate(
  to: string,
  template: WhatsAppTemplate,
  fetchImpl?: typeof fetch,
): Promise<WhatsAppGatewayResult> {
  const config = whatsappConnectorConfig();
  if (!config) return { status: "not_configured" };

  const result = await sendWhatsAppTemplate(config, to, template, fetchImpl);
  if (result.ok) return { status: "sent", providerMessageId: result.providerMessageId };
  return { status: "failed", code: result.code, retryable: result.retryable };
}
