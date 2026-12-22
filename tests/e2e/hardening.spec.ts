import { expect, test } from "@playwright/test";
import { connect, insertPost, login } from "./helpers";

const sql = connect();
const ORIGIN = { Origin: `http://localhost:${process.env.PORT ?? 3100}`, "Content-Type": "application/json" };
test.afterAll(async () => { await sql`delete from posts where slug like 'hdn-%'`; await sql.end(); });

test("publish API: baseRevision required (400); unready media → 422; draft-slug collision → 409; taxonomy bad JSON → 400", async ({ page }) => {
  await login(page);
  await sql`delete from posts where slug like 'hdn-%'`;
  const id = await insertPost(sql, { slug: "hdn-main", title: "Hardening", texts: ["Body."] });
  const post = (url: string, data: string) => page.request.post(url, { data: Buffer.from(data), headers: ORIGIN }); // raw bytes: a string would be JSON-encoded

  expect((await post(`/api/admin/posts/${id}/publish/`, "{}")).status()).toBe(400);
  expect((await post(`/api/admin/posts/${id}/publish/`, '{"baseRevision":0}')).status()).toBe(200);

  // a pending media id referenced by the draft blocks publishing with a readable message
  const [m] = await sql`insert into media (key, kind, mime, bytes, status) values ('hdn/pending.png', 'image', 'image/png', 1, 'pending') returning id`;
  const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }, { type: "image", attrs: { mediaId: m!.id, alt: "" } }] };
  await sql`update posts set draft_doc = ${JSON.stringify(doc)}::jsonb, draft_revision = draft_revision + 1 where id = ${id}`;
  const draft_revision = (await sql`select draft_revision from posts where id = ${id}`)[0]!.draft_revision;
  const bad = await post(`/api/admin/posts/${id}/publish/`, JSON.stringify({ baseRevision: draft_revision }));
  expect(bad.status()).toBe(422);
  expect((await bad.json()).error.message).toMatch(/still uploading, failed, or missing/);
  await sql`update posts set cover_media_id = ${m!.id}, draft_doc = ${JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] })}::jsonb where id = ${id}`;
  expect((await post(`/api/admin/posts/${id}/publish/`, JSON.stringify({ baseRevision: draft_revision }))).status()).toBe(422); // cover counts too
  await sql`update posts set cover_media_id = null where id = ${id}`;
  await sql`delete from media where id = ${m!.id}`;

  // two posts wanting the same new address: the loser gets 409, not a 500
  const other = await insertPost(sql, { slug: "hdn-other", title: "Other" });
  await sql`update posts set draft_slug = 'hdn-other' where id = ${id}`; // bypasses the editor's validation (a concurrent winner)
  const rev = (await sql`select draft_revision from posts where id = ${id}`)[0]!.draft_revision;
  const clash = await post(`/api/admin/posts/${id}/publish/`, JSON.stringify({ baseRevision: rev }));
  expect(clash.status()).toBe(409);
  expect((await clash.json()).error.message).toMatch(/Another post just took that address/);
  void other;

  expect((await post(`/api/admin/taxonomy/`, "{not json")).status()).toBe(400);
  expect((await post(`/api/admin/taxonomy/`, '{"name":""}')).status()).toBe(422);
});
