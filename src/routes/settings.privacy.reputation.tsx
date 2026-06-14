import { createFileRoute } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { PrivacyChoicePage } from "@/components/settings/PrivacyChoicePage";

export const Route = createFileRoute("/settings/privacy/reputation")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Reputation radar · Settings — ILWIR" }] }),
  component: () => (
    <PrivacyChoicePage
      column="reputation_public"
      eyebrow="Privacy"
      title="Reputation radar"
      defaultValue="true"
      options={[
        { value: "true", label: "Public", hint: "Show your athletic reputation hexagon on your profile." },
        { value: "false", label: "Private", hint: "Only you can see your reputation radar." },
      ]}
    />
  ),
});
