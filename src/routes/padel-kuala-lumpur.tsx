import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/padel-kuala-lumpur";
const SPORT = "Padel";
const CITY = "Kuala Lumpur";

export const Route = createFileRoute("/padel-kuala-lumpur")({
  loader: () => getCitySeoData({ data: { sportSlug: "padel", citySlug: "kuala-lumpur" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Padel in Kuala Lumpur | ILWIR SPORTS",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: PadelKualaLumpurPage,
});

function PadelKualaLumpurPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="PADEL · KUALA LUMPUR"
      title="Padel in Kuala Lumpur"
      summary={data.summary}
      sessions={data.sessions}
      editorialGuides={data.editorialGuides}
    />
  );
}
