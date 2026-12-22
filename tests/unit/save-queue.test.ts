import { describe, expect, it } from "vitest";
import { createSaveQueue } from "@/lib/editor/save-queue";
import { canSend, initialSave, saveReducer, type SaveMachine } from "@/lib/editor/save-machine";

/** A fake server that 409s like the real route when baseRevision is stale, plus a client driving the real reducer. */
function harness(latencyMs = 15) {
  let serverRev = 3;
  const log: { base: number; manual: boolean; concurrent: number }[] = [];
  let active = 0;
  let m: SaveMachine = initialSave(3);
  let manualNext = false;
  const send = async (): Promise<boolean> => {
    if (!canSend(m)) return m.status === "saved";
    m = saveReducer(m, { type: "start" });
    const sentSeq = m.seq;
    const manual = manualNext;
    manualNext = false;
    const base = m.revision;
    active++;
    log.push({ base, manual, concurrent: active });
    await new Promise((r) => setTimeout(r, latencyMs));
    active--;
    if (base !== serverRev) {
      m = saveReducer(m, { type: "conflict", sentSeq, serverRevision: serverRev });
      return false;
    }
    serverRev++;
    m = saveReducer(m, { type: "ok", sentSeq, revision: serverRev });
    return true;
  };
  const q = createSaveQueue(send);
  return {
    q, log,
    state: () => m,
    edit: () => { m = saveReducer(m, { type: "edit" }); },
    manualSave: () => { manualNext = true; m = saveReducer(m, { type: "edit" }); return q.enqueue(); },
  };
}

describe("save queue", () => {
  it("never has two requests in flight and chains each save on the previous response's revision", async () => {
    const h = harness();
    h.edit();
    const a = h.q.enqueue(); // autosave starts
    h.edit();
    const b = h.q.enqueue();
    h.edit();
    const c = h.q.enqueue();
    await Promise.all([a, b, c]);
    expect(h.log.every((l) => l.concurrent === 1)).toBe(true);
    expect(h.log.map((l) => l.base)).toEqual([3, 4]); // b and c coalesced into one follow-up
    expect(h.state().status).toBe("saved");
  });

  it("manual save during an autosave coalesces behind it: no conflict, ends Saved, follow-up is the manual one", async () => {
    const h = harness();
    h.edit();
    const auto = h.q.enqueue();
    h.edit(); // user keeps typing during the autosave
    const manual = h.manualSave(); // Cmd+S
    expect(await Promise.all([auto, manual])).toEqual([true, true]);
    expect(h.log).toEqual([
      { base: 3, manual: false, concurrent: 1 },
      { base: 4, manual: true, concurrent: 1 },
    ]);
    expect(h.state().status).toBe("saved");
    expect(h.state().revision).toBe(5);
  });

  it("continuous typing with repeated Cmd+S never conflicts", async () => {
    const h = harness(8);
    const all: Promise<boolean>[] = [];
    for (let i = 0; i < 40; i++) {
      h.edit();
      if (i % 3 === 0) all.push(h.q.enqueue());
      if (i % 7 === 0) all.push(h.manualSave());
      await new Promise((r) => setTimeout(r, 3));
    }
    await Promise.all(all);
    await h.q.enqueue();
    expect(h.state().status).toBe("saved");
    expect(h.log.every((l) => l.concurrent === 1)).toBe(true);
  });

  it("a failing send does not wedge the queue", async () => {
    let n = 0;
    const q = createSaveQueue(async () => { n++; if (n === 1) throw new Error("boom"); return true; });
    expect(await q.enqueue()).toBe(false);
    expect(await q.enqueue()).toBe(true);
    expect(q.isIdle()).toBe(true);
  });
});
