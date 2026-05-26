import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/badminton-petaling-jaya-courts";

export const Route = createFileRoute("/blog/badminton-petaling-jaya-courts")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Badminton Court PJ — Best Courts in Petaling Jaya 2026",
      description:
        "Looking for a badminton court in PJ or near me? Ranked picks across Petaling Jaya — Setia Alam, KGPA Kelana Jaya, Damansara — by court quality, price and availability tonight.",
      datePublished: "2026-05-26",
      keywords:
        "badminton court pj, badminton court petaling jaya, badminton petaling jaya, badminton near me, ara court badminton hall, new vision badminton court, kota damansara badminton court, setia alam badminton court, badminton malaysia",
    }),
  component: () => (
    <BlogPost
      eyebrow="GUIDE · PETALING JAYA"
      title="Best Badminton Courts in Petaling Jaya (2026)"
      intro="Badminton is Malaysia's quiet national sport. Petaling Jaya alone has over 40 courts spread across community halls, premium clubs and shop-lot setups. After running hundreds of ILWIR sessions across PJ, here's where the rallies actually feel good in 2026."
      sections={[
        {
          heading: "1. Setia Alam Sports Arena",
          body: [
            "Newer venue, BWF-grade flooring, twelve courts under one roof. Bookings run RM30–RM45/hr — split across 4 players, that's about RM10 a head. Air-conditioned, which matters at 8pm in May.",
            "Best for: doubles social play, league nights, anyone who hates sweating through their grip.",
          ],
        },
        {
          heading: "2. KGPA Badminton Centre (Kelana Jaya)",
          body: [
            "Cult favourite among PJ regulars. Wooden sprung floors, proper ceiling height, the lighting is actually planned. Slightly older facility but the playing surface is unbeatable.",
            "Best for: intermediate-to-advanced sessions, smash drills, anyone serious about footwork.",
          ],
        },
        {
          heading: "3. Stadium Badminton Kelana Jaya",
          body: [
            "Public-access stadium courts. Cheap, busy, no frills — RM12–RM18/hr depending on slot. Booking via WhatsApp through the operator, so a host who knows the system saves you 40 minutes.",
            "Best for: casual scratch games, value-first players, weekend mornings.",
          ],
        },
        {
          heading: "4. Damansara Utama Badminton Club",
          body: [
            "Tucked into a shop lot, four courts, run by a former state player. Limited slots but the standard of play is consistently high — turn up at random and you'll find a competitive game.",
            "Best for: solo players looking to slot into rotations, regulars who care about level.",
          ],
        },
        {
          heading: "5. Pickle Social Club (TTDI)",
          body: [
            "Better known for padel and pickleball, but two of their courts convert to badminton on quieter weekday afternoons. Premium pricing, premium experience.",
            "Best for: corporate sessions, mixed-sport clubs, post-game café energy.",
          ],
        },
        {
          heading: "How PJ players actually find games",
          body: [
            "The pain isn't court supply — it's coordination. WhatsApp groups die mid-week, the same three people pay deposits, no-shows kill the vibe.",
            "ILWIR fixes that: post your PJ court on the discover map, set fee per head, players pay through QR before they show. Browse open badminton sessions in PJ tonight and just turn up.",
          ],
        },
      ]}
      cta={{ label: "Find badminton in PJ tonight", to: "/badminton-petaling-jaya" }}
    />
  ),
});
