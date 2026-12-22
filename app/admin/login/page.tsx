import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/guard";
import { LoginForm } from "@/components/admin/login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getAdminSession()) redirect("/admin/posts/");
  return (
    <main id="main" className="flex min-h-screen flex-col justify-center gap-8 px-gutter py-section-sm">
      <h1 className="text-heading">Sign in</h1>
      <LoginForm />
    </main>
  );
}
