/**
 * The three steps that actually fix a lapsed assistant connection.
 *
 * Deliberately plain: the person reading this is already frustrated, and the
 * one detail that matters — the assistant's callback stops listening after a
 * couple of minutes — is the step people lose time on. No deep links into
 * another product's settings modal; those routes are not stable.
 */
export function AssistantReconnectSteps() {
  return (
    <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">
        Reconnect
      </p>
      <ol
        aria-label="Reconnect steps"
        className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-amber-100/90"
      >
        <li>Open ChatGPT or Claude → Connectors → ILWIR.</li>
        <li>Choose Reconnect and sign in to ILWIR again.</li>
        <li>Finish within 2 minutes so the app's callback is still listening.</li>
      </ol>
    </div>
  );
}
