import { useEffect, useRef, useState } from "react";
import { Heart, MessageCircle } from "lucide-react";
import { articleCommentRefusalMessage, articleReactionLabel } from "@/lib/article-social.functions";

/**
 * T145 — the article social layer: reactions and comments.
 *
 * Both are presentational. The server functions are passed in, which keeps
 * the components testable without a database and keeps one source of truth
 * for the rate limit (the RPC) rather than a second copy in the browser.
 */

export function ArticleReactions({
  articleId,
  count,
  reacted,
  onToggle,
}: {
  articleId: string;
  count: number;
  reacted: boolean;
  onToggle: (articleId: string) => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <div className="mt-8 flex items-center gap-3" data-testid="article-reactions">
      <button
        type="button"
        disabled={busy}
        aria-pressed={reacted}
        onClick={async () => {
          setBusy(true);
          try {
            await onToggle(articleId);
          } finally {
            setBusy(false);
          }
        }}
        className={
          "inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-sm font-semibold transition " +
          (reacted
            ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
            : "border-border bg-card text-pearl hover:bg-card/70")
        }
      >
        <Heart aria-hidden="true" className="h-4 w-4" />
        {articleReactionLabel(count)}
      </button>
    </div>
  );
}

export type ArticleComment = {
  id: string;
  body: string;
  created_at: string;
  author_id: string;
};

export function ArticleComments({
  articleId,
  comments,
  onSubmit,
  submitting = false,
  error,
  signedIn = true,
}: {
  articleId: string;
  comments: ArticleComment[];
  onSubmit: (articleId: string, body: string) => Promise<void> | void;
  submitting?: boolean;
  error?: string | null;
  signedIn?: boolean;
}) {
  const [body, setBody] = useState("");

  return (
    <section className="mt-12" aria-label="Comments" data-testid="article-comments">
      <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
        <MessageCircle aria-hidden="true" className="h-5 w-5" />
        Comments
      </h2>

      {comments.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          No comments yet. Be the first to add one.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {comments.map((c) => (
            <li key={c.id} className="rounded-xl border border-border bg-card/40 p-3 text-sm">
              <p className="whitespace-pre-wrap leading-relaxed">{c.body}</p>
            </li>
          ))}
        </ul>
      )}

      {signedIn ? (
        <form
          className="mt-5 space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!body.trim()) return;
            await onSubmit(articleId, body.trim());
            setBody("");
          }}
        >
          <label className="block">
            <span className="sr-only">Add a comment</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              maxLength={2000}
              aria-label="Add a comment"
              className="w-full rounded-xl border border-border bg-card p-3 text-sm"
            />
          </label>
          {error && (
            <p role="alert" className="text-xs text-rose-200">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting || !body.trim()}
            className="inline-flex min-h-[44px] items-center rounded-full bg-emerald-core px-5 text-sm font-bold uppercase tracking-[0.18em] text-onyx disabled:opacity-50"
          >
            {submitting ? "Posting…" : "Post comment"}
          </button>
        </form>
      ) : (
        <p className="mt-5 text-sm text-muted-foreground">
          Sign in to join the conversation.
        </p>
      )}
    </section>
  );
}

/**
 * T145 — the premium reading layout's progress bar.
 *
 * A long article with no sense of how far through it you are is the thing a
 * reader notices. It is decorative, so it is hidden from assistive tech and
 * it never becomes a second copy of the article's content.
 */
export function ReadingProgress() {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      const el = barRef.current;
      if (!el) return;
      const doc = document.documentElement;
      const total = doc.scrollHeight - doc.clientHeight;
      const pct = total > 0 ? Math.min(100, Math.max(0, (doc.scrollTop / total) * 100)) : 0;
      el.style.width = `${pct}%`;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-x-0 top-0 z-30 h-[3px] bg-transparent"
      data-testid="reading-progress"
    >
      <div ref={barRef} className="h-full bg-gradient-to-r from-emerald-core to-gold" style={{ width: "0%" }} />
    </div>
  );
}

export { articleCommentRefusalMessage };
