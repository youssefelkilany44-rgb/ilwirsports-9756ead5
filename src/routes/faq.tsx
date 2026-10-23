import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/faq")({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: "/settings/support/faq" as never,
      search: location.search as never,
      hash: location.hash,
      replace: true,
    } as never);
  },
  // T101: /faq was noindex,nofollow while also redirecting into
  // /settings/support/faq. A permanent redirect is fine for search, but a
  // noindex on the redirecting route meant the destination was never
  // discovered from here. The destination must itself be crawlable; that is
  // asserted in 022-ad-trust-pages.test.tsx.
  head: () => ({
    meta: [
      { title: "FAQ — ILWIR SPORTS" },
      {
        name: "description",
        content: "Answers to the questions players ask most about ILWIR SPORTS: joining sessions, payments, refunds, clubs and hosting.",
      },
      { property: "og:title", content: "FAQ — ILWIR SPORTS" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/settings/support/faq" }],
  }),
});
