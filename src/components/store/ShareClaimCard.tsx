import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle } from "lucide-react";
import { listProducts } from "@/lib/store.functions";
import { openExternal } from "@/lib/external-open";
import { track } from "@/lib/analytics";

const ORIGIN = "https://ilwirsports.app";

/** The WhatsApp share text + link for a claimed free product. Pure, so it is unit-testable. */
export function buildClaimShareUrl(title: string, slug: string): string {
  const link = `${ORIGIN}/product/${encodeURIComponent(slug)}?utm_source=whatsapp&utm_medium=share&utm_campaign=post_claim`;
  const text = `Salam! Free from ILWIR SPORTS: ${title}. Grab it here:\n${link}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Post-claim "Send this to friends and family" button. Works for guest receipts:
 * it only reads the public catalogue (to resolve the product's public slug from
 * the order line's title) and opens WhatsApp's share sheet. No account, no PII.
 * Renders nothing until the product resolves, so it can never share a wrong link.
 */
export function ShareClaimCard({ productTitle }: { productTitle: string | null | undefined }) {
  const title = productTitle?.trim() ?? "";
  const fetchProducts = useServerFn(listProducts);
  const { data } = useQuery({
    queryKey: ["share-claim-product", title],
    enabled: title.length > 0,
    queryFn: () => fetchProducts({ data: { q: title.slice(0, 80), limit: 5 } }),
    staleTime: 5 * 60_000,
  });
  const match = (data as Array<{ title?: string; slug?: string }> | undefined)?.find(
    (p) => p.title?.trim() === title && !!p.slug,
  );
  if (!match?.slug) return null;
  const slug = match.slug;
  return (
    <section
      data-testid="share-claim-card"
      aria-label="Share with friends and family"
      className="rounded-2xl border border-border bg-card p-4"
    >
      <h2 className="text-base font-bold text-pearl">Know someone who'd love this?</h2>
      <p className="mt-0.5 text-xs text-mist">
        It's free for everyone. Send it to your family and friends.
      </p>
      <button
        type="button"
        data-testid="share-claim-whatsapp"
        onClick={() => {
          track("product_share", { slug, channel: "whatsapp" });
          openExternal(buildClaimShareUrl(title, slug));
        }}
        className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-bold text-black transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-onyx motion-reduce:transition-none"
      >
        <MessageCircle className="size-4" aria-hidden />
        Send this to friends and family
      </button>
    </section>
  );
}
