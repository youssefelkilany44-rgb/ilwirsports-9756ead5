/**
 * PlaybookPill — floating "Playbook X/Y" pill that follows the new
 * member across the app during onboarding. Tapping it returns to the
 * Playbook hub. Hidden once dismissed or completed.
 *
 * SSR-safe (renders nothing on the server) and fails silently if
 * localStorage is unavailable.
 */
import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Sparkles, X } from "lucide-react";
import { usePlaybookStore, playbookProgress } from "@/lib/playbook-store";

export function PlaybookPill() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const tier = usePlaybookStore((s) => s.tier);
  const done = usePlaybookStore((s) => s.done);
  const dismissed = usePlaybookStore((s) => s.dismissed);
  const completed = usePlaybookStore((s) => s.completed);
  const dismiss = usePlaybookStore((s) => s.dismiss);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  if (!mounted) return null;
  if (!tier || dismissed || completed) return null;
  if (pathname.startsWith("/membership/playbook")) return null;
  if (pathname.startsWith("/membership/success")) return null;

  const { done: d, total } = playbookProgress(tier, done);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-[90] flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-gold/40 bg-onyx/95 px-2.5 py-1.5 shadow-2xl backdrop-blur-md">
        <Link
          to="/membership/playbook"
          className="flex items-center gap-2 rounded-full px-2 py-1"
        >
          <Sparkles className="h-3.5 w-3.5 text-gold" />
          <span className="font-display text-[11px] font-black uppercase tracking-[0.2em] text-pearl">
            Playbook {d}/{total}
          </span>
        </Link>
        <button
          type="button"
          aria-label="Hide playbook pill"
          onClick={dismiss}
          className="flex h-6 w-6 items-center justify-center rounded-full text-mist hover:text-pearl"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
