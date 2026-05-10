// Global function middleware that attaches the current Supabase access
// token to every server-fn request, so `requireSupabaseAuth` can verify it.
// Client phase only — on the server the auth middleware reads the incoming
// request's Authorization header directly.
import { createMiddleware } from "@tanstack/react-start";
import { supabase } from "./client";

export const attachSupabaseAuthHeader = createMiddleware({ type: "function" }).client(
  async ({ next }) => {
    if (typeof window === "undefined") return next();
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        return next({ headers: { Authorization: `Bearer ${token}` } });
      }
    } catch {
      // ignore — request will go out unauthenticated, server fn returns 401
    }
    return next();
  },
);
