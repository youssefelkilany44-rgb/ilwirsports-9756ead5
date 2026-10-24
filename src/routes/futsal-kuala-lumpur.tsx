import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/futsal-kuala-lumpur";
const SPORT = "Futsal";
const CITY = "Kuala Lumpur";

export const Route = createFileRoute("/futsal-kuala-lumpur")({
  loader: () => getCitySeoData({ data: { sportSlug: "futsal", citySlug: "kuala-lumpur" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Futsal in Kuala Lumpur | ILWIR SPORTS",
      description: "Browse current public futsal listings and fees in Kuala Lumpur.",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: FutsalKualaLumpurPage,
});

function FutsalKualaLumpurPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="FUTSAL · KUALA LUMPUR"
      title="Futsal in Kuala Lumpur"
      summary={data.summary}
      sessions={data.sessions}
    />
  );
}
