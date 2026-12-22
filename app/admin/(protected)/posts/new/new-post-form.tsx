"use client";

import { useEffect, useRef } from "react";
import { createDraftAction } from "./actions";

/** Creating a post is a POST (server action), never a GET side effect: this form submits itself once on mount. */
export function NewPostForm() {
  const form = useRef<HTMLFormElement>(null);
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    form.current?.requestSubmit();
  }, []);
  return (
    <form ref={form} action={createDraftAction} className="mx-auto max-w-xl">
      <p role="status" className="text-small">Creating a new draft…</p>
      <noscript>
        <button type="submit" className="mt-4 border-2 border-ink px-4 py-2 font-semibold">Create draft</button>
      </noscript>
    </form>
  );
}
