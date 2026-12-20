// 冷备快照的观测输出（1220）：只打印阶段耗时与计数，不打印文件名与内容（公开仓库的 Actions 日志可公开阅读）。

/** `growth_snapshot_phase:<阶段>:ms=<本阶段>:total=<累计>[:<键>=<数>...]` */
export function formatSnapshotPhase(phase, phaseMs, totalMs, extra = {}) {
  const fields = Object.entries(extra).map(([key, value]) => `:${key}=${value}`).join("");
  return `growth_snapshot_phase:${phase}:ms=${Math.round(phaseMs)}:total=${Math.round(totalMs)}${fields}`;
}

/**
 * 外部采集回执名单前后不一致时，只按「类别」给计数：`<任务id>.<uuid>.raw.json` 记成 `<uuid>.raw.json`，
 * `<任务id>.raw.json` 记成 `raw.json`，共享台账原名。任务 id 不进日志，但足以分辨是查询回执、硬链接还是标准化结果。
 */
export function describeReceiptChange(before, after) {
  const beforeSet = new Set(before), afterSet = new Set(after);
  const kind = name => /^[a-f0-9-]{36}\./i.test(name) ? name.slice(37).replace(/^[a-f0-9-]{36}\./i, "<uuid>.") : name;
  const summarize = names => {
    const counts = new Map();
    for (const name of names) counts.set(kind(name), (counts.get(kind(name)) || 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => `${name}x${count}`).join(",") || "-";
  };
  const added = after.filter(name => !beforeSet.has(name)), removed = before.filter(name => !afterSet.has(name));
  return `added=${added.length}[${summarize(added)}]:removed=${removed.length}[${summarize(removed)}]`;
}
