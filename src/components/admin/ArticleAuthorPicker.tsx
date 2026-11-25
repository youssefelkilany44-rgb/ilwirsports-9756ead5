import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createActorScopedFetch } from "@/lib/actor-scoped-fetch";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import {
  listAuthorProfilesFn,
  readPublicAuthorProfileFn,
} from "@/lib/article-author-profile.functions";
import type { AuthorProfileListItem } from "@/lib/article-author-profile";
import type { PublicAuthorResolution } from "@/lib/article-author-public";
import { linkedArticleAuthor } from "@/lib/article-author-identity";
import { AuthorProfilesManager } from "./AuthorProfilesManager";

type Props = { value: string; onChange: (byline: string) => void };
const buttonClass = "min-h-11 rounded-lg border border-border px-3 text-sm disabled:opacity-50";
export function ArticleAuthorPicker(props: Props) {
  const { user, authConfirmed, actorRevision } = useAuth();
  if (!user || !authConfirmed)
    return (
      <p className="mb-2 text-xs text-muted-foreground">
        Confirm your sign-in to choose a published author profile.
      </p>
    );
  return (
    <ScopedAuthorPicker
      key={user.id + ":" + actorRevision}
      {...props}
      actorId={user.id}
      actorRevision={actorRevision}
    />
  );
}
function ScopedAuthorPicker({
  value,
  onChange,
  actorId,
  actorRevision,
}: Props & { actorId: string; actorRevision: number }) {
  const list = useServerFn(listAuthorProfilesFn);
  const read = useServerFn(readPublicAuthorProfileFn);
  const mounted = useRef(false),
    lock = useRef(false),
    lookup = useRef(0);
  const valueState = useRef({ value, revision: 0 });
  if (valueState.current.value !== value)
    valueState.current = { value, revision: valueState.current.revision + 1 };
  const [items, setItems] = useState<AuthorProfileListItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [opened, setOpened] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState<PublicAuthorResolution>({
    status: "unavailable",
    profile: null,
  });
  const current = useCallback(() => {
    const now = authBoot.getState();
    return (
      mounted.current &&
      now.authConfirmed &&
      now.user?.id === actorId &&
      now.actorRevision === actorRevision
    );
  }, [actorId, actorRevision]);
  const scopedFetch = useMemo(
    () =>
      createActorScopedFetch({
        assertCurrent: () => {
          if (!current()) throw new Error("actor_scope_changed");
        },
        accessToken: () => authBoot.getState().session?.access_token,
      }),
    [current],
  );
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      lookup.current++;
    };
  }, []);
  useEffect(() => {
    const ticket = ++lookup.current;
    const timer = setTimeout(() => {
      if (!current()) return;
      void read({ data: { byline: value.trim() || "ILWIR Editorial" } })
        .then((profile) => {
          if (current() && lookup.current === ticket)
            setResolution(
              profile ? { status: "published", profile } : { status: "absent", profile: null },
            );
        })
        .catch(() => {
          if (current() && lookup.current === ticket)
            setResolution({ status: "unavailable", profile: null });
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      lookup.current++;
    };
  }, [value, read, current]);

  async function run(task: () => Promise<void>) {
    if (!current() || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch {
      if (current())
        setError(
          "The published author profile could not be loaded. Try again; your byline has not changed.",
        );
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  async function load(next?: string) {
    const result = await list({
      data: { search: "", ...(next ? { cursor: next } : {}) },
      fetch: scopedFetch,
    });
    if (!current()) return;
    const approved = result.items.filter(
      (item) => item.profile.publishedRevision !== null && !item.profile.archived,
    );
    setItems((previous) => (next ? [...previous, ...approved] : approved));
    setCursor(result.nextCursor);
    setOpened(true);
  }
  async function choose(item: AuthorProfileListItem) {
    const inputRevision = valueState.current.revision;
    const profile = await read({ data: { slug: item.profile.slug } });
    if (!current() || valueState.current.revision !== inputRevision) return;
    if (!profile || profile.revision !== item.profile.publishedRevision)
      throw new Error("author_profile_changed");
    setResolution({ status: "published", profile });
    setOpened(false);
    onChange(profile.name);
  }
  const identity = linkedArticleAuthor(value, resolution);
  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass}
          disabled={busy}
          onClick={() => void run(() => load())}
        >
          Choose published profile
        </button>
        <AuthorProfilesManager />
      </div>
      {opened && (
        <div className="space-y-2 rounded-lg border border-border p-3">
          <p className="text-xs text-muted-foreground">
            Select an approved profile. The current published name is checked before applying it.
          </p>
          {items.length === 0 && <p className="text-sm">No published profiles on this page.</p>}
          <div className="flex flex-wrap gap-2">
            {items.map((item) => (
              <button
                type="button"
                className={buttonClass}
                disabled={busy}
                key={item.profile.id}
                onClick={() => void run(() => choose(item))}
              >
                {item.profile.slug}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {cursor && (
              <button
                type="button"
                className={buttonClass}
                disabled={busy}
                onClick={() => void run(() => load(cursor))}
              >
                Load more profiles
              </button>
            )}
            <button type="button" className={buttonClass} onClick={() => setOpened(false)}>
              Close choices
            </button>
          </div>
        </div>
      )}
      <div className="flex min-h-8 items-center gap-2 text-xs text-muted-foreground">
        {identity.avatar && (
          <img
            src={identity.avatar}
            width={32}
            height={32}
            alt=""
            className="h-8 w-8 rounded-full object-cover"
          />
        )}
        {identity.href ? (
          <a
            href={identity.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center underline"
          >
            Preview {identity.name}'s profile
          </a>
        ) : (
          <span>No published profile is linked to this byline.</span>
        )}
      </div>
      {busy && (
        <p role="status" className="text-xs">
          Checking published profiles…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
