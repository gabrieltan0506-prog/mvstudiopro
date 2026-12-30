import { useRef, useState } from "react";
import { MessagesSquare } from "lucide-react";
import type { PlatformTopicShortlistItem } from "@shared/platformTopicShortlist";
import {
  ideaMemoryLimit,
  ideaMessageLimit,
  ideaProfileError,
  selectedIdeaNumber,
  type IdeaRequest,
} from "@shared/videoIdeaRecommendation";

type Answer = { reply: string; topics: PlatformTopicShortlistItem[] };
type Round = Answer & { message: string };
export type AdvisorControls = {
  authenticated: boolean;
  ready: boolean;
  busy: boolean;
  count: number;
  cost: number;
  freeCount?: number;
  currentTopicId?: string;
  onView: () => void;
  onRequest: (
    request: IdeaRequest,
    free: boolean
  ) => Promise<Answer | undefined>;
};

const goals = [
  "吸引新粉丝",
  "建立专业信任",
  "推广产品",
  "获取商业客户",
  "分享个人感悟",
];
const followUps = [
  "换一批，更有争议性",
  "改成30秒的故事",
  "规划连续七天的系列选题",
];
const field =
  "mt-2 w-full rounded-lg border border-slate-600 bg-[#0b1928] px-3 py-2.5 text-sm text-slate-100 focus-visible:outline-sky-300";
const action =
  "rounded-lg border border-sky-200/50 px-4 py-2.5 text-sm font-medium disabled:opacity-50";

export function VideoIdeaAdvisor({
  profile,
  limit,
  recommendation: rec,
}: {
  profile: string;
  limit: number;
  recommendation: AdvisorControls;
}) {
  const [positioning, setPositioning] = useState("");
  const [rounds, setRounds] = useState<Round[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  const latest = useRef<HTMLDivElement>(null);
  const last = rounds.at(-1);
  const selected = selectedIdeaNumber(draft);
  const focus = selected ? last?.topics[selected - 1] : undefined;
  const issue =
    ideaProfileError(profile, limit) ||
    (selected !== undefined && !focus
      ? "请按上一轮实际显示的编号选择方向。"
      : "");
  const busy = rec.busy || sending;
  const disabled =
    busy ||
    !rec.ready ||
    !rec.authenticated ||
    !!issue ||
    (!!last && !draft.trim());
  const message =
    draft.trim() || "我不知道今天拍什么，请结合我的账号推荐选题。";

  function fill(text: string) {
    setDraft(text);
    setFailed(false);
    composer.current?.focus();
  }

  function directionDraft(index: number) {
    return (
      "保留第" + (index + 1) + "个，" + draft.replace(/^保留第\d+个，/, "")
    );
  }

  async function send(free: boolean) {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFailed(false);
    try {
      const history = rounds.map(r => ({
        message: r.message,
        reply: r.reply,
        topics: r.topics.map(t => ({
          videoIdeaId: t.videoIdeaId!,
          title: t.title,
          hookPreview: t.hookSketch.slice(0, 180),
        })),
      }));
      const result = await rec.onRequest(
        { positioning: positioning.trim(), chat: { message, history } },
        free
      );
      if (!result) {
        setFailed(true);
        return;
      }
      setFailed(false);
      setRounds(prev =>
        [...prev, { message, ...result }].slice(-ideaMemoryLimit)
      );
      setDraft("");
      requestAnimationFrame(() =>
        latest.current?.scrollIntoView({ block: "nearest" })
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <section
      aria-label="AI 选题顾问"
      className="mx-3 mb-5 rounded-xl border border-sky-200/20 bg-[#102337] p-4 text-sm leading-6 sm:mx-7 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <MessagesSquare aria-hidden className="size-5 text-sky-300" />
        <h3 className="text-base font-semibold text-sky-100">AI 选题顾问</h3>
        <span className="text-xs text-slate-300">GLM 5.4</span>
        {last && (
          <button
            type="button"
            disabled={busy}
            className="ml-auto text-sm text-sky-200 underline underline-offset-4"
            onClick={() => {
              setRounds([]);
              fill("");
            }}
          >
            清空对话
          </button>
        )}
      </div>
      <p className="mt-2 text-slate-300">
        结合上方简介和账号定位，从 100 条创意里挑选并改编。最近{" "}
        {ideaMemoryLimit} 轮留在当前页面，刷新或修改简介后重开对话。
      </p>
      {last ? (
        <p className="mt-2 break-words text-sky-200">
          账号定位 · {positioning.trim() || "沿用上方简介"}（清空对话可修改）
        </p>
      ) : (
        <label className="mt-3 block">
          补充账号定位（选填）
          <input
            value={positioning}
            maxLength={300}
            onChange={e => setPositioning(e.target.value)}
            className={field}
            disabled={busy}
            placeholder="例如，给职场新人讲沟通，主打办公室情景短剧"
          />
        </label>
      )}
      {rounds.length > 1 && (
        <details className="mt-3 text-slate-300">
          <summary className="cursor-pointer">
            查看前 {rounds.length - 1} 轮对话
          </summary>
          {rounds.slice(0, -1).map(r => (
            <div
              key={r.topics[0].id}
              className="mt-2 space-y-1 break-words border-l-2 border-slate-600 pl-3"
            >
              <p className="text-sky-200">你 · {r.message}</p>
              <p className="whitespace-pre-wrap">{r.reply}</p>
              {r.topics.map((t, i) => (
                <p key={t.id}>
                  {i + 1}. {t.title}
                </p>
              ))}
            </div>
          ))}
        </details>
      )}
      {last && (
        <div
          ref={latest}
          className="mt-3 space-y-3 break-words"
          aria-live="polite"
        >
          <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-xl rounded-br-sm bg-[#25476b] px-4 py-2">
            {last.message}
          </p>
          <p className="whitespace-pre-wrap text-sky-50">{last.reply}</p>
          <ol className="divide-y divide-slate-700 rounded-xl bg-[#0b1928] px-3">
            {last.topics.map((t, i) => (
              <li
                key={t.id}
                className="flex flex-wrap items-start gap-x-3 py-2"
              >
                <details className="min-w-0 flex-1 basis-44">
                  <summary className="cursor-pointer py-1 font-medium">
                    <span className="mr-2 text-sky-300">{i + 1}.</span>
                    {t.title}
                  </summary>
                  <p className="my-2 text-slate-300">
                    <strong className="text-sky-200">为什么适合你　</strong>
                    {t.viralReason}
                  </p>
                  <p className="mb-2 text-slate-300">
                    <strong className="text-sky-200">怎么拍　</strong>
                    {t.hookSketch}
                  </p>
                </details>
                <button
                  type="button"
                  className="py-1 text-sky-200 hover:underline"
                  disabled={busy || directionDraft(i).length > ideaMessageLimit}
                  onClick={() => fill(directionDraft(i))}
                >
                  沿用此题
                </button>
              </li>
            ))}
          </ol>
          {rec.currentTopicId === last.topics[0].id && (
            <button
              type="button"
              onClick={rec.onView}
              className="font-medium text-sky-200 underline underline-offset-4"
            >
              查看完整选题，挑选写稿方向 →
            </button>
          )}
        </div>
      )}
      <label className="mt-4 block font-medium" htmlFor="idea-chat-input">
        {last ? "继续追问" : "这次想达到什么效果？"}
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {(last ? followUps : goals).map(g => (
          <button
            key={g}
            type="button"
            className="rounded-full border border-slate-500 px-3 py-1 text-xs leading-5 text-sky-100 hover:bg-sky-900 disabled:opacity-50"
            disabled={busy || draft.length + g.length + 1 > ideaMessageLimit}
            onClick={() =>
              fill(
                draft && !draft.endsWith("，") ? draft + "，" + g : draft + g
              )
            }
          >
            {g}
          </button>
        ))}
      </div>
      <textarea
        id="idea-chat-input"
        ref={composer}
        value={draft}
        disabled={busy}
        maxLength={ideaMessageLimit}
        rows={2}
        placeholder={
          last ? "例如，保留第一个，加入我第一次见客户的经历" : message
        }
        className={field}
        onChange={e => {
          setDraft(e.target.value);
          setFailed(false);
        }}
      />
      {focus && (
        <p className="break-words text-sky-200">沿用 · {focus.title}</p>
      )}
      <p className="mt-1 text-xs leading-5 text-slate-300">
        每次发送生成一组选题并更新下方列表，按初选额度计费。写稿另计。
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!!rec.freeCount && (
          <button
            type="button"
            className={action + " bg-sky-200 text-slate-950"}
            disabled={disabled}
            onClick={() => void send(true)}
          >
            免费推荐 {rec.freeCount} 个选题
          </button>
        )}
        <button
          type="button"
          className={
            action +
            (rec.freeCount ? " text-sky-100" : " bg-sky-200 text-slate-950")
          }
          disabled={disabled}
          onClick={() => void send(false)}
        >
          发送并推荐 {rec.count} 个选题 · {rec.cost} 点
        </button>
      </div>
      <p role="status" className="mt-2 text-xs text-amber-100">
        {!rec.authenticated
          ? "请先登录，再使用选题顾问。"
          : !rec.ready
            ? "暂未确认顾问服务是否可用，可以先浏览下方创意。"
            : busy
              ? "正在处理创作请求，请稍候…"
              : issue ||
                (failed
                  ? "本轮没有更新对话，输入已保留。请核对提示后再发送。"
                  : "")}
      </p>
    </section>
  );
}
