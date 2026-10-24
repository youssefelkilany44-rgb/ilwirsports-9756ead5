import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/football-kuala-lumpur";
const SPORT = "Football";
const CITY = "Kuala Lumpur";

export const Route = createFileRoute("/football-kuala-lumpur")({
  loader: () => getCitySeoData({ data: { sportSlug: "football", citySlug: "kuala-lumpur" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Football in Kuala Lumpur | ILWIR SPORTS",
      description: "Browse current public football listings and fees in Kuala Lumpur.",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: FootballKualaLumpurPage,
});

function FootballKualaLumpurPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="FOOTBALL · KUALA LUMPUR"
      title="Football in Kuala Lumpur"
      summary={data.summary}
      sessions={data.sessions}
    />
  );
}
