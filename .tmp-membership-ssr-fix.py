p = "src/routes/membership.tsx"
s = open(p, encoding="utf-8").read()
if "CountUpNumber" in s:
    print("already patched")
    raise SystemExit(0)
pairs = [
    ('import { TiltCard } from "@/components/membership/TiltCard";',
     'import { TiltCard } from "@/components/membership/TiltCard";\nimport { CountUpNumber } from "@/components/membership/CountUpNumber";\nimport {\n  MEMBERSHIP_PAGE_DESCRIPTION,\n  MEMBERSHIP_PAGE_URL,\n  membershipPricingJsonLd,\n} from "@/lib/membership-seo";'),
    ('\nimport { motion, AnimatePresence } from "framer-motion";\n', '\n'),
    ('''export const Route = createFileRoute("/membership")({
  head: () => ({
    meta: [
      { title: "Choose your level — ILWIR Membership" },
      {
        name: "description",
        content:
          "ILWIR+, Pro and Elite. Identity, hosting power and giving. Worship features always free.",
      },
      { property: "og:title", content: "Choose your level — ILWIR" },
      {
        property: "og:description",
        content: "Belong, compete, lead & give. Cancel anytime — no lock-in.",
      },
    ],
  }),
  component: MembershipPage,
});''',
     '''export const Route = createFileRoute("/membership")({
  head: () => ({
    meta: [
      { title: "Choose your level — ILWIR Membership" },
      {
        name: "description",
        content: MEMBERSHIP_PAGE_DESCRIPTION,
      },
      { property: "og:title", content: "Choose your level — ILWIR" },
      {
        property: "og:description",
        content: "Belong, compete, lead & give. Cancel anytime — no lock-in.",
      },
    ],
    links: [{ rel: "canonical", href: MEMBERSHIP_PAGE_URL }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(membershipPricingJsonLd()),
      },
    ],
  }),
  component: MembershipPage,
});'''),
    ('''function CountUp({ value }: { value: number }) {
  return (
    <AnimatePresence mode="popLayout">
      <motion.span
        key={value}
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: -12, opacity: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="inline-block tabular-nums"
      >
        {value}
      </motion.span>
    </AnimatePresence>
  );
}

''', ''),
    ('''                      <span className="text-5xl font-bold tracking-tight">
                        <CountUp value={price} />
                      </span>''',
     '''                      <span
                        className="text-5xl font-bold tracking-tight"
                        data-testid={`membership-price-${tier}`}
                      >
                        <CountUpNumber value={price} />
                      </span>'''),
]
for old, new in pairs:
    assert s.count(old) == 1, (s.count(old), old[:80])
    s = s.replace(old, new)
open(p, "w", encoding="utf-8").write(s)
print("patched ok", len(s))
