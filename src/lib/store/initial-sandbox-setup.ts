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
