import { createFileRoute } from "@tanstack/react-router";
import { LiveSportCityLanding } from "@/components/seo/LiveSportCityLanding";
import { buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";
import { getCitySeoData } from "@/lib/seo-public.functions";

const PATH = "/futsal-petaling-jaya";
const SPORT = "Futsal";
const CITY = "Petaling Jaya";

export const Route = createFileRoute("/futsal-petaling-jaya")({
  loader: () => getCitySeoData({ data: { sportSlug: "futsal", citySlug: "petaling-jaya" } }),
  head: ({ loaderData }) =>
    buildDataDrivenCityLandingHead({
      path: PATH,
      title: "Futsal in Petaling Jaya | ILWIR SPORTS",
      sport: SPORT,
      city: CITY,
      data: loaderData,
    }),
  component: FutsalPetalingJayaPage,
});

function FutsalPetalingJayaPage() {
  const data = Route.useLoaderData();
  return (
    <LiveSportCityLanding
      sport={SPORT}
      city={CITY}
      eyebrow="FUTSAL · PETALING JAYA"
      title="Futsal in Petaling Jaya"
      summary={data.summary}
      sessions={data.sessions}
      editorialGuides={data.editorialGuides}
    />
  );
}
