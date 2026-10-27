// Compact viewer-scoped recap surface. Receives only the session the viewer hosted or attended.
import { CalendarCheck2, ClipboardCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { formatMytLabel } from "@/lib/session-review/window";
import type { PostSessionRecap } from "@/lib/home-feed";

export type { PostSessionRecap };

export function PostSessionRecapCard({
  session,
}: {
  session: PostSessionRecap | null | undefined;
}) {
  const { t } = useI18n();
  if (!session) return null;

  const encodedId = encodeURIComponent(session.id);
  const reviewPath = session.slug
    ? `/session/${encodeURIComponent(session.slug)}/review`
    : `/sessions/${encodedId}/review`;
  const dateLabel = formatMytLabel(session.endAt) ?? "";

  return (
    <section
      data-testid="post-session-recap-card"
      aria-labelledby="post-session-recap-title"
      className="mx-5 mt-4 rounded-2xl border border-border bg-card/70 p-4"
    >
      <div className="flex items-start gap-3">
        <CalendarCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-glow" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            {t("sessions.recapCard.eyebrow")}
          </p>
          <h2
            id="post-session-recap-title"
            className="mt-1 break-words text-base font-bold text-foreground"
          >
            {session.title}
          </h2>
          {dateLabel && <p className="mt-1 text-sm text-muted-foreground">{dateLabel}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {session.role === "attended" && !session.alreadyReviewed && (
              <a
                href={reviewPath}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                {t("sessions.recapCard.review")}
              </a>
            )}
            <a
              href={`/sessions/${encodedId}/recap`}
              className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {t("sessions.recapCard.view")}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
