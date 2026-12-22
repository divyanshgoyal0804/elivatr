import { getSchema } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { createExtensions } from "./extensions";

let schema: ReturnType<typeof getSchema> | undefined;

/** Server-side parity check: the doc must be constructible in the editor's real ProseMirror schema. Throws if not. */
export function assertEditorCompatible(doc: unknown): void {
  schema ??= getSchema(createExtensions());
  PMNode.fromJSON(schema, doc as Record<string, unknown>).check();
}
