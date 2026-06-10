import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getLastServerFnFailure } from "@/lib/server-fn-debug";

export const getLastServerFnFailureDebug = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin, error } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (error) throw new Error(error.message);
    if (!isAdmin) throw new Error("Forbidden");

    return {
      lastFailure: getLastServerFnFailure(),
      consumers: [
        {
          surface: "Profile",
          route: "/profile",
          serverFns: ["getIdentity", "getAiIdentityPlan", "getPlanCompletions", "getXpFeedPage"],
        },
        {
          surface: "ServerFn dispatcher",
          route: "/_serverFn/:encodedId",
          serverFns: ["All createServerFn handlers"],
        },
      ],
    };
  });
