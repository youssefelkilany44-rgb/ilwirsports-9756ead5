/**
 * Deep-link handler for Ask ILWIR walkthroughs.
 *
 * Registry actions like `start_walkthrough` return
 *   /deep/walkthrough/<id>?target=<optional>
 * This route is the always-on landing page for those links: it explains
 * what the guide will do in plain language, points the user to the right
 * destination inside the app, and stores a session-scoped flag the target
 * page can pick up to show inline tips.
 *
 * Supports IDs from BOTH the registry Zod enum
 * (create_session | join_session | check_in_qr | update_profile | find_mosque)
 * and the friendlier tab labels the in-app pill dispatches
 * (sessions | profile | deen | store).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { ArrowRight, Sparkles } from "lucide-react";

type WalkthroughId =
  | "create_session"
  | "join_session"
  | "check_in_qr"
  | "update_profile"
  | "find_mosque"
  | "sessions"
  | "profile"
  | "deen"
  | "store";

type Guide = {
  title: string;
  intro: string;
  steps: string[];
  destination: { to: string; label: string };
};

const GUIDES: Record<WalkthroughId, Guide> = {
  create_session: {
    title: "Host your first session",
    intro: "You'll set the sport, venue, date, and capacity. Takes ~90 seconds.",
    steps: [
      "Tap Host session on the destination page",
      "Pick sport → venue → date → capacity",
      "Review and publish",
    ],
    destination: { to: "/sessions/new", label: "Open Host session" },
  },
  join_session: {
    title: "Join a session",
    intro: "Find a session near you and RSVP in one tap.",
    steps: [
      "Browse the sessions feed",
      "Open a card you like",
      "Tap Join — you'll get a QR check-in",
    ],
    destination: { to: "/discover", label: "Discover sessions" },
  },
  check_in_qr: {
    title: "Check in with QR",
    intro: "Show the host your QR at the venue to mark you as attended.",
    steps: [
      "Open your session from Home or the Sessions tab",
      "Tap Show QR / Check in",
      "Let the host scan — you'll see a confirmation",
    ],
    destination: { to: "/sessions/mine", label: "My sessions" },
  },
  update_profile: {
    title: "Complete your profile",
    intro: "Add your phone, city, and photo so hosts recognize you.",
    steps: [
      "Open Edit profile",
      "Add or update phone (any country) and city",
      "Save — the tick confirms the format",
    ],
    destination: { to: "/settings/account/edit", label: "Edit profile" },
  },
  find_mosque: {
    title: "Find the nearest mosque",
    intro: "Deen tab shows prayer times, Qibla, and closest mosque.",
    steps: [
      "Open the Deen tab",
      "Allow location if prompted",
      "See mosque distance, times, and Qibla",
    ],
    destination: { to: "/_tabs/deen", label: "Open Deen tab" },
  },
  // Friendly aliases dispatched from the in-app pill
  sessions: {
    title: "Find your next session",
    intro: "The Sessions tab shows what's near you tonight and this weekend.",
    steps: [
      "Open the Sessions tab",
      "Filter by sport or when you're free",
      "Tap a session to see host, venue, and prayer context",
    ],
    destination: { to: "/discover", label: "Open Sessions" },
  },
  profile: {
    title: "Polish your profile",
    intro: "A complete profile helps hosts and teammates trust you fast.",
    steps: [
      "Open Edit profile",
      "Set photo, phone, city",
      "Save — your tier ring updates automatically",
    ],
    destination: { to: "/settings/account/edit", label: "Edit profile" },
  },
  deen: {
    title: "Deen essentials",
    intro: "Prayer times, Qibla, and nearest mosque — one tab.",
    steps: ["Open the Deen tab", "Allow location for local prayer times", "Tap the mosque card for directions"],
    destination: { to: "/_tabs/deen", label: "Open Deen" },
  },
  store: {
    title: "Store & boosts",
    intro: "Browse gear picked by ILWIR players and check active XP boosts.",
    steps: ["Open the Store tab", "Look for Community picks & Trending gear", "Active boosts show in your Profile banner"],
    destination: { to: "/_tabs/store", label: "Open Store" },
  },
};

function isWalkthroughId(x: string): x is WalkthroughId {
  return Object.prototype.hasOwnProperty.call(GUIDES, x);
}

export const Route = createFileRoute("/deep/walkthrough/$id")({
  validateSearch: (s: Record<string, unknown>) => ({
    target: typeof s.target === "string" ? s.target : undefined,
  }),
  component: WalkthroughLanding,
});

function WalkthroughLanding() {
  const { id } = Route.useParams();
  const { target } = Route.useSearch();
  const valid = isWalkthroughId(id);
  const guide = valid ? GUIDES[id] : null;

  // Record a session-scoped flag so the destination page can show an inline tip.
  useEffect(() => {
    if (!valid || typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        `ilwir:walkthrough:${id}`,
        JSON.stringify({ startedAt: Date.now(), target: target ?? null }),
      );
    } catch {
      /* noop */
    }
  }, [id, target, valid]);

  if (!guide) {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <h1 className="font-display text-xl font-bold text-pearl">Guide not found</h1>
        <p className="mt-2 text-sm text-mist">We couldn't find a walkthrough named "{id}".</p>
        <Link
          to="/ask-ilwir"
          className="mt-6 inline-flex items-center gap-1 rounded-full bg-emerald-glow px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-onyx"
        >
          Ask ILWIR <ArrowRight className="h-3 w-3" />
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center p-6">
      <div className="rounded-3xl border border-emerald-glow/30 bg-card/60 p-6 backdrop-blur-xl">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
          <Sparkles className="h-3 w-3" /> Ask ILWIR guide
        </div>
        <h1 className="mt-3 font-display text-2xl font-bold text-pearl">{guide.title}</h1>
        <p className="mt-2 text-sm text-mist">{guide.intro}</p>

        <ol className="mt-5 space-y-2 text-sm text-pearl/90">
          {guide.steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-glow/15 text-[11px] font-bold text-emerald-glow">
                {i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>

        <Link
          to={guide.destination.to as never}
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-glow px-5 py-3 text-xs font-bold uppercase tracking-[0.2em] text-onyx transition hover:bg-emerald-glow/90"
        >
          {guide.destination.label} <ArrowRight className="h-3.5 w-3.5" />
        </Link>

        <p className="mt-3 text-center text-[11px] text-mist">
          You can re-open this guide any time from the Ask ILWIR pill.
        </p>
      </div>
    </main>
  );
}
