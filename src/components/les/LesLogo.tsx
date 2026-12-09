// LES brand logo: official transparent lockup from the shop's Drive assets
// ("wide looking logo.png", pyramid + LITTLE EGYPT + red Shop script).
export function LesLogo({ className }: { className?: string }) {
  return (
    <img
      src="/les/wide-logo.webp"
      alt="Little Egypt Shop — Little Treasure of Egypt"
      className={className}
      width={143}
      height={48}
      decoding="async"
    />
  );
}
