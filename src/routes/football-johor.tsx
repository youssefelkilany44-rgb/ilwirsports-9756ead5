import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/football-johor";
const SPORT = "Football";
const CITY = "Johor";

export const Route = createFileRoute("/football-johor")({
  loader: () => getCitySeoData({ data: { sportSlug: "football", citySlug: "johor" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Football in Johor | ILWIR SPORTS",
      description: "Browse current public football listings and fees in Johor.",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: FootballJohorPage,
});

function FootballJohorPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="FOOTBALL · JOHOR"
      title="Football in Johor"
      summary={data.summary}
      sessions={data.sessions}
    />
  );
}
