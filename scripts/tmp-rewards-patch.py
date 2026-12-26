#!/usr/bin/env python3
import pathlib


def patch(path, pairs):
    p = pathlib.Path(path)
    s = p.read_text(encoding="utf-8")
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            raise SystemExit(f"{path}: expected 1 occurrence, found {n}: {old[:80]!r}")
        s = s.replace(old, new)
    p.write_text(s, encoding="utf-8")
    print("patched", path)


patch("src/components/store/Storefront.tsx", [
    (
        'import { StoreTeaser } from "./StoreTeaser";\nimport { PowerUpRail } from "./PowerUpRail";',
        'import { StoreTeaser } from "./StoreTeaser";',
    ),
    (
        '    const sourceList = activeCat === "all" && !q && sortOrder === "featured"\n      ? physical : products;',
        '    // XP Power-Ups live on /rewards now; the storefront grid stays physical-only.\n    const sourceList = physical;',
    ),
    (
        '              : `${filtering ? filtered.length : products.length} product${(filtering ? filtered.length : products.length) === 1 ? "" : "s"}${filtering ? " match your selection" : " in the catalog"}`}',
        '              : `${filtering ? filtered.length : physical.length} product${(filtering ? filtered.length : physical.length) === 1 ? "" : "s"}${filtering ? " match your selection" : " in the catalog"}`}',
    ),
    (
        '      ) : products.length === 0 ? (',
        '      ) : physical.length === 0 ? (',
    ),
    (
        '      {/* POWER-UPS — premium digital XP boost rail */}\n      {!filtering && powerUps.length > 0 && (\n        <Reveal reduced={reduced}>\n          <PowerUpRail products={powerUps} source={source} mode={mode} />\n        </Reveal>\n      )}',
        '      {/* XP POWER-UPS — moved to the Rewards area; the store keeps one pointer */}\n      {!filtering && powerUps.length > 0 && (\n        <Reveal reduced={reduced}>\n          <Link\n            to="/rewards"\n            className="mx-5 mt-8 flex items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-gradient-to-r from-amber-500/10 via-card to-card px-4 py-3.5"\n          >\n            <span className="inline-flex items-center gap-2 text-sm font-semibold text-amber-100">\n              <Zap className="h-4 w-4 text-amber-300" /> XP Power-Ups are in Rewards\n            </span>\n            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.18em] text-gold">\n              Open <ArrowRight className="h-3.5 w-3.5" />\n            </span>\n          </Link>\n        </Reveal>\n      )}',
    ),
])

patch("src/routes/rewards.tsx", [
    (
        'import { PersonalMotivation } from "@/components/PersonalMotivation";',
        'import { PersonalMotivation } from "@/components/PersonalMotivation";\nimport { PowerUpRail } from "@/components/store/PowerUpRail";\nimport { useStorefrontHome } from "@/components/store/useStorefrontData";',
    ),
    (
        '  const { user } = useAuth();\n  const reduced = useReducedMotion();\n  const fn = useServerFn(getRewards);',
        '  const { user } = useAuth();\n  const reduced = useReducedMotion();\n  const { data: storeHome } = useStorefrontHome("live");\n  const powerUps = useMemo(\n    () =>\n      (storeHome?.products ?? []).filter(\n        (p) =>\n          p.product_kind === "power_up" ||\n          !!(p.metadata as Record<string, unknown> | null)?.power_up,\n      ),\n    [storeHome?.products],\n  );\n  const fn = useServerFn(getRewards);',
    ),
    (
        '      {/* Reward grid */}\n      <div className="mt-6 flex items-end justify-between gap-3">',
        '      {/* XP Power-Ups — moved here from the store (owner decision 26 Dec 2026) */}\n      {powerUps.length > 0 && (\n        <div className="-mx-5">\n          <PowerUpRail products={powerUps} source="live" mode="real" />\n        </div>\n      )}\n\n      {/* Reward grid */}\n      <div className="mt-6 flex items-end justify-between gap-3">',
    ),
])

patch("src/routes/_tabs.store.tsx", [
    (
        '"Preorder the ILWIR Obsidian Energy flagship — Signal Jersey, Match Kit and Complete Player System — plus Momentum, Ascend and Relentless XP power-ups. Built for players who carry more than a number.",',
        '"Preorder the ILWIR Obsidian Energy flagship — Signal Jersey, Match Kit and Complete Player System. Built for players who carry more than a number.",',
    ),
    (
        '"Preorder the ILWIR Obsidian Energy flagship plus digital XP power-ups. Built for players who carry more than a number.",',
        '"Preorder the ILWIR Obsidian Energy flagship. Built for players who carry more than a number.",',
    ),
    (
        '"ILWIR Obsidian Energy preorder flagship, plus Momentum, Ascend and Relentless XP power-ups.",',
        '"ILWIR Obsidian Energy preorder flagship, plus free Islamic sports guides.",',
    ),
    (
        '"ILWIR Obsidian Energy, Obsidian Energy preorder, football match kit Malaysia, Muslim sportswear, futsal kit, XP boost",',
        '"ILWIR Obsidian Energy, Obsidian Energy preorder, football match kit Malaysia, Muslim sportswear, futsal kit",',
    ),
    (
        'description: "Preorder the ILWIR Obsidian Energy flagship, plus digital XP power-ups and free Islamic sports guides.",',
        'description: "Preorder the ILWIR Obsidian Energy flagship, plus free Islamic sports guides.",',
    ),
])
print("done")
