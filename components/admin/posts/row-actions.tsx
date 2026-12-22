"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function RowActions({ id, slug, status, title }: { id: string; slug: string; status: "draft" | "published" | "trashed"; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: "trash" | "restore" | "delete") {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/admin/posts/${id}/${action}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", credentials: "same-origin" });
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "That did not work.");
      setConfirm(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pl-actions" role="group" aria-label={`Actions for ${title || "Untitled"}`}>
      {status !== "trashed" ? <Link href={`/admin/posts/${id}/edit/`} className="pl-btn">Edit</Link> : null}
      {status === "published" ? <a href={`/${slug}/`} target="_blank" rel="noreferrer" className="pl-btn">View live</a> : null}
      {status === "trashed" ? (
        <>
          <button type="button" className="pl-btn" disabled={busy} onClick={() => void run("restore")}>Restore</button>
          {confirm ? (
            <>
              <button type="button" className="pl-btn pl-btn--danger" disabled={busy} onClick={() => void run("delete")}>Confirm delete forever</button>
              <button type="button" className="pl-btn" onClick={() => setConfirm(false)}>Cancel</button>
            </>
          ) : (
            <button type="button" className="pl-btn pl-btn--danger" onClick={() => setConfirm(true)}>Delete permanently</button>
          )}
        </>
      ) : (
        <button type="button" className="pl-btn" disabled={busy} onClick={() => void run("trash")}>Trash</button>
      )}
      {error ? <span className="pl-error" role="alert">{error}</span> : null}
    </div>
  );
}
