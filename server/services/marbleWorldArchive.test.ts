import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  assertRunningOnFlyServer,
  auditMarbleWorldRecord,
  isMarbleWorldRecord,
  listMarbleWorldRecords,
  makeProductionGcsStat,
  marbleArchiveTargetUri,
  transferMarbleWorldRecord,
  type MarbleTransferDeps,
  type MarbleWorldRecordLite,
} from "./marbleWorldArchive.js";

const BUCKET = "test-bucket";

function rec(over: Partial<MarbleWorldRecordLite> = {}): MarbleWorldRecordLite {
  return {
    taskId: "mw_1",
    userId: 9,
    worldId: "w-1",
    model: "marble-1.1",
    status: "succeeded",
    assets: {
      spz500kGcsUri: "gs://test-bucket/manhua-world/u9/mw_1/scene-500k.spz",
      colliderGlbGcsUri: "gs://test-bucket/manhua-world/u9/mw_1/collider.glb",
    },
    cdnRefs: [],
    file: "/x/mw_1.json",
    ...over,
  };
}

function memGcs(initial: string[] = []) {
  const objects = new Map<string, number>(initial.map(u => [u, 10]));
  const stat = vi.fn(async (uri: string) => (objects.has(uri) ? { byteLength: objects.get(uri) } : null));
  const copy = vi.fn(async (input: { gcsUri: string }) => {
    if (objects.has(input.gcsUri)) throw new Error("exists");
    objects.set(input.gcsUri, 123);
    return { bytes: 123 };
  });
  return { objects, stat, copy };
}

describe("marbleWorldArchive", () => {
  it("recognises Marble records only", () => {
    expect(isMarbleWorldRecord({ taskId: "a", model: "marble-1.1" })).toBe(true);
    expect(isMarbleWorldRecord({ taskId: "a", worldId: "w" })).toBe(true);
    expect(isMarbleWorldRecord({ taskId: "a", model: "atlas-refined", worldId: "w" })).toBe(false);
    expect(isMarbleWorldRecord({ model: "marble-1.1" })).toBe(false);
  });

  it("lists records read-only, skips tmp files, flags cdn refs and unreadable files", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "marble-archive-"));
    await fs.writeFile(path.join(dir, "a.json"), JSON.stringify({ taskId: "a", userId: 1, worldId: "w", model: "marble-1.1", assets: { thumbnailUrl: "https://cdn.marble.worldlabs.ai/x.jpg" } }));
    await fs.writeFile(path.join(dir, "b.json"), JSON.stringify({ taskId: "b", userId: 1, model: "atlas-draft" }));
    await fs.writeFile(path.join(dir, "c.json.tmp.1.x"), "{}");
    await fs.writeFile(path.join(dir, "d.json"), "{bad");
    const before = await fs.readdir(dir);
    const { records, unreadable } = await listMarbleWorldRecords(dir);
    expect(records.map(r => r.taskId)).toEqual(["a"]);
    expect(records[0].cdnRefs).toEqual(["assets.thumbnailUrl"]);
    expect(unreadable).toEqual([path.join(dir, "d.json")]);
    expect(await fs.readdir(dir)).toEqual(before);
  });

  it("audit: recorded gs:// copies count as present; full_res / pano / hq mesh missing", async () => {
    const r = rec();
    const g = memGcs([String(r.assets!.spz500kGcsUri), String(r.assets!.colliderGlbGcsUri)]);
    const audit = await auditMarbleWorldRecord(BUCKET, r, g.stat);
    expect(audit.missing).toEqual(["spzFull", "pano", "hqMesh"]);
  });

  it("audit: stat error is reported, not treated as missing-and-copyable", async () => {
    const r = rec();
    const stat = vi.fn(async () => { throw new Error("gcs_stat_failed:500"); });
    const audit = await auditMarbleWorldRecord(BUCKET, r, stat);
    expect(audit.items.every(i => !i.present && i.statErrors?.length)).toBe(true);
  });

  it("transfer: copies only missing items with links; hq mesh without link = needs_export; idempotent on rerun", async () => {
    const r = rec();
    const g = memGcs([String(r.assets!.spz500kGcsUri), String(r.assets!.colliderGlbGcsUri)]);
    const getLinks = vi.fn(async () => ({ spzFull: "https://cdn.marble.worldlabs.ai/full.spz", spz500k: "https://cdn/500k", pano: "https://cdn/p.jpg" }));
    const deps: MarbleTransferDeps = { bucket: BUCKET, stat: g.stat, getLinks, copy: g.copy };
    const first = await transferMarbleWorldRecord(r, deps, { dryRun: false });
    expect(Object.fromEntries(first.results.map(x => [x.item, x.action]))).toEqual({
      spz500k: "already_present",
      collider: "already_present",
      spzFull: "copied",
      pano: "copied",
      hqMesh: "needs_export",
    });
    expect(g.copy).toHaveBeenCalledTimes(2);
    expect(g.objects.has(marbleArchiveTargetUri(BUCKET, r, "spzFull"))).toBe(true);
    const second = await transferMarbleWorldRecord(r, deps, { dryRun: false });
    expect(g.copy).toHaveBeenCalledTimes(2);
    expect(second.results.filter(x => x.action === "copied")).toEqual([]);
  });

  it("transfer dry-run never copies; nothing to do = no upstream call", async () => {
    const r = rec();
    const g = memGcs();
    const getLinks = vi.fn(async () => ({ spzFull: "https://cdn/full.spz" }));
    const res = await transferMarbleWorldRecord(r, { bucket: BUCKET, stat: g.stat, getLinks, copy: g.copy }, { dryRun: true, items: ["spzFull"] });
    expect(res.results).toEqual([{ item: "spzFull", action: "would_copy", gcsUri: marbleArchiveTargetUri(BUCKET, r, "spzFull") }]);
    expect(g.copy).not.toHaveBeenCalled();

    const all = memGcs(["spzFull", "spz500k", "collider", "pano", "hqMesh"].map(i => marbleArchiveTargetUri(BUCKET, r, i as never)));
    const getLinks2 = vi.fn();
    const done = await transferMarbleWorldRecord(r, { bucket: BUCKET, stat: all.stat, getLinks: getLinks2, copy: all.copy }, { dryRun: false });
    expect(done.upstream).toBe("not_needed");
    expect(getLinks2).not.toHaveBeenCalled();
  });

  it("transfer: world unavailable / copy failure are reported, not thrown", async () => {
    const r = rec();
    const g = memGcs();
    const gone = await transferMarbleWorldRecord(r, { bucket: BUCKET, stat: g.stat, getLinks: async () => null, copy: g.copy }, { dryRun: false, items: ["pano"] });
    expect(gone.results[0]).toMatchObject({ item: "pano", action: "no_upstream_link" });
    const failing = await transferMarbleWorldRecord(r, { bucket: BUCKET, stat: g.stat, getLinks: async () => ({ pano: "https://cdn/p" }), copy: async () => { throw new Error("source_http_403"); } }, { dryRun: false, items: ["pano"] });
    expect(failing.results[0]).toMatchObject({ item: "pano", action: "failed", error: "source_http_403" });
  });

  it("production stat maps 404 to null and rethrows others", async () => {
    const s404 = makeProductionGcsStat(async () => { throw new Error("gcs_stat_failed:404"); });
    expect(await s404("gs://b/o")).toBeNull();
    const s500 = makeProductionGcsStat(async () => { throw new Error("gcs_stat_failed:500"); });
    await expect(s500("gs://b/o")).rejects.toThrow("500");
  });

  it("refuses to run outside a Fly server machine", () => {
    expect(() => assertRunningOnFlyServer({} as NodeJS.ProcessEnv)).toThrow(/Fly/);
    expect(() => assertRunningOnFlyServer({ FLY_APP_NAME: "a", FLY_MACHINE_ID: "m" } as NodeJS.ProcessEnv)).not.toThrow();
  });
});
