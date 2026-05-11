import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearAuthLapse, markAuthLapse } from "@/lib/auth-lapse";

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setUser(s?.user ?? null);
      // Clear the global auth-lapse flag the moment a real session shows up
      // again; mark it on explicit sign-out so other tabs short-circuit.
      if (s?.user) clearAuthLapse();
      else if (_event === "SIGNED_OUT") markAuthLapse();
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) clearAuthLapse();
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  return {
    session,
    user,
    loading,
    isAuthenticated: !!user,
    signOut: () => supabase.auth.signOut(),
  };
}
