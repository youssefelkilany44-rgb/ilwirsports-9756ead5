// Catch-all for unmatched /littleegyptshop/* paths: the LES-owned 404
// (crest + "We could not find that page" + Back to shop + WhatsApp),
// replacing the ILWIR "Find a session" fallback.
import { createFileRoute } from "@tanstack/react-router";
import { LesNotFound } from "@/components/les/LesNotFound";

export const Route = createFileRoute("/littleegyptshop/$")({
  component: LesNotFound,
});
