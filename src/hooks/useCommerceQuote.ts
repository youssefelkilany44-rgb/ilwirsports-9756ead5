import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCommerceQuote, getGuestCommerceQuote } from "@/lib/commerce-quote.functions";
import type { QuoteRequest } from "@/lib/commerce-quote.server";

export function useCommerceQuote(request: QuoteRequest, userId: string | null, enabled = true) {
  const memberQuote = useServerFn(getCommerceQuote);
  const guestQuote = useServerFn(getGuestCommerceQuote);
  return useQuery({
    queryKey: ["commerce-quote", userId, request],
    queryFn: () => userId ? memberQuote({ data: request }) : guestQuote({ data: request }),
    enabled: enabled && request.items.length > 0,
    staleTime: 0,
    retry: false,
  });
}
