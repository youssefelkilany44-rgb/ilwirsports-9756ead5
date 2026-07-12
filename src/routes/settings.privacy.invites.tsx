import { createFileRoute } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { supabase } from "@/integrations/supabase/client";
import { PrivacyChoicePage } from "@/components/settings/PrivacyChoicePage";

export const Route = createFileRoute("/settings/privacy/invites")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Invite permissions · Settings — ILWIR" }] }),
  component: () => (
    <PrivacyChoicePage
      column="invite_permission"
      eyebrow="Privacy"
      title="Who can invite you"
      defaultValue="open"
      options={[
        { value: "open", label: "Anyone", hint: "Open to invites from any player." },
        { value: "approval", label: "Approval required", hint: "You approve each invite first." },
        { value: "friends", label: "Friends only", hint: "Only people you follow." },
      ]}
    />
  ),
});
