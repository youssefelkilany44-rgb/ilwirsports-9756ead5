/**
 * /club/$clubId — public, crawlable club page (slug-based).
 *
 * If the slug resolves to a club with is_public = true we render a
 * premium SSR landing with SportsClub + BreadcrumbList + FAQPage JSON-LD.
 * Otherwise we forward to the in-app /clubs/$clubId surface so private
 * clubs remain members-only.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import { PublicClubPage } from "@/components/seo/PublicClubPage";
import { buildClubSeoHead } from "@/lib/seo-public-meta";
import { getPublicClub } from "@/lib/seo-public.functions";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/club/$clubId")({
  loader: async ({ params }) => {
    const data = await getPublicClub({ data: { slug: params.clubId } });
    if (!data) {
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
    return buildClubSeoHead({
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
  },
  component: ClubRoute,
});

function ClubRoute() {
  const { club, sessions, tournaments } = Route.useLoaderData();
  return <PublicClubPage club={club} sessions={sessions} tournaments={tournaments} />;
}
