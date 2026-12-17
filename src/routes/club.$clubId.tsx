/**
 * /club/$clubId — public, crawlable club page (slug-based).
 *
 * If the slug resolves to a club with is_public = true we render a
 * premium SSR landing with SportsClub + BreadcrumbList + FAQPage JSON-LD.
 * Otherwise we forward to the in-app /clubs/$clubId surface so private
 * clubs remain members-only.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import { aliasedClubSlug } from "@/lib/club-slug-aliases";
import { PublicClubPage } from "@/components/seo/PublicClubPage";
import { buildClubSeoHead } from "@/lib/seo-public-meta";
import { getPublicClub, isSubstantialClub } from "@/lib/seo-public.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/club/$clubId")({
  loader: async ({ params }) => {
    // Timeout → null → the existing redirect to the client-rendered in-app page.
    const data = await withDeadline(
      getPublicClub({ data: { slug: params.clubId } }),
      SSR_LOADER_DEADLINE_MS,
      null,
      "club.$clubId public-club",
    );
    if (!data) {
      // A legacy alias ("/club/e") belongs on the indexed singular route in
      // ONE permanent hop. Without this it fell through to the plural route,
      // which answered 307 and then 307 again, so a linked URL consolidated
      // into nothing and landed on the client-rendered page that can blank.
      const alias = aliasedClubSlug(params.clubId);
      if (alias && alias !== params.clubId) {
        throw redirect({ to: "/club/$clubId", params: { clubId: alias }, statusCode: 301 });
      }
      throw redirect({ to: "/clubs/$clubId", params: { clubId: params.clubId } });
    }
    return data;
  },
  head: ({ params, loaderData }) => {
    if (!loaderData) {
      return {
        meta: [
          { title: `Club — ${APP_BRAND}` },
          { property: "og:url", content: shareUrl.club(params.clubId) },
        ],
      };
    }
    const { club } = loaderData;
    const head = buildClubSeoHead({
      // A legacy duplicate row points its canonical at the winning twin rather
      // than competing with it for the same club. See @/lib/club-canonical.
      slug: (club as { canonical_slug?: string }).canonical_slug ?? club.slug,
      name: club.name,
      description: club.description,
      city: club.city ?? club.region,
      sport: club.sport,
      logo: club.logo_url,
      banner: club.banner_url,
      memberCount: club.member_count,
    });
    // FR-006: share the directory/club quality gate with locale and sitemap.
    // Thin owner-only listings remain publicly navigable, but noindex;
    // no invented engagement, sessions, descriptions or profile content.
    const substantial = isSubstantialClub({
      member_count: (club as { member_count?: number | null }).member_count,
      description: club.description,
      listing_kind: club.listing_kind,
      verified: club.verified,
      sessionsCount: loaderData.sessions?.length ?? 0,
      tournamentsCount: loaderData.tournaments?.length ?? 0,
    });
    if (!substantial) {
      return {
        ...head,
        meta: [...(head.meta ?? []), { name: "robots", content: "noindex,follow" }],
      };
    }
    return head;
  },
  component: ClubRoute,
});

function ClubRoute() {
  const { club, sessions, tournaments } = Route.useLoaderData();
  return <PublicClubPage club={club} sessions={sessions} tournaments={tournaments} />;
}
