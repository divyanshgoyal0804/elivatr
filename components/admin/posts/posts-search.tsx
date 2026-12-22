"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Debounced search box: writes `?q=` (server-side ILIKE) while keeping the status tab. */
export function PostsSearch({ initial, status }: { initial: string; status: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const statusRef = useRef(status);
  statusRef.current = status;
  useEffect(() => {
    // Only a change the author typed navigates; switching tabs must never be overridden by a stale timer.
    if (value.trim() === initial) return;
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (value.trim()) p.set("q", value.trim());
      if (statusRef.current && statusRef.current !== "all") p.set("status", statusRef.current);
      const qs = p.toString();
      router.replace(`/admin/posts/${qs ? `?${qs}` : ""}`);
    }, 300);
    return () => clearTimeout(t);
  }, [value, initial, router]);
  return (
    <div className="pl-search">
      <label htmlFor="post-search" className="sr-only">Search posts by title or address</label>
      <input id="post-search" type="search" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Search title or address…" autoComplete="off" className="pl-input" />
    </div>
  );
}
