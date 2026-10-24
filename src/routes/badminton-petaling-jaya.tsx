import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/badminton-petaling-jaya";
const SPORT = "Badminton";
const CITY = "Petaling Jaya";

export const Route = createFileRoute("/badminton-petaling-jaya")({
  loader: () => getCitySeoData({ data: { sportSlug: "badminton", citySlug: "petaling-jaya" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Badminton in Petaling Jaya | ILWIR SPORTS",
      description: "Browse current public badminton listings and fees in Petaling Jaya.",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: BadmintonPetalingJayaPage,
});

function BadmintonPetalingJayaPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="BADMINTON · PETALING JAYA"
      title="Badminton in Petaling Jaya"
      summary={data.summary}
      sessions={data.sessions}
    />
  );
}
