import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { SupportChat } from "@/components/support/SupportChat";
import { BackButton } from "@/components/navigation/BackButton";
import { useI18n } from "@/lib/i18n";
import { formatOrderRef } from "@/lib/store/order-contact";

export const Route = createFileRoute("/settings/support/contact")({
  /**
   * Phase E Task 2 — the order card's "Ask about this order" / "Request a
   * refund" controls deep-link here with the order attached. Without reading
   * it, those buttons would drop the customer into a blank thread and the
   * order reference they clicked would be lost: a control that half-works.
   *
   * These are HINTS for the conversation, never entitlement. `SupportChat`
   * already documents that contract (T-014-042) and the server re-checks any
   * order a user claims.
   */
  // `& SearchSchemaInput` keeps BOTH params optional on the link side. Without
  // it TanStack infers a required `search` prop and every existing
  // `<Link to="/settings/support/contact">` in the app stops typechecking.
  validateSearch: (s: { order?: string; topic?: "refund" } & SearchSchemaInput) => ({
    order: typeof s.order === "string" && s.order.trim() ? s.order.trim() : undefined,
    topic: s.topic === "refund" ? ("refund" as const) : undefined,
  }),
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Contact Support — ILWIR" }] }),
  component: ContactSupportPage,
});

function ContactSupportPage() {
  const { t } = useI18n();
  const { order, topic } = Route.useSearch();
  const orderRef = formatOrderRef(order);

  return (
    <div className="relative min-h-dvh bg-background pb-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[36vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/chats" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            {t("ssu.helpEyebrow")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">{t("ssu.contactSupport")}</h1>
        </div>
      </header>
      <main className="relative z-10 mx-auto mt-4 max-w-2xl px-5">
        {orderRef ? (
          <p
            data-testid="support-order-context"
            className="mb-3 rounded-xl border border-border bg-card/60 px-4 py-2.5 text-xs text-mist"
          >
            {topic === "refund" ? t("ssu.contact.refundPrefix") : t("ssu.contact.aboutPrefix")}
            <span className="font-mono tracking-wider text-pearl">{orderRef}</span>
            {". "}
            {topic === "refund" ? t("ssu.contact.refundSuffix") : t("ssu.contact.aboutSuffix")}
          </p>
        ) : null}
        <SupportChat
          asRole="user"
          contextOrderId={order ?? null}
          composerPrefill={
            order
              ? topic === "refund"
                ? t("ssu.contact.prefillRefund", { ref: orderRef })
                : t("ssu.contact.prefillAbout", { ref: orderRef })
              : null
          }
        />
      </main>
    </div>
  );
}
