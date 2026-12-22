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
      <h1 className="text-heading">Posts</h1>
      <ul className="mt-6 divide-y divide-ink/20">
        {rows.map((p) => (
          <li key={p.id} className="flex items-baseline justify-between gap-4 py-3">
            <span>{p.title || p.slug}</span>
            <span className="text-small uppercase tracking-wide">{p.status}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
