export function TypingDots({ names }: { names: string[] }) {
  if (!names.length) return null;
  const label =
    names.length === 1
      ? `${names[0]} is typing`
      : names.length === 2
        ? `${names[0]} and ${names[1]} are typing`
        : `${names.length} people are typing`;
  return (
    <div className="flex items-center gap-2 px-1 pb-1 pt-2 text-[10px] uppercase tracking-[0.2em] text-mist">
      <span className="flex gap-0.5">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-glow [animation-delay:0ms]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-glow [animation-delay:120ms]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-glow [animation-delay:240ms]" />
      </span>
      <span>{label}…</span>
    </div>
  );
}
