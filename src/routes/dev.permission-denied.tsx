import { createFileRoute, useSearch } from "@tanstack/react-router";
import { z } from "zod";
import { PermissionDeniedView } from "@/components/PermissionDeniedView";

/**
 * Dev / QA harness. Renders `PermissionDeniedView` with a deterministic
 * error so Playwright visual tests can snapshot each variant. Not linked
 * from anywhere in the app; safe in production because it only mounts the
 * client component with synthetic input.
 */
export const Route = createFileRoute("/dev/permission-denied")({
  validateSearch: z.object({
    intent: z
      .enum(["denied", "join-club", "host-only", "login"])
      .default("denied"),
  }),
  head: () => ({ meta: [{ title: "Permission denied harness" }] }),
  component: Harness,
});

function pgErr(message: string) {
  return Object.assign(new Error(message), { code: "42501" });
}

function Harness() {
  const { intent } = useSearch({ from: "/dev/permission-denied" });
  const error =
    intent === "login"
      ? pgErr("User must be authenticated")
      : intent === "join-club"
        ? pgErr("User must be a member of this club")
        : intent === "host-only"
          ? pgErr("Only host can cancel this session")
          : pgErr("permission denied for table sessions");

  return (
    <main className="min-h-dvh bg-background p-6">
      <PermissionDeniedView error={error} clubId="visual-club-id" resource="session" />
    </main>
  );
}
