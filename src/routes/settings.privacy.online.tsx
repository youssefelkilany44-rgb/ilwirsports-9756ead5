import { createFileRoute } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { supabase } from "@/integrations/supabase/client";
import { PrivacyChoicePage } from "@/components/settings/PrivacyChoicePage";

export const Route = createFileRoute("/settings/privacy/online")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Online status · Settings — ILWIR" }] }),
  component: () => (
    <PrivacyChoicePage
      column="online_status_visibility"
      eyebrow="Privacy"
      title="Online status"
      defaultValue="everyone"
      options={[
        { value: "everyone", label: "Everyone" },
        { value: "followers", label: "Followers only" },
        { value: "nobody", label: "Nobody", hint: "You always appear offline." },
      ]}
    />
  ),
});
