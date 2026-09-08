import { createFileRoute, useNavigate, useParams, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, Pin, ShieldAlert, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { requireAuthClient } from "@/lib/require-auth-client";
import { getClubDetail, postAnnouncement } from "@/lib/clubs.functions";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/clubs_/$clubId/announcements/new")({
  beforeLoad: async ({ location }) => requireAuthClient({ from: location.href }),
  head: () => ({ meta: [{ title: "Post Announcement — ILWIR" }] }),
  component: NewClubAnnouncementPage,
});

export function NewClubAnnouncementPage() {
  const { clubId } = useParams({ from: "/clubs_/$clubId/announcements/new" });
  const navigate = useNavigate();

  const getDetail = useServerFn(getClubDetail);
  const postFn = useServerFn(postAnnouncement);

  const { data: detail, isLoading } = useQuery({
    queryKey: ["club", clubId],
    queryFn: () => getDetail({ data: { id: clubId } }),
  });

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
      </div>
    );
  }

  const club = detail?.club as { id?: string; name?: string } | undefined;
  const clubUuid = club?.id ?? clubId;
  // Authority-first with the legacy role fallback: an owner recognised via
  // `clubs.owner_id` (no membership row) is still the owner at the composer.
  const authority = (detail as any)?.authority as string | undefined;
  const meRole = (detail as any)?.meRole as string | null | undefined;
  const isAuthorized =
    authority === "owner" || authority === "admin" || meRole === "owner" || meRole === "admin";

  // NEGATIVE CONTROL: Denied state for non-captains/non-vice-captains
  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-background px-5 py-6">
        <BackButton fallbackTo={`/clubs/${clubId}`} label="Back to club" />
        <div className="mx-auto mt-8 max-w-md rounded-2xl border border-red-500/20 bg-red-500/10 p-6 text-center">
          <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-red-400" />
          <h1 className="font-display text-lg font-bold text-pearl">Permission Denied</h1>
          <p className="mt-2 text-sm text-mist leading-relaxed">
            Only club captains and vice-captains can post announcements.
          </p>
          <div className="mt-5">
            <Link
              to="/clubs/$clubId"
              params={{ clubId }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-pearl hover:bg-card transition"
            >
              Return to club
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      toast.error("Announcement title must be at least 2 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      await postFn({
        data: {
          clubId: clubUuid,
          title: title.trim(),
          body: body.trim() || undefined,
          pinned,
        },
      });
      toast.success("Announcement published to club members.");
      navigate({ to: "/clubs/$clubId", params: { clubId } });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to publish announcement.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background px-5 py-6 pb-28">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 flex items-center justify-between">
          <BackButton fallbackTo={`/clubs/${clubId}`} label="Back to club" />
          <span className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            <Megaphone className="h-3 w-3" /> Club Announcement
          </span>
        </div>

        <div className="mb-6">
          <h1 className="font-display text-2xl font-bold text-pearl">Post an announcement</h1>
          <p className="mt-1 text-sm text-mist">
            Broadcast an update to all members of {club?.name ?? "your club"}.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="announcement-title" className="block text-xs font-semibold uppercase tracking-[0.18em] text-pearl">
              Title <span className="text-red-400">*</span>
            </label>
            <input
              id="announcement-title"
              type="text"
              required
              maxLength={100}
              placeholder="e.g. Schedule Update: Thursday Session"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-pearl placeholder:text-mist/80 outline-none focus:border-gold/60 focus:ring-1 focus:ring-gold/60"
            />
            <div className="flex justify-end text-[10px] text-mist">
              {title.length}/100
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="announcement-body" className="block text-xs font-semibold uppercase tracking-[0.18em] text-pearl">
              Message
            </label>
            <textarea
              id="announcement-body"
              rows={5}
              maxLength={2000}
              placeholder="Add details, instructions, venue directions, or reminders..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-pearl placeholder:text-mist/80 outline-none focus:border-gold/60 focus:ring-1 focus:ring-gold/60"
            />
            <div className="flex justify-end text-[10px] text-mist">
              {body.length}/2000
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-border bg-card/60 p-3">
            <input
              id="announcement-pinned"
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="h-4 w-4 rounded border-border text-gold focus:ring-gold"
            />
            <label htmlFor="announcement-pinned" className="flex cursor-pointer items-center gap-1.5 text-xs text-pearl">
              <Pin className="h-3.5 w-3.5 text-gold" /> Pin announcement to top of club feed
            </label>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={isSubmitting || title.trim().length < 2}
              className="flex-1 rounded-xl bg-gradient-emerald py-3 text-xs font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-lg transition hover:opacity-95 disabled:opacity-50"
            >
              {isSubmitting ? "Publishing..." : "Publish announcement"}
            </button>
            <Link
              to="/clubs/$clubId"
              params={{ clubId }}
              className="rounded-xl border border-border px-4 py-3 text-xs font-bold uppercase tracking-[0.2em] text-mist hover:bg-card transition"
            >
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
