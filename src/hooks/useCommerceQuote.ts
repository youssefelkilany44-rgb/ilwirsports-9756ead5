import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCommerceQuote, getGuestCommerceQuote } from "@/lib/commerce-quote.functions";
import type { QuoteRequest } from "@/lib/commerce-quote.server";
import { getPreviewCommerceQuote } from "@/lib/store-preview.functions";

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
