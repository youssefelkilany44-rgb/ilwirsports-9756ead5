import { createFileRoute } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { supabase } from "@/integrations/supabase/client";
import { PrivacyChoicePage } from "@/components/settings/PrivacyChoicePage";

export const Route = createFileRoute("/settings/privacy/visibility")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Session visibility · Settings — ILWIR" }] }),
  component: () => (
    <PrivacyChoicePage
      column="session_visibility"
      eyebrow="Privacy"
      title="Session visibility"
      defaultValue="public"
      options={[
        { value: "public", label: "Public", hint: "Anyone can discover your sessions." },
        { value: "followers", label: "Followers only", hint: "Only people who follow you." },
        { value: "invite_only", label: "Invite only", hint: "Visible to people you've invited." },
        {
          value: "private",
          label: "Private",
          hint: "Hidden from discovery — share link manually.",
        },
      ]}
    />
  ),
});
