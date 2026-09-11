/**
 * <RelatedContent /> — 4-quadrant internal-linking block for public
 * session / club / article pages. Fetches via getRelatedContent and
 * renders with the InternalLinkGraph styling. Static (no motion) per
 * project motion policy.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getRelatedContent } from "@/lib/related-content.functions";
import { InternalLinkGraph } from "./InternalLinkGraph";

interface Props {
  type: "session" | "club" | "article";
  id: string;
  title?: string;
}

export function RelatedContent({ type, id, title }: Props) {
  const fetcher = useServerFn(getRelatedContent);
  const { data } = useQuery({
    queryKey: ["related-content", type, id],
    queryFn: () => fetcher({ data: { type, id } }),
    staleTime: 5 * 60 * 1000,
  });
  if (!data) return null;
  // Server responses are additive; tolerate an older or partially mocked
  // payload so public SEO pages never crash while rendering related links.
  const relatedSessions = data.relatedSessions ?? [];
  const relatedClubs = data.relatedClubs ?? [];
  const relatedSports = data.relatedSports ?? [];
  const nearby = data.nearby ?? [];
  const relatedArticles = data.relatedArticles ?? [];
  const empty =
    relatedSessions.length === 0 &&
    relatedClubs.length === 0 &&
    relatedSports.length === 0 &&
    nearby.length === 0 &&
    relatedArticles.length === 0;
  if (empty) return null;
  return (
    <InternalLinkGraph
      title={title ?? "Related on ILWIR"}
      sessions={relatedSessions}
      clubs={relatedClubs}
      athletes={nearby}
      tournaments={relatedArticles}
      hubs={relatedSports.map((s) => ({ label: s.label, href: s.href }))}
    />
  );
}
