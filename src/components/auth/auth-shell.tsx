/**
 * Shared ILWIR Sports authentication design system.
 *
 * Single source of truth for the visual language used by /login,
 * /forgot-password, /reset-password. Static-premium per project memory:
 * no infinite loops, no ambient drifts — one-shot entrance, tap feedback,
 * skeleton→content swap only.
 */
import * as React from "react";
import { motion } from "framer-motion";
import { Link } from "@tanstack/react-router";
import { Loader2, ArrowLeft } from "lucide-react";
import authStadium from "@/assets/auth-stadium.jpg";
import ilwirLogo from "@/assets/ilwir-sports-logo.png";
import ilwirLogoWebp from "@/assets/ilwir-sports-logo.webp";
import authStadiumWebp from "@/assets/auth-stadium.webp";

/* -----------------------------------------------------------
 * Design tokens — keep in sync with the email auth-styles.ts
 * --------------------------------------------------------- */
export const AUTH_TOKENS = {
  card: "relative w-full overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] p-5 shadow-[0_30px_80px_-30px_oklch(0.05_0.02_160/0.9)] backdrop-blur-md sm:p-7",
  /** Premium input: emerald rest, gold focus. */
  field:
    "w-full rounded-2xl border border-white/10 bg-black/30 py-3 pr-4 text-sm text-pearl placeholder:text-mist transition-[border,box-shadow,background] duration-200 focus:border-gold focus:bg-black/40 focus:outline-none focus:ring-2 focus:ring-[oklch(0.78_0.14_82/0.30)]",
  /** Primary CTA: emerald gradient + scale-tap. */
  primaryBtn:
    "group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft transition-transform duration-150 hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60",
  /** Glass secondary (Google). */
  ghostBtn:
    "group relative flex w-full items-center justify-center gap-3 overflow-hidden rounded-full border border-white/15 bg-white/[0.06] px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-pearl backdrop-blur-md transition-all duration-200 hover:border-gold/40 hover:bg-white/[0.10] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60",
  /** Small uppercase eyebrow used above titles. */
  eyebrow: "font-display text-[11px] font-bold uppercase tracking-[0.45em] text-gold",
};

/* -----------------------------------------------------------
 * AuthBackground — cinematic stadium + emerald wash + gold glow.
 * One-shot fade in, never loops.
 * --------------------------------------------------------- */
export function AuthBackground() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: `image-set(url("${authStadiumWebp}") type("image/webp"), url("${authStadium}") type("image/jpeg"))`,
          opacity: "var(--auth-stadium-opacity)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "var(--auth-overlay)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-40"
        style={{
          background:
            "radial-gradient(60% 100% at 50% 100%, oklch(0.78 0.14 82 / 0.10), transparent 70%)",
        }}
      />
    </>
  );
}

/* -----------------------------------------------------------
 * AuthShell — full-bleed cinematic wrapper with logo + header.
 * --------------------------------------------------------- */
export function AuthShell({
  eyebrow = "ILWIR · SPORTS",
  title,
  subtitle,
  children,
  footer,
  backHref,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  backHref?: string;
}) {
  return (
    <div
      data-auth-shell
      style={
        {
          /* Pin the cinematic dark palette so the pre-login auth screens keep
           * correct logo/text contrast even when the global theme is set to
           * day (.light) mode. Auth is intentionally always-dark. */
          "--onyx": "oklch(0.13 0 0)",
          "--pearl": "oklch(0.97 0.005 90)",
          "--mist": "oklch(0.72 0.005 90)",
          "--gold": "oklch(0.78 0.12 82)",
          "--gold-soft": "oklch(0.86 0.08 84)",
        } as React.CSSProperties
      }
      className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-onyx px-5 py-8 sm:py-12"
    >
      <AuthBackground />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 flex w-full max-w-sm flex-col items-center sm:max-w-md lg:max-w-lg"
      >
        <picture className="contents">
          <source srcSet={ilwirLogoWebp} type="image/webp" />
          <motion.img
            src={ilwirLogo}
            alt="ILWIR Sports"
            width={768}
            height={512}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="h-40 w-40 shrink-0 rounded-3xl object-contain drop-shadow-[0_16px_36px_oklch(0.04_0.02_160/0.7)] drop-shadow-[0_0_28px_oklch(0.78_0.14_82/0.16)] sm:h-56 sm:w-56 md:h-64 md:w-64 lg:h-72 lg:w-72"
          />
        </picture>
        <p className={`mt-4 sm:mt-6 ${AUTH_TOKENS.eyebrow}`}>{eyebrow}</p>
        <h1 className="mt-2.5 text-center font-display text-[26px] font-bold leading-[1.05] text-pearl sm:text-[32px] lg:text-[38px]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-2.5 max-w-[300px] text-center text-[12.5px] leading-relaxed text-mist sm:max-w-[360px] sm:text-[13.5px]">
            {subtitle}
          </p>
        )}

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          className={`mt-7 sm:mt-8 ${AUTH_TOKENS.card}`}
        >
          {children}
        </motion.div>

        {footer && <div className="mt-6 w-full text-center">{footer}</div>}

        {backHref && (
          <Link
            to={backHref}
            search={true}
            params={true}
            className="group mt-6 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.3em] text-mist transition-colors hover:text-gold"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
            Back to sign in
          </Link>
        )}

        <p className="mt-8 text-center text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
          IMAN · LEADERSHIP · WORKRATE · IKHLAS · RESPECT
        </p>
      </motion.div>
    </div>
  );
}

/* -----------------------------------------------------------
 * AuthField — labelled input with leading icon + gold focus.
 * --------------------------------------------------------- */
export function AuthField({
  type = "text",
  placeholder,
  value,
  onChange,
  icon,
  autoComplete,
  required = true,
  minLength,
  disabled = false,
  error,
  id,
}: {
  type?: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  icon?: React.ReactNode;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  disabled?: boolean;
  error?: string | null;
  id?: string;
}) {
  const inputId = id ?? React.useId();
  const errId = `${inputId}-err`;
  return (
    <div className="group relative">
      {icon && (
        <span className="pointer-events-none absolute left-3.5 top-[22px] -translate-y-1/2 text-mist transition-colors duration-200 group-focus-within:text-gold">
          {icon}
        </span>
      )}
      <input
        id={inputId}
        type={type}
        required={required}
        minLength={minLength}
        disabled={disabled}
        placeholder={placeholder}
        value={value}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? errId : undefined}
        className={`${AUTH_TOKENS.field} ${icon ? "pl-10" : "pl-4"} disabled:cursor-not-allowed disabled:opacity-50 ${
          error
            ? "border-red-400/60 focus:border-red-400 focus:ring-[oklch(0.65_0.20_25/0.30)]"
            : ""
        }`}
      />
      {error && (
        <p id={errId} role="alert" className="mt-1 pl-1 text-[11px] font-medium text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

/* -----------------------------------------------------------
 * AuthPrimaryButton — emerald CTA with busy state.
 * --------------------------------------------------------- */
export function AuthPrimaryButton({
  busy,
  label,
  type = "submit",
  onClick,
  disabled,
}: {
  busy?: boolean;
  label: string;
  type?: "submit" | "button";
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      className={AUTH_TOKENS.primaryBtn}
      aria-busy={busy}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      <span className="relative">{label}</span>
    </button>
  );
}

/* -----------------------------------------------------------
 * AuthSkeleton — static skeleton row using Shimmer-style tint.
 * Matches project memory: no per-row Framer animation.
 * --------------------------------------------------------- */
export function AuthSkeleton({
  className = "",
  height = "h-12",
}: {
  className?: string;
  height?: string;
}) {
  return (
    <div
      aria-hidden
      className={`relative overflow-hidden rounded-2xl border border-white/5 bg-white/[0.03] ${height} ${className}`}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          background:
            "linear-gradient(110deg, transparent 30%, color-mix(in oklab, oklch(0.78 0.14 82) 14%, transparent) 50%, transparent 70%)",
          filter: "blur(6px)",
        }}
      />
    </div>
  );
}

/* -----------------------------------------------------------
 * Re-export the stadium ref so callers can preload if needed.
 * --------------------------------------------------------- */
export { authStadium as AUTH_BACKGROUND_URL };
