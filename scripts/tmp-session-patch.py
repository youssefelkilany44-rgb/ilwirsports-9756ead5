import os
import sys


def replace_once(s, old, new, label):
    if old not in s:
        print('MISSING: ' + label)
        sys.exit(1)
    if s.count(old) != 1:
        print('NOT UNIQUE (%d): %s' % (s.count(old), label))
        sys.exit(1)
    return s.replace(old, new)


def patch_ssr_deadline():
    p = 'src/lib/ssr-deadline.ts'
    s = open(p, encoding='utf-8').read()
    old = 'export const SSR_LOADER_DEADLINE_MS = 5_000;'
    new = old + """

// Session detail / session slug SSR budget. These routes race several reads;
// 2.5s matches the public preview read's own budget, so a slow database
// serves the shell and lets the client query take over instead of holding
// the request for 5-10s.
export const SSR_SESSION_DEADLINE_MS = 2_500;"""
    s = replace_once(s, old, new, 'ssr deadline const')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)


def patch_session_detail_route():
    p = 'src/routes/sessions.$sessionId.tsx'
    s = open(p, encoding='utf-8').read()
    s = replace_once(
        s,
        'import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";',
        'import { withDeadline, SSR_SESSION_DEADLINE_MS } from "@/lib/ssr-deadline";',
        'import line',
    )
    start_marker = '    const [exists, isPublic, cancelled] = await Promise.all(['
    end_marker = '    if (shouldReturnSessionNotFound(exists, deps.hasPendingInvite)) throw notFound();'
    a = s.find(start_marker)
    b = s.find(end_marker)
    if a < 0 or b < 0 or b < a:
        print('MISSING loader markers')
        sys.exit(1)
    new_block = """    // 2026-12-26: race all four reads under ONE 2.5s budget. Running the
    // preview after the probes meant a slow database cost 5s + 5s before the
    // shell rendered; one budget keeps the worst case at 2.5s and the client
    // query takes over.
    const [exists, isPublic, cancelled, previewRes] = await Promise.all([
      withDeadline(
        sessionIdExists({ data: { id: params.sessionId } }).catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "sessions.$sessionId exists",
      ),
      withDeadline(
        sessionIsPublic({ data: { id: params.sessionId } }).catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "sessions.$sessionId public",
      ),
      withDeadline(
        sessionIsCancelled({ data: { id: params.sessionId } }).catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "sessions.$sessionId cancelled",
      ),
      withDeadline(
        previewSessionById({ data: { id: params.sessionId } }).catch(() => null),
        SSR_SESSION_DEADLINE_MS,
        null,
        "sessions.$sessionId preview",
      ),
    ]);
"""
    s = s[:a] + new_block + s[b:]
    old_prev = """    const preview = isPublic === true
      ? await withDeadline(
          previewSessionById({ data: { id: params.sessionId } }).catch(() => null),
          SSR_LOADER_DEADLINE_MS,
          null,
          "sessions.$sessionId preview",
        )
      : null;"""
    new_prev = """    // previewSessionById only answers for a public session (visibility=public
    // is filtered server-side), so a private id yields null here.
    const preview = isPublic === true && previewRes && previewRes.found ? previewRes : null;"""
    s = replace_once(s, old_prev, new_prev, 'preview block')
    if 'SSR_LOADER_DEADLINE_MS' in s:
        print('LEFTOVER SSR_LOADER_DEADLINE_MS')
        sys.exit(1)
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)


def patch_session_slug_route():
    p = 'src/routes/session.$slug.tsx'
    s = open(p, encoding='utf-8').read()
    s = replace_once(
        s,
        'import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";',
        'import { withDeadline, SSR_SESSION_DEADLINE_MS } from "@/lib/ssr-deadline";',
        'slug import',
    )
    old_use = """        SSR_LOADER_DEADLINE_MS,
        null,
        "session.$slug preview","""
    new_use = """        SSR_SESSION_DEADLINE_MS,
        null,
        "session.$slug preview","""
    s = replace_once(s, old_use, new_use, 'slug deadline use')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)


def patch_title_hook():
    p = 'src/components/sessions/SessionPremiumTitle.tsx'
    s = open(p, encoding='utf-8').read()
    old = """    document.title = `${title} \u00b7 ${suffix} \u2014 ILWIR SPORTS`;
    og.setAttribute("content", `${title} \u00b7 ${suffix}`);
    return () => {
      document.title = previousTitle;
      if (createdOg) og?.remove();
      else if (og && previousOg !== null) og.setAttribute("content", previousOg);
    };"""
    new = """    const appliedTitle = `${title} \u00b7 ${suffix} \u2014 ILWIR SPORTS`;
    document.title = appliedTitle;
    og.setAttribute("content", `${title} \u00b7 ${suffix}`);
    return () => {
      // Only undo our own title. On SPA navigation the next route's head has
      // already set the new document.title; restoring a captured value here
      // would put the previous page's title back (stale tab title).
      if (document.title === appliedTitle) document.title = previousTitle;
      if (createdOg) og?.remove();
      else if (og && previousOg !== null) og.setAttribute("content", previousOg);
    };"""
    s = replace_once(s, old, new, 'title hook')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)


def patch_root_not_found_title():
    p = 'src/routes/__root.tsx'
    s = open(p, encoding='utf-8').read()
    old = """    return () => {
      document.title = previousTitle;
      meta.remove();
    };"""
    new = """    return () => {
      // Do not clobber a title the next route already set during SPA navigation.
      if (document.title === "Page not found \u2014 ILWIR SPORTS") document.title = previousTitle;
      meta.remove();
    };"""
    s = replace_once(s, old, new, 'root not-found title cleanup')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)


def patch_prayer_card():
    p = 'src/components/sessions/PlayerPrayerCard.tsx'
    s = open(p, encoding='utf-8').read()
    s = replace_once(
        s,
        '{t("pp.mosqueVia", { host: mosque.mirror })}',
        '{t("pp.mosqueVia", { host: "OpenStreetMap" })}',
        'mosque via copy',
    )
    old_fail = """                    {mosque.mirror_failures!
                      .map((failure) => `${failure.host} ${t(mirrorReasonKey(failure.reason))}`)
                      .join(" \u00b7 ")}"""
    new_fail = """                    {Array.from(new Set(mosque.mirror_failures!.map((failure) => t(mirrorReasonKey(failure.reason))))).join(" \u00b7 ")}"""
    s = replace_once(s, old_fail, new_fail, 'mirror failures copy')
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + p)


patch_ssr_deadline()
patch_session_detail_route()
patch_session_slug_route()
patch_title_hook()
patch_root_not_found_title()
patch_prayer_card()

os.remove(os.path.abspath(__file__))
print('done')
