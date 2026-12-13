/**
 * PlaybookPill — floating "Playbook X/Y" pill that follows the new
 * member across the app during onboarding. Hidden once dismissed,
 * completed, or when the user is no longer a current member.
 *
 * Tied to membership lifecycle: reacts immediately when the user becomes
 * free/expired or starts a brand-new cycle (re-subscribe).
 *
 * SSR-safe (renders nothing on the server) and fails silently if
 * localStorage is unavailable.
 */
import { useEffect, useState } from "react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { Link, useRouterState } from "@tanstack/react-router";
import { X } from "lucide-react";
import { usePlaybookStore, playbookProgress } from "@/lib/playbook-store";
import { useMembership } from "@/hooks/use-membership";
import { useUserId } from "@/hooks/use-user-id";
import { isChatSurface } from "@/lib/chat-surface-routes";
import { claimOverlay, releaseOverlay, useOverlaySuppressed } from "@/lib/overlay-coordinator";

/**
 * The public /play doorway renders outside the app shell, so there is no
 * bottom nav for the pill to dock above: it sits on top of the page's own
 * content (the JOIN button on the top card, the footer links). The doorway is
 * left clean instead.
 */
function isPlayDoorway(pathname: string): boolean {
  return pathname === "/play" || pathname.startsWith("/play/");
}

export function PlaybookPill() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const { tier: liveTier, membershipId, isResolved, isError } = useMembership();
  const uid = useUserId();
  const syncWithMembership = usePlaybookStore((s) => s.syncWithMembership);
  const setUserId = usePlaybookStore((s) => s.setUserId);

  // Push current uid into the store so `mark()` records completion against it.
  useEffect(() => {
    setUserId(uid ?? null);
  }, [uid, setUserId]);

  // Reconcile playbook progress with the live membership state.
  useEffect(() => {
    // Never reconcile persisted paid progress from an unavailable read: a
    // transient failure must not clear or rewrite a member's local state.
    if (isError || !isResolved || !liveTier) return;
    syncWithMembership(liveTier, membershipId, uid ?? null);
  }, [isResolved, isError, liveTier, membershipId, uid, syncWithMembership]);

  const tier = usePlaybookStore((s) => s.tier);
  const done = usePlaybookStore((s) => s.done);
  const dismissed = usePlaybookStore((s) => s.dismissed);
  const completed = usePlaybookStore((s) => s.completed);
  const isCompletedForUser = usePlaybookStore((s) => s.isCompletedForUser);
  const isHiddenForUser = usePlaybookStore((s) => s.isHiddenForUser);
  const dismiss = usePlaybookStore((s) => s.dismiss);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Contrast pass: one floating overlay at a time. While the pill is visible
  // it holds a claim so lower-priority widgets (Ask pill, FABs) stay hidden;
  // a higher-priority overlay (PWA install sheet) suppresses the pill.
  const overlaySuppressed = useOverlaySuppressed("playbook-pill", 40);
  const visible =
    mounted &&
    !!uid &&
    !isCompletedForUser(uid) &&
    !isHiddenForUser(uid) &&
    !isError &&
    isResolved &&
    !!liveTier &&
    liveTier !== "free" &&
    !!tier &&
    !dismissed &&
    !completed &&
    !isChatSurface(pathname) &&
    // /play is the public doorway: it renders without the app shell, so the
    // fixed pill floats straight over the page content there. It covered the
    // JOIN label on the top session card at 360px and the footer links at
    // desktop, so the doorway keeps its own clean surface.
    !isPlayDoorway(pathname) &&
    !pathname.startsWith("/membership/playbook") &&
    !pathname.startsWith("/membership/success") &&
    !pathname.startsWith("/membership/overview") &&
    !pathname.startsWith("/clubs") &&
    !pathname.startsWith("/profile") &&
    !pathname.startsWith("/deen") &&
    !pathname.startsWith("/checkout") &&
    !pathname.startsWith("/cart");

  useEffect(() => {
    if (!visible || overlaySuppressed) return;
    claimOverlay("playbook-pill", 40);
    return () => releaseOverlay("playbook-pill");
  }, [visible, overlaySuppressed]);

  if (!mounted || !uid) return null;
  // Avoid unscoped dismissals before identity hydrates.
  // Permanently completed for this user — never show again, even on re-subscribe.
  if (isCompletedForUser(uid) || isHiddenForUser(uid)) return null;
  // Non-member or no current cycle → never show.
  if (isError || !isResolved || !liveTier || liveTier === "free") return null;
  if (!tier || dismissed || completed) return null;
  // Chat transcripts, support conversations and inbox actions must never be
  // obstructed by the onboarding chip. This route guard also protects the
  // component when mounted outside the app shell.
  if (isChatSurface(pathname)) return null;
  if (isPlayDoorway(pathname)) return null;
  if (pathname.startsWith("/membership/playbook")) return null;
  if (pathname.startsWith("/membership/success")) return null;
  if (pathname.startsWith("/membership/overview")) return null;
  if (pathname.startsWith("/clubs")) return null;
  if (pathname.startsWith("/profile")) return null;
  if (pathname.startsWith("/deen")) return null;
  // D-321: the floating pill overlapped the checkout form fields.
  if (pathname.startsWith("/checkout") || pathname.startsWith("/cart")) return null;
  // Contrast pass: one overlay at a time — the install sheet outranks the pill.
  if (overlaySuppressed) return null;

  const { done: d, total } = playbookProgress(tier, done);

  return (
    <div
      data-testid="playbook-pill"
      className="pointer-events-none fixed bottom-[var(--floating-safe-bottom)] left-3 z-[44] flex max-w-[calc(100vw-7rem)] justify-start"
    >
      {/* Both controls carry a real 44px height rather than the `.tap-44`
          overlay: the link and the dismiss button sit ~4px apart, so two
          overlapping invisible hit areas would let "hide" swallow the edge of
          "open playbook". Growing the row is the only mis-tap-free fix here. */}
      <div className="pointer-events-none flex min-w-0 items-center gap-1 rounded-full border border-gold/40 bg-onyx/95 px-2 shadow-2xl backdrop-blur-md">
        <Link
          to="/membership/playbook"
          className="pointer-events-auto flex min-h-11 min-w-0 items-center gap-1.5 rounded-full px-1.5"
        >
          <DiamondIcon className="h-3.5 w-3.5 text-gold" />
          <span className="truncate font-display text-[10px] font-black uppercase tracking-[0.16em] text-pearl">
            Playbook {d}/{total}
          </span>
        </Link>
        <button
          type="button"
          aria-label="Hide Playbook reminders on this device"
          onClick={() => dismiss(uid)}
          className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mist hover:text-pearl"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
