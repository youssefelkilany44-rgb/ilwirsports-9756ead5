#!/usr/bin/env python3
"""Apply the /welcome + /suppliers pages + unconfirmed delivery wording to the repo checkout."""
import pathlib
import shutil
import sys

ROOT = pathlib.Path.cwd()
PAYLOAD = ROOT / "scripts" / "tmp-pages"


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def write(path: str, text: str) -> None:
    target = ROOT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")


def copy_file(name: str, dest: str) -> None:
    src = PAYLOAD / name
    if not src.exists():
        sys.exit(f"payload missing: {src}")
    target = ROOT / dest
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, target)


def replace_once(text: str, old: str, new: str, label: str) -> str:
    if old not in text:
        sys.exit(f"patch anchor missing: {label}")
    return text.replace(old, new, 1)


copy_file("shipping-wording.ts", "src/lib/shipping-wording.ts")
copy_file("supplier-application.functions.ts", "src/lib/supplier-application.functions.ts")
copy_file("welcome.tsx", "src/routes/welcome.tsx")
copy_file("suppliers.tsx", "src/routes/suppliers.tsx")
copy_file("supplier_applications.sql", "supabase/migrations/20261226183500_supplier_applications.sql")

pd_path = "src/components/store/ProductDetail.tsx"
pd = read(pd_path)
pd = replace_once(
    pd,
    'import { SUPPORTED_SHIPPING_COUNTRIES } from "@/lib/store-shipping";',
    'import { SUPPORTED_SHIPPING_COUNTRIES } from "@/lib/store-shipping";\n'
    'import { shippingUnconfirmedText } from "@/lib/shipping-wording";',
    "ProductDetail import",
)
start_marker = "/**\n * Validate and extract shipping configuration from product.metadata.shipping."
end_marker = "/** Compact one-line trust rail above the sticky mobile CTA. */"
start = pd.find(start_marker)
end = pd.find(end_marker)
if start == -1 or end == -1 or end <= start:
    sys.exit("ProductDetail ShippingEstimate block not found")
new_block = '''function ShippingEstimate({ metadata: _metadata }: { metadata?: unknown }) {
  const { t, locale } = useI18n();

  return (
    <div
      data-testid="pdp-shipping-estimate"
      className="mt-4 rounded-2xl border border-border/80 bg-card/50 p-3.5"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-pearl">
        <Truck className="h-3.5 w-3.5 text-amber-400" />
        <span>{t("store.shipping.title")}</span>
      </div>
      <p
        data-testid="pdp-shipping-unconfirmed"
        className="mt-2 text-[11px] leading-relaxed text-pearl/80"
      >
        {shippingUnconfirmedText(locale)}
      </p>
      <p data-testid="pdp-ships-to" className="mt-1.5 text-[11px] text-pearl/80">
        {t("store.shipping.shipsTo", {
          countries: SUPPORTED_SHIPPING_COUNTRIES.filter((c) => c.region !== "INTL")
            .map((c) => c.label)
            .join(", "),
        })}
      </p>
      <ul className="mt-2 space-y-1 text-[11px] text-pearl/80">
        <li className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
          <span>{t("store.shipping.global")}</span>
        </li>
      </ul>
    </div>
  );
}

'''
pd = pd[:start] + new_block + pd[end:]
write(pd_path, pd)

rt_path = "src/routeTree.gen.ts"
rt = read(rt_path)
rt = replace_once(
    rt,
    "import { Route as AboutRouteImport } from './routes/about'",
    "import { Route as AboutRouteImport } from './routes/about'\n"
    "import { Route as SuppliersRouteImport } from './routes/suppliers'\n"
    "import { Route as WelcomeRouteImport } from './routes/welcome'",
    "routeTree import",
)
about_const = """const AboutRoute = AboutRouteImport.update({
  id: '/about',
  path: '/about',
  getParentRoute: () => rootRouteImport,
} as any)"""
rt = replace_once(
    rt,
    about_const,
    about_const
    + """
const SuppliersRoute = SuppliersRouteImport.update({
  id: '/suppliers',
  path: '/suppliers',
  getParentRoute: () => rootRouteImport,
} as any)
const WelcomeRoute = WelcomeRouteImport.update({
  id: '/welcome',
  path: '/welcome',
  getParentRoute: () => rootRouteImport,
} as any)""",
    "routeTree const",
)
if rt.count("  '/about': typeof AboutRoute") != 3:
    sys.exit("routeTree: expected 3 typeof AboutRoute map lines")
rt = rt.replace(
    "  '/about': typeof AboutRoute",
    "  '/about': typeof AboutRoute\n  '/suppliers': typeof SuppliersRoute\n  '/welcome': typeof WelcomeRoute",
)
if rt.count("    | '/about'") != 3:
    sys.exit("routeTree: expected 3 union lines")
rt = rt.replace(
    "    | '/about'",
    "    | '/about'\n    | '/suppliers'\n    | '/welcome'",
)
if rt.count("  AboutRoute: typeof AboutRoute\n") != 1:
    sys.exit("routeTree: expected 1 routeChildren type line")
rt = replace_once(
    rt,
    "  AboutRoute: typeof AboutRoute\n",
    "  AboutRoute: typeof AboutRoute\n  SuppliersRoute: typeof SuppliersRoute\n  WelcomeRoute: typeof WelcomeRoute\n",
    "routeTree children type",
)
about_frb = """    '/about': {
      id: '/about'
      path: '/about'
      fullPath: '/about'
      preLoaderRoute: typeof AboutRouteImport
      parentRoute: typeof rootRouteImport
    }"""
rt = replace_once(
    rt,
    about_frb,
    about_frb
    + """
    '/suppliers': {
      id: '/suppliers'
      path: '/suppliers'
      fullPath: '/suppliers'
      preLoaderRoute: typeof SuppliersRouteImport
      parentRoute: typeof rootRouteImport
    }
    '/welcome': {
      id: '/welcome'
      path: '/welcome'
      fullPath: '/welcome'
      preLoaderRoute: typeof WelcomeRouteImport
      parentRoute: typeof rootRouteImport
    }""",
    "routeTree FileRoutesByPath",
)
if rt.count("  AboutRoute: AboutRoute,\n") != 1:
    sys.exit("routeTree: expected 1 rootRouteChildren line")
rt = replace_once(
    rt,
    "  AboutRoute: AboutRoute,\n",
    "  AboutRoute: AboutRoute,\n  SuppliersRoute: SuppliersRoute,\n  WelcomeRoute: WelcomeRoute,\n",
    "routeTree children object",
)
write(rt_path, rt)

test_path = "src/test/store-shipping.test.tsx"
tt = read(test_path)
tt = replace_once(
    tt,
    '''    expect(estimateBlock.textContent).toContain("Shipping Estimate");
    expect(estimateBlock.textContent).toContain("Malaysia: Ships in 7–14 days");
    expect(estimateBlock.textContent).toContain("SEA (Singapore, Indonesia, Thailand, Brunei): Ships in 7–14 days");
    expect(estimateBlock.textContent).toContain("International shipping calculated at checkout");''',
    '''    expect(estimateBlock.textContent).toContain("Shipping Estimate");
    expect(estimateBlock.textContent).toContain(
      "Preparation and delivery time not confirmed yet — contact us for an estimate before ordering.",
    );
    expect(estimateBlock.textContent).toContain("International shipping calculated at checkout");''',
    "test default expectations",
)
tt = replace_once(
    tt,
    '''    expect(estimateBlock.textContent).toContain("Shipping: Express courier 2–4 days");
    expect(estimateBlock.textContent).not.toContain("Malaysia: Ships in 7–14 days");''',
    '''    expect(estimateBlock.textContent).toContain(
      "Preparation and delivery time not confirmed yet — contact us for an estimate before ordering.",
    );
    expect(estimateBlock.textContent).not.toContain("Express courier 2–4 days");''',
    "test custom expectations",
)
tt = replace_once(
    tt,
    '''    expect(estimateBlock.textContent).toContain("Malaysia: Ships in 7–14 days");
    expect(estimateBlock.textContent).toContain("International shipping calculated at checkout");''',
    '''    expect(estimateBlock.textContent).toContain(
      "Preparation and delivery time not confirmed yet — contact us for an estimate before ordering.",
    );
    expect(estimateBlock.textContent).toContain("International shipping calculated at checkout");''',
    "test malformed expectations",
)
write(test_path, tt)

sm_path = "src/lib/sitemap-shared.ts"
sm = read(sm_path)
sm = replace_once(
    sm,
    '  { path: "/about", changefreq: "monthly", priority: "0.6" },',
    '  { path: "/about", changefreq: "monthly", priority: "0.6" },\n'
    '  { path: "/welcome", changefreq: "weekly", priority: "0.8" },\n'
    '  { path: "/suppliers", changefreq: "monthly", priority: "0.6" },',
    "sitemap entries",
)
write(sm_path, sm)

print("welcome/suppliers patch applied")
