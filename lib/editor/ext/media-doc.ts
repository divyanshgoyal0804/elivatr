/** Pure JSON helpers for media nodes (no tiptap import). */
interface J { type?: string; attrs?: Record<string, unknown>; content?: J[] }
const MEDIA = new Set(["image", "video", "inlineImage", "inlineVideo"]);

/**
 * Serialises the editor JSON for saving: nodes whose upload has not produced a mediaId yet are ABSENT from the
 * saved document (they stay in the editor), and the editor-only `pendingId` marker is removed everywhere.
 */
export function serializeDoc<T extends J>(doc: T): T {
  const walk = (n: J): J | null => {
    if (n.type && MEDIA.has(n.type)) {
      const { pendingId: _p, ...attrs } = n.attrs ?? {};
      void _p;
      if (typeof attrs.mediaId !== "string" || !attrs.mediaId) return null;
      return { ...n, attrs };
    }
    if (!n.content) return n;
    const content = n.content.map(walk).filter((c): c is J => c !== null);
    return { ...n, content };
  };
  return walk(doc) as T;
}

export function countPendingNodes(doc: J): number {
  let n = 0;
  const walk = (x: J) => {
    if (x.type && MEDIA.has(x.type) && !x.attrs?.mediaId) n++;
    x.content?.forEach(walk);
  };
  walk(doc);
  return n;
}
