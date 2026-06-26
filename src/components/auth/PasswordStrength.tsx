/**
 * PasswordStrength — inline meter + requirements checklist for sign-up.
 * Static, no looping animation (project memory: motion only on home).
 */
import { Check, X } from "lucide-react";

export type StrengthScore = 0 | 1 | 2 | 3 | 4;

export function scorePassword(pw: string): {
  score: StrengthScore;
  checks: { length: boolean; lower: boolean; upper: boolean; digit: boolean; symbol: boolean };
} {
  const checks = {
    length: pw.length >= 8,
    lower: /[a-z]/.test(pw),
    upper: /[A-Z]/.test(pw),
    digit: /\d/.test(pw),
    symbol: /[^A-Za-z0-9]/.test(pw),
  };
  const passed = Object.values(checks).filter(Boolean).length;
  // Map 0–5 passed → 0–4 score
  const score = Math.min(4, Math.max(0, passed - 1)) as StrengthScore;
  return { score, checks };
}

const LABELS = ["Too weak", "Weak", "Fair", "Strong", "Excellent"];
const COLORS = [
  "bg-red-400/70",
  "bg-orange-400/70",
  "bg-amber-400/80",
  "bg-emerald-400/80",
  "bg-emerald-300",
];

export function PasswordStrength({ password }: { password: string }) {
  if (!password) return null;
  const { score, checks } = scorePassword(password);
  const items: Array<[keyof typeof checks, string]> = [
    ["length", "At least 8 characters"],
    ["lower", "Lowercase letter"],
    ["upper", "Uppercase letter"],
    ["digit", "Number"],
    ["symbol", "Symbol"],
  ];
  return (
    <div className="space-y-2 px-1" aria-live="polite">
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              i <= score ? COLORS[score] : "bg-white/10"
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em]">
        <span className="text-mist">Strength</span>
        <span className="text-pearl">{LABELS[score]}</span>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        {items.map(([key, label]) => {
          const ok = checks[key];
          return (
            <li
              key={key}
              className={`flex items-center gap-1.5 ${ok ? "text-emerald-200" : "text-mist"}`}
            >
              {ok ? (
                <Check className="h-3 w-3 shrink-0" strokeWidth={3} />
              ) : (
                <X className="h-3 w-3 shrink-0 opacity-60" strokeWidth={2.5} />
              )}
              <span>{label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
