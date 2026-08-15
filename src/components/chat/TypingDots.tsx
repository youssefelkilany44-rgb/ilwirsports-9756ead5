import { useI18n } from "@/lib/i18n";

export function TypingDots({ names }: { names: string[] }) {
  const { t } = useI18n();
  if (!names.length) return null;
  const label =
    names.length === 1
      ? t("chats.typing.one", { name: names[0] })
      : names.length === 2
        ? t("chats.typing.two", { first: names[0], second: names[1] })
        : t("chats.typing.many", { count: names.length });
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
