import Link from "next/link";
import { desc } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

/** Placeholder list (Task 12 builds the full posts screen). */
export default async function AdminPostsPage() {
  await requireAdmin();
  const rows = await getDb().select().from(posts).orderBy(desc(posts.updatedAt));
  return (
    <main id="main" className="px-gutter py-section-sm">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-heading">Posts</h1>
        <Link href="/admin/posts/new/" className="border-2 border-ink px-4 py-2 font-semibold hover:bg-ink hover:text-paper">New post</Link>
      </div>
      <ul className="mt-6 divide-y divide-ink/20">
        {rows.map((p) => (
          <li key={p.id} className="flex items-baseline justify-between gap-4 py-3">
            <Link href={`/admin/posts/${p.id}/edit/`} className="underline underline-offset-4">{p.title || "Untitled"}</Link>
            <span className="text-small uppercase tracking-wide">{p.status}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
