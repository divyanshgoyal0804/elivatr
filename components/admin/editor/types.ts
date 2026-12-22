import type { Doc } from "@/lib/editor/schema";
import type { PostSettings } from "@/lib/posts/settings-types";

export interface EditorPost {
  id: string;
  title: string;
  status: "draft" | "published" | "trashed";
  draftRevision: number;
  doc: Doc;
  /** Empty draft: focus the title on open. */
  isNew: boolean;
  settings: PostSettings;
  /** Live URL slug (the public address while published). */
  slug: string;
  hasUnpublishedChanges: boolean;
  /** ISO time of the last server-side draft write (to judge whether a browser copy is newer). */
  draftUpdatedAt: string;
  /** Default byline when the author field is empty. */
  adminName: string;
}

export type { SaveStatus as SaveState } from "@/lib/editor/save-machine";
