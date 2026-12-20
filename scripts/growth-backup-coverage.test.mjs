import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { inventoryGrowthCoverage, REQUIRED_CORE_FILES, REQUIRED_CURRENT_PLATFORMS, PAID_LEDGER_ARCHIVE_FILE } from "./growth-backup-coverage.mjs";

const hash = raw => createHash("sha256").update(raw).digest("hex");
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "growth-coverage-"));
  fs.mkdirSync(path.join(root, "platform-current"));
  fs.mkdirSync(path.join(root, "platforms"));
  fs.mkdirSync(path.join(root, "history-ledger"));
  const paid = path.join(root,"paid-research/guaikei"); fs.mkdirSync(paid,{recursive:true});
  const jobId="11111111-1111-4111-8111-111111111111";
  fs.writeFileSync(path.join(paid,"index.json"),JSON.stringify({version:1,jobs:[{id:jobId,input:{platform:"tiktok"},status:"completed",items:[{id:"tiktok-one"}]}]}));
  fs.writeFileSync(path.join(paid,"automation.json"),JSON.stringify({version:1,runs:[{platform:"tiktok",jobIds:[jobId]}]}));
  fs.writeFileSync(path.join(paid,`${jobId}.raw.json`),JSON.stringify({errcode:0,data:[{id:"tiktok-one"}]}));
  fs.writeFileSync(path.join(paid,`${jobId}.aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.normalized.json`),JSON.stringify({items:[{id:"tiktok-one"}]}));
  for (const file of REQUIRED_CORE_FILES)
    fs.writeFileSync(path.join(root, file), file === "archive-index.json" ? "[]" : "{}");
  for (const platform of [...REQUIRED_CURRENT_PLATFORMS, "kuaishou", "toutiao"])
    fs.writeFileSync(path.join(root, "platform-current", `${platform}.current.json.gz`), gzipSync(JSON.stringify({ platform, collection: { items: platform === "bilibili" ? [] : [{ id: platform }] } })));
  return root;
}
function snapshot(root, id = "1-1") {
  const output = path.join(root, "backups/current-batches", id);
  const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/snapshot-growth-platform-current-batch.mts", `--output=${output}`, `--batch-id=${id}`, `--asset-generation=batch-${id}`], { env: { ...process.env, GROWTH_STORE_DIR: root }, encoding: "utf8", timeout: 30_000 });
  return { result, output };
}

for (const [label, value] of [
  ["正式包装对象", { updatedAt: "2026-11-06T00:00:00.000Z", archiveIndex: [{ platform: "bilibili", file: "archive/2026-11-04-15/bilibili.json.gz", itemCount: 1 }] }],
  ["旧数组", [{ platform: "douyin", file: "archive/2026-11-04-15/douyin.json.gz", itemCount: 2 }]],
  ["空包装对象", { updatedAt: "2026-11-06T00:00:00.000Z", archiveIndex: [] }],
]) {
  test(`archive-index ${label}保留原始字节和快照哈希`, t => {
    const root = fixture(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const source = path.join(root, "archive-index.json");
    const raw = Buffer.from(JSON.stringify(value, null, 2) + "\n");
    fs.writeFileSync(source, raw);
    const { result, output } = snapshot(root);
    assert.equal(result.status, 0, result.stderr);
    const manifest = JSON.parse(fs.readFileSync(path.join(output, "snapshot-manifest.json")));
    const entry = manifest.coreFiles.find(file => file.relativePath === "archive-index.json");
    assert.equal(entry.bytes, raw.length); assert.equal(entry.sha256, hash(raw));
    assert.deepEqual(fs.readFileSync(path.join(output, entry.snapshotFile)), raw);
    assert.deepEqual(fs.readFileSync(source), raw);
    const summaryPath = path.join(root, "backup-manifest.json");
    execFileSync(process.execPath, ["scripts/build-growth-backup-manifest.mjs", root, summaryPath]);
    const summary = JSON.parse(fs.readFileSync(summaryPath));
    assert.equal(summary.totals.archiveRuns, (Array.isArray(value) ? value : value.archiveIndex).length);
    assert.deepEqual(fs.readFileSync(source), raw);
  });
}

for (const [label, value] of [["缺失数组", {}], ["null数组", { archiveIndex: null }], ["对象数组", { archiveIndex: {} }], ["标量", 1], ["null", null]]) {
  test(`archive-index 拒绝${label}，不发布清单且保留源文件`, t => {
    const root = fixture(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const source = path.join(root, "archive-index.json"), raw = Buffer.from(JSON.stringify(value));
    fs.writeFileSync(source, raw);
    const { result, output } = snapshot(root);
    assert.notEqual(result.status, 0); assert.match(result.stderr, /growth_core_snapshot_schema:archive-index.json/);
    assert(!fs.existsSync(path.join(output, "snapshot-manifest.json")));
    assert.deepEqual(fs.readFileSync(source), raw);
    assert(!fs.existsSync(path.join(root, ".growth-store-mutation.lock")));
    const summaryPath = path.join(root, "backup-manifest.json");
    const summary = spawnSync(process.execPath, ["scripts/build-growth-backup-manifest.mjs", root, summaryPath], { encoding: "utf8" });
    assert.notEqual(summary.status, 0); assert.match(summary.stderr, /growth_backup_archive_index_invalid/);
    assert(!fs.existsSync(summaryPath));
  });
}

test("metadata coverage lists uncovered business data, external exports, temporary files and archive anomalies without following links", async t => {
  const root = fixture(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "paid-research"),{recursive:true}); fs.writeFileSync(path.join(root, "paid-research", "keep.json"), "{}");
  fs.mkdirSync(path.join(root, "archive", "2026-10-08-16"), { recursive: true });
  fs.writeFileSync(path.join(root, "archive", "2026-10-08-16", "bilibili-zero.json.gz"), "");
  fs.writeFileSync(path.join(root, "writer.json.100.tmp"), "");
  fs.symlinkSync("/a/nonexistent/external/target", path.join(root, "exports"));
  const report = await inventoryGrowthCoverage(root);
  assert.equal(report.fullStoreComplete, false);
  assert.deepEqual(report.missingRequired, []);
  assert.equal(report.uncovered.length, 2);
  assert.equal(report.anomalies.length, 1);
  assert.equal(report.separate.length, 1);
  assert.equal(report.entries.find(x => x.path === "writer.json.100.tmp").category, "temporary-writer-file");
  assert.equal(report.entries.find(x => x.path === "exports").target, "/a/nonexistent/external/target");
});

test("real snapshot preserves four authorized platforms, validates empty items, copies core under one lease and records hashes", t => {
  const root = fixture(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const platform of ["kuaishou", "toutiao"]) for (const directory of ["platforms", "history-ledger"]) {
    fs.writeFileSync(path.join(root,directory,`${platform}.json`), '{"items":[]}');
  }
  fs.mkdirSync(path.join(root, "platforms/nested"));
  fs.writeFileSync(path.join(root, "platforms/nested/example.json"), '{"items":[]}');
  fs.writeFileSync(path.join(root, "history-ledger/bilibili.json"), '{"items":[{"id":"one"}]}');
  const { result, output } = snapshot(root);
  assert.equal(result.status, 0, result.stderr);
  const manifest = JSON.parse(fs.readFileSync(path.join(output, "snapshot-manifest.json")));
  assert.equal(manifest.files.length, 4);
  assert.deepEqual(manifest.excludedPlatforms, ["kuaishou", "toutiao"]);
  for (const platform of ["kuaishou", "toutiao"]) {
    assert(fs.existsSync(path.join(root,"platform-current",`${platform}.current.json.gz`)));
    assert(!fs.existsSync(path.join(output,`platform-current-${platform}.current.json.gz`)));
  }
  assert.equal(manifest.files.find(x => x.platform === "bilibili").itemCount, 0);
  assert.equal(manifest.coreFiles.length, 4);
  assert.deepEqual(manifest.directoryRoots, ["platforms", "history-ledger", "paid-research/guaikei"]);
  assert.equal(manifest.directoryFiles.length, 6);
  assert.deepEqual(manifest.dataPlatforms,["douyin","xiaohongshu","bilibili","weixin_channels","tiktok"]);
  assert.equal(manifest.paidResearch.tiktokItems,1);
  assert.equal(manifest.paidResearch.automaticResumeAllowed,false);
  const report = JSON.parse(fs.readFileSync(path.join(output,"coverage.json")));
  assert.equal(report.excluded.length,6);
  for (const platform of ["kuaishou", "toutiao"]) for (const directory of ["platforms", "history-ledger"]) {
    assert(fs.existsSync(path.join(root,directory,`${platform}.json`)));
    assert(!fs.existsSync(path.join(output,"directories",directory,`${platform}.json`)));
  }
  for (const row of manifest.directoryFiles) {
    const raw = fs.readFileSync(path.join(output, row.snapshotFile));
    assert.equal(raw.length, row.bytes); assert.equal(hash(raw), row.sha256);
    assert.equal(fs.statSync(path.join(output, row.snapshotFile)).ino, fs.statSync(path.join(root, row.relativePath)).ino);
  }
  fs.writeFileSync(path.join(root, "history-ledger/bilibili.json.next"), '{"changed":true}');
  fs.renameSync(path.join(root, "history-ledger/bilibili.json.next"), path.join(root, "history-ledger/bilibili.json"));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(output, "directories/history-ledger/bilibili.json"))), { items: [{id:"one"}] });
  for (const row of manifest.coreFiles) {
    const raw = fs.readFileSync(path.join(output, row.snapshotFile));
    assert.equal(raw.length, row.bytes); assert.equal(hash(raw), row.sha256);
  }
  fs.writeFileSync(path.join(root, "current.json"), '{"changed":true}');
  assert.equal(fs.readFileSync(path.join(output, "core/current.json"), "utf8"), "{}");
  assert.equal(manifest.fullStoreComplete, false);
  assert.equal(fs.existsSync(path.join(root, ".growth-store-mutation.lock")), false);
});

for (const [label, body] of [["zero", Buffer.alloc(0)], ["gzip", Buffer.from("not gzip")], ["json", gzipSync("{")], ["schema", gzipSync('{"collection":{"items":null}}')]]) {
  test(`real snapshot rejects ${label} current data without publishing a manifest`, t => {
    const root = fixture(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const source = path.join(root, "platform-current/bilibili.current.json.gz"); fs.writeFileSync(source, body);
    const { result, output } = snapshot(root);
    assert.notEqual(result.status, 0); assert.doesNotMatch(result.stderr, /EPERM|ERR_MODULE_NOT_FOUND|Cannot find module/); assert.equal(fs.existsSync(path.join(output, "snapshot-manifest.json")), false);
    assert.deepEqual(fs.readFileSync(source), body);
  });
}

test("missing required core is explicit and blocks snapshot; missing optional counts remain null", async t => {
  const root = fixture(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const manifest = path.join(root, "manifest.json");
  execFileSync(process.execPath, ["scripts/build-growth-backup-manifest.mjs", root, manifest]);
  const value = JSON.parse(fs.readFileSync(manifest));
  assert.equal(value.platforms.bilibili.currentTotal, null);
  assert.equal(value.totals.currentItems, null);
  assert.equal(value.fullStoreComplete, false);
  fs.unlinkSync(path.join(root, "runtime-meta.json"));
  const coverage = await inventoryGrowthCoverage(root);
  assert(coverage.missingRequired.includes("runtime-meta.json"));
  assert.notEqual(snapshot(root).result.status, 0);
  assert.notEqual(spawnSync(process.execPath, ["scripts/build-growth-backup-manifest.mjs", root, manifest]).status, 0);
});

test("corrupt optional JSON must not masquerade as missing or zero", t => {
  const root = fixture(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "weixin-channels-miner.json"), "{");
  assert.notEqual(snapshot(root).result.status, 0);
  const result = spawnSync(process.execPath, ["scripts/build-growth-backup-manifest.mjs", root, path.join(root, "manifest.json")]);
  assert.notEqual(result.status, 0);
});

for (const kind of ["missing-directory", "symlink-directory", "symlink-file"]) {
  test(`directory snapshot rejects ${kind} instead of publishing incomplete data`, t => {
    const root = fixture(); t.after(() => fs.rmSync(root, {recursive:true, force:true}));
    if (kind === "missing-directory") fs.rmdirSync(path.join(root,"history-ledger"));
    if (kind === "symlink-directory") { fs.rmdirSync(path.join(root,"history-ledger")); fs.symlinkSync(path.join(root,"platforms"),path.join(root,"history-ledger")); }
    if (kind === "symlink-file") fs.symlinkSync(path.join(root,"current.json"),path.join(root,"platforms/alias.json"));
    const {result,output} = snapshot(root);
    assert.notEqual(result.status,0); assert.doesNotMatch(result.stderr,/EPERM|ERR_MODULE_NOT_FOUND/);
    assert.equal(fs.existsSync(path.join(output,"snapshot-manifest.json")),false);
  });
}
test("required directory roots may be genuinely empty", t => {
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const {result,output}=snapshot(root); assert.equal(result.status,0,result.stderr);
  const manifest=JSON.parse(fs.readFileSync(path.join(output,"snapshot-manifest.json")));
  assert.deepEqual(manifest.directoryRoots,["platforms","history-ledger","paid-research/guaikei"]); assert.equal(manifest.directoryFiles.filter(f=>!f.relativePath.startsWith("paid-research/")).length,0);
});

test("TikTok receipts and shared ledgers are backed up; excluded paid platform receipts and AppleDouble stay only in source", t => {
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const paid=path.join(root,"paid-research/guaikei"), index=JSON.parse(fs.readFileSync(path.join(paid,"index.json")));
  const excludedId="22222222-2222-4222-8222-222222222222";
  index.jobs.push({id:excludedId,input:{platform:"kuaishou"},status:"completed",items:[{id:"keep-only"}]});
  fs.writeFileSync(path.join(paid,"index.json"),JSON.stringify(index));
  fs.writeFileSync(path.join(paid,`${excludedId}.raw.json`),"{}");
  fs.writeFileSync(path.join(root,"platforms/._douyin.json"),"not JSON; AppleDouble metadata");
  const {result,output}=snapshot(root); assert.equal(result.status,0,result.stderr);
  const manifest=JSON.parse(fs.readFileSync(path.join(output,"snapshot-manifest.json")));
  assert.equal(manifest.paidResearch.tiktokJobIds.length,1);
  assert.equal(manifest.paidResearch.receiptFiles.length,2);
  assert.equal(manifest.paidResearch.sharedLedgersMayContainExcludedPlatformMetadata,true);
  assert(!manifest.directoryFiles.some(f=>f.relativePath.includes(excludedId)||f.relativePath.includes("._")));
  const report=JSON.parse(fs.readFileSync(path.join(output,"coverage.json")));
  assert(report.excluded.some(f=>f.path.includes(excludedId)));
  assert.equal(report.excludedFilesystemMetadata.length,1);
  assert(fs.existsSync(path.join(paid,`${excludedId}.raw.json`))); assert(fs.existsSync(path.join(root,"platforms/._douyin.json")));
});
test("missing TikTok source or completed receipt never becomes an empty successful backup", t => {
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.unlinkSync(path.join(root,"paid-research/guaikei/11111111-1111-4111-8111-111111111111.raw.json"));
  const {result,output}=snapshot(root); assert.notEqual(result.status,0); assert.match(result.stderr,/completed_receipt_missing/);
  assert(!fs.existsSync(path.join(output,"snapshot-manifest.json")));
});
test("1220 收集结果回执改用集合后判定不变：只有提交回执仍算缺，只有逐次查询回执算有", t => {
  const id="11111111-1111-4111-8111-111111111111", paid=p=>path.join(root,"paid-research/guaikei",p);
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.unlinkSync(paid(`${id}.raw.json`));
  fs.writeFileSync(paid(`${id}.bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.submit.raw.json`),JSON.stringify({errcode:0}));
  let {result}=snapshot(root,"2-1"); assert.notEqual(result.status,0); assert.match(result.stderr,/completed_receipt_missing/);
  fs.writeFileSync(paid(`${id}.cccccccc-cccc-4ccc-8ccc-cccccccccccc.raw.json`),JSON.stringify({errcode:0,data:[]}));
  ({result}=snapshot(root,"2-2")); assert.equal(result.status,0,result.stderr);
});
test("1220 快照逐阶段往 stderr 印耗时，最后一阶段是 manifest", t => {
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const {result}=snapshot(root); assert.equal(result.status,0,result.stderr);
  const phases=[...result.stderr.matchAll(/^growth_snapshot_phase:(.+?):ms=\d+:total=\d+/gm)].map(m=>m[1]);
  assert.deepEqual(phases,["space_gate","lock_acquired","core_copy","paid_ledger_check","directory:platforms","directory:history-ledger",
    "directory:paid-research/guaikei","platform_current_link","coverage_inventory",
    ...REQUIRED_CURRENT_PLATFORMS.flatMap(p=>[`count:${p}`,`hash:${p}`]),"manifest"]);
  assert.match(result.stderr,/growth_snapshot_phase:paid_ledger_check:ms=\d+:total=\d+:jobs=1:receipts=4/);
  assert(!result.stderr.includes("11111111-1111"));
});
test("missing actual paid-research source is an explicit TikTok coverage gap", async t => {
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.rmSync(path.join(root,"paid-research/guaikei"),{recursive:true});
  const coverage=await inventoryGrowthCoverage(root);
  assert(coverage.missingRequired.includes("paid-research/guaikei/index.json"));
  assert(coverage.missingRequired.includes("paid-research/guaikei/automation.json"));
  assert(coverage.missingRequired.includes("paid-research/guaikei"));
  assert.equal(coverage.status,"required-data-unavailable");
  const {result,output}=snapshot(root); assert.notEqual(result.status,0);
  assert(!fs.existsSync(path.join(output,"snapshot-manifest.json")));
});

// 2026-12-01：结案 20 天后的任务搬进按月归档档；归档档和已归档任务的回执都必须进备份。
const ARCHIVED_ID = "33333333-3333-4333-8333-333333333333";
function addArchive(root, archive = { version:1, month:"2026-10", jobs:[{id:ARCHIVED_ID,input:{platform:"tiktok"},status:"completed",items:[{id:"tiktok-old-1"},{id:"tiktok-old-2"}]}] }, name = "ledger-archive.2026-10.json") {
  const paid = path.join(root,"paid-research/guaikei");
  fs.writeFileSync(path.join(paid,name),JSON.stringify(archive));
  fs.writeFileSync(path.join(paid,`${ARCHIVED_ID}.raw.json`),JSON.stringify({errcode:0,data:[]}));
  fs.writeFileSync(path.join(paid,`${ARCHIVED_ID}.bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.normalized.json`),JSON.stringify({items:[]}));
  return paid;
}
test("PAID_LEDGER_ARCHIVE_FILE 只认按月归档档文件名", () => {
  assert.equal(PAID_LEDGER_ARCHIVE_FILE.source, "^ledger-archive\\.\\d{4}-\\d{2}\\.json$");
  assert(PAID_LEDGER_ARCHIVE_FILE.test("ledger-archive.2026-10.json"));
  for (const name of ["ledger-archive.2026-10.json.tmp","ledger-archive.2026-1.json","index.json"]) assert(!PAID_LEDGER_ARCHIVE_FILE.test(name));
});
test("归档档是共享账本，已归档任务的回执仍是必备回执而不是 uncovered", async t => {
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  addArchive(root);
  const report=await inventoryGrowthCoverage(root);
  assert.deepEqual(report.errors,[]); assert.deepEqual(report.uncovered,[]);
  const category=p=>report.entries.find(x=>x.path===`paid-research/guaikei/${p}`).category;
  assert.equal(category("ledger-archive.2026-10.json"),"required-shared-paid-ledger");
  assert.equal(category(`${ARCHIVED_ID}.raw.json`),"required-paid-platform-receipt");
  assert.equal(category(`${ARCHIVED_ID}.bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.normalized.json`),"required-paid-platform-receipt");
});
test("归档档读坏和 index 读坏一样记进 errors，快照拒绝发布", async t => {
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  addArchive(root,{version:1,month:"2026-10",jobs:{}});
  const report=await inventoryGrowthCoverage(root);
  assert(report.errors.some(e=>e.path==="paid-research/guaikei/ledger-archive.2026-10.json"));
  assert.equal(report.status,"required-data-unavailable");
});
test("快照任务全集含归档档：归档档与已归档回执进清单，index 与归档档重叠只计一次", t => {
  const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const paid=addArchive(root);
  // 归档中断窗口：同一任务同时在 index 和归档档里。
  const index=JSON.parse(fs.readFileSync(path.join(paid,"index.json")));
  index.jobs.push({id:ARCHIVED_ID,input:{platform:"tiktok"},status:"completed",items:[{id:"tiktok-old-1"},{id:"tiktok-old-2"}]});
  fs.writeFileSync(path.join(paid,"index.json"),JSON.stringify(index));
  const {result,output}=snapshot(root); assert.equal(result.status,0,result.stderr);
  const manifest=JSON.parse(fs.readFileSync(path.join(output,"snapshot-manifest.json")));
  assert.deepEqual(manifest.paidResearch.sharedLedgers,["index.json","automation.json","ledger-archive.2026-10.json"]);
  assert.deepEqual(manifest.paidResearch.tiktokJobIds.sort(),["11111111-1111-4111-8111-111111111111",ARCHIVED_ID]);
  assert.equal(manifest.paidResearch.tiktokItems,3);
  assert.equal(manifest.paidResearch.receiptFiles.length,4);
  assert(!manifest.paidResearch.receiptFiles.some(name=>name.startsWith("ledger-archive.")));
  for (const name of ["ledger-archive.2026-10.json",`${ARCHIVED_ID}.raw.json`])
    assert(manifest.directoryFiles.some(f=>f.relativePath===`paid-research/guaikei/${name}`));
  const report=JSON.parse(fs.readFileSync(path.join(output,"coverage.json")));
  assert.deepEqual(report.uncovered,[]);
});
for (const [label, archive, name] of [
  ["版本不对", {version:2,month:"2026-10",jobs:[]}, "ledger-archive.2026-10.json"],
  ["jobs 不是数组", {version:1,month:"2026-10",jobs:null}, "ledger-archive.2026-10.json"],
  ["月份与文件名不一致", {version:1,month:"2026-09",jobs:[]}, "ledger-archive.2026-10.json"],
]) {
  test(`快照拒绝归档档${label}`, t => {
    const root=fixture(); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    addArchive(root,archive,name);
    const {result,output}=snapshot(root); assert.notEqual(result.status,0); assert.match(result.stderr,/growth_tiktok_ledger_schema_invalid/);
    assert(!fs.existsSync(path.join(output,"snapshot-manifest.json")));
  });
}
test("快照拒绝非普通文件的归档档、归档档内重复 id 与已归档完成任务缺原始回执", t => {
  for (const kind of ["symlink","duplicate","missing-raw"]) {
    const root=fixture();
    try {
      const paid=addArchive(root);
      const job={id:ARCHIVED_ID,input:{platform:"tiktok"},status:"completed",items:[]};
      if (kind==="symlink") { fs.renameSync(path.join(paid,"ledger-archive.2026-10.json"),path.join(root,"elsewhere.json")); fs.symlinkSync(path.join(root,"elsewhere.json"),path.join(paid,"ledger-archive.2026-10.json")); }
      if (kind==="duplicate") fs.writeFileSync(path.join(paid,"ledger-archive.2026-10.json"),JSON.stringify({version:1,month:"2026-10",jobs:[job,job]}));
      if (kind==="missing-raw") fs.unlinkSync(path.join(paid,`${ARCHIVED_ID}.raw.json`));
      const {result,output}=snapshot(root); assert.notEqual(result.status,0,kind);
      assert.match(result.stderr,{symlink:/ledger_schema_invalid/,duplicate:/growth_tiktok_job_invalid/,"missing-raw":/completed_receipt_missing/}[kind]);
      assert(!fs.existsSync(path.join(output,"snapshot-manifest.json")));
    } finally { fs.rmSync(root,{recursive:true,force:true}); }
  }
});
