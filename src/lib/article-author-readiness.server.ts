import { withDeadline } from "./ssr-deadline";

export const AUTHOR_READINESS_DEADLINE_MS = 750;
export type ApprovedAuthorReadiness = { ok: boolean; detail: string };

/** Read only the current approved projection. Historical canonical names are not
 * a substitute for an absent, archived, unpublished or unavailable profile. */
export async function approvedAuthorReadiness(
  byline: string | null | undefined,
): Promise<ApprovedAuthorReadiness> {
  const name = byline?.trim() ?? "";
  if (!name) return { ok: false, detail: "No author set" };
  const absent: ApprovedAuthorReadiness = {
    ok: false,
    detail: `Author "${name}" has no approved public profile page`,
  };
  const unavailable: ApprovedAuthorReadiness = {
    ok: false,
    detail: "The approved author profile is unavailable. Retry verification before publication.",
  };
  try {
    return await withDeadline(
      import("./article-author-profile.server").then(async ({ readPublicAuthorProfile }) => {
        const profile = await readPublicAuthorProfile({ byline: name });
        if (!profile || !profile.aliases.includes(name)) return absent;
        return {
          ok: true,
          detail: `Linked to /authors/${profile.slug} (${profile.kind === "organization" ? "Organization" : "Person"} + ProfilePage; approved revision ${profile.revision})`,
        };
      }),
      AUTHOR_READINESS_DEADLINE_MS,
      unavailable,
      "article author profile readiness",
    );
  } catch {
    return unavailable;
  }
}
