import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/badminton-kuala-lumpur";
const SPORT = "Badminton";
const CITY = "Kuala Lumpur";

export const Route = createFileRoute("/badminton-kuala-lumpur")({
  loader: () => getCitySeoData({ data: { sportSlug: "badminton", citySlug: "kuala-lumpur" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Badminton in Kuala Lumpur | ILWIR SPORTS",
      description: "Browse current public badminton listings and fees in Kuala Lumpur.",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: BadmintonKualaLumpurPage,
});

function BadmintonKualaLumpurPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="BADMINTON · KUALA LUMPUR"
      title="Badminton in Kuala Lumpur"
      summary={data.summary}
      sessions={data.sessions}
    />
  );
}
