import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Smartphone,
  Image as ImageIcon,
  Sparkles,
  BarChart3,
  Bell,
  ArrowUpRight,
} from "lucide-react";

export const Route = createFileRoute("/admin/control-center")({
  head: () => ({ meta: [{ title: "App Control Center · ILWIR Admin" }] }),
  component: ControlCenter,
});

type Card = {
  to: string;
  title: string;
  desc: string;
  icon: typeof Smartphone;
  accent: string;
};

const CARDS: Card[] = [
  {
    to: "/admin/pwa",
    title: "Install & Update",
    desc: "Trigger rules, aggressive mode, update prompt copy.",
    icon: Smartphone,
    accent: "from-emerald-400/30 to-emerald-700/10",
  },
  {
    to: "/admin/branding",
    title: "App Identity",
    desc: "Upload one master icon — generate every size automatically.",
    icon: ImageIcon,
    accent: "from-amber-400/30 to-amber-700/10",
  },
  {
    to: "/admin/splash",
    title: "Splash Screen",
    desc: "Tagline, welcome message, background.",
    icon: Sparkles,
    accent: "from-violet-400/30 to-violet-700/10",
  },
  {
    to: "/admin/installs",
    title: "Install Analytics",
    desc: "Prompts, dismissals, installs, update acceptance.",
    icon: BarChart3,
    accent: "from-sky-400/30 to-sky-700/10",
  },
  {
    to: "/admin/notifications",
    title: "Push Notifications",
    desc: "Send, schedule, and segment notifications.",
    icon: Bell,
    accent: "from-rose-400/30 to-rose-700/10",
  },
];

function ControlCenter() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6 pb-24">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
          App Control Center
        </p>
        <h1 className="mt-1 font-display text-3xl font-black text-emerald-50">
          Installation, Branding &amp; PWA
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-emerald-100/60">
          One place to manage how ILWIR Sports installs, updates, looks, and notifies. Each
          surface follows the static-premium motion policy.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {CARDS.map((c) => (
          <Link
            key={c.to}
            to={c.to as any}
            className="group relative overflow-hidden rounded-2xl border border-emerald-500/15 bg-gradient-to-br from-[#04100c] to-[#02080a] p-5 transition-colors hover:border-emerald-400/40"
          >
            <div
              className={`absolute inset-0 -z-10 bg-gradient-to-br ${c.accent} opacity-0 transition-opacity group-hover:opacity-100`}
            />
            <div className="flex items-start justify-between">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500/10 text-emerald-200 ring-1 ring-emerald-400/20">
                <c.icon className="h-5 w-5" />
              </div>
              <ArrowUpRight className="h-4 w-4 text-emerald-300/40 transition-colors group-hover:text-emerald-200" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-emerald-50">{c.title}</h3>
            <p className="mt-1 text-sm text-emerald-100/60">{c.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
