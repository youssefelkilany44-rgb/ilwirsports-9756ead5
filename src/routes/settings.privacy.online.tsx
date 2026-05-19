import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { PrivacyChoicePage } from "@/components/settings/PrivacyChoicePage";

export const Route = createFileRoute("/settings/privacy/online")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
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
