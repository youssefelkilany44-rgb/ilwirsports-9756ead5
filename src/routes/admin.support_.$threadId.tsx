import { createFileRoute } from "@tanstack/react-router";
import { AdminSupportPage } from "./admin.support";

export const Route = createFileRoute("/admin/support_/$threadId")({
  component: SupportThreadPage,
});

function SupportThreadPage() {
  const { threadId } = Route.useParams();
  return <AdminSupportPage threadId={threadId} />;
}
