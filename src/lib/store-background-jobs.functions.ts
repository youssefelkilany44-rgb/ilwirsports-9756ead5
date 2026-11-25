import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { backgroundJobsInput } from "@/lib/store/background-jobs";

export const listStoreBackgroundJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => backgroundJobsInput.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { readStoreBackgroundJobs } = await import("@/lib/store/background-jobs.server");
    return readStoreBackgroundJobs(context.userId, data);
  });
