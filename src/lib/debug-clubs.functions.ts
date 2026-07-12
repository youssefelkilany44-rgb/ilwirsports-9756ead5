/**
 * Admin-only debug endpoint that, given a user_id, returns every
 * club_members row for that user PLUS a hard-coded map of which tabs /
 * components in the app consume that data. Useful for verifying wiring
 * end to end when a stat looks wrong (e.g. Home "Clubs" tile).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({ userId: z.string().uuid() });

const CONSUMERS = [
  {
    tab: "Home",
    surface: "Quick Stats → Clubs tile",
    source: "src/lib/home.functions.ts (stats.clubs)",
  },
  { tab: "Profile", surface: "My Clubs grid", source: "src/lib/profile.functions.ts (data.clubs)" },
  { tab: "Clubs", surface: "My Clubs list", source: "src/lib/clubs.functions.ts → listMyClubs" },
  { tab: "Chats", surface: "Club chat list", source: "src/routes/_tabs.chats.tsx" },
  {
    tab: "Profile (public)",
    surface: "Mutual clubs",
    source: "src/lib/mutual-context.functions.ts",
  },
];

export const debugClubMembersForUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof Input>) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("club_members")
      .select("club_id, role, joined_at, clubs(name, slug)")
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);

    return {
      userId: data.userId,
      count: rows?.length ?? 0,
      rows: rows ?? [],
      consumers: CONSUMERS,
    };
  });
