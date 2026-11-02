import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";

/** A hidden row and an uninitialized Arena both arrive as null through RLS. */
export function ArenaScoreUnavailable({
  sessionId,
  canControl,
  isHost,
  onStart,
  onStarted,
  onRetry,
}: {
  sessionId: string;
  canControl: boolean;
  isHost: boolean;
  onStart: () => Promise<unknown>;
  onStarted: () => Promise<unknown>;
  onRetry: () => void;
}) {
  const start = useMutation({ mutationFn: onStart, onSuccess: onStarted });

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-5 text-pearl">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center">
        <h1 className="font-display text-xl font-bold">Live score unavailable</h1>
        <p className="mt-2 text-sm text-mist">
          The clock may not have started, or your connection or session access may have changed.
        </p>
        {start.isError && (
          <p role="alert" className="mt-3 text-sm text-rose-200">
            Could not start the clock. Check your access and try again.
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 rounded-full border border-border px-5 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
          >
            Try again
          </button>
          {canControl && (
            <button
              type="button"
              onClick={() => start.mutate()}
              disabled={start.isPending}
              className="min-h-11 rounded-full bg-gradient-emerald px-5 font-semibold text-onyx disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
            >
              {start.isPending ? "Starting…" : "Start clock"}
            </button>
          )}
        </div>
        {isHost && (
          <Link
            to="/sessions/$sessionId/host"
            params={{ sessionId }}
            className="mt-4 inline-block text-sm text-mist underline"
          >
            Open Host Ops
          </Link>
        )}
      </div>
    </div>
  );
}
