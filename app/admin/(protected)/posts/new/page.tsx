import { requireAdmin } from "@/lib/auth/guard";
import { NewPostForm } from "./new-post-form";

export const dynamic = "force-dynamic";

export default async function NewPostPage() {
  await requireAdmin();
  return (
    <main id="main" className="px-gutter py-section-sm">
      <NewPostForm />
    </main>
  );
}
