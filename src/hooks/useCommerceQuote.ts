import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCommerceQuote, getGuestCommerceQuote } from "@/lib/commerce-quote.functions";
import type { QuoteRequest } from "@/lib/commerce-quote.server";
import { getPreviewCommerceQuote } from "@/lib/store-preview.functions";

export type QuoteLineIssue = {
  code: "QUOTE_LINE_NEEDS_CONFIGURATION" | "QUOTE_LINE_CONFIG_STALE";
  variantId: string;
};

const LINE_ISSUE = /(QUOTE_LINE_NEEDS_CONFIGURATION|QUOTE_LINE_CONFIG_STALE):([0-9a-zA-Z_-]+)/g;

/**
 * Reads the line-specific refusal codes resolveCommerceQuote raises (only the
 * error message crosses the server-fn boundary). Empty for every other error,
 * which keeps the generic "couldn't confirm this price" copy.
 */
export function parseQuoteLineIssues(error: unknown): QuoteLineIssue[] {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return [...message.matchAll(LINE_ISSUE)].map((match) => ({
    code: match[1] as QuoteLineIssue["code"],
    variantId: match[2],
  }));
}

/**
 * In production src/server.ts converts a THROWN server-fn error into an HTTP
 * 200 envelope `{ fallback: true, error: "SERVER_FN_TRANSIENT_FAILURE",
 * debugMessage }`. Without this unwrap the quote query "succeeded" with that
 * envelope (or lost the message), so line codes like
 * QUOTE_LINE_NEEDS_CONFIGURATION never reached the cart: the shopper saw the
 * generic "couldn't get a price" with no fix/remove action. Re-throw the
 * envelope's message so parseQuoteLineIssues / parseQuoteRefusal can act on it.
 */
export function unwrapQuoteResult<T>(result: T): T {
  const r = result as unknown as {
    fallback?: unknown;
    error?: unknown;
    debugMessage?: unknown;
    message?: unknown;
  } | null;
  if (r && typeof r === "object" && r.fallback === true) {
    const msg =
      typeof r.debugMessage === "string" && r.debugMessage
        ? r.debugMessage
        : typeof r.message === "string"
          ? r.message
          : String(r.error ?? "QUOTE_UNAVAILABLE");
    throw new Error(msg);
  }
  return result;
}

export function useCommerceQuote(request: QuoteRequest, userId: string | null, enabled = true, source: "live" | "preview" = "live") {
  const memberQuote = useServerFn(getCommerceQuote);
  const guestQuote = useServerFn(getGuestCommerceQuote);
  const previewQuote = useServerFn(getPreviewCommerceQuote);
  return useQuery({
    queryKey: ["commerce-quote", source, userId, request],
    queryFn: async () => unwrapQuoteResult(await (source === "preview" ? previewQuote({ data: request })
      : userId ? memberQuote({ data: request }) : guestQuote({ data: request }))),
    enabled: enabled && request.items.length > 0,
    staleTime: 0,
    retry: false,
    // Quote refusals are expected business states (sign-in required, mixed
    // currency, shipping unavailable …). Every consumer renders its own
    // friendly copy from `isError` + parseQuoteRefusal, so a refusal must
    // never escalate to the route error boundary or a raw-code toast
    // (F-012: anon power-up PDP showed "QUOTE_SIGN_IN_REQUIRED").
    throwOnError: false,
    meta: { errorHandledLocally: true },
  });
}
