import sys

def rep(s, old, new, label):
    if old not in s:
        print('MISSING: ' + label); sys.exit(1)
    if s.count(old) != 1:
        print('NOT UNIQUE (%d): %s' % (s.count(old), label)); sys.exit(1)
    return s.replace(old, new)

def patch_styles():
    p = 'src/styles.css'
    s = open(p, encoding='utf-8').read()
    if 'ILWIR STORE LIGHT (rev 4)' in s:
        print('styles already patched'); return
    css = r'''

/* ============================================================
 * ILWIR STORE LIGHT (rev 4) — scoped to .ilwir-store-light
 * Applied to the store, product page and checkout roots only.
 * Home page, the 7 tabs and dark mode (PR #603) are untouched.
 * ============================================================ */
.ilwir-store-light {
  --ilwir-bg: #FAFBF8;
  --ilwir-card: #FFFFFF;
  --ilwir-border: #E3E8E4;
  --ilwir-primary: #00875A;
  --ilwir-button: #006D49;
  --ilwir-gold: #C7A34B;
  --ilwir-text: #17251F;
  --ilwir-muted: #46574F;
  --ilwir-tint: #F1F4F1;

  --onyx: var(--ilwir-bg);
  --obsidian: var(--ilwir-card);
  --graphite: var(--ilwir-tint);
  --pearl: var(--ilwir-text);
  --mist: var(--ilwir-muted);
  --emerald-core: var(--ilwir-primary);
  --emerald-glow: var(--ilwir-primary);
  --emerald-deep: var(--ilwir-button);
  --emerald-ink: var(--ilwir-button);
  --gold: var(--ilwir-gold);
  --gold-soft: var(--ilwir-gold);
  --gold-ink: #6F5A24;
  --background: var(--ilwir-bg);
  --foreground: var(--ilwir-text);
  --card: var(--ilwir-card);
  --card-foreground: var(--ilwir-text);
  --popover: var(--ilwir-card);
  --popover-foreground: var(--ilwir-text);
  --primary: var(--ilwir-primary);
  --primary-foreground: #FFFFFF;
  --secondary: var(--ilwir-tint);
  --secondary-foreground: var(--ilwir-text);
  --muted: var(--ilwir-tint);
  --muted-foreground: var(--ilwir-muted);
  --accent: var(--ilwir-gold);
  --accent-foreground: var(--ilwir-text);
  --destructive: #B42318;
  --destructive-foreground: #FFFFFF;
  --border: var(--ilwir-border);
  --input: #D7DFD9;
  --ring: var(--ilwir-primary);
  --badge-emerald-bg: #E7F4EE;
  --badge-emerald-border: #A6D5C2;
  --badge-emerald-fg: var(--ilwir-button);
  --banner-emerald-bg: #EAF6F0;
  --banner-emerald-border: #A6D5C2;
  --banner-emerald-fg: #0B4A35;
  --banner-warning-bg: #FBF5E8;
  --banner-warning-border: #E3C98A;
  --banner-warning-fg: #5A4310;
  --banner-danger-bg: #FDEEEE;
  --banner-danger-border: #E8A8A8;
  --banner-danger-fg: #7A1F1F;
  --cta-emerald-bg: var(--ilwir-button);
  --cta-emerald-fg: #FFFFFF;
  --track-complete: var(--ilwir-primary);
  --track-active: var(--ilwir-gold);
  --track-pending: #D7DFD9;
  --surface-1: var(--ilwir-bg);
  --surface-2: var(--ilwir-card);
  --surface-3: var(--ilwir-tint);
  --surface-glass: #F1F4F1;
  --surface-elevated: var(--ilwir-card);
  --hairline: #E3E8E4;
  --hairline-strong: #CBD5CE;
  --shadow-1: 0 1px 2px rgba(23, 37, 31, 0.06);
  --shadow-2: 0 4px 16px rgba(23, 37, 31, 0.08);
  --shadow-3: 0 10px 28px rgba(23, 37, 31, 0.1);
  --shadow-4: 0 16px 40px rgba(23, 37, 31, 0.12);
  --shadow-elegant: 0 6px 24px rgba(23, 37, 31, 0.08);
  --action-bar-shadow: 0 -1px 0 0 var(--ilwir-border), 0 -8px 24px -18px rgba(23, 37, 31, 0.2);
  --glow-emerald-sm: none;
  --glow-emerald-md: none;
  --glow-emerald-lg: none;
  --glow-gold-sm: none;
  --glow-gold-md: none;
  --glow-gold-lg: none;
  --gradient-emerald: none;
  --gradient-gold: none;
  --gradient-onyx: none;
  --gradient-barakah: none;

  background-color: var(--ilwir-bg);
  color: var(--ilwir-text);
  color-scheme: light;
  font-family: "Inter", "IBM Plex Sans Arabic", ui-sans-serif, system-ui, sans-serif;
}
.ilwir-store-light[dir="rtl"] {
  font-family: "IBM Plex Sans Arabic", "Inter", ui-sans-serif, system-ui, sans-serif;
}
.ilwir-store-light :where(h1, h2, h3, h4, .font-display) {
  font-family: "Inter", "IBM Plex Sans Arabic", ui-sans-serif, system-ui, sans-serif !important;
  letter-spacing: -0.01em;
}
.ilwir-store-light[dir="rtl"] :where(h1, h2, h3, h4, .font-display) {
  font-family: "IBM Plex Sans Arabic", "Inter", ui-sans-serif, system-ui, sans-serif !important;
}
.ilwir-store-light[dir="rtl"] :where(.text-left) { text-align: right; }
.ilwir-store-light[dir="rtl"] :where(.text-right) { text-align: left; }
.ilwir-store-light :where(.bg-black, .bg-onyx, .bg-obsidian) {
  background-color: var(--ilwir-card) !important;
}
.ilwir-store-light :where([class*="bg-black/"], [class*="bg-onyx/"], [class*="bg-obsidian/"], [class*="bg-white/"], [class*="bg-white["]) {
  background-color: var(--ilwir-tint) !important;
}
.ilwir-store-light :where([class*="border-white/"], [class*="border-black/"]) {
  border-color: var(--ilwir-border) !important;
}
.ilwir-store-light :where([class*="ring-white/"], [class*="ring-black/"]) {
  --tw-ring-color: var(--ilwir-border) !important;
}
.ilwir-store-light :where(.text-white, .text-pearl, [class*="text-white/"], [class*="text-pearl/"]) {
  color: var(--ilwir-text) !important;
}
.ilwir-store-light :where(.text-mist, [class*="text-mist/"], [class*="text-zinc-"], [class*="text-slate-"]) {
  color: var(--ilwir-muted) !important;
}
.ilwir-store-light :where(.text-gold, [class*="text-gold/"], .text-gold-soft, .text-gold-ink) {
  color: var(--gold-ink) !important;
}
.ilwir-store-light :where(.text-emerald-glow, [class*="text-emerald-glow/"], .text-emerald-core, [class*="text-emerald-core/"], .text-emerald-200, .text-emerald-300, .text-emerald-400, [class*="text-emerald-2"], [class*="text-emerald-3"], [class*="text-emerald-4"]) {
  color: var(--ilwir-button) !important;
}
.ilwir-store-light :where([class*="text-amber-"], [class*="text-yellow-"]) {
  color: #6B4E12 !important;
}
.ilwir-store-light :where([class*="text-rose-"], [class*="text-red-"]) {
  color: #9B2C2C !important;
}
.ilwir-store-light :where(.text-onyx, .text-obsidian, [class*="text-onyx/"], [class*="text-obsidian/"]) {
  color: var(--ilwir-text) !important;
}
.ilwir-store-light :where([class*="bg-gradient"], [class*="bg-linear"]) {
  background-image: none !important;
}
.ilwir-store-light .bg-gradient-gold {
  background-color: var(--ilwir-button) !important;
  color: #FFFFFF !important;
}
.ilwir-store-light :where(button, a[role="button"]):where([class*="bg-amber-4"], [class*="bg-emerald-4"], [class*="bg-emerald-5"], [class*="bg-emerald-6"], [class*="from-gold"], [class*="from-emerald-"]) {
  background-color: var(--ilwir-button) !important;
  color: #FFFFFF !important;
}
.ilwir-store-light :where([class*="glow-"], [class*="shadow-gold"]) {
  box-shadow: none !important;
}
.ilwir-store-light [data-store-hex],
.ilwir-store-light [data-pdp-ambient] {
  display: none !important;
}
.ilwir-store-light [data-testid="store-card-artwork"] img,
.ilwir-store-light [data-testid="store-card-artwork"] video {
  object-fit: contain !important;
}
.ilwir-store-light :where(button, select, textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])) {
  min-height: 44px;
}
.ilwir-store-light :where(button) {
  min-width: 44px;
}
'''
    s = s.rstrip('\n') + css + '\n'
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)

def patch_root():
    p = 'src/routes/__root.tsx'
    s = open(p, encoding='utf-8').read()
    if 'family=Inter:wght@400;500;600;700' in s:
        print('root already patched'); return
    old = 'family=Amiri:wght@400;700&display=swap'
    if s.count(old) != 2:
        print('MISSING or NOT UNIQUE: root font url (%d)' % s.count(old)); sys.exit(1)
    s = s.replace(old, 'family=Amiri:wght@400;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)

def patch_store_route():
    p = 'src/routes/_tabs.store.tsx'
    s = open(p, encoding='utf-8').read()
    if 'ilwir-store-light' in s:
        print('store route already patched'); return
    s = rep(s, '  component: function StoreRoute() {\n    const { t } = useI18n();', '  component: function StoreRoute() {\n    const { t, dir } = useI18n();', 'store component useI18n')
    old_block = '''          <ReportingErrorBoundary source="store-promo-banner" fallback={() => null}>
            <PromoBanner />
          </ReportingErrorBoundary>
          <ReportingErrorBoundary source="store-early-access" fallback={() => null}>
            <EarlyAccessGreeting />
          </ReportingErrorBoundary>
          <div className="px-5 pt-4">
            <ReportingErrorBoundary source="store-membership-banner" fallback={() => null}>
              <MembershipInlineBanner
                eyebrow={t("store.membershipBanner.eyebrow")}
                title={t("store.membershipBanner.title")}
                subtitle={earlyAccessPromoEnabled ? t("store.membershipBanner.subtitle") : "Explore your verified membership benefits"}
              />
            </ReportingErrorBoundary>
          </div>
          {/* Keep motion-enhanced product cards visible without JavaScript.
              Only this static no-JS CSS overrides the initial reveal opacity;
              hydrated customers retain the normal animation. */}
          <noscript>
            <style>{`[data-ilwir-store-reveal] { opacity: 1 !important; transform: none !important; }`}</style>
          </noscript>
          <Storefront
            source="live" mode="real" initialHome={publicCatalog}
            initialCategory={search?.c} initialQuery={search?.q}
          />
        </ReportingErrorBoundary>'''
    new_block = '''          <div className="ilwir-store-light" dir={dir}>
          <ReportingErrorBoundary source="store-promo-banner" fallback={() => null}>
            <PromoBanner />
          </ReportingErrorBoundary>
          <ReportingErrorBoundary source="store-early-access" fallback={() => null}>
            <EarlyAccessGreeting />
          </ReportingErrorBoundary>
          {/* Keep motion-enhanced product cards visible without JavaScript.
              Only this static no-JS CSS overrides the initial reveal opacity;
              hydrated customers retain the normal animation. */}
          <noscript>
            <style>{`[data-ilwir-store-reveal] { opacity: 1 !important; transform: none !important; }`}</style>
          </noscript>
          <Storefront
            source="live" mode="real" initialHome={publicCatalog}
            initialCategory={search?.c} initialQuery={search?.q}
          />
          {/* Membership rewards come after the products (rev 4 store order). */}
          <div className="px-5 pt-4">
            <ReportingErrorBoundary source="store-membership-banner" fallback={() => null}>
              <MembershipInlineBanner
                eyebrow={t("store.membershipBanner.eyebrow")}
                title={t("store.membershipBanner.title")}
                subtitle={earlyAccessPromoEnabled ? t("store.membershipBanner.subtitle") : "Explore your verified membership benefits"}
              />
            </ReportingErrorBoundary>
          </div>
          </div>
        </ReportingErrorBoundary>'''
    s = rep(s, old_block, new_block, 'store route JSX block')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)

def patch_storefront():
    p = 'src/components/store/Storefront.tsx'
    s = open(p, encoding='utf-8').read()
    if 'ilwir-store-light' in s:
        print('storefront already patched'); return
    s = rep(s, '  const { t } = useI18n();\n  const { user } = useAuth();', '  const { t, dir } = useI18n();\n  const { user } = useAuth();', 'sf useI18n')
    s = rep(s, '      className="relative pb-24 bg-transparent text-foreground"', '      className="ilwir-store-light relative pb-24 bg-transparent text-foreground"\n      dir={dir}', 'sf root div')
    s = rep(s, '      aria-hidden="true"\n      className="pointer-events-none absolute inset-0 z-0 opacity-[0.06]"', '      aria-hidden="true"\n      data-store-hex=""\n      className="pointer-events-none absolute inset-0 z-0 opacity-[0.06]"', 'sf hex backdrop')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)

def patch_pdp():
    p = 'src/components/store/ProductDetail.tsx'
    s = open(p, encoding='utf-8').read()
    if 'ilwir-store-light' in s:
        print('pdp already patched'); return
    s = rep(s, '  const { t, locale } = useI18n();', '  const { t, locale, dir } = useI18n();', 'pdp useI18n')
    s = rep(s, '      data-webmcp-product-slug={slug}\n', '      data-webmcp-product-slug={slug}\n      dir={dir}\n', 'pdp root dir')
    s = rep(s, '      className="relative min-h-screen bg-onyx pb-[calc(var(--action-bar-offset)+var(--pdp-buy-bar-height,9rem)+0.75rem)] text-pearl"', '      className="ilwir-store-light relative min-h-screen bg-onyx pb-[calc(var(--action-bar-offset)+var(--pdp-buy-bar-height,9rem)+0.75rem)] text-pearl"', 'pdp root class')
    s = rep(s, '      {/* gold ambient — static, no animation */}\n      <div\n        aria-hidden\n', '      {/* gold ambient — static, no animation */}\n      <div\n        aria-hidden\n        data-pdp-ambient=""\n', 'pdp ambient')
    n = s.count('object-cover')
    if n < 1:
        print('MISSING object-cover in pdp'); sys.exit(1)
    s = s.replace('object-cover', 'object-contain')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched %s (object-cover -> contain: %d)' % (p, n))

def patch_checkout():
    p = 'src/components/store/Checkout.tsx'
    s = open(p, encoding='utf-8').read()
    if 'ilwir-store-light' in s:
        print('checkout already patched'); return
    s = rep(s, 'function ScopedCheckout({ source, mode, resumeOrderId }: { source: CheckoutSource; mode: CheckoutMode; resumeOrderId?: string }) {\n  const { t } = useI18n();', 'function ScopedCheckout({ source, mode, resumeOrderId }: { source: CheckoutSource; mode: CheckoutMode; resumeOrderId?: string }) {\n  const { t, dir } = useI18n();', 'checkout useI18n')
    s = rep(s, '<div data-testid="checkout-restricted" className="mx-auto max-w-md p-8 text-center">', '<div data-testid="checkout-restricted" dir={dir} className="ilwir-store-light mx-auto max-w-md p-8 text-center">', 'checkout restricted')
    s = rep(s, 'if(source==="live"&&mode==="real"&&step==="pay"&&replayed&&order)return <div className="mx-auto max-w-2xl p-5">', 'if(source==="live"&&mode==="real"&&step==="pay"&&replayed&&order)return <div dir={dir} className="ilwir-store-light mx-auto max-w-2xl p-5">', 'checkout replayed')
    s = rep(s, '<div role="alert" data-testid="checkout-failed" className="mx-auto max-w-md p-8 text-center">', '<div role="alert" data-testid="checkout-failed" dir={dir} className="ilwir-store-light mx-auto max-w-md p-8 text-center">', 'checkout failed')
    s = rep(s, '<div data-testid="checkout-resume-error" className="mx-auto max-w-md p-8 text-center">', '<div data-testid="checkout-resume-error" dir={dir} className="ilwir-store-light mx-auto max-w-md p-8 text-center">', 'checkout resume-error')
    s = rep(s, '<div data-testid="checkout-empty" className="p-8 text-center">', '<div data-testid="checkout-empty" dir={dir} className="ilwir-store-light p-8 text-center">', 'checkout empty')
    s = rep(s, '      data-testid="checkout-success"\n      className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]"', '      data-testid="checkout-success"\n      dir={dir}\n      className="ilwir-store-light mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]"', 'checkout success root')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)

def patch_guest():
    p = 'src/routes/checkout.guest.tsx'
    s = open(p, encoding='utf-8').read()
    if 'ilwir-store-light' in s:
        print('guest checkout already patched'); return
    s = rep(s, '  const { user, authConfirmed, loading, actorRevision } = useAuth();\n  const { t } = useI18n();', '  const { user, authConfirmed, loading, actorRevision } = useAuth();\n  const { t, dir } = useI18n();', 'guest route useI18n')
    s = rep(s, '    <div className="mx-auto max-w-lg space-y-4 px-5 py-16" role="status">', '    <div className="ilwir-store-light mx-auto max-w-lg space-y-4 px-5 py-16" dir={dir} role="status">', 'guest route loading root')
    s = rep(s, '  const { t } = useI18n();\n  const { variant, qty, slug, draft, ucp_cart, ucp_token } = Route.useSearch();', '  const { t, dir } = useI18n();\n  const { variant, qty, slug, draft, ucp_cart, ucp_token } = Route.useSearch();', 'guest page useI18n')
    s = rep(s, '  return (\n    <div className="mx-auto max-w-lg px-5 py-8">', '  return (\n    <div dir={dir} className="ilwir-store-light mx-auto max-w-lg px-5 py-8">', 'guest page root')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)

if __name__ == '__main__':
    patch_styles()
    patch_root()
    patch_store_route()
    patch_storefront()
    patch_pdp()
    patch_checkout()
    patch_guest()
    print('ALL PATCHED')
