/**
 * brand-image.functions.ts — server function entry for ILWIR brand transform.
 *
 * The heavy pipeline (photon wasm, storage upload) lives in
 * brand-image.server.ts. That file is stripped from the client bundle,
 * which is required because @cf-wasm/photon ships a `.wasm` ESM import that
 * Vite cannot bundle for the browser. This module only exposes the server
 * function shell and dynamic-imports the server module inside the handler.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const STAFF = ["admin", "store_manager"] as const;
async function assertStoreStaff(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((row) => row.role);
  if (!roles.some((r) => (STAFF as readonly string[]).includes(r))) {
    throw new Error("Staff access required");
  }
}

const BrandInput = z.object({ url: z.string().url() });

// Spec 017: the plain `brandImageAssetForStore` wrapper moved to
// brand-image-asset.server.ts. Exporting a non-server-fn helper here kept a
// dynamic import of the photon module inside the CLIENT graph (this file is
// imported by the admin product dialog), which broke the client build.

export const brandImageForStore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => BrandInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as { userId: string }).userId);
    const mod = await import("@/lib/brand-image.server");
    return mod.brandImageAssetForStore(data.url);
  });
