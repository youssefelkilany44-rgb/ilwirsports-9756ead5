/**
 * The three steps that actually fix a lapsed assistant connection.
 *
 * Deliberately plain: the person reading this is already frustrated, and the
 * one detail that matters — the assistant's callback stops listening after a
 * couple of minutes — is the step people lose time on. No deep links into
 * another product's settings modal; those routes are not stable.
 */
import { useI18n } from "@/lib/i18n";

export function AssistantReconnectSteps() {
  const { t } = useI18n();
  return (
    <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">
        {t("sa.reconnect.title")}
      </p>
      <ol
        aria-label={t("sa.reconnect.aria")}
        className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-amber-100/90"
      >
        <li>{t("sa.reconnect.step1")}</li>
        <li>{t("sa.reconnect.step2")}</li>
        <li>{t("sa.reconnect.step3")}</li>
      </ol>
    </div>
  );
}
