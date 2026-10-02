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

export function useCommerceQuote(request: QuoteRequest, userId: string | null, enabled = true, source: "live" | "preview" = "live") {
  const memberQuote = useServerFn(getCommerceQuote);
  const guestQuote = useServerFn(getGuestCommerceQuote);
  const previewQuote = useServerFn(getPreviewCommerceQuote);
  return useQuery({
    queryKey: ["commerce-quote", source, userId, request],
    queryFn: () => source === "preview" ? previewQuote({ data: request })
      : userId ? memberQuote({ data: request }) : guestQuote({ data: request }),
    enabled: enabled && request.items.length > 0,
    staleTime: 0,
    retry: false,
  });
}
