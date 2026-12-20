import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { copyTextWithToast } from "@/lib/copyText";
import type { LowFanConfig, LowFanFieldCensus, LowFanItem, LowFanPlatform, LowFanQuery, LowFanResult } from "@shared/lowFanHighLike";
import {
  LOW_FAN_PLATFORM_LABELS,
  LOW_FAN_PLATFORM_OPTIONS,
  LOW_FAN_SOURCE_LABELS,
  LOW_FAN_TIER_LABELS,
  LOW_FAN_TRACK_OPTIONS,
  buildLowFanCopyText,
  buildLowFanQueryInput,
  createLowFanDraft,
  describeLowFanError,
  formatLowFanCount,
  formatLowFanPublishedAt,
  lowFanCensusRows,
  lowFanEmptyNotice,
  lowFanMissingFollowersNotice,
  lowFanQueryEnabled,
  lowFanTrackLabels,
  lowFanTruncatedNotice,
  parseLowFanIntInput,
  safeLowFanHref,
  toggleLowFanTrack,
  type LowFanDraft,
} from "@/lib/lowFanHighLikePanel";

/**
 * 低粉高赞名单（仅管理员）：只读站内已采集数据，不触发外部请求、不扣费。
 * 只有按「查询」才发请求；字段体检只有展开并按下才发请求。
 */
export type LowFanHighLikePanelProps = { className?: string };

const TIER_BADGE: Record<LowFanItem["tier"], string> = {
  strict: "border-emerald-300/40 bg-emerald-400/15 text-emerald-100",
  relaxed: "border-amber-300/40 bg-amber-400/15 text-amber-100",
  filled: "border-white/25 bg-white/10 text-white/75",
};

const INPUT_CLASS =
  "w-full rounded-lg border border-white/15 bg-black/25 px-2.5 py-1.5 text-xs text-white/85 outline-none focus:border-fuchsia-300/50";

const NUMBER_FIELDS: Array<{ key: Exclude<keyof LowFanConfig, "fillMode">; label: string; min: number; max: number }> = [
  { key: "maxFollowers", label: "粉丝上限", min: 100, max: 10_000_000 },
  { key: "relaxFollowers", label: "放宽上限", min: 100, max: 10_000_000 },
  { key: "minLikes", label: "最低点赞", min: 0, max: 100_000_000 },
  { key: "windowDays", label: "时间窗天数", min: 1, max: 365 },
  { key: "poolSize", label: "名单条数", min: 1, max: 200 },
];

export function LowFanHighLikePanel({ className = "" }: LowFanHighLikePanelProps) {
  const [draft, setDraft] = useState<LowFanDraft>(() => createLowFanDraft());
  const [submitted, setSubmitted] = useState<LowFanQuery | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [failedCovers, setFailedCovers] = useState<Set<string>>(() => new Set());
  const [censusOpen, setCensusOpen] = useState(false);
  const [censusRequested, setCensusRequested] = useState(false);

  const listQuery = trpc.growthLowFan.list.useQuery(submitted ?? { platform: draft.platform }, {
    enabled: lowFanQueryEnabled(submitted),
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const censusQuery = trpc.growthLowFan.fieldCensus.useQuery(undefined, {
    enabled: censusRequested,
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const result: LowFanResult | undefined = submitted ? listQuery.data : undefined;
  const items: LowFanItem[] = useMemo(() => result?.items ?? [], [result]);
  const census: LowFanFieldCensus | undefined = censusQuery.data;

  // 新结果到达时清空勾选与封面失败记录，避免旧勾选串到新名单。
  useEffect(() => {
    setSelectedIds(new Set());
    setFailedCovers(new Set());
  }, [result]);

  const censusRows = useMemo(() => lowFanCensusRows(census?.paths ?? []), [census]);

  const runQuery = () => {
    const built = buildLowFanQueryInput(draft);
    if (!built.ok) {
      setFormError(built.message);
      return;
    }
    setFormError(null);
    if (submitted && JSON.stringify(submitted) === JSON.stringify(built.input)) {
      void listQuery.refetch();
      return;
    }
    setSubmitted(built.input);
  };

  const setConfig = <K extends keyof LowFanConfig>(key: K, value: LowFanConfig[K]) =>
    setDraft((prev) => ({ ...prev, config: { ...prev.config, [key]: value } }));

  const toggleSelected = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allSelected = items.length > 0 && items.every((item) => selectedIds.has(item.id));
  const toggleAll = () => setSelectedIds(allSelected ? new Set() : new Set(items.map((item) => item.id)));

  const copySelected = () => {
    const text = buildLowFanCopyText(items, selectedIds);
    if (!text) return;
    void copyTextWithToast(text, { successZh: `已复制 ${selectedIds.size} 条`, errorDescriptionZh: "请手动选中明细表中的内容复制。" });
  };

  const stats = result?.stats;
  // 视频号空名单时下方空态已给同一说明，统计栏不再重复。
  const missingNotice = stats && !(items.length === 0 && submitted?.platform === "weixin_channels")
    ? lowFanMissingFollowersNotice(stats, submitted?.platform) : null;
  const truncatedNotice = result ? lowFanTruncatedNotice(result.truncated) : null;
  const loading = submitted !== null && listQuery.isFetching;

  return (
    <div className={`rounded-[24px] border border-fuchsia-300/20 bg-fuchsia-400/5 p-5 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-fuchsia-100">低粉高赞名单（仅管理员）</div>
        <div className="text-[11px] text-white/45">只读站内已采集内容，不发起新的采集，不扣积分</div>
      </div>

      {/* 条件列 */}
      <div className="mt-4 rounded-2xl border border-fuchsia-200/15 bg-black/15 p-4 text-xs text-white/75">
        <div className="font-semibold text-fuchsia-100">筛选条件</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {LOW_FAN_PLATFORM_OPTIONS.map((option) => {
            const active = draft.platform === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, platform: option.value }))}
                className={`rounded-full border px-3 py-1.5 transition ${
                  active
                    ? "border-fuchsia-300 bg-fuchsia-400/20 text-fuchsia-100"
                    : "border-white/15 bg-white/5 text-white/75 hover:border-fuchsia-200/30 hover:text-white"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <div className="mt-3">
          <div className="mb-1.5 flex items-center gap-3 text-white/55">
            <span>赛道（可多选，不选则不限）</span>
            {draft.tracks.length ? (
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, tracks: [] }))}
                className="text-[11px] text-white/40 hover:text-white/70"
              >
                清空
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {LOW_FAN_TRACK_OPTIONS.map((option) => {
              const active = draft.tracks.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDraft((prev) => ({ ...prev, tracks: toggleLowFanTrack(prev.tracks, option.value) }))}
                  className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                    active
                      ? "border-sky-300 bg-sky-400/20 text-sky-100"
                      : "border-white/15 bg-white/5 text-white/65 hover:border-sky-200/30 hover:text-white"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-white/55">关键词（可空）</span>
            <input
              type="text"
              value={draft.keyword}
              maxLength={50}
              placeholder="不填则不按关键词筛"
              onChange={(event) => setDraft((prev) => ({ ...prev, keyword: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === "Enter") runQuery();
              }}
              className={INPUT_CLASS}
            />
          </label>
          {NUMBER_FIELDS.map((field) => (
            <label key={field.key} className="block">
              <span className="mb-1 block text-white/55">{field.label}</span>
              <input
                type="number"
                inputMode="numeric"
                min={field.min}
                max={field.max}
                step={1}
                value={draft.config[field.key]}
                onChange={(event) => setConfig(field.key, parseLowFanIntInput(event.target.value, draft.config[field.key]))}
                className={INPUT_CLASS}
              />
            </label>
          ))}
          <label className="flex items-center gap-2 self-end pb-1.5">
            <input
              type="checkbox"
              checked={draft.config.fillMode === "likes"}
              onChange={(event) => setConfig("fillMode", event.target.checked ? "likes" : "none")}
            />
            <span>不足时按点赞补满（补进来的标「补满」）</span>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={runQuery}
            disabled={loading}
            className={`rounded-full border border-fuchsia-300 bg-fuchsia-400/20 px-4 py-1.5 text-fuchsia-100 transition hover:bg-fuchsia-400/30 ${
              loading ? "opacity-60" : ""
            }`}
          >
            {loading ? "查询中…" : "查询"}
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(createLowFanDraft());
              setFormError(null);
            }}
            className="text-[11px] text-white/40 hover:text-white/70"
          >
            恢复默认条件
          </button>
          {formError ? <span className="text-red-300">{formError}</span> : null}
        </div>
      </div>

      {/* 结果 */}
      {submitted === null ? (
        <div className="mt-4 text-xs text-white/45">设置条件后按「查询」查看名单。</div>
      ) : listQuery.isError ? (
        <div className="mt-4 rounded-2xl border border-red-300/25 bg-red-400/5 p-4 text-xs text-red-200">
          {describeLowFanError(listQuery.error)}
        </div>
      ) : !result ? (
        <div className="mt-4 text-xs text-white/45">正在读取 {LOW_FAN_PLATFORM_LABELS[submitted.platform as LowFanPlatform]} 已采集内容…</div>
      ) : (
        <>
          {/* 统计列 */}
          <div className="mt-4 rounded-2xl border border-fuchsia-200/15 bg-black/15 p-4 text-xs text-white/75">
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
              <div>扫描条数：{stats!.scanned}</div>
              <div>时间窗内：{stats!.inWindow}</div>
              {submitted.keyword || submitted.tracks?.length ? <div>筛选命中：{stats!.keywordMatched}</div> : null}
              <div>有粉丝数：{stats!.withFollowers}</div>
              <div>缺粉丝数未纳入：{stats!.missingFollowers}</div>
              <div>
                严格 {stats!.strict} · 放宽 {stats!.relaxed} · 补满 {stats!.filled}
              </div>
            </div>
            <div className="mt-2 text-white/55">
              条件：{LOW_FAN_PLATFORM_LABELS[submitted.platform as LowFanPlatform]}
              {submitted.keyword ? ` · 关键词「${submitted.keyword}」` : ""}
              {` · 赛道：${submitted.tracks?.length ? lowFanTrackLabels(submitted.tracks).join("、") : "不限"}`}
            </div>
            {missingNotice ? <div className="mt-2 text-amber-200">{missingNotice}</div> : null}
            {truncatedNotice ? <div className="mt-2 text-amber-200">{truncatedNotice}</div> : null}
            <div className="mt-2 text-white/35">生成时间：{formatLowFanPublishedAt(result.generatedAt)}</div>
          </div>

          {items.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-white/60">
              {lowFanEmptyNotice(stats!, submitted.platform)}
            </div>
          ) : (
            <>
              {/* 勾选与复制 */}
              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-white/70">
                <button
                  type="button"
                  onClick={toggleAll}
                  className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 hover:border-fuchsia-200/30 hover:text-white"
                >
                  {allSelected ? "取消全选" : "全选"}
                </button>
                <span>已勾选 {selectedIds.size} / {items.length}</span>
                <button
                  type="button"
                  onClick={copySelected}
                  disabled={selectedIds.size === 0}
                  className={`rounded-full border border-fuchsia-300/40 bg-fuchsia-400/10 px-3 py-1.5 text-fuchsia-100 transition hover:bg-fuchsia-400/20 ${
                    selectedIds.size === 0 ? "cursor-not-allowed opacity-50" : ""
                  }`}
                >
                  复制勾选条目
                </button>
              </div>

              {/* 封面网格 */}
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                {items.map((item, index) => {
                  const selected = selectedIds.has(item.id);
                  const showCover = Boolean(item.coverUrl) && !failedCovers.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleSelected(item.id)}
                      aria-pressed={selected}
                      className={`group relative overflow-hidden rounded-xl border text-left transition ${
                        selected ? "border-fuchsia-300 ring-1 ring-fuchsia-300/60" : "border-white/10 hover:border-fuchsia-200/30"
                      }`}
                    >
                      {showCover ? (
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() => setFailedCovers((prev) => new Set(prev).add(item.id))}
                          className="aspect-[3/4] w-full object-cover"
                        />
                      ) : (
                        <div className="flex aspect-[3/4] w-full items-center bg-white/[0.04] p-3 text-xs leading-5 text-white/75">
                          <span className="line-clamp-6">{item.title || "（无标题）"}</span>
                        </div>
                      )}
                      <div className="absolute left-2 top-2 flex items-center gap-1">
                        <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                          #{index + 1}
                        </span>
                        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] ${TIER_BADGE[item.tier]}`}>
                          {LOW_FAN_TIER_LABELS[item.tier]}
                        </span>
                      </div>
                      {selected ? (
                        <span className="absolute right-2 top-2 rounded-md bg-fuchsia-500/80 px-1.5 py-0.5 text-[10px] text-white">已选</span>
                      ) : null}
                      {item.tracks?.length ? (
                        <div className="flex flex-wrap gap-1 bg-black/40 px-2 pt-1.5">
                          {lowFanTrackLabels(item.tracks).map((label) => (
                            <span key={label} className="rounded border border-sky-300/30 bg-sky-400/10 px-1 text-[10px] text-sky-100">
                              {label}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      <div className="flex justify-between gap-2 bg-black/40 px-2 py-1.5 text-[11px] text-white/80">
                        <span>赞 {formatLowFanCount(item.likes)}</span>
                        <span>粉 {formatLowFanCount(item.followers)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 明细表 */}
              <div className="mt-4 overflow-x-auto rounded-2xl border border-fuchsia-200/15 bg-black/15">
                <table className="w-full min-w-[760px] text-left text-xs text-white/75">
                  <thead className="text-white/45">
                    <tr className="border-b border-white/10">
                      <th className="px-3 py-2 font-normal">选</th>
                      <th className="px-3 py-2 font-normal">#</th>
                      <th className="px-3 py-2 font-normal">标题</th>
                      {submitted.tracks?.length ? <th className="px-3 py-2 font-normal">赛道</th> : null}
                      <th className="px-3 py-2 font-normal">账号</th>
                      <th className="px-3 py-2 font-normal">粉丝</th>
                      <th className="px-3 py-2 font-normal">点赞</th>
                      <th className="px-3 py-2 font-normal">发布时间</th>
                      <th className="px-3 py-2 font-normal">来源</th>
                      <th className="px-3 py-2 font-normal">链接</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item, index) => {
                      const href = safeLowFanHref(item.url);
                      return (
                        <tr key={item.id} className="border-b border-white/5 last:border-0">
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              aria-label={`勾选第 ${index + 1} 条`}
                              checked={selectedIds.has(item.id)}
                              onChange={() => toggleSelected(item.id)}
                            />
                          </td>
                          <td className="px-3 py-2 text-white/50">{index + 1}</td>
                          <td className="max-w-[260px] truncate px-3 py-2" title={item.title}>
                            {item.title || "（无标题）"}
                          </td>
                          {submitted.tracks?.length ? (
                            <td className="whitespace-nowrap px-3 py-2 text-sky-100/85">{lowFanTrackLabels(item.tracks).join("、") || "-"}</td>
                          ) : null}
                          <td className="px-3 py-2">{item.author || "-"}</td>
                          <td className="px-3 py-2">{formatLowFanCount(item.followers)}</td>
                          <td className="px-3 py-2">{formatLowFanCount(item.likes)}</td>
                          <td className="whitespace-nowrap px-3 py-2">{formatLowFanPublishedAt(item.publishedAt)}</td>
                          <td className="whitespace-nowrap px-3 py-2">{LOW_FAN_SOURCE_LABELS[item.source] || "-"}</td>
                          <td className="px-3 py-2">
                            {href ? (
                              <a href={href} target="_blank" rel="noopener noreferrer" className="text-[#8cefff] hover:underline">
                                打开
                              </a>
                            ) : (
                              <span className="text-white/35">无</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {/* 字段体检 */}
      <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-white/70">
        <button
          type="button"
          onClick={() => setCensusOpen((open) => !open)}
          aria-expanded={censusOpen}
          className="font-semibold text-fuchsia-100"
        >
          {censusOpen ? "▾" : "▸"} 字段体检
        </button>
        {censusOpen ? (
          <div className="mt-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-white/45">只统计字段路径、出现次数与值类型，不读取内容。</span>
              <button
                type="button"
                onClick={() => (censusRequested ? void censusQuery.refetch() : setCensusRequested(true))}
                disabled={censusQuery.isFetching}
                className={`rounded-full border border-white/15 bg-white/5 px-3 py-1.5 hover:border-fuchsia-200/30 hover:text-white ${
                  censusQuery.isFetching ? "opacity-60" : ""
                }`}
              >
                {censusQuery.isFetching ? "体检中…" : censusRequested ? "重新体检" : "开始体检"}
              </button>
            </div>
            {censusRequested && censusQuery.isError ? (
              <div className="mt-3 text-red-200">{describeLowFanError(censusQuery.error)}</div>
            ) : null}
            {census ? (
              censusRows.length === 0 ? (
                <div className="mt-3 text-white/45">样本 {census.samples} 条，未发现字段。</div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <div className="mb-2 text-white/45">样本 {census.samples} 条</div>
                  <table className="w-full min-w-[520px] text-left">
                    <thead className="text-white/45">
                      <tr className="border-b border-white/10">
                        <th className="px-2 py-1.5 font-normal">平台</th>
                        <th className="px-2 py-1.5 font-normal">字段路径</th>
                        <th className="px-2 py-1.5 font-normal">次数</th>
                        <th className="px-2 py-1.5 font-normal">类型</th>
                      </tr>
                    </thead>
                    <tbody>
                      {censusRows.map((row) => (
                        <tr key={`${row.platform}:${row.path}`} className="border-b border-white/5 last:border-0">
                          <td className="px-2 py-1.5">{row.platform}</td>
                          <td className="px-2 py-1.5 font-mono text-[11px]">{row.path}</td>
                          <td className="px-2 py-1.5">{row.count}</td>
                          <td className="px-2 py-1.5">{row.types}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default LowFanHighLikePanel;
