/**
 * Browser-side safety net: the unsaved draft is mirrored to localStorage, keyed by post id + the server revision it is
 * based on, so an expired session, a crash or a failed network never costs the author their text.
 */
import { docSchema } from "@/lib/editor/schema";
import type { PostSettings } from "@/lib/posts/settings-types";

export interface MirrorData {
  /** Server revision this copy was based on. */
  base: number;
  /** ms since epoch when the copy was written. */
  at: number;
  title: string;
  doc: unknown;
  settings: PostSettings;
}

const PREFIX = "elivatr:draft:";
export const mirrorKey = (id: string, revision: number) => `${PREFIX}${id}:${revision}`;

function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function keysFor(s: Storage, id: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k?.startsWith(`${PREFIX}${id}:`)) out.push(k);
  }
  return out;
}

/** Replace any older mirror of this post with the current one. Never throws (quota/private mode). */
export function writeMirror(id: string, data: MirrorData): boolean {
  const s = store();
  if (!s) return false;
  try {
    const key = mirrorKey(id, data.base);
    for (const k of keysFor(s, id)) if (k !== key) s.removeItem(k);
    s.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function readMirror(id: string): MirrorData | null {
  const s = store();
  if (!s) return null;
  let best: MirrorData | null = null;
  for (const k of keysFor(s, id)) {
    try {
      const d = JSON.parse(s.getItem(k) ?? "null") as MirrorData | null;
      if (d && typeof d.at === "number" && typeof d.title === "string" && docSchema.safeParse(d.doc).success) { if (!best || d.at > best.at) best = d; } else s.removeItem(k); // invalid copies are dropped silently
    } catch {
      s.removeItem(k);
    }
  }
  return best;
}

export function clearMirror(id: string): void {
  const s = store();
  if (!s) return;
  for (const k of keysFor(s, id)) s.removeItem(k);
}

/** Keep a copy of what an explicit "Load latest" / restore is about to replace. */
export function writeBackup(id: string, data: MirrorData): void {
  try {
    store()?.setItem(`elivatr:backup:${id}:${Date.now()}`, JSON.stringify(data));
  } catch {
    /* quota */
  }
}

/** Order-stable equality of what is saved (title + doc + settings). */
export function sameContent(a: { title: string; doc: unknown; settings?: unknown }, b: { title: string; doc: unknown; settings?: unknown }): boolean {
  return a.title === b.title && JSON.stringify(a.doc) === JSON.stringify(b.doc) && JSON.stringify(a.settings ?? null) === JSON.stringify(b.settings ?? null);
}
