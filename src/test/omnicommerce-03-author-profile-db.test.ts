// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const actors = {
  admin: "03800000-0000-4000-8000-000000000001",
  superAdmin: "03800000-0000-4000-8000-000000000002",
  manager: "03800000-0000-4000-8000-000000000003",
  moderator: "03800000-0000-4000-8000-000000000004",
  customer: "03800000-0000-4000-8000-000000000005",
  missing: "03800000-0000-4000-8000-000000000006",
};
const none = { source: "none", url: null, assetId: null, sha256: null, mime: null };
const mutationSignature = "public.mutate_article_author_profile(uuid,jsonb,text,jsonb,text)";
const readerSignature = "public.read_article_author_profile(text,text)";
type DbRole = "anon" | "authenticated" | "service_role";
type Request = {
  id: string;
  requestId: string;
  action: string;
  expectedVersion: number;
  [key: string]: unknown;
};
type Receipt = {
  id: string;
  requestId: string;
  action: string;
  version: number;
  draftRevision: number;
  publishedRevision: number | null;
  appliedRevision: number | null;
  archived: boolean;
  committedAt: string;
};
type PublicProfile = {
  slug: string;
  kind: string;
  revision: number;
  name: string;
  aliases: string[];
  bio: string;
  role: string;
  expertise: string[];
  sports: string[];
  education: string[];
  languages: string[];
  projects: string[];
  portraitUrl: string | null;
};
const db = new PGlite();
beforeAll(async () => {
  // Reuse the actual media prerequisite. BYPASSRLS does not grant table writes:
  // the candidate must still revoke those grants and expose only its definer RPC.
  // All candidate statements, including the two deferred seed FKs, share ONE transaction.
  const media = readFileSync(
    "supabase/migrations/20261124223100_omnicommerce_media_library.sql",
    "utf8",
  );
  const candidate = readFileSync("specs/omnicommerce-agent03-authors/author-profiles.sql", "utf8");
  await db.exec(`BEGIN;
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(bucket_id text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE TYPE public.app_role AS ENUM('admin','moderator','user','super_admin','store_manager','tournament_manager');
    CREATE TABLE public.user_roles(user_id uuid NOT NULL,role public.app_role NOT NULL,PRIMARY KEY(user_id,role));
    CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE SQL STABLE AS
      'SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=$1 AND role=$2)';
    INSERT INTO public.user_roles(user_id,role) VALUES
      ('${actors.admin}','admin'),('${actors.superAdmin}','super_admin'),
      ('${actors.manager}','store_manager'),('${actors.moderator}','moderator'),('${actors.customer}','user');
    ${media}
    ${candidate}
    COMMIT;`);
}, 30000);
afterAll(() => db.close());

async function asRole<T>(role: DbRole, work: () => Promise<T>): Promise<T> {
  await db.exec("SET ROLE " + role);
  try {
    return await work();
  } finally {
    await db.exec("RESET ROLE");
  }
}
function draft(name = "Fixture contributor " + randomUUID().slice(0, 8)) {
  return {
    name,
    aliases: [name],
    bio: "Supplied fixture biography.",
    role: "",
    expertise: [] as string[],
    sports: [] as string[],
    education: [] as string[],
    languages: [] as string[],
    projects: [] as string[],
    portraitAssetId: null as string | null,
  };
}
function creation(document = draft(), slug = "fixture-" + randomUUID(), kind = "person") {
  return {
    action: "create",
    id: randomUUID(),
    requestId: randomUUID(),
    expectedVersion: 0,
    slug,
    kind,
    document,
  };
}
function save(id: string, expectedVersion: number, document: ReturnType<typeof draft>) {
  return { action: "save", id, requestId: randomUUID(), expectedVersion, document };
}
function publish(id: string, expectedVersion: number, targetRevision: number) {
  return {
    action: "publish",
    id,
    requestId: randomUUID(),
    expectedVersion,
    targetRevision,
    approved: true,
    approvalNote: "Fixture administrator reviewed the supplied facts.",
  };
}
function archive(id: string, expectedVersion: number) {
  return {
    action: "archive",
    id,
    requestId: randomUUID(),
    expectedVersion,
    reason: "Fixture editorial withdrawal.",
  };
}
async function mutate(
  request: Request,
  options: {
    actor?: string | null;
    role?: DbRole;
    portrait?: unknown;
    nonce?: string | null;
    hash?: string;
  } = {},
): Promise<Receipt> {
  const live = request.action === "publish" || request.action === "archive";
  const nonce =
    options.nonce === undefined ? (live ? randomUUID().replaceAll("-", "") : null) : options.nonce;
  const portrait =
    options.portrait === undefined
      ? request.action === "archive"
        ? null
        : none
      : options.portrait;
  const hash = options.hash ?? createHash("sha256").update(JSON.stringify(request)).digest("hex");
  return asRole(
    options.role ?? "service_role",
    async () =>
      (
        await db.query<{ value: Receipt }>(
          "SELECT public.mutate_article_author_profile($1::uuid,$2::jsonb,$3,$4::jsonb,$5) AS value",
          [
            options.actor === undefined ? actors.admin : options.actor,
            JSON.stringify(request),
            hash,
            portrait === null ? null : JSON.stringify(portrait),
            nonce,
          ],
        )
      ).rows[0].value,
  );
}
async function readPublic(lookup: { slug?: string; byline?: string }, role: DbRole = "anon") {
  return asRole(
    role,
    async () =>
      (
        await db.query<{ value: PublicProfile | null }>(
          "SELECT public.read_article_author_profile($1,$2) AS value",
          [lookup.slug ?? null, lookup.byline ?? null],
        )
      ).rows[0].value,
  );
}
async function state(id: string) {
  return (
    await db.query<{
      version: number;
      draft_revision: number;
      published_revision: number | null;
      archived_at: unknown;
    }>(
      "SELECT version,draft_revision,published_revision,archived_at FROM public.article_author_profiles WHERE id=$1",
      [id],
    )
  ).rows[0];
}
async function counts(id: string) {
  return (
    await db.query<{ revisions: number; receipts: number; aliases: number }>(
      `
    SELECT (SELECT count(*)::int FROM public.article_author_profile_revisions WHERE profile_id=$1) AS revisions,
      (SELECT count(*)::int FROM public.article_author_profile_receipts WHERE profile_id=$1) AS receipts,
      (SELECT count(*)::int FROM public.article_author_profile_aliases WHERE profile_id=$1) AS aliases`,
      [id],
    )
  ).rows[0];
}

describe("author profile SQL aggregate contract", () => {
  it("preserves seeded founder aliases and portrait without inventing an approval actor", async () => {
    const founder = await readPublic({ slug: "yusuf-hatem" });
    expect(founder).toMatchObject({
      kind: "person",
      name: "Yusuf Hatem",
      aliases: ["Yusuf Hatem", "Yusuf Kilany"],
      revision: 1,
      portraitUrl: "/authors/yusuf-hatem-avatar.jpg",
    });
    expect(await readPublic({ byline: "Yusuf Kilany" })).toEqual(founder);
    expect(await readPublic({ byline: "yusuf kilany" })).toBeNull();
    const editorial = await readPublic({ slug: "ilwir-editorial" }, "authenticated");
    expect(editorial).toMatchObject({
      kind: "organization",
      name: "ILWIR Editorial",
      aliases: ["ILWIR Editorial"],
      role: "",
      education: [],
      languages: [],
      portraitUrl: null,
    });
    const seeds = await db.query(
      "SELECT created_by,published_by FROM public.article_author_profiles WHERE seeded_key IS NOT NULL",
    );
    expect(seeds.rows).toEqual([
      { created_by: null, published_by: null },
      { created_by: null, published_by: null },
    ]);
    expect(Object.keys(founder!).sort()).toEqual(
      [
        "aliases",
        "bio",
        "education",
        "expertise",
        "kind",
        "languages",
        "name",
        "portraitUrl",
        "projects",
        "revision",
        "role",
        "slug",
        "sports",
      ].sort(),
    );
  });

  it("denies direct aggregate/history access and mutation RPCs to public callers", async () => {
    const tables = [
      "article_author_profiles",
      "article_author_profile_revisions",
      "article_author_profile_aliases",
      "article_author_profile_receipts",
    ];
    for (const table of tables) {
      const result = await db.query<{
        anon: boolean;
        customer: boolean;
        read: boolean;
        write: boolean;
      }>(
        `
        SELECT has_table_privilege('anon',$1,'SELECT') AS anon,
          has_table_privilege('authenticated',$1,'SELECT') AS customer,
          has_table_privilege('service_role',$1,'SELECT') AS read,
          has_table_privilege('service_role',$1,'INSERT,UPDATE,DELETE') AS write`,
        ["public." + table],
      );
      expect(result.rows[0]).toEqual({ anon: false, customer: false, read: true, write: false });
    }
    const acl = await db.query(
      `
      SELECT has_function_privilege('anon',$1,'EXECUTE') AS anon_write,
        has_function_privilege('authenticated',$1,'EXECUTE') AS customer_write,
        has_function_privilege('service_role',$1,'EXECUTE') AS service_write,
        has_function_privilege('anon',$2,'EXECUTE') AS anon_read,
        has_function_privilege('authenticated',$2,'EXECUTE') AS customer_read`,
      [mutationSignature, readerSignature],
    );
    expect(acl.rows[0]).toEqual({
      anon_write: false,
      customer_write: false,
      service_write: true,
      anon_read: true,
      customer_read: true,
    });
    for (const role of ["anon", "authenticated"] as const) {
      await expect(
        asRole(role, () => db.query("SELECT * FROM public.article_author_profile_revisions")),
      ).rejects.toThrow(/permission denied/);
      await expect(mutate(creation(), { role })).rejects.toThrow(/permission denied/);
    }
    await expect(
      asRole("service_role", () =>
        db.query("UPDATE public.article_author_profiles SET version=version+1"),
      ),
    ).rejects.toThrow(/permission denied/);
    const visible = await asRole("service_role", () =>
      db.query<{ total: number }>(
        "SELECT count(*)::int AS total FROM public.article_author_profiles",
      ),
    );
    expect(visible.rows[0].total).toBeGreaterThanOrEqual(2);
  });

  it("rechecks real admin authority inside the service RPC and accepts super-admin drafts", async () => {
    for (const actor of [actors.manager, actors.moderator, actors.customer, actors.missing, null]) {
      const request = creation();
      await expect(mutate(request, { actor })).rejects.toThrow("author_profile_forbidden");
      expect(await state(request.id)).toBeUndefined();
    }
    const request = creation();
    expect(await mutate(request, { actor: actors.superAdmin })).toMatchObject({
      version: 1,
      publishedRevision: null,
    });
  });

  it("keeps create/save private and leaves the approved revision unchanged after a draft edit", async () => {
    const request = creation();
    const created = await mutate(request);
    expect(created).toMatchObject({ version: 1, draftRevision: 1, publishedRevision: null });
    expect(await readPublic({ slug: request.slug })).toBeNull();
    await mutate(publish(request.id, 1, 1));
    const approved = await readPublic({ slug: request.slug });
    const changed = { ...request.document, bio: "Private revised fixture biography." };
    expect(await mutate(save(request.id, 2, changed))).toMatchObject({
      version: 3,
      draftRevision: 2,
      publishedRevision: 1,
    });
    expect(await readPublic({ slug: request.slug })).toEqual(approved);
    expect((await readPublic({ slug: request.slug }))?.bio).toBe(request.document.bio);
  });

  it("publishes the exact saved historical revision without moving the latest draft pointer", async () => {
    const request = creation();
    await mutate(request);
    await mutate(save(request.id, 1, { ...request.document, bio: "Second saved revision." }));
    await mutate(publish(request.id, 2, 2));
    expect((await readPublic({ slug: request.slug }))?.bio).toBe("Second saved revision.");
    await mutate(save(request.id, 3, { ...request.document, bio: "Third unpublished draft." }));
    const rollback = await mutate(publish(request.id, 4, 1));
    expect(rollback).toMatchObject({
      version: 5,
      draftRevision: 3,
      publishedRevision: 1,
      appliedRevision: 1,
    });
    expect(await readPublic({ slug: request.slug })).toMatchObject({
      revision: 1,
      bio: request.document.bio,
    });
  });

  it("rejects a second writer with the same expected version without partial history or receipts", async () => {
    // PGlite has one connection: this checks stale CAS rollback, not native concurrent lock scheduling.
    const request = creation();
    await mutate(request);
    const first = save(request.id, 1, { ...request.document, bio: "Accepted fixture change." });
    const second = save(request.id, 1, { ...request.document, bio: "Stale fixture change." });
    await mutate(first);
    const before = await counts(request.id);
    await expect(mutate(second)).rejects.toThrow("author_profile_stale_version");
    expect(await state(request.id)).toMatchObject({ version: 2, draft_revision: 2 });
    expect(await counts(request.id)).toEqual(before);
    expect(
      (
        await db.query(
          "SELECT result FROM public.article_author_profile_receipts WHERE request_id=$1",
          [second.requestId],
        )
      ).rows,
    ).toEqual([]);
  });

  it("returns an identical actor/request receipt after later edits and rejects changed payload reuse", async () => {
    const request = creation();
    const original = await mutate(request);
    await mutate(save(request.id, 1, { ...request.document, bio: "Later fixture edit." }));
    const before = await counts(request.id);
    expect(await mutate(request)).toEqual(original);
    expect(await counts(request.id)).toEqual(before);
    expect(await state(request.id)).toMatchObject({ version: 2 });
    await expect(
      mutate({ ...request, document: { ...request.document, bio: "Changed retry payload." } }),
    ).rejects.toThrow("author_profile_idempotency_conflict");
    await expect(mutate(request, { hash: "f".repeat(64) })).rejects.toThrow(
      "author_profile_idempotency_conflict",
    );
    const saveRequest = save(request.id, 2, request.document);
    await mutate(saveRequest);
    await expect(mutate(saveRequest, { actor: actors.superAdmin })).rejects.toThrow(
      "author_profile_stale_version",
    );
  });

  it("consumes a confirmation nonce once and rolls back a different operation that reuses it", async () => {
    const request = creation();
    await mutate(request);
    const nonce = randomUUID().replaceAll("-", "");
    const publication = publish(request.id, 1, 1);
    const receipt = await mutate(publication, { nonce });
    expect(await mutate(publication, { nonce })).toEqual(receipt);
    const before = await counts(request.id);
    await expect(mutate(archive(request.id, 2), { nonce })).rejects.toMatchObject({
      code: "23505",
    });
    expect(await state(request.id)).toMatchObject({
      version: 2,
      archived_at: null,
      published_revision: 1,
    });
    expect(await counts(request.id)).toEqual(before);
    await expect(mutate(archive(request.id, 2), { nonce: null })).rejects.toThrow(
      "author_profile_confirmation_required",
    );
  });

  it("retains alias ownership after removal and archive, refusing reassignment atomically", async () => {
    const shared = "Historical fixture alias " + randomUUID();
    const firstDocument = draft();
    firstDocument.aliases.push(shared);
    const first = creation(firstDocument);
    await mutate(first);
    await mutate(publish(first.id, 1, 1));
    await mutate(save(first.id, 2, { ...firstDocument, aliases: [firstDocument.name] }));
    await mutate(publish(first.id, 3, 2));
    expect(await readPublic({ byline: shared })).toBeNull();
    await mutate(archive(first.id, 4));
    expect(await readPublic({ slug: first.slug })).toBeNull();
    const secondDocument = draft();
    secondDocument.aliases.push(shared);
    const second = creation(secondDocument);
    await mutate(second);
    const before = await counts(second.id);
    await expect(mutate(publish(second.id, 1, 1))).rejects.toThrow("author_profile_alias_conflict");
    expect(await state(second.id)).toMatchObject({ version: 1, published_revision: null });
    expect(await counts(second.id)).toEqual(before);
  });

  it("makes saved revisions, historical alias claims and operation receipts immutable", async () => {
    const request = creation();
    await mutate(request);
    await mutate(publish(request.id, 1, 1));
    const statements = [
      "UPDATE public.article_author_profile_revisions SET document=document WHERE profile_id=$1",
      "DELETE FROM public.article_author_profile_revisions WHERE profile_id=$1",
      "UPDATE public.article_author_profile_aliases SET alias_key=alias_key WHERE profile_id=$1",
      "DELETE FROM public.article_author_profile_aliases WHERE profile_id=$1",
      "UPDATE public.article_author_profile_receipts SET result=result WHERE profile_id=$1",
      "DELETE FROM public.article_author_profile_receipts WHERE profile_id=$1",
    ];
    for (const statement of statements) {
      await expect(db.query(statement, [request.id])).rejects.toThrow(
        "author_profile_immutable_history",
      );
    }
    await expect(
      db.query(
        "UPDATE public.article_author_profiles SET slug='stolen-identity',version=version+1 WHERE id=$1",
        [request.id],
      ),
    ).rejects.toThrow("author_profile_protected_identity");
  });

  it("protects the canonical seeded identity, alias, portrait and Organization boundaries", async () => {
    const seeds = await db.query<{
      id: string;
      seeded_key: string;
      document: ReturnType<typeof draft>;
    }>(`
      SELECT p.id,p.seeded_key,v.document FROM public.article_author_profiles p
      JOIN public.article_author_profile_revisions v ON v.profile_id=p.id AND v.revision=1
      WHERE p.seeded_key IS NOT NULL`);
    const founder = seeds.rows.find((row) => row.seeded_key === "founder")!;
    const editorial = seeds.rows.find((row) => row.seeded_key === "editorial")!;
    await expect(mutate(archive(founder.id, 1))).rejects.toThrow(
      "author_profile_protected_identity",
    );
    await expect(mutate(archive(editorial.id, 1))).rejects.toThrow(
      "author_profile_protected_identity",
    );
    await expect(
      mutate(
        save(founder.id, 1, {
          ...founder.document,
          name: "Changed Founder",
          aliases: ["Changed Founder"],
        }),
      ),
    ).rejects.toThrow("author_profile_protected_identity");
    await expect(mutate(save(founder.id, 1, founder.document))).rejects.toThrow(
      "author_profile_protected_identity",
    );
    await expect(
      mutate(
        save(editorial.id, 1, { ...editorial.document, education: ["Personal qualification"] }),
      ),
    ).rejects.toThrow("author_profile_organization_person_fields");
    await expect(mutate(creation(draft(), "yusuf-hatem"))).rejects.toThrow(
      "author_profile_invalid_request",
    );
    expect(await state(founder.id)).toMatchObject({ version: 1, published_revision: 1 });
  });

  it("binds a portrait to an existing public raster and protects retained assets with a foreign key", async () => {
    const assetId = randomUUID();
    const sha = createHash("sha256").update(assetId).digest("hex");
    const path = "library/" + sha + ".png";
    await db.query(
      `INSERT INTO public.store_media_assets(id,sha256,path,mime,bytes,name,actor)
      VALUES($1,$2,$3,'image/png',128,'Fixture approved portrait',$4)`,
      [assetId, sha, path, actors.admin],
    );
    const document = { ...draft(), portraitAssetId: assetId };
    const request = creation(document);
    const portrait = {
      source: "library",
      url: "https://storage.example.test/storage/v1/object/public/store-assets/" + path,
      assetId,
      sha256: sha,
      mime: "image/png",
    };
    const created = await mutate(request, { portrait });
    await mutate(publish(request.id, 1, 1), { portrait });
    // The exact candidate uses ON DELETE RESTRICT; the observed diagnostic is 23001.
    await expect(
      db.query("DELETE FROM public.store_media_assets WHERE id=$1", [assetId]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "article_author_profile_revisions_portrait_asset_id_fkey",
      table: "article_author_profile_revisions",
    });
    expect(
      (await db.query("SELECT id FROM public.store_media_assets WHERE id=$1", [assetId])).rows,
    ).toEqual([{ id: assetId }]);
    await db.query(
      "UPDATE public.store_media_assets SET archived=true,version=version+1 WHERE id=$1",
      [assetId],
    );
    expect(await mutate(request, { portrait })).toEqual(created);
    await expect(mutate(save(request.id, 2, document), { portrait })).rejects.toThrow(
      "author_profile_portrait_unavailable",
    );
    await expect(mutate(publish(request.id, 2, 1), { portrait })).rejects.toThrow(
      "author_profile_portrait_unavailable",
    );
    expect(await state(request.id)).toMatchObject({ version: 2, published_revision: 1 });
    // Archiving library selection does not rewrite an already approved immutable profile.
    expect((await readPublic({ slug: request.slug }))?.portraitUrl).toBe(portrait.url);
  });

  it("refuses malformed drafts, private portrait URLs and incomplete approval without partial rows", async () => {
    const malformed = [
      { ...creation(), unexpectedAuthority: true },
      { ...creation(), expectedVersion: -1 },
      creation({ ...draft(), bio: "x".repeat(2501) }),
      creation({ ...draft(), name: "", aliases: [] }),
      creation({ ...draft(), role: "Personal title" }, undefined, "organization"),
    ];
    for (const request of malformed) {
      await expect(mutate(request)).rejects.toThrow(
        /author_profile_(invalid_request|invalid_document|organization_person_fields)/,
      );
      expect(await state(request.id)).toBeUndefined();
    }
    const privatePortrait = creation({ ...draft(), portraitAssetId: randomUUID() });
    await expect(
      mutate(privatePortrait, {
        portrait: {
          source: "library",
          assetId: privatePortrait.document.portraitAssetId,
          sha256: "a".repeat(64),
          mime: "image/png",
          url: "https://storage.example.test/storage/v1/object/sign/private/portrait.png?token=fixture",
        },
      }),
    ).rejects.toThrow("author_profile_invalid_portrait");
    expect(await state(privatePortrait.id)).toBeUndefined();
    const request = creation();
    await mutate(request);
    await expect(mutate({ ...publish(request.id, 1, 1), approved: false })).rejects.toThrow(
      "author_profile_invalid_approval",
    );
    expect(await state(request.id)).toMatchObject({ version: 1, published_revision: null });
  });

  it("omits absent, unpublished, QA and future profiles from anonymous projections", async () => {
    expect(await readPublic({ slug: "fixture-never-created" })).toBeNull();
    const hidden = creation();
    await mutate(hidden);
    expect(await readPublic({ slug: hidden.slug })).toBeNull();
    const qa = creation(draft(), "qa-" + randomUUID());
    await mutate(qa);
    await expect(mutate(publish(qa.id, 1, 1))).rejects.toThrow("author_profile_invalid_approval");
    expect(await readPublic({ slug: qa.slug })).toBeNull();
    await mutate(publish(hidden.id, 1, 1));
    // Owner-only fixture adjustment probes the reader's date predicate; no app path schedules profiles.
    await db.query(
      `UPDATE public.article_author_profiles SET published_at=now()+interval '1 day',version=version+1 WHERE id=$1`,
      [hidden.id],
    );
    expect(await readPublic({ slug: hidden.slug })).toBeNull();
    await expect(readPublic({ slug: "yusuf-hatem", byline: "Yusuf Hatem" })).rejects.toThrow(
      "author_profile_invalid_lookup",
    );
  });
});
