import { ideaProfileError } from "@shared/videoIdeaRecommendation";
import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { ideaCategories, videoIdeas } from "@shared/videoIdeaCatalog";
import { appendIdea, ideaChannels, suggestIdeas } from "@/lib/videoIdeas";

type Props = {
  profile: string;
  limit: number;
  recommendation: {
    authenticated: boolean;
    ready: boolean;
    busy: boolean;
    count: number;
    cost: number;
    freeCount?: number;
    onRequest: (positioning: string, free: boolean) => void;
  };
  onApply: (next: string) => void;
};

const pageSize = 5;
const field =
  "min-w-0 w-full rounded-lg border border-slate-600 bg-[#101c28] px-3 py-2.5 text-sm text-slate-100 focus-visible:outline-sky-300";

export function VideoIdeaPanel(props: Props) {
  const [positioning, setPositioning] = useState("");
  const rec = props.recommendation;
  const issue = ideaProfileError(props.profile, props.limit);
  const [open, setOpen] = useState(false);
  return (
    <details
      className="group min-w-0 rounded-2xl border border-[#354355] bg-[#172331] text-slate-100"
      onToggle={e => setOpen(e.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 sm:px-7">
        <span className="flex-1 font-semibold">
          AI 视频创意库
          <span className="ml-3 inline-block text-xs font-normal text-blue-200">
            {ideaCategories.length} 类 · {videoIdeas.length} 个选题
          </span>
        </span>
        <ChevronDown aria-hidden className="size-5 group-open:rotate-180" />
      </summary>
      {open && (
        <>
          <section
            className="mx-5 mb-5 rounded-xl border border-sky-200/20 bg-[#102337] p-4 sm:mx-7"
            aria-label="按人设推荐"
          >
            <h3 className="font-semibold text-sky-100">按我的人设推荐</h3>
            <p className="mt-1 text-sm leading-6 text-slate-300">
              结合上方简介和账号定位，从全部 100
              条创意里挑选，生成适合你的选题、理由和拍法。沿用选题初选的额度，成功后更新下方选题。
            </p>
            <label className="mt-3 block text-sm">
              补充账号定位（选填，仅本次）
              <input
                value={positioning}
                maxLength={300}
                onChange={e => setPositioning(e.target.value)}
                className={field + " mt-2"}
                disabled={rec.busy}
                placeholder="例如，给职场新人讲沟通，主打办公室情景短剧"
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-3">
              {rec.freeCount ? (
                <button
                  type="button"
                  className="rounded-lg bg-sky-200 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
                  disabled={
                    rec.busy || !rec.ready || !rec.authenticated || !!issue
                  }
                  onClick={() => rec.onRequest(positioning.trim(), true)}
                >
                  免费推荐 {rec.freeCount} 个选题
                </button>
              ) : null}
              <button
                type="button"
                className="rounded-lg border border-sky-200/60 px-4 py-2 text-sm text-sky-100 disabled:opacity-50"
                disabled={
                  rec.busy || !rec.ready || !rec.authenticated || !!issue
                }
                onClick={() => rec.onRequest(positioning.trim(), false)}
              >
                推荐 {rec.count} 个选题 · {rec.cost} 点
              </button>
            </div>
            <p role="status" className="mt-2 text-xs text-slate-300">
              {!rec.authenticated
                ? "请先登录，再使用个性化推荐。"
                : !rec.ready
                  ? "暂未确认推荐服务是否可用，可以先浏览下方创意。"
                  : rec.busy
                    ? "正在处理创作请求，请稍候…"
                    : issue}
            </p>
          </section>
          <IdeaBrowser {...props} />
        </>
      )}
    </details>
  );
}

function IdeaBrowser({ profile, limit, onApply }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [channel, setChannel] = useState("");
  const [start, setStart] = useState(0);
  const [selected, setSelected] = useState<number>();
  const results = suggestIdeas(profile, query, category, channel);
  const visible = results.slice(start, start + pageSize);
  const choice = visible.find(({ idea }) => idea.id === selected) ?? visible[0];
  const update = choice && appendIdea(profile, choice.idea, limit);
  function move(next: number) {
    setStart(next);
    setSelected(undefined);
  }
  function reset() {
    setQuery("");
    setCategory("");
    setChannel("");
    move(0);
  }
  return (
    <div className="px-5 pb-6 sm:px-7">
      <p className="mb-4 text-sm leading-6 text-slate-300">
        自由浏览 · 按关键词匹配，筛选和加入需求不扣积分。
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_1fr_1.6fr]">
        <select
          className={field}
          aria-label="创意分类"
          value={category}
          onChange={e => {
            setCategory(e.target.value);
            move(0);
          }}
        >
          <option value="">全部分类</option>
          {ideaCategories.map(c => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          className={field}
          aria-label="账号方向"
          value={channel}
          onChange={e => {
            setChannel(e.target.value);
            move(0);
          }}
        >
          <option value="">全部方向</option>
          {ideaChannels.map(c => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input
          className={field + " col-span-2 md:col-span-1"}
          type="search"
          aria-label="搜索视频创意"
          placeholder="搜题号、场景或关键词"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            move(0);
          }}
        />
      </div>
      <div className="mt-3 flex items-center gap-3 text-xs text-slate-300">
        <span role="status">
          {results.length
            ? `第 ${start + 1}–${start + visible.length} 条，共 ${results.length} 条`
            : "没有匹配的创意"}
        </span>
        <button
          type="button"
          onClick={reset}
          className="py-2 text-blue-200 underline underline-offset-4"
        >
          重置筛选
        </button>
        <div className="ml-auto flex gap-1">
          <button
            type="button"
            aria-label="上一组创意"
            disabled={!start}
            onClick={() => move(start - pageSize)}
            className="p-2 disabled:opacity-30"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            aria-label="下一组创意"
            disabled={start + pageSize >= results.length}
            onClick={() => move(start + pageSize)}
            className="p-2 disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      {choice && (
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="grid gap-1">
            {visible.map(({ idea }) => (
              <button
                key={idea.id}
                type="button"
                aria-pressed={choice.idea.id === idea.id}
                className="flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm hover:bg-slate-700 aria-pressed:bg-[#284566] aria-pressed:text-white"
                onClick={() => setSelected(idea.id)}
              >
                <span className="font-mono text-blue-200">
                  {String(idea.id).padStart(2, "0")}
                </span>
                {idea.title}
              </button>
            ))}
          </div>
          <article
            aria-live="polite"
            className="rounded-xl bg-[#101c28] p-5 text-sm leading-6"
          >
            <p className="text-xs leading-5 text-blue-200">
              {choice.idea.category} · {choice.idea.channels.join(" / ")}
              {choice.matched.length > 0 &&
                `　符合你的方向「${choice.matched.join("、")}」`}
            </p>
            <h3 className="mb-3 mt-1 text-lg font-semibold">
              {choice.idea.title}
            </h3>
            <p>
              <strong className="mr-2 text-blue-200">开场</strong>
              {choice.idea.hook}
            </p>
            <p className="mt-2">
              <strong className="mr-2 text-blue-200">拍法</strong>
              {choice.idea.action}
            </p>
            <p className="mt-2">
              <strong className="mr-2 text-blue-200">改编建议</strong>
              {choice.idea.reason}
            </p>
            <button
              type="button"
              className="mt-4 rounded-lg bg-blue-200 px-4 py-2 font-semibold text-slate-950 disabled:opacity-60"
              disabled={Boolean(update.error)}
              onClick={() => {
                if (update.value) onApply(update.value);
              }}
            >
              加入创作需求
            </button>
            {update.error && (
              <p className="mt-2 text-sm text-amber-200">{update.error}</p>
            )}
          </article>
        </div>
      )}
    </div>
  );
}
