/**
 * Serialises draft saves: at most one request is ever in flight, and every save requested meanwhile (autosave, blur,
 * Cmd/Ctrl+S, publish…) coalesces into ONE follow-up that starts only after the in-flight request settled. `send` is
 * called at that moment, so it reads the revision the previous response returned. A user's own tab therefore never sends
 * two requests with the same baseRevision (which the server would answer with 409).
 */
export function createSaveQueue(send: () => Promise<boolean>) {
  let inflight: Promise<boolean> | null = null;
  let queued: Promise<boolean> | null = null;

  const run = (): Promise<boolean> => {
    const p: Promise<boolean> = send()
      .catch(() => false)
      .finally(() => {
        if (inflight === p) inflight = null;
      });
    inflight = p;
    return p;
  };

  return {
    /** Request a save. Resolves with the result of the request that carries this caller's changes. */
    enqueue(): Promise<boolean> {
      // `queued` is only cleared once its follow-up has started; an enqueue in the microtask gap must join it, not start a second send
      if (!inflight && !queued) return run();
      if (!queued) {
        const prev = inflight as Promise<boolean>;
        queued = prev.then(() => {
          queued = null;
          return run();
        });
      }
      return queued;
    },
    /** Resolves once the request currently in flight (if any) has settled. */
    settled: (): Promise<boolean> => inflight ?? Promise.resolve(true),
    isIdle: () => inflight === null && queued === null,
  };
}
