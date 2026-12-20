import test from "node:test";
import assert from "node:assert/strict";
import { formatSnapshotPhase, describeReceiptChange } from "./growth-snapshot-phase-log.mjs";

const JOB = "11111111-1111-4111-8111-111111111111";
const RECEIPT = "22222222-2222-4222-8222-222222222222";

test("阶段行固定格式，可从日志直接 grep 出卡在哪一步", () => {
  assert.equal(formatSnapshotPhase("directory:paid-research/guaikei", 1234.4, 5678.6, { files: 3 }),
    "growth_snapshot_phase:directory:paid-research/guaikei:ms=1234:total=5679:files=3");
  assert.equal(formatSnapshotPhase("manifest", 1, 2), "growth_snapshot_phase:manifest:ms=1:total=2");
});

test("回执名单变化只给类别计数，不泄漏任务 id", () => {
  const before = ["automation.json", "index.json", `${JOB}.raw.json`];
  const after = [...before, `${JOB}.${RECEIPT}.raw.json`, `${JOB}.${RECEIPT}.normalized.json`].sort();
  const detail = describeReceiptChange(before, after);
  assert.equal(detail, "added=2[<uuid>.normalized.jsonx1,<uuid>.raw.jsonx1]:removed=0[-]");
  assert(!detail.includes(JOB) && !detail.includes(RECEIPT));
  assert.equal(describeReceiptChange(after, before), "added=0[-]:removed=2[<uuid>.normalized.jsonx1,<uuid>.raw.jsonx1]");
  assert.equal(describeReceiptChange(before, [...before, "ledger-archive.2026-12.json"]), "added=1[ledger-archive.2026-12.jsonx1]:removed=0[-]");
  assert.equal(describeReceiptChange([`${JOB}.raw.json`], []), "added=0[-]:removed=1[raw.jsonx1]");
});
