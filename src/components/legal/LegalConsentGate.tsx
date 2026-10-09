/**
 * LegalConsentGate
 *
 * Mounted once at the app root. When an authenticated user's stored
 * Terms / Privacy / Guidelines versions don't match the current ones, blocks
 * the UI with a premium cinematic modal asking them to re-accept. On
 * acceptance we write the new version strings + timestamps + audit context
 * (IP, region, language, device) to `profiles_private` and emit analytics.
 */
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link, useRouterState } from "@tanstack/react-router";
import { FileText, ShieldCheck, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { useAuth } from "@/lib/auth";
import { recordLegalAcceptance, signupAcceptance } from "@/lib/legal-acceptance";
import {
  CURRENT_GUIDELINES_VERSION,
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
  COMPANY,
} from "@/lib/legal-versions";
import { track } from "@/lib/analytics";
import { useI18n } from "@/lib/i18n";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Pending = { terms: boolean; privacy: boolean; guidelines: boolean };

async function collectAuditContext() {
  let ip: string | null = null;
  try {
    // Best-effort, non-blocking. ipify is free, no key.
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("https://api.ipify.org?format=json", {
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (res.ok) {
      const j = (await res.json()) as { ip?: string };
      ip = j.ip ?? null;
    }
  } catch {
    // ignore — IP is opportunistic, not required
  }
  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
  const language = typeof navigator !== "undefined" ? navigator.language : null;
  const device =
    typeof navigator !== "undefined"
      ? `${navigator.platform ?? ""} · ${navigator.userAgent ?? ""}`.slice(0, 240)
      : null;
  return { ip, region: tz, language, device };
}

export function LegalConsentGate() {
  const uidMaybe = useUserId();
  const userId = uidMaybe ?? null;
  const { user: authUser } = useAuth();
  const userMeta = (authUser?.user_metadata ?? null) as Record<string, unknown> | null;
  const [pending, setPending] = useState<Pending | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { locale } = useI18n();

  // Route exemption (conv-B): a fresh user has terms_version_accepted=null,
  // so without this the modal hijacks onboarding/login before they can finish
  // either flow. Consent is collected post-onboarding when they land in-app.
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Recovery routes are exempt too (D-055): the modal hijacked
  // /reset-password mid-flow. Someone arriving from an email link is there to
  // finish one task; consent is collected once they are back in the app.
  const isAuthFlowPath =
    pathname === "/login" ||
    pathname === "/onboarding" ||
    pathname.startsWith("/onboarding/") ||
    pathname === "/reset-password" ||
    pathname === "/forgot-password" ||
    pathname === "/auth/callback";

  // Clear pending consent state whenever the user signs out.
  useEffect(() => {
    if (!userId) setPending(null);
  }, [userId]);

  // Entering an exempt route clears a stale prompt; leaving one re-arms the
  // check via the effect below (isAuthFlowPath in deps).
  useEffect(() => {
    if (isAuthFlowPath) setPending(null);
  }, [isAuthFlowPath]);

  useEffect(() => {
    if (!userId || isAuthFlowPath) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("profiles_private")
        .select("terms_version_accepted, privacy_version_accepted, guidelines_version_accepted")
        .eq("id", userId)
        .maybeSingle();
      if (cancelled || error || !data) return;
      const row = data as {
        terms_version_accepted: string | null;
        privacy_version_accepted: string | null;
        guidelines_version_accepted: string | null;
      };
      const needsTerms = row.terms_version_accepted !== CURRENT_TERMS_VERSION;
      const needsPrivacy = row.privacy_version_accepted !== CURRENT_PRIVACY_VERSION;
      const needsGuidelines = row.guidelines_version_accepted !== CURRENT_GUIDELINES_VERSION;
      // D-057: an email signup accepted all three agreements on the form, but
      // only auth metadata recorded it. Persist that acceptance (same write
      // path as the modal) instead of prompting again. Only versions equal to
      // the current ones count, so a changed policy still re-prompts.
      const signup = signupAcceptance(userMeta);
      if (
        signup &&
        (!needsTerms || signup.docs.terms) &&
        (!needsPrivacy || signup.docs.privacy) &&
        (!needsGuidelines || signup.docs.guidelines) &&
        (needsTerms || needsPrivacy || needsGuidelines)
      ) {
        const { error: writeErr } = await recordLegalAcceptance(
          userId,
          { terms: needsTerms, privacy: needsPrivacy, guidelines: needsGuidelines },
          signup.ctx,
          signup.acceptedAt,
        );
        if (cancelled) return;
        if (!writeErr) {
          track("legal.consent_recorded_from_signup", {
            terms_to: needsTerms ? CURRENT_TERMS_VERSION : null,
            privacy_to: needsPrivacy ? CURRENT_PRIVACY_VERSION : null,
            guidelines_to: needsGuidelines ? CURRENT_GUIDELINES_VERSION : null,
          });
          setPending(null);
          return;
        }
      }
      if (needsTerms || needsPrivacy || needsGuidelines) {
        setPending({
          terms: needsTerms,
          privacy: needsPrivacy,
          guidelines: needsGuidelines,
        });
        track("legal.consent_prompt_shown", {
          terms_from: row.terms_version_accepted ?? null,
          privacy_from: row.privacy_version_accepted ?? null,
          guidelines_from: row.guidelines_version_accepted ?? null,
          terms_to: CURRENT_TERMS_VERSION,
          privacy_to: CURRENT_PRIVACY_VERSION,
          guidelines_to: CURRENT_GUIDELINES_VERSION,
          needs_terms: needsTerms,
          needs_privacy: needsPrivacy,
          needs_guidelines: needsGuidelines,
        });
      } else {
        setPending(null);
      }
    })();
     return () => {
       cancelled = true;
     };
    // userMeta is read at check time; re-running on every metadata identity
    // change would re-query for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, isAuthFlowPath]);

  async function accept() {
    if (!userId || !pending) return;
    setSubmitting(true);
    const ctx = await collectAuditContext();
    const { error } = await recordLegalAcceptance(userId, pending, {
      ...ctx,
      language: ctx.language ?? locale,
    });
    setSubmitting(false);
    if (error) {
      track("legal.consent_accept_failed", { message: error.message });
      return;
    }
    track("legal.consent_accepted", {
      terms_to: pending.terms ? CURRENT_TERMS_VERSION : null,
      privacy_to: pending.privacy ? CURRENT_PRIVACY_VERSION : null,
      guidelines_to: pending.guidelines ? CURRENT_GUIDELINES_VERSION : null,
      region: ctx.region,
      language: ctx.language ?? locale,
    });
    setPending(null);
  }

  return (
    <AnimatePresence>
      {/* Exempt routes never render the modal, even with stale pending state. */}
      {!isAuthFlowPath && pending && (
        <motion.div
          key="legal-gate"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[200] grid place-items-center bg-background/85 px-5 backdrop-blur-xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-gate-title"
        >
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 22 }}
            className="w-full max-w-md overflow-hidden rounded-3xl border border-emerald-core/30 bg-card shadow-[0_30px_60px_-20px_oklch(0.42_0.12_160/0.35)]"
          >
            <div
              aria-hidden
              className="h-[3px] w-full"
              style={{
                background: "linear-gradient(90deg, transparent, oklch(0.78 0.15 92), transparent)",
              }}
            />
            <div className="px-6 py-6">
              <div className="flex items-center gap-2 text-emerald-glow">
                <DiamondIcon className="h-4 w-4" />
                <p className="text-[10px] font-bold uppercase tracking-[0.3em]">
                  Updated agreements
                </p>
              </div>
              <h2 id="legal-gate-title" className="mt-2 font-display text-2xl font-bold text-pearl">
                A quick re-confirmation
              </h2>
              <p className="mt-2 text-sm text-mist">
                {COMPANY.brand} has updated the documents below. Please review and accept to
                continue with no interruption.
              </p>

              <ul className="mt-5 space-y-2">
                {pending.terms && (
                  <DocRow
                    icon={<FileText className="h-4 w-4 text-emerald-glow" />}
                    title="Terms of Service"
                    version={CURRENT_TERMS_VERSION}
                    to="/terms"
                    docKey="terms"
                  />
                )}
                {pending.privacy && (
                  <DocRow
                    icon={<ShieldCheck className="h-4 w-4 text-emerald-glow" />}
                    title="Privacy Policy"
                    version={CURRENT_PRIVACY_VERSION}
                    to="/privacy"
                    docKey="privacy"
                  />
                )}
                {pending.guidelines && (
                  <DocRow
                    icon={<Users className="h-4 w-4 text-emerald-glow" />}
                    title="Community Guidelines"
                    version={CURRENT_GUIDELINES_VERSION}
                    to="/guidelines"
                    docKey="guidelines"
                  />
                )}
              </ul>

              <p className="mt-5 text-center text-[10px] uppercase tracking-[0.25em] text-mist/80">
                Operated by {COMPANY.legalName}
              </p>

              <button
                type="button"
                onClick={accept}
                disabled={submitting}
                className="mt-4 flex w-full items-center justify-center rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-background shadow-[0_10px_30px_-10px_oklch(0.42_0.12_160/0.6)] transition disabled:opacity-60"
              >
                {submitting ? "Saving…" : "I accept"}
              </button>
              <button
                type="button"
                onClick={() => supabase.auth.signOut()}
                className="mt-2 w-full py-2 text-[11px] uppercase tracking-[0.2em] text-mist hover:text-pearl"
              >
                Sign out
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function DocRow({
  icon,
  title,
  version,
  to,
  docKey,
}: {
  icon: React.ReactNode;
  title: string;
  version: string;
  to: "/terms" | "/privacy" | "/guidelines";
  docKey: string;
}) {
  return (
    <li className="flex items-center justify-between rounded-2xl border border-border bg-card/60 px-4 py-3">
      <span className="flex items-center gap-3">
        {icon}
        <span>
          <span className="block text-sm text-pearl">{title}</span>
          <span className="block text-[11px] text-mist">v{version}</span>
        </span>
      </span>
      <Link
        to={to}
        onClick={() => track("legal.doc_opened", { doc: docKey })}
        className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold hover:underline"
      >
        Read
      </Link>
    </li>
  );
}
