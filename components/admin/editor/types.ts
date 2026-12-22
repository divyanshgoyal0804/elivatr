import type { Doc } from "@/lib/editor/schema";

export interface EditorPost {
  id: string;
  title: string;
  status: "draft" | "published" | "trashed";
  draftRevision: number;
  doc: Doc;
  /** Empty draft: focus the title on open. */
  isNew: boolean;
}

export type SaveState = "saved" | "saving" | "unsaved" | "offline" | "failed";
