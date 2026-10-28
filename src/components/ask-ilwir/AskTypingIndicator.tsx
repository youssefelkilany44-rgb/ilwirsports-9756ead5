/**
 * 026 T032 — the "thinking" dots.
 *
 * Purely decorative: the dots are `aria-hidden`, the sentence lives in an
 * `sr-only` span inside a `role="status"` region, and every dot stops animating
 * under `prefers-reduced-motion`.
 */
export function AskTypingIndicator({ label }: { label: string }) {
  return (
    <div
      data-testid="ask-typing"
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 text-[11px] text-white/60"
    >
      <span className="flex items-center gap-1" aria-hidden="true">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-300/80 [animation-delay:-0.3s] motion-reduce:animate-none" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-300/80 [animation-delay:-0.15s] motion-reduce:animate-none" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-300/80 motion-reduce:animate-none" />
      </span>
      <span className="sr-only">{label}</span>
    </div>
  );
}
