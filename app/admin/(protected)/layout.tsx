import Link from "next/link";
import { requireAdmin } from "@/lib/auth/guard";
import { SignOutButton } from "@/components/admin/sign-out-button";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b-2 border-ink px-gutter py-3">
        <Link href="/admin/posts/" className="whitespace-nowrap font-display text-lg font-bold">Elivatr admin</Link>
        <div className="flex items-center gap-4 text-small">
          <span className="hidden sm:inline">{session.user.email}</span>
          <SignOutButton />
        </div>
      </header>
      {children}
    </>
  );
}
