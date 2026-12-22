"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const { error } = await authClient.signIn.email({ email: String(fd.get("email")), password: String(fd.get("password")) });
    setPending(false);
    if (error) {
      setError("Sign-in failed. Check your email and password.");
      return;
    }
    router.replace("/admin/posts/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full max-w-sm flex-col gap-5">
      <label className="flex flex-col gap-1 text-small font-semibold">
        Email
        <input name="email" type="email" autoComplete="username" required className="border-2 border-ink px-3 py-3 font-normal" />
      </label>
      <label className="flex flex-col gap-1 text-small font-semibold">
        Password
        <input name="password" type="password" autoComplete="current-password" required className="border-2 border-ink px-3 py-3 font-normal" />
      </label>
      {error ? <p role="alert" className="text-small text-red">{error}</p> : null}
      <button type="submit" disabled={pending} className="cta-button justify-center">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
