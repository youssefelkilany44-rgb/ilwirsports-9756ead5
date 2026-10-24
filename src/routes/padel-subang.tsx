import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/padel-subang";
const SPORT = "Padel";
const CITY = "Subang";

export const Route = createFileRoute("/padel-subang")({
  loader: () => getCitySeoData({ data: { sportSlug: "padel", citySlug: "subang" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Padel in Subang | ILWIR SPORTS",
      description: "Browse current public padel listings and fees in Subang.",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: PadelSubangPage,
});

function PadelSubangPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="PADEL · SUBANG"
      title="Padel in Subang"
      summary={data.summary}
      sessions={data.sessions}
    />
  );
}
