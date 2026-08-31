import { useState } from "react";
import { Megaphone, Pin, Trash2, Plus } from "lucide-react";
import { SectionStateView } from "./SectionStateView";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import { emptyAction } from "@/lib/club-sections";
import { canManageClub, type Authority } from "@/lib/club-authority";

export interface AnnouncementItem {
  id: string;
  title: string;
  body?: string | null;
  pinned?: boolean | null;
  created_at: string;
}

export interface AnnouncementsProps {
  clubId: string;
  announcements: AnnouncementItem[];
  state: SectionState;
  reason?: UnavailableReason;
  authority: Authority;
  busy?: boolean;
  onSubmitAnnouncement?: (title: string, body: string) => Promise<void>;
  onDeleteAnnouncement?: (id: string) => Promise<void>;
  onRetry?: () => void;
}

/**
 * FR-008, FR-029 — Announcements Component.
 * Preserves pinned-first ordering, created_at descending.
 * Handles Contract C2 section states and admin announcement authoring.
 */
export function Announcements({
  clubId,
  announcements,
  state,
  reason,
  authority,
  busy = false,
  onSubmitAnnouncement,
  onDeleteAnnouncement,
  onRetry,
}: AnnouncementsProps) {
  const isAdmin = canManageClub(authority);
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);

  const action = emptyAction("announcements", authority, clubId);

  // Pinned-first ordering guarantee
  const sortedAnnouncements = [...announcements].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (!annTitle.trim() || !onSubmitAnnouncement) return;
    await onSubmitAnnouncement(annTitle.trim(), annBody.trim());
    setAnnTitle("");
    setAnnBody("");
    setComposerOpen(false);
  }

  return (
    <SectionStateView
      title="Announcements"
      state={state}
      reason={reason}
      emptyTitle="No announcements yet"
      emptyDescription={
        isAdmin
          ? "Post notices, schedule changes, or shoutouts to your crew."
          : "The club hasn't posted any announcements yet."
      }
      emptyIcon={Megaphone}
      emptyAction={action}
      onRetry={onRetry}
    >
      <div className="space-y-3">
        {isAdmin && onSubmitAnnouncement && (
          <div>
            {!composerOpen ? (
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/20 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Post announcement
              </button>
            ) : (
              <form
                onSubmit={handlePost}
                className="space-y-2 rounded-2xl border border-border bg-card/60 p-4"
              >
                <input
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Announcement title"
                  maxLength={100}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-gold/50"
                  required
                />
                <textarea
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Details (optional)"
                  rows={3}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-gold/50"
                />
                <div className="flex gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="rounded-xl border border-border px-3 py-1.5 text-xs text-mist hover:text-pearl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy || !annTitle.trim()}
                    className="rounded-xl bg-gradient-gold px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-black disabled:opacity-50"
                  >
                    Publish
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        <ul className="space-y-2">
          {sortedAnnouncements.map((a) => (
            <li
              key={a.id}
              className={`relative rounded-2xl border p-4 transition-colors ${
                a.pinned
                  ? "border-gold/30 bg-gold/5"
                  : "border-border bg-card"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {a.pinned && <Pin className="h-3.5 w-3.5 text-gold shrink-0" />}
                    <h4 className="font-display text-sm font-bold text-pearl truncate">{a.title}</h4>
                  </div>
                  {a.body && (
                    <p className="mt-1.5 text-xs leading-relaxed text-mist whitespace-pre-wrap">
                      {a.body}
                    </p>
                  )}
                  <p className="mt-2 text-[10px] uppercase tracking-[0.18em] text-mist/60">
                    {new Date(a.created_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                </div>

                {isAdmin && onDeleteAnnouncement && (
                  <button
                    type="button"
                    onClick={() => onDeleteAnnouncement(a.id)}
                    disabled={busy}
                    aria-label="Delete announcement"
                    className="grid h-7 w-7 place-items-center rounded-lg text-mist/50 hover:bg-red-500/10 hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </SectionStateView>
  );
}
