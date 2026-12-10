import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/basketball-kuala-lumpur";
const SPORT = "Basketball";
const CITY = "Kuala Lumpur";

export const Route = createFileRoute("/basketball-kuala-lumpur")({
  loader: () => getCitySeoData({ data: { sportSlug: "basketball", citySlug: "kuala-lumpur" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Basketball in Kuala Lumpur | ILWIR SPORTS",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: BasketballKualaLumpurPage,
});

function BasketballKualaLumpurPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="BASKETBALL · KUALA LUMPUR"
      title="Basketball in Kuala Lumpur"
      summary={data.summary}
      sessions={data.sessions}
      editorialGuides={data.editorialGuides}
    />
  );
}
