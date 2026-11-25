import { z } from "zod";

export const AUTHOR_FOUNDER_SLUG = "yusuf-hatem";
export const AUTHOR_EDITORIAL_SLUG = "ilwir-editorial";
export const AUTHOR_FOUNDER_PORTRAIT = "/authors/yusuf-hatem-avatar.jpg";
export const AUTHOR_FOUNDER_ALIASES = ["Yusuf Hatem", "Yusuf Kilany"] as const;
export const authorProfileKindSchema = z.enum(["person", "organization"]);
const shortText = (max: number, required = false) =>
  z
    .string()
    .trim()
    .min(required ? 1 : 0)
    .max(max)
    .refine(
      // Plain-text labels deliberately reject every ASCII control character.
      // eslint-disable-next-line no-control-regex
      (value) => !/[\u0000-\u001f\u007f]/.test(value),
      "Use plain text without control characters.",
    );
const textList = (maxItems: number, maxLength: number) =>
  z
    .array(shortText(maxLength, true))
    .max(maxItems)
    .default([])
    .refine(
      (values) => new Set(values.map((value) => value.toLowerCase())).size === values.length,
      "Remove duplicate values.",
    );
export const authorProfileSlugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const authorProfileDraftSchema = z
  .object({
    name: shortText(120, true),
    aliases: textList(8, 120).refine((values) => values.length > 0, "Add the exact byline."),
    bio: z.string().trim().max(2500),
    role: shortText(120).default(""),
    expertise: textList(8, 120),
    sports: textList(8, 80),
    education: textList(6, 180),
    languages: textList(8, 40),
    projects: textList(6, 240),
    portraitAssetId: z.string().uuid().nullable().default(null),
  })
  .strict()
  .refine((value) => value.aliases.includes(value.name), {
    message: "The canonical name must be one of the exact bylines.",
    path: ["aliases"],
  });
export type AuthorProfileDraft = z.infer<typeof authorProfileDraftSchema>;
export type AuthorProfileKind = z.infer<typeof authorProfileKindSchema>;

export function emptyAuthorProfileDraft(): AuthorProfileDraft {
  return {
    name: "",
    aliases: [],
    bio: "",
    role: "",
    expertise: [],
    sports: [],
    education: [],
    languages: [],
    projects: [],
    portraitAssetId: null,
  };
}
export function safeAuthorPortrait(value: string): boolean {
  if (value === AUTHOR_FOUNDER_PORTRAIT) return true;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash &&
      /^\/storage\/v1\/object\/public\/store-assets\/library\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(
        url.pathname,
      )
    );
  } catch {
    return false;
  }
}
export const authorPortraitSchema = z
  .object({
    source: z.enum(["none", "legacy", "library"]),
    url: z.string().max(2048).refine(safeAuthorPortrait).nullable(),
    assetId: z.string().uuid().nullable(),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
    mime: z.enum(["image/jpeg", "image/png", "image/webp"]).nullable(),
  })
  .strict()
  .superRefine((portrait, ctx) => {
    const valid =
      portrait.source === "none"
        ? portrait.url === null &&
          portrait.assetId === null &&
          portrait.sha256 === null &&
          portrait.mime === null
        : portrait.source === "legacy"
          ? portrait.url === AUTHOR_FOUNDER_PORTRAIT &&
            portrait.assetId === null &&
            portrait.sha256 === null &&
            portrait.mime === "image/jpeg"
          : Boolean(portrait.url && portrait.assetId && portrait.sha256 && portrait.mime) &&
            portrait.url !== AUTHOR_FOUNDER_PORTRAIT;
    if (!valid) ctx.addIssue({ code: "custom", message: "Invalid portrait provenance." });
  });
export type AuthorPortrait = z.infer<typeof authorPortraitSchema>;
export const noAuthorPortrait: AuthorPortrait = {
  source: "none",
  url: null,
  assetId: null,
  sha256: null,
  mime: null,
};
export const authorProfileStateSchema = z
  .object({
    id: z.string().uuid(),
    slug: authorProfileSlugSchema,
    kind: authorProfileKindSchema,
    seededKey: z.enum(["founder", "editorial"]).nullable(),
    version: z.number().int().positive(),
    draftRevision: z.number().int().positive(),
    publishedRevision: z.number().int().positive().nullable(),
    publishedAt: z.string().datetime({ offset: true }).nullable(),
    archived: z.boolean(),
  })
  .strict();
export type AuthorProfileState = z.infer<typeof authorProfileStateSchema>;
export const authorProfileRevisionSchema = z
  .object({
    revision: z.number().int().positive(),
    document: authorProfileDraftSchema,
    portrait: authorPortraitSchema,
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type AuthorProfileRevision = z.infer<typeof authorProfileRevisionSchema>;
export type AuthorProfileEditorState = {
  profile: AuthorProfileState;
  revision: AuthorProfileRevision;
  history: { revision: number; createdAt: string }[];
};
export type AuthorProfileListItem = {
  profile: AuthorProfileState;
  name: string;
};
export const authorProfileReadSchema = z
  .object({
    id: z.string().uuid(),
    revision: z.number().int().positive().optional(),
  })
  .strict();
export const authorProfileListSchema = z
  .object({
    search: z
      .string()
      .max(100)
      .regex(/^[a-z0-9-]*$/)
      .default(""),
    cursor: authorProfileSlugSchema.optional(),
  })
  .strict();
const requestBase = {
  id: z.string().uuid(),
  requestId: z.string().uuid(),
};
export const authorProfileMutationSchema = z.discriminatedUnion("action", [
  z
    .object({
      ...requestBase,
      action: z.literal("create"),
      expectedVersion: z.literal(0),
      slug: authorProfileSlugSchema,
      kind: authorProfileKindSchema,
      document: authorProfileDraftSchema,
    })
    .strict(),
  z
    .object({
      ...requestBase,
      action: z.literal("save"),
      expectedVersion: z.number().int().positive(),
      document: authorProfileDraftSchema,
    })
    .strict(),
  z
    .object({
      ...requestBase,
      action: z.literal("publish"),
      expectedVersion: z.number().int().positive(),
      targetRevision: z.number().int().positive(),
      approved: z.literal(true),
      approvalNote: z.string().trim().min(1).max(1000),
    })
    .strict(),
  z
    .object({
      ...requestBase,
      action: z.literal("archive"),
      expectedVersion: z.number().int().positive(),
      reason: z.string().trim().min(1).max(500),
    })
    .strict(),
]);
export type AuthorProfileMutation = z.infer<typeof authorProfileMutationSchema>;
export function authorProfileLiveAction(action: AuthorProfileMutation["action"]) {
  return action === "publish" || action === "archive";
}
export const authorProfileReceiptSchema = z
  .object({
    id: z.string().uuid(),
    requestId: z.string().uuid(),
    action: z.enum(["create", "save", "publish", "archive"]),
    version: z.number().int().positive(),
    draftRevision: z.number().int().positive(),
    publishedRevision: z.number().int().positive().nullable(),
    appliedRevision: z.number().int().positive().nullable(),
    archived: z.boolean(),
    committedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type AuthorProfileReceipt = z.infer<typeof authorProfileReceiptSchema>;
export type AuthorProfilePreview = {
  request: AuthorProfileMutation;
  profile: AuthorProfileState;
  revision: AuthorProfileRevision | null;
  token: string;
  approvalMeaning: "An authenticated administrator approves this saved revision; this is not external credential verification.";
};

export const publicAuthorProfileSchema = z
  .object({
    slug: authorProfileSlugSchema,
    kind: authorProfileKindSchema,
    revision: z.number().int().positive(),
    name: shortText(120, true),
    aliases: z.array(shortText(120, true)).min(1).max(8),
    bio: z.string().max(2500),
    role: shortText(120),
    expertise: z.array(shortText(120)).max(8),
    sports: z.array(shortText(80)).max(8),
    education: z.array(shortText(180)).max(6),
    languages: z.array(shortText(40)).max(8),
    projects: z.array(shortText(240)).max(6),
    portraitUrl: z.string().max(2048).refine(safeAuthorPortrait).nullable(),
  })
  .strict()
  .refine((value) => value.aliases.includes(value.name));
export type PublicAuthorProfile = z.infer<typeof publicAuthorProfileSchema>;
export const publicAuthorLookupSchema = z.union([
  z.object({ slug: authorProfileSlugSchema }).strict(),
  z.object({ byline: shortText(120, true) }).strict(),
]);

/** Identity protection applies to every draft and every published revision. */
export function assertAuthorProfileIdentity(
  identity: Pick<AuthorProfileState, "slug" | "kind" | "seededKey">,
  document: AuthorProfileDraft,
  portrait?: AuthorPortrait,
): void {
  if (
    identity.kind === "organization" &&
    (document.role || document.education.length || document.languages.length)
  ) {
    throw new Error("author_profile_organization_person_fields");
  }
  if (identity.seededKey === "founder") {
    if (
      identity.slug !== AUTHOR_FOUNDER_SLUG ||
      identity.kind !== "person" ||
      document.name !== "Yusuf Hatem" ||
      JSON.stringify(document.aliases) !== JSON.stringify(AUTHOR_FOUNDER_ALIASES) ||
      document.portraitAssetId !== null ||
      (portrait && (portrait.source !== "legacy" || portrait.url !== AUTHOR_FOUNDER_PORTRAIT))
    ) {
      throw new Error("author_profile_protected_identity");
    }
  } else if (identity.seededKey === "editorial") {
    if (
      identity.slug !== AUTHOR_EDITORIAL_SLUG ||
      identity.kind !== "organization" ||
      document.name !== "ILWIR Editorial" ||
      JSON.stringify(document.aliases) !== '["ILWIR Editorial"]' ||
      document.portraitAssetId !== null ||
      (portrait && portrait.source !== "none")
    ) {
      throw new Error("author_profile_protected_identity");
    }
  } else if (
    identity.slug === AUTHOR_FOUNDER_SLUG ||
    identity.slug === AUTHOR_EDITORIAL_SLUG ||
    portrait?.source === "legacy"
  ) {
    throw new Error("author_profile_protected_identity");
  }
}
