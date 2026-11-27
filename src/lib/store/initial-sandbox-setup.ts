import { z } from "zod";

const credential = z.string().min(8).max(512).regex(/^\S+$/);
export const initialSandboxSetupInput = z
  .object({
    api_key: credential,
    salt: credential,
    standby_salt: credential.optional(),
  })
  .strict()
  .refine((v) => v.api_key !== v.salt && v.standby_salt !== v.api_key && v.standby_salt !== v.salt);

/** Explicit owner action, never automatic credential migration. */
export const SANDBOX_ADOPTION_PHRASE = "COPY EXISTING SANDBOX CREDENTIALS";
export const initialSandboxAdoptionInput = z
  .object({ confirm_phrase: z.literal(SANDBOX_ADOPTION_PHRASE) })
  .strict();
export type InitialSandboxSetupAccess =
  | "manual_ready"
  | "existing_environment_pair"
  | "environment_conflict"
  | "database_unavailable"
  | "not_eligible";
