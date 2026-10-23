import { Link } from "@tanstack/react-router";
import type { PublicSessionLite } from "@/lib/seo-public.functions";
import type { CitySessionSummary } from "@/lib/city-seo-content";
import { useI18n } from "@/lib/i18n";

interface SportSessionSummaryProps {
  city: string;
  sport: string;
  summary: CitySessionSummary;
  sessions: PublicSessionLite[];
  showSessions?: boolean;
}

function formatPrice(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-MY", {
      style: "currency",
      currency,
      currencyDisplay: "code",
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

function formatStartAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-MY", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** 022 W5: a zero fee is a free session, not "MYR 0.00". */
function formatFee(cents: number, currency: string, freeLabel: string) {
  return cents === 0 ? freeLabel : formatPrice(cents, currency);
}

export function SportSessionSummary({
  city,
  sport,
  summary,
  sessions,
  showSessions = true,
}: SportSessionSummaryProps) {
  const { t } = useI18n();
  const normalizedSport = sport.toLowerCase();
  const freeLabel = t("sessions.fee.free");

  return (
    <section
      aria-labelledby="city-session-summary-title"
      className="mt-10 rounded-2xl border border-gold/20 bg-card/40 p-5 backdrop-blur-md"
    >
      <h2 id="city-session-summary-title" className="font-display text-lg font-bold text-pearl">
        Upcoming {normalizedSport} in {city}
      </h2>

      {summary.count === 0 ? (
        <p className="mt-2 text-sm text-mist">
          No upcoming public {normalizedSport} sessions are listed in {city} right now.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-mist">
            {summary.count} upcoming public {normalizedSport} session
            {summary.count === 1 ? " is" : "s are"} currently listed.
          </p>
          {summary.priceRanges.length > 0 && (
            <ul aria-label="Current listed session fee ranges" className="mt-3 space-y-1">
              {summary.priceRanges.map((range) => (
                <li key={range.currency} className="text-sm text-mist">
                  Current listed fees ({range.currency}): {formatFee(range.minFeeCents, range.currency, freeLabel)}
                  {range.minFeeCents === range.maxFeeCents
                    ? ""
                    : `–${formatFee(range.maxFeeCents, range.currency, freeLabel)}`}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {showSessions && sessions.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-pearl">Next sessions</h3>
          <ul className="mt-2 divide-y divide-gold/10 rounded-xl border border-gold/15">
            {sessions.slice(0, 3).map((session) => (
              <li key={session.id} className="p-3">
                <Link
                  to={(session.slug ? "/session/$slug" : "/sessions/$sessionId") as never}
                  params={(session.slug ? { slug: session.slug } : { sessionId: session.id }) as never}
                  className="flex items-baseline justify-between gap-3 text-sm"
                >
                  <span className="truncate font-medium text-pearl">{session.title}</span>
                  <span className="shrink-0 text-[11px] text-gold">
                    {formatStartAt(session.start_at)} · {formatFee(session.fee_cents, session.currency, freeLabel)}
                  </span>
                </Link>
                {(session.venue_name || session.city) && (
                  <p className="mt-1 text-xs text-mist">
                    {[session.venue_name, session.city].filter(Boolean).join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
