// LES brand logo (official vector from the shop's Drive assets).
import logoUrl from "@/assets/les/logo.svg";

export function LesLogo({ className }: { className?: string }) {
  return <img src={logoUrl} alt="Little Egypt Shop" className={className} width={96} height={96} />;
}
