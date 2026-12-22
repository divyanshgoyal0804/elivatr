"use client";

import dynamic from "next/dynamic";
import type { EditorPost } from "./types";

/** The editor (and all of @tiptap) lives in its own client-only chunk, loaded exclusively from admin routes. */
const EditorShell = dynamic(() => import("./editor-shell").then((m) => m.EditorShell), {
  ssr: false,
  loading: () => (
    <div role="status" className="px-gutter py-section-sm text-small">
      Opening editor…
    </div>
  ),
});

export function EditorLoader({ post }: { post: EditorPost }) {
  return <EditorShell post={post} />;
}
