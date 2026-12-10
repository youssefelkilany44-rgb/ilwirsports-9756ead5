import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/pickleball-kuala-lumpur";
const SPORT = "Pickleball";
const CITY = "Kuala Lumpur";

export const Route = createFileRoute("/pickleball-kuala-lumpur")({
  loader: () => getCitySeoData({ data: { sportSlug: "pickleball", citySlug: "kuala-lumpur" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Pickleball in Kuala Lumpur | ILWIR SPORTS",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: PickleballKualaLumpurPage,
});

function PickleballKualaLumpurPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="PICKLEBALL · KUALA LUMPUR"
      title="Pickleball in Kuala Lumpur"
      summary={data.summary}
      sessions={data.sessions}
      editorialGuides={data.editorialGuides}
    />
  );
}
