import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  authorProfileListSchema, authorProfileReadSchema, authorProfileMutationSchema,
  publicAuthorLookupSchema,
} from "./article-author-profile";

export const listAuthorProfilesFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => authorProfileListSchema.parse(input))
  .handler(async ({ context, data }) =>
    (await import("./article-author-profile.server")).listAuthorProfiles(context.userId, data));

export const getAuthorProfileFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => authorProfileReadSchema.parse(input))
  .handler(async ({ context, data }) =>
    (await import("./article-author-profile.server")).getAuthorProfile(context.userId, data));

export const saveAuthorProfileDraftFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => authorProfileMutationSchema.parse(input))
  .handler(async ({ context, data }) =>
    (await import("./article-author-profile.server")).saveAuthorProfileDraft(context.userId, data));

export const previewAuthorProfileMutationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => authorProfileMutationSchema.parse(input))
  .handler(async ({ context, data }) =>
    (await import("./article-author-profile.server")).previewAuthorProfileMutation(context.userId, data));

export const confirmAuthorProfileMutationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    request: authorProfileMutationSchema,
    token: z.string().min(1).max(512),
  }).strict().parse(input))
  .handler(async ({ context, data }) =>
    (await import("./article-author-profile.server")).confirmAuthorProfileMutation(context.userId, data.request, data.token));

export const getAuthorProfileOperationFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => authorProfileMutationSchema.parse(input))
  .handler(async ({ context, data }) =>
    (await import("./article-author-profile.server")).getAuthorProfileOperation(context.userId, data));

export const readPublicAuthorProfileFn = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => publicAuthorLookupSchema.parse(input))
  .handler(async ({ data }) =>
    (await import("./article-author-profile.server")).readPublicAuthorProfile(data));
