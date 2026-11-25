import { readPublicAuthorProfileFn } from "./article-author-profile.functions";
import { withDeadline } from "./ssr-deadline";
import type { PublicAuthorResolution } from "./article-author-public";

/** A known absence must not resurrect an archived profile. Only an unavailable
 * service permits a caller to use an existing, verified legacy identity. */
export async function loadPublicAuthorProfile(
  input: { slug: string } | { byline: string },
): Promise<PublicAuthorResolution> {
  const unavailable: PublicAuthorResolution = { status: "unavailable", profile: null };
  try {
    return await withDeadline(
      readPublicAuthorProfileFn({ data: input }).then(
        (profile): PublicAuthorResolution =>
          profile ? { status: "published", profile } : { status: "absent", profile: null },
      ),
      750,
      unavailable,
      "public author profile",
    );
  } catch {
    return unavailable;
  }
}
