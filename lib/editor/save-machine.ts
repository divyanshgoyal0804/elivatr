/**
 * Pure state machine behind autosave. The editor never lets a server response touch local content; this reducer only
 * decides what the *indicator* and the next network call should be. A monotonic `seq` is bumped on every local edit and
 * stamped on every request, so a response for an older request can never overwrite newer local state.
 */
export type SaveStatus = "saved" | "saving" | "unsaved" | "offline" | "failed" | "conflict" | "signedout";

export interface SaveMachine {
  status: SaveStatus;
  /** Bumped on every local edit. */
  seq: number;
  /** Highest edit seq the server has acknowledged. */
  savedSeq: number;
  /** Seq of the request in flight (null when idle). */
  inflightSeq: number | null;
  /** Revision the next request is based on. */
  revision: number;
  /** Consecutive transient failures (drives backoff). */
  retries: number;
  /** Server revision reported by a 409. */
  serverRevision: number | null;
}

export type SaveEvent =
  | { type: "edit" }
  | { type: "start" }
  | { type: "ok"; sentSeq: number; revision: number }
  | { type: "conflict"; sentSeq: number; serverRevision: number }
  | { type: "unauthorized"; sentSeq: number }
  | { type: "network"; sentSeq: number }
  | { type: "rejected"; sentSeq: number }
  | { type: "keepMine" }
  | { type: "loadedLatest"; revision: number };

export const initialSave = (revision: number): SaveMachine => ({ status: "saved", seq: 0, savedSeq: 0, inflightSeq: null, revision, retries: 0, serverRevision: null });

/** Exponential backoff: 2s, 4s, 8s … capped at 30s. */
export const retryDelay = (retries: number) => Math.min(30_000, 2_000 * 2 ** Math.max(0, retries - 1));

/** Whether a request may be sent right now. */
export const canSend = (m: SaveMachine) => m.inflightSeq === null && m.status !== "conflict" && m.seq > m.savedSeq;

export function saveReducer(m: SaveMachine, e: SaveEvent): SaveMachine {
  switch (e.type) {
    case "edit": {
      const status: SaveStatus = m.status === "conflict" || m.status === "signedout" || m.status === "offline" ? m.status : m.inflightSeq !== null ? "saving" : "unsaved";
      return { ...m, seq: m.seq + 1, status };
    }
    case "start":
      return { ...m, inflightSeq: m.seq, status: m.status === "conflict" ? m.status : "saving" };
    case "ok": {
      if (e.sentSeq <= m.savedSeq) return { ...m, inflightSeq: null }; // an older response arriving late: ignore
      return { ...m, savedSeq: e.sentSeq, inflightSeq: null, revision: e.revision, retries: 0, serverRevision: null, status: m.seq === e.sentSeq ? "saved" : "unsaved" };
    }
    case "conflict":
      if (e.sentSeq <= m.savedSeq) return { ...m, inflightSeq: null };
      return { ...m, inflightSeq: null, status: "conflict", serverRevision: e.serverRevision };
    case "unauthorized":
      return { ...m, inflightSeq: null, status: "signedout", retries: m.retries + 1 };
    case "network":
      return { ...m, inflightSeq: null, status: "offline", retries: m.retries + 1 };
    case "rejected":
      return { ...m, inflightSeq: null, status: "failed", retries: 0 };
    case "keepMine":
      return { ...m, revision: m.serverRevision ?? m.revision, serverRevision: null, status: "unsaved", seq: m.seq + 1 };
    case "loadedLatest":
      return { ...m, revision: e.revision, serverRevision: null, savedSeq: m.seq, inflightSeq: null, retries: 0, status: "saved" };
  }
}
