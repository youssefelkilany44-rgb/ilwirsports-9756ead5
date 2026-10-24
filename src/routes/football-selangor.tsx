import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/football-selangor";
const SPORT = "Football";
const CITY = "Selangor";

export const Route = createFileRoute("/football-selangor")({
  loader: () => getCitySeoData({ data: { sportSlug: "football", citySlug: "selangor" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Football in Selangor | ILWIR SPORTS",
      description: "Browse current public football listings and fees in Selangor.",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: FootballSelangorPage,
});

function FootballSelangorPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="FOOTBALL · SELANGOR"
      title="Football in Selangor"
      summary={data.summary}
      sessions={data.sessions}
    />
  );
}
