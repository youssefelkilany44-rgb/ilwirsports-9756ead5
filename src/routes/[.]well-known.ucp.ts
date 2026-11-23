import { createFileRoute } from "@tanstack/react-router";
import { getIlwirUcpProfile } from "@/lib/ucp/profile";

/** Public buyer-agent discovery: no merchant auth or secrets. */
export const Route = createFileRoute("/.well-known/ucp" as any)({
  server:{handlers:{GET:async()=>Response.json(getIlwirUcpProfile(),{
    headers:{"Cache-Control":"public, max-age=120","X-Content-Type-Options":"nosniff"},
  })}},
});
