import pathlib

def apply(s, reps):
    for old, new in reps:
        c = s.count(old)
        assert c == 1, (c, old[:80])
        s = s.replace(old, new)
    return s

f = pathlib.Path("src/components/sessions/SessionsFilterSheet.tsx")
s = f.read_text()
s = apply(s, [
    ('className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist active:scale-95 transition"',
     'className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-mist active:scale-95 transition"'),
    ('"shrink-0 rounded-full border px-4 py-2 text-[12px] font-semibold tracking-tight transition active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none",',
     '"inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border px-4 py-2 text-[12px] font-semibold tracking-tight transition active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none",'),
    ('"inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold transition active:scale-[0.96] focus-visible:ring-2 focus-visible:outline-none",',
     '"inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold transition active:scale-[0.96] focus-visible:ring-2 focus-visible:outline-none",'),
])
f.write_text(s)

t = pathlib.Path("src/routes/_tabs.sessions.tsx")
s = t.read_text()
s = apply(s, [
    ('className="min-h-10 rounded-full border border-emerald-core/40 px-3 font-semibold text-emerald-glow"',
     'className="min-h-11 rounded-full border border-emerald-core/40 px-3 font-semibold text-emerald-glow"'),
    ('className="min-h-10 rounded-full border border-border px-3 font-semibold text-pearl disabled:cursor-default disabled:opacity-70"',
     'className="min-h-11 rounded-full border border-border px-3 font-semibold text-pearl disabled:cursor-default disabled:opacity-70"'),
])
t.write_text(s)

p = pathlib.Path("src/components/store/Storefront.tsx")
s = p.read_text()
s = apply(s, [
    ('      {showFloatingCart && cartCount > 0 && (\n        <Link\n          to={cartHref}\n          data-cart-fly-target=""\n          aria-label={t("store.cartCount", { count: cartCount })}',
     '      {showFloatingCart && (\n        <Link\n          to={cartHref}\n          data-cart-fly-target=""\n          aria-label={cartCount > 0 ? t("store.cartCount", { count: cartCount }) : "Open cart"}'),
    ('          <ShoppingBag className="h-6 w-6" />\n          <span\n            className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-onyx px-1 font-mono text-[10px] font-bold tabular-nums text-gold ring-2 ring-gold/60"\n            aria-hidden="true"\n          >\n            {cartCount}\n          </span>',
     '          <ShoppingBag className="h-6 w-6" />\n          {cartCount > 0 && (\n            <span\n              className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-onyx px-1 font-mono text-[10px] font-bold tabular-nums text-gold ring-2 ring-gold/60"\n              aria-hidden="true"\n            >\n              {cartCount}\n            </span>\n          )}'),
])
p.write_text(s)

import os
os.remove(".github/apply-mobile-fix.py")
os.remove(".github/workflows/tmp-apply-mobile-fix.yml")
print("applied OK")
