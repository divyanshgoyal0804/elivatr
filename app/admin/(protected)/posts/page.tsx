import Link from "next/link";
import { and, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { PostsSearch } from "@/components/admin/posts/posts-search";
import { RowActions } from "@/components/admin/posts/row-actions";
import { requireAdmin } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { posts } from "@/lib/db/schema";
import { hasUnpublishedChanges } from "@/lib/posts/derive";
import "./posts.css";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "all", label: "All" },
  { key: "drafts", label: "Drafts" },
  { key: "published", label: "Published" },
  { key: "trash", label: "Trash" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const fmt = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(d) : "—");
const fmtDay = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(d) : "—");
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export default async function AdminPostsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.status) ? (sp.status as Tab) : "all";
  const q = (sp.q ?? "").trim().slice(0, 200);
  const db = getDb();

  const byStatus = tab === "all" ? ne(posts.status, "trashed") : tab === "drafts" ? eq(posts.status, "draft") : tab === "published" ? eq(posts.status, "published") : eq(posts.status, "trashed");
  const search = q ? or(ilike(posts.title, `%${escapeLike(q)}%`), ilike(posts.slug, `%${escapeLike(q)}%`), ilike(posts.draftSlug, `%${escapeLike(q)}%`)) : undefined;

  const [rows, counts] = await Promise.all([
    db.select().from(posts).where(and(byStatus, search)).orderBy(desc(posts.updatedAt), desc(posts.id)).limit(300),
    db.select({ status: posts.status, n: sql<number>`count(*)::int` }).from(posts).groupBy(posts.status),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const totals: Record<Tab, number> = { all: count("draft") + count("published"), drafts: count("draft"), published: count("published"), trash: count("trashed") };
  const href = (t: Tab) => `/admin/posts/?${new URLSearchParams({ ...(t !== "all" ? { status: t } : {}), ...(q ? { q } : {}) }).toString()}`;

  return (
    <main id="main" className="px-gutter py-section-sm pl">
      <div className="pl-head">
        <h1 className="text-heading">Posts</h1>
        <Link href="/admin/posts/new/" className="pl-new">New post</Link>
      </div>
      <div className="pl-tools">
        <nav aria-label="Filter posts" className="pl-tabs">
          {TABS.map((t) => (
            <Link key={t.key} href={href(t.key)} aria-current={tab === t.key ? "page" : undefined} className="pl-tab">
              {t.label} <span className="pl-count">{totals[t.key]}</span>
            </Link>
          ))}
        </nav>
        <PostsSearch initial={q} status={tab} />
      </div>
      {rows.length === 0 ? (
        <p className="pl-empty" data-testid="posts-empty">{q ? `No posts match “${q}”.` : tab === "trash" ? "The trash is empty." : "No posts here yet."}</p>
      ) : (
        <div className="pl-scroll">
          <table className="pl-table" data-testid="posts-table">
            <thead>
              <tr><th scope="col">Title</th><th scope="col">Status</th><th scope="col">Updated</th><th scope="col">Published</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const changed = hasUnpublishedChanges(p);
                return (
                  <tr key={p.id} data-slug={p.slug} data-status={p.status}>
                    <th scope="row" className="pl-title">
                      {p.status === "trashed" ? <span>{p.title || "Untitled"}</span> : <Link href={`/admin/posts/${p.id}/edit/`}>{p.title || "Untitled"}</Link>}
                      <span className="pl-slug">/{p.draftSlug ?? p.slug}/</span>
                    </th>
                    <td>
                      <span className={`pl-status pl-status--${p.status}`}>{p.status === "published" ? "Published" : p.status === "trashed" ? "Trash" : "Draft"}</span>
                      {changed ? <span className="pl-changes"> · has unpublished changes</span> : null}
                    </td>
                    <td><time dateTime={p.updatedAt.toISOString()}>{fmt(p.updatedAt)}</time></td>
                    <td>{p.status === "published" ? <time dateTime={p.publishedAt?.toISOString()}>{fmtDay(p.publishedAt)}</time> : "—"}</td>
                    <td><RowActions id={p.id} slug={p.slug} status={p.status} title={p.title} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
