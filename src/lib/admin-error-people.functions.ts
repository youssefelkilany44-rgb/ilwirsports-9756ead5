/** Short, admin-only display-name lookup for the already visible error-user IDs. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/require-admin.server";

const Input = z.object({
  ids: z.array(z.string().uuid()).max(80),
});

export const getAdminErrorPeopleNames = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => Input.parse(input))
  .handler(async ({ data, context }): Promise<Record<string, string>> => {
    await assertAdmin((context as { userId: string }).userId);
    if (data.ids.length === 0) return {};
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: people, error } = await supabaseAdmin
      .from("profiles")
      .select("id,display_name,username")
      .in("id", [...new Set(data.ids)])
      .limit(80);
    if (error) throw new Error("Admin profile labels unavailable");
    const result: Record<string, string> = {};
    for (const row of people ?? []) {
      if (!data.ids.includes(row.id)) continue;
      const label = (row.display_name || row.username || "").trim();
      if (label) result[row.id] = label.slice(0, 90);
    }
    return result;
  });
