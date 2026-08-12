import { useEffect, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { goBackOr } from "@/lib/safe-back";
import { DropPinPanel, type DropPinConfirmed } from "@/components/sessions/DropPinPanel";

/**
 * Backward-compatibility route for the old `/sessions/new/pin` deep link.
 *
 * The primary Drop-Pin experience now lives as an in-sheet overlay inside
 * VenuePickerSheet. This route stays so any stored deep link, bookmark, or
 * mid-flight session keeps working — it reads the same legacy
 * `sessionStorage` handoff the old route used, then renders the overlay.
 */
export const Route = createFileRoute("/sessions/new/pin")({
  component: DropPinRoute,
});

type Handoff = {
  path: string;
  sportId: string | null;
  sportSlug: string | null;
  name: string;
};

function readHandoff(): Handoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem("ilwir.pinReturnTo");
    return raw ? (JSON.parse(raw) as Handoff) : null;
  } catch {
    return null;
  }
}

function DropPinRoute() {
  const router = useRouter();
  const [handoff, setHandoff] = useState<Handoff | null>(null);

  useEffect(() => {
    setHandoff(readHandoff());
  }, []);

  function goBack() {
    if (handoff?.path) {
      router.navigate({ to: handoff.path as any });
    } else {
      goBackOr(() => router.navigate({ to: "/sessions/new" as any }));
    }
  }

  function handleConfirm(venue: DropPinConfirmed) {
    try {
      sessionStorage.setItem(
        "ilwir.pendingPinVenue",
        JSON.stringify({
          id: venue.id,
          name: venue.name,
          address: venue.address,
          city: venue.city,
          lat: venue.lat,
          lng: venue.lng,
          sport_slugs: venue.sport_slugs,
        }),
      );
      sessionStorage.removeItem("ilwir.pinReturnTo");
    } catch {}
    goBack();
  }

  return (
    <DropPinPanel
      sportId={handoff?.sportId ?? null}
      sportSlug={handoff?.sportSlug ?? null}
      initialName={handoff?.name ?? ""}
      onClose={goBack}
      onConfirm={handleConfirm}
    />
  );
}
