import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { PrivacyChoicePage } from "@/components/settings/PrivacyChoicePage";

export const Route = createFileRoute("/settings/privacy/visibility")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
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
        { value: "private", label: "Private", hint: "Hidden from discovery — share link manually." },
      ]}
    />
  ),
});
