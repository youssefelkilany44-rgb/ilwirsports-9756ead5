import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SupportChat } from "@/components/support/SupportChat";

export const Route = createFileRoute("/settings/support/contact")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Contact Support — ILWIR" }] }),
  component: ContactSupportPage,
});

function ContactSupportPage() {
  return (
    <div className="relative min-h-dvh bg-background pb-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[36vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings/support"
          aria-label="Back"
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">Help</p>
          <h1 className="font-display text-2xl font-bold text-pearl">Contact support</h1>
        </div>
      </header>
      <main className="relative z-10 mx-auto mt-4 max-w-2xl px-5">
        <SupportChat asRole="user" />
      </main>
    </div>
  );
}
