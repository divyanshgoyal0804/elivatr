"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";
import { DOC_SCHEMA_VERSION } from "@/lib/editor/schema";

/** Creates an empty draft and opens it in the editor. Server actions are same-origin checked by Next; the guard is explicit. */
export async function createDraftAction(): Promise<void> {
  await requireAdmin();
  const slug = `untitled-${randomBytes(5).toString("hex")}`;
  const [row] = await getDb()
    .insert(posts)
    .values({ slug, title: "", status: "draft", draftDoc: { type: "doc", content: [{ type: "paragraph" }] }, docVersion: DOC_SCHEMA_VERSION })
    .returning({ id: posts.id });
  redirect(`/admin/posts/${row!.id}/edit/`);
}
