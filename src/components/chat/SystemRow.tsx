/**
 * Centered system message row used for joined/created/welcome/host events.
 * The first line is rendered as an uppercase heading; remaining lines as
 * body copy. Always centered, never reacts to long-press / swipe.
 */
export function SystemRow({ body }: { body: string | null }) {
  const lines = (body ?? "").split("\n");
  const heading = lines[0] ?? "";
  const rest = lines.slice(1).join("\n").trim();
  return (
    <div className="my-2 flex justify-center px-2">
      <div className="w-full max-w-sm rounded-2xl border border-emerald-core/30 bg-gradient-onyx px-4 py-3 text-center shadow-emerald-soft">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
          {heading}
        </p>
        {rest && (
          <p className="mt-1.5 whitespace-pre-line text-[12px] leading-relaxed text-pearl">
            {rest}
          </p>
        )}
      </div>
    </div>
  );
}
