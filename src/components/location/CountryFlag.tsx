import { Globe } from "lucide-react";

interface CountryFlagProps {
  code: string;
  className?: string;
}

/**
 * R155 — Self-hosted inline SVG country flags.
 * Eliminates Windows Chromium's "MY MY" Regional Indicator emoji fallback
 * without making external CDN requests that leak user IP.
 */
export function CountryFlag({ code, className = "h-3.5 w-5 shrink-0 rounded-[3px] shadow-xs" }: CountryFlagProps) {
  const c = (code ?? "").trim().toUpperCase();

  if (c === "MY") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="20" fill="#fff" />
        <path fill="#CC0001" d="M0 0h28v1.43H0zm0 2.86h28v1.43H0zm0 2.85h28v1.43H0zm0 2.86h28V10H0zm0 2.86h28v1.43H0zm0 2.86h28v1.42H0zm0 2.85h28V20H0z" />
        <rect width="14" height="11.4" fill="#010066" />
        <circle cx="6.2" cy="5.7" r="3.4" fill="#FFCC00" />
        <circle cx="7.4" cy="5.7" r="2.8" fill="#010066" />
        <circle cx="9.6" cy="5.7" r="1.5" fill="#FFCC00" />
      </svg>
    );
  }
  if (c === "SG") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="10" fill="#EF3340" />
        <rect y="10" width="28" height="10" fill="#fff" />
        <circle cx="6.5" cy="5" r="3.2" fill="#fff" />
        <circle cx="7.7" cy="5" r="2.6" fill="#EF3340" />
        <circle cx="10.2" cy="5" r="1.2" fill="#fff" />
      </svg>
    );
  }
  if (c === "ID") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="10" fill="#CE1126" />
        <rect y="10" width="28" height="10" fill="#fff" />
      </svg>
    );
  }
  if (c === "BN") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="20" fill="#F7E017" />
        <path d="M0 3.5L28 13v3.5L0 7z" fill="#fff" />
        <path d="M0 7L28 16.5V20L0 10.5z" fill="#111" />
        <circle cx="14" cy="10" r="2.4" fill="#CF1126" />
      </svg>
    );
  }
  if (c === "AE") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="6.67" fill="#00732F" />
        <rect y="6.67" width="28" height="6.66" fill="#fff" />
        <rect y="13.33" width="28" height="6.67" fill="#111" />
        <rect width="7" height="20" fill="#FF0000" />
      </svg>
    );
  }
  if (c === "SA") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="20" fill="#006C35" />
        <rect x="6" y="7" width="16" height="2.2" rx="1" fill="#fff" />
        <rect x="8" y="12" width="12" height="1.4" rx="0.7" fill="#fff" />
      </svg>
    );
  }
  if (c === "GB" || c === "UK") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="20" fill="#012169" />
        <path d="M0 0l28 20M28 0L0 20" stroke="#fff" strokeWidth="3.5" />
        <path d="M0 0l28 20M28 0L0 20" stroke="#C8102E" strokeWidth="1.8" />
        <path d="M14 0v20M0 10h28" stroke="#fff" strokeWidth="5.2" />
        <path d="M14 0v20M0 10h28" stroke="#C8102E" strokeWidth="3" />
      </svg>
    );
  }
  if (c === "US") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="20" fill="#fff" />
        <path fill="#B22234" d="M0 0h28v1.6H0zm0 3.2h28v1.6H0zm0 3.2h28V8H0zm0 3.2h28v1.6H0zm0 3.2h28v1.6H0zm0 3.2h28v1.6H0zm0 3.2h28V20H0z" />
        <rect width="12" height="11" fill="#3C3B6E" />
      </svg>
    );
  }
  if (c === "TH") {
    return (
      <svg viewBox="0 0 28 20" className={className} aria-hidden="true" focusable="false">
        <rect width="28" height="20" fill="#A51931" />
        <rect y="3.3" width="28" height="13.4" fill="#F4F5F8" />
        <rect y="6.6" width="28" height="6.8" fill="#2D2A4A" />
      </svg>
    );
  }

  return <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-ink" aria-hidden="true" />;
}
