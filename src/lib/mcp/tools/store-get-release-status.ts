import { defineTool } from "@lovable.dev/mcp-js";
import { releaseStatusInputSchema, releaseStatusSchema } from "@/lib/store-release-status";
import { readStoreReleaseStatus } from "@/lib/store-release-status.server";
import { errorResult, jsonResult } from "./_admin";
import { guardStaffError, requireStaff, STORE_ROLES } from "./_staff";

export default defineTool({
  name: "store_get_release_status",
  title: "Read the executing store release metadata",
  description:
    "Staff-only read-only source diagnostic. Reads the current handler's bundled build metadata and compares optional exact commit/source-digest pins. A match is only a comparison with reported metadata. GitHub main, Lovable import, completed deployment, migrations, backups and browser acceptance remain separate unverified evidence. Does not fetch a cached public version file or change any release.",
  inputSchema: releaseStatusInputSchema.shape,
  outputSchema: { result: releaseStatusSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    try {
      const guard = await requireStaff(ctx, STORE_ROLES);
      if (!guard.ok) return guardStaffError(guard);
      const parsed = releaseStatusInputSchema.safeParse(input);
      if (!parsed.success) {
        return errorResult(
          "Expected pins must be an exact 40-hex commit and/or 64-hex source digest.",
          "invalid_input",
        );
      }
      return jsonResult(readStoreReleaseStatus(parsed.data), "result");
    } catch {
      return errorResult(
        "Executing release metadata could not be read. Verify the build and retry this read.",
        "release_metadata_unavailable",
      );
    }
  },
});
