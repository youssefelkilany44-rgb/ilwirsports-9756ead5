export function ArenaLoadError({ onRetry, error }: { onRetry: () => void; error: unknown }) {
  const restricted =
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message.includes("ARENA_VIEW_RESTRICTED");
  return (
    <div
      role="alert"
      className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-center"
    >
      <h2 className="font-display text-lg font-bold text-pearl">Could not load Arena</h2>
      <p className="mt-2 text-sm text-mist">
        {restricted
          ? "Arena is available to session participants and scorekeepers."
          : "Check your connection and session access, then try again."}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 min-h-11 rounded-full border border-emerald-glow px-5 font-semibold text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
      >
        Try again
      </button>
    </div>
  );
}
