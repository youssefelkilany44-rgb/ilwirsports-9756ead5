/**
 * DiamondIcon — ILWIR's premium replacement for decorative lucide `Sparkles`.
 * A faceted brilliant-cut diamond in obsidian/gold with a slow shine sweep and a
 * twinkling glint. Restrained (one accent, not scattered) per the design system;
 * reduced-motion users get a still gem. Drop-in: same className API as a lucide icon.
 */

import { forwardRef } from "react";
import type { LucideProps } from "lucide-react";

/**
 * Accepts the same prop shape as a lucide icon and is a `forwardRef` exotic like
 * lucide icons are, so it is a true drop-in for `Sparkles` in every position —
 * JSX, `icon={Sparkles}` props typed `LucideIcon`, and `const X = Sparkles`.
 * size/strokeWidth/onClick/etc. typecheck and are simply ignored (sizing is via
 * className h-/w- utilities). Adds `still` to disable motion.
 */
type Props = Omit<LucideProps, "ref"> & {
  /** Disable motion regardless of media query (e.g. dense lists). */
  still?: boolean;
};

export const DiamondIcon = forwardRef<SVGSVGElement, Props>(function DiamondIcon(
  { className, still = false },
  ref,
) {
  return (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      className={`ilwir-diamond${still ? " ilwir-diamond--still" : ""} ${className ?? ""}`}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ilwirDiaBody" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBE7B4" />
          <stop offset="42%" stopColor="#E7C25A" />
          <stop offset="72%" stopColor="#C79A2E" />
          <stop offset="100%" stopColor="#8A6A1E" />
        </linearGradient>
        <linearGradient id="ilwirDiaCrown" x1="4" y1="3" x2="20" y2="9" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF6DA" />
          <stop offset="100%" stopColor="#E7C25A" />
        </linearGradient>
      </defs>

      {/* pavilion (lower point) */}
      <path d="M3.4 8.7h17.2L12 21.4 3.4 8.7Z" fill="url(#ilwirDiaBody)" />
      {/* crown (upper band) */}
      <path d="M6.6 3.2h10.8l3.2 5.5H3.4l3.2-5.5Z" fill="url(#ilwirDiaCrown)" />
      {/* facet lines */}
      <path
        d="M3.4 8.7h17.2M8.2 8.7 12 21.4 15.8 8.7M6.6 3.2 8.2 8.7M17.4 3.2 15.8 8.7M12 3.2v5.5"
        stroke="#7A5E18"
        strokeWidth="0.7"
        strokeLinejoin="round"
        opacity="0.55"
      />
      {/* moving shine bar (clipped to the gem) */}
      <clipPath id="ilwirDiaClip">
        <path d="M6.6 3.2h10.8l3.2 5.5L12 21.4 3.4 8.7 6.6 3.2Z" />
      </clipPath>
      <g clipPath="url(#ilwirDiaClip)">
        <rect className="ilwir-diamond__shine" x="-10" y="0" width="6" height="24" fill="#FFFDF5" opacity="0.0" />
      </g>
      {/* twinkling glint */}
      <path
        className="ilwir-diamond__glint"
        d="M9 5.4l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5.5-1.2Z"
        fill="#FFFFFF"
      />
    </svg>
  );
});

export default DiamondIcon;
