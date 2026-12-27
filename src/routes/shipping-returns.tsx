import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useI18n } from "@/lib/i18n";
import { pickLocaleText } from "@/lib/store-trust-settings";
import { getStoreTrustSettings } from "@/lib/store-trust.functions";
import { shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/shipping-returns")({
  // R223: the policy is public storefront information and must be in SSR HTML.
  // A React Query-only client fetch previously delivered just "Loading..."
  // to Google, no-JS customers and the public sitemap's indexed URL.
  loader: async () => {
    try {
      return await getStoreTrustSettings();
    } catch {
      // The existing localized fallback policy remains readable on upstream
      // errors; never infer a delivery promise or new returns eligibility.
      return { delivery_window_text: null, returns_policy_text: null };
    }
  },
  head: () => ({
    meta: [
      { title: "Shipping & Returns — ILWIR SPORTS" },
      {
        name: "description",
        content:
          "How ILWIR SPORTS delivers your order, how to request a return or refund, who pays return shipping, refund timing, and how customised and pre-order items are handled.",
      },
      { property: "og:title", content: "Shipping & Returns — ILWIR SPORTS" },
      { property: "og:url", content: shareUrl.shippingReturns() },
    ],
    links: [{ rel: "canonical", href: shareUrl.shippingReturns() }],
  }),
  component: ShippingReturnsPage,
});

type ReturnsCopy = {
  returnsHeading: string;
  processHeading: string;
  step1: string;
  step2: string;
  step3: string;
  shippingHeading: string;
  shippingBody: string;
  timingHeading: string;
  timingBody: string;
  customHeading: string;
  customBody: string;
  confirmHeading: string;
  confirmIntro: string;
  confirmItems: string[];
};

const RETURNS_COPY: Record<"en" | "ar", ReturnsCopy> = {
  en: {
    returnsHeading: "Returns & refunds",
    processHeading: "How to start a return or refund",
    step1:
      "Contact us from your order (WhatsApp or support) or by email with your order number, the item, and a photo if it arrived damaged or wrong.",
    step2:
      "We review the request and reply with the next step. Please do not post anything back until we confirm the return address in writing.",
    step3:
      "Once the item is received and checked, we confirm the refund or replacement in writing.",
    shippingHeading: "Who pays return shipping",
    shippingBody:
      "This is not confirmed yet — it depends on the supplier's return policy. We will tell you in writing who pays the return shipping (ILWIR, the supplier or you) and the exact return address before you send anything back. Do not ship an item to any address before we confirm it.",
    timingHeading: "Refund timing",
    timingBody:
      "Refunds go back to the original payment method. The exact timeframe depends on the payment provider (HitPay/bank) and the supplier's return confirmation, and it is not confirmed yet. We will give you the confirmed timeframe in writing when we approve the return; the payment provider's own processing time is added after we issue the refund.",
    customHeading: "Customised and pre-order items",
    customBody:
      "Customised items (printed name, number or personal design) and pre-order items are produced to order. If they arrive damaged, defective or not as ordered, contact us within 14 days of delivery with photos — we will arrange a fix, replacement or refund. Change-of-mind returns for customised or pre-order items are not confirmed yet and depend on the printer/supplier's terms; we will confirm them in writing before accepting any such return.",
    confirmHeading: "Still to confirm with our supplier",
    confirmIntro:
      "We do not publish supplier facts until they are confirmed. These points are still being confirmed:",
    confirmItems: [
      "the supplier's return address and whether they accept returns for each product",
      "who pays return shipping (customer, ILWIR or supplier) and whether a collection can be arranged",
      "the refund method and exact processing time, including any payment provider fees",
      "the rules for personalised/custom items and pre-order items",
      "how damaged or wrong items are replaced and who covers the replacement shipping",
      "whether any product has a return window longer than 14 days",
    ],
  },
  ar: {
    returnsHeading: "الإرجاع والاسترداد",
    processHeading: "كيف تبدأ طلب إرجاع أو استرداد",
    step1:
      "تواصل معنا من طلبك (عبر واتساب أو الدعم) أو بالبريد الإلكتروني مع رقم الطلب والمنتج وصورة إن وصل تالفًا أو خاطئًا.",
    step2:
      "نراجع الطلب ونرد عليك بالخطوة التالية. لا ترسل أي منتج قبل أن نؤكد لك عنوان الإرجاع كتابيًا.",
    step3:
      "بعد استلام المنتج وفحصه، نؤكد لك الاسترداد أو الاستبدال كتابيًا.",
    shippingHeading: "من يتحمل تكلفة شحن الإرجاع",
    shippingBody:
      "لم يُؤكَّد بعد — يعتمد ذلك على سياسة الإرجاع لدى المورّد. سنخبرك كتابيًا من يتحمل شحن الإرجاع (ILWIR أو المورّد أو أنت) وعنوان الإرجاع الدقيق قبل أن ترسل أي شيء. لا ترسل المنتج إلى أي عنوان قبل تأكيدنا.",
    timingHeading: "مدة استرداد المبلغ",
    timingBody:
      "يعود المبلغ إلى طريقة الدفع الأصلية. المدة الدقيقة تعتمد على مزوّد الدفع (HitPay/البنك) وعلى تأكيد المورّد للإرجاع، ولم تُؤكَّد بعد. سنعطيك المدة المؤكدة كتابيًا عند الموافقة على الإرجاع؛ وتُضاف مدة معالجة مزوّد الدفع بعد إصدار الاسترداد.",
    customHeading: "المنتجات المخصّصة والطلبات المسبقة",
    customBody:
      "المنتجات المخصّصة (اسم أو رقم مطبوع أو تصميم شخصي) والطلبات المسبقة تُصنع حسب الطلب. إذا وصلت تالفة أو معيبة أو غير مطابقة للطلب، تواصل معنا خلال 14 يومًا من الاستلام مع صور — وسنرتب إصلاحًا أو استبدالًا أو استردادًا. الإرجاع بسبب تغيير الرأي للمنتجات المخصّصة أو الطلبات المسبقة لم يُؤكَّد بعد ويعتمد على شروط المطبعة/المورّد؛ وسنؤكده كتابيًا قبل قبول أي إرجاع من هذا النوع.",
    confirmHeading: "ما يزال بحاجة إلى تأكيد من المورّد",
    confirmIntro:
      "لا ننشر معلومات المورّد قبل تأكيدها. هذه النقاط ما تزال قيد التأكيد:",
    confirmItems: [
      "عنوان الإرجاع لدى المورّد وما إذا كان يقبل الإرجاع لكل منتج",
      "من يتحمل شحن الإرجاع (العميل أم ILWIR أم المورّد) وهل يمكن ترتيب استلام من العنوان",
      "طريقة الاسترداد ومدته الدقيقة، بما في ذلك أي رسوم لمزوّد الدفع",
      "قواعد المنتجات المخصّصة/الشخصية والطلبات المسبقة",
      "كيفية استبدال المنتجات التالفة أو الخاطئة ومن يتحمل شحن الاستبدال",
      "هل لدى أي منتج مدة إرجاع أطول من 14 يومًا",
    ],
  },
};

export function ShippingReturnsPage() {
  const { locale, t } = useI18n();
  const initialPolicy = Route.useLoaderData();
  const getFn = useServerFn(getStoreTrustSettings);
  const { data } = useQuery({
    queryKey: ["store-trust-settings"],
    queryFn: () => getFn(),
    // In SSR and without JavaScript, the same server-verified public record
    // renders immediately; the client may refresh it after hydration.
    initialData: initialPolicy,
    staleTime: 60_000,
    retry: false,
  });

  const delivery =
    pickLocaleText(data?.delivery_window_text, locale) ??
    t("store.trust.deliveryFallback");
  const returns =
    pickLocaleText(data?.returns_policy_text, locale) ??
    t("store.trust.returnsFallback");
  const copy = RETURNS_COPY[locale === "ar" ? "ar" : "en"];
  const isAr = locale === "ar";

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-300/80">
        {t("store.shippingReturns.eyebrow")}
      </p>
      <h1 className="mt-2 font-display text-3xl font-bold text-foreground">
        {t("store.shippingReturns.title")}
      </h1>

      <div className="mt-6 space-y-6">
        <section aria-labelledby="sr-delivery" className="rounded-2xl border border-border bg-card p-5">
          <h2 id="sr-delivery" className="font-display text-lg font-bold text-foreground">
            {t("store.shippingReturns.deliveryHeading")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-foreground/80">{delivery}</p>
        </section>

        <section aria-labelledby="sr-returns" className="rounded-2xl border border-border bg-card p-5">
          <h2 id="sr-returns" className="font-display text-lg font-bold text-foreground">
            {isAr ? copy.returnsHeading : t("store.shippingReturns.returnsHeading")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-foreground/80">{returns}</p>

          <h3 className="mt-5 text-sm font-bold text-foreground">{copy.processHeading}</h3>
          <ol className="mt-2 list-decimal space-y-1.5 ps-5 text-sm leading-relaxed text-foreground/80">
            <li>{copy.step1}</li>
            <li>{copy.step2}</li>
            <li>{copy.step3}</li>
          </ol>

          <h3 className="mt-5 text-sm font-bold text-foreground">{copy.shippingHeading}</h3>
          <p className="mt-1 text-sm leading-relaxed text-foreground/80">{copy.shippingBody}</p>

          <h3 className="mt-5 text-sm font-bold text-foreground">{copy.timingHeading}</h3>
          <p className="mt-1 text-sm leading-relaxed text-foreground/80">{copy.timingBody}</p>

          <h3 className="mt-5 text-sm font-bold text-foreground">{copy.customHeading}</h3>
          <p className="mt-1 text-sm leading-relaxed text-foreground/80">{copy.customBody}</p>
        </section>

        <section aria-labelledby="sr-confirm" className="rounded-2xl border border-amber-400/40 bg-amber-400/5 p-5">
          <h2 id="sr-confirm" className="font-display text-lg font-bold text-foreground">
            {copy.confirmHeading}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-foreground/80">{copy.confirmIntro}</p>
          <ul className="mt-2 list-disc space-y-1.5 ps-5 text-sm leading-relaxed text-foreground/80">
            {copy.confirmItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <p className="text-xs text-foreground/50">{t("store.shippingReturns.contactNote")}</p>
      </div>
    </main>
  );
}
