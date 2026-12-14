/**
 * Little Egypt Shop is closed on ILWIR Sports: the shop runs on its own system
 * at littleegyptshop.my and the owner asked for this path to be gone, with no
 * redirect. The route stays only so the router tree keeps a matching entry;
 * it throws notFound, which renders the app's own 404.
 */
import { createFileRoute, notFound } from "@tanstack/react-router";

export const Route = createFileRoute("/littleegyptshop/product/$slug")({
  beforeLoad: () => {
    throw notFound();
  },
});
