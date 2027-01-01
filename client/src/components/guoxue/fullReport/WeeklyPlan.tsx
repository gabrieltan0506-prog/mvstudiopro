import { PersonalCare } from "./PersonalCare";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardPenLine,
  Footprints,
  Leaf,
  Moon,
  Utensils,
} from "lucide-react";
import { healthAlert, healthNotice } from "@shared/fullReportChat";
import {
  weeklyDifficultyLabels,
  weeklyDifficulties,
  weeklyTopics,
  weeklyTopicLabels,
  type WeeklyEvent,
  type PublicWeeklyPlan,
  type WeeklyWeek,
  type WeeklyDifficulty,
  type WeeklyTopic,
} from "@shared/fullReportWeekly";
import { WeeklyQuestions } from "./WeeklyQuestions";
import "./WeeklyPlan.css";

export type WeeklyPlanProps = {
  plan: PublicWeeklyPlan;
  onEvent: (event: WeeklyEvent) => Promise<unknown>;
  busy?: boolean;
  today?: string;
  target?: { date: string };
  onAsk?: (week: number) => void;
};
type WithoutVersion<T> = T extends WeeklyEvent
  ? Omit<T, "revision" | "week">
  : never;
export type WeeklyAction = WithoutVersion<WeeklyEvent>;
export type WeeklySend = (action: WeeklyAction) => Promise<boolean>;
const icons = {
  diet: Utensils,
  sleep: Moon,
  activity: Footprints,
  stress: Leaf,
};
const range = (w: WeeklyWeek) =>
  w.start === w.end
    ? w.start
    : w.start +
      " 至 " +
      (w.start.slice(0, 4) === w.end.slice(0, 4) ? w.end.slice(5) : w.end);

function CheckIn({ week, send }: { week: WeeklyWeek; send: WeeklySend }) {
  const {
    status,
    options,
    prompt,
    selectedId,
    topic: previous,
    difficulty: before,
  } = week.followUp;
  const [editing, setEditing] = useState(false);
  const [topic, setTopic] = useState<WeeklyTopic>(previous ?? "diet");
  const [difficulty, setDifficulty] = useState<WeeklyDifficulty>(
    before ?? "time"
  );
  const [supplement, setSupplement] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const notice = healthNotice(healthAlert(supplement));
  const selected = options.find(o => o.id === selectedId);
  const reset = () => {
    setEditing(false);
    setSupplement("");
    setConfirmed(false);
  };
  const submit = async () => {
    if (!confirmed || notice) return;
    if (
      await send({
        type: "report",
        confirmed: true,
        topic,
        difficulty,
        supplement: supplement.trim(),
      })
    )
      reset();
  };
  return (
    <div className="wp-dialog">
      <p className="wp-label">AI 回访</p>
      <h4 role={status === "medical" ? "alert" : "status"}>{prompt}</h4>
      {editing ? (
        <div className="wp-fields">
          <label>
            哪一项最难坚持？
            <select
              value={topic}
              onChange={e => {
                setTopic(e.target.value as WeeklyTopic);
                setConfirmed(false);
              }}
            >
              {weeklyTopics.map(k => (
                <option value={k} key={k}>
                  {weeklyTopicLabels[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            主要困难
            <select
              value={difficulty}
              onChange={e => {
                setDifficulty(e.target.value as WeeklyDifficulty);
                setConfirmed(false);
              }}
            >
              {weeklyDifficulties.map(k => (
                <option key={k} value={k}>
                  {weeklyDifficultyLabels[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            还有哪些限制？（选填）
            <textarea
              rows={2}
              maxLength={500}
              placeholder="例如，只能在午休安排"
              value={supplement}
              onChange={e => {
                setSupplement(e.target.value);
                setConfirmed(false);
              }}
            />
          </label>
          {notice ? (
            <p role="alert" className="wp-warning">
              {notice} 已保留当前安排。
            </p>
          ) : (
            <>
              <small>
                只提取已识别的时段和困难类别供 AI 推荐，补充原文不会发送给模型。
              </small>
              <label className="wp-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={e => setConfirmed(e.target.checked)}
                />
                确认只调整本周的{weeklyTopicLabels[topic]}，主要困难是
                {weeklyDifficultyLabels[difficulty]}。
              </label>
            </>
          )}
          <div className="wp-buttons">
            <button
              type="button"
              className="wp-primary"
              disabled={!confirmed || !!notice}
              onClick={submit}
            >
              查看替代方案
            </button>
            <button type="button" onClick={reset}>
              取消
            </button>
          </div>
        </div>
      ) : (
        <>
          {options.length > 0 ? (
            <div className="wp-choices">
              {options.map((o, i) => (
                <button
                  type="button"
                  aria-pressed={selectedId === o.id}
                  key={o.id}
                  onClick={() => send({ type: "choose", id: o.id })}
                >
                  <span>
                    {o === selected ? (
                      <Check aria-label="已选" size={16} />
                    ) : (
                      i + 1
                    )}
                  </span>
                  {o.text}
                </button>
              ))}
            </div>
          ) : null}
          {status === "preview" && selected && previous ? (
            <div className="wp-comparison">
              <p>原安排　{week.actions[previous]}</p>
              <p>拟改为　{selected.text}</p>
            </div>
          ) : null}
          <div className="wp-buttons">
            {status === "preview" && selected ? (
              <button
                type="button"
                className="wp-primary"
                onClick={() => send({ type: "confirm", id: selected.id })}
              >
                确认采用
              </button>
            ) : null}
            <button
              type="button"
              className={options.length ? "" : "wp-primary"}
              onClick={() => setEditing(true)}
            >
              {options.length
                ? "修改条件"
                : status === "failed"
                  ? "重新尝试"
                  : "有困难，想调整"}
            </button>
            {options.length ? (
              <button type="button" onClick={() => send({ type: "reject" })}>
                保留原安排
              </button>
            ) : (
              <>
                {status !== "okay" ? (
                  <button type="button" onClick={() => send({ type: "okay" })}>
                    可以做到
                  </button>
                ) : null}
                {status !== "skipped" && status !== "okay" ? (
                  <button type="button" onClick={() => send({ type: "skip" })}>
                    先跳过
                  </button>
                ) : null}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function WeeklyPlanPanel({
  plan,
  onEvent,
  busy = false,
  today,
  target,
  onAsk,
}: WeeklyPlanProps) {
  const now =
    today ??
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(
      new Date()
    );
  const current = plan.weeks.findIndex(w => w.start <= now && w.end >= now);
  const [idx, setIdx] = useState(current < 0 ? 0 : current);
  const [questions, setQuestions] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const picker = useRef<HTMLSelectElement>(null);
  const targetIndex = target
    ? plan.weeks.findIndex(w => w.start <= target.date && target.date <= w.end)
    : -1;
  useEffect(() => {
    if (targetIndex < 0) return;
    setIdx(targetIndex);
    picker.current?.focus({ preventScroll: true });
    picker.current?.scrollIntoView({ block: "center" });
  }, [target, targetIndex]);
  const w = plan.weeks[idx];
  const submit: WeeklySend = async action => {
    if (busy || locked.current) return false;
    locked.current = true;
    setPending(true);
    setError("");
    try {
      await onEvent({ ...action, week: w.index, revision: plan.revision });
      return true;
    } catch {
      setError("未能确认保存结果。请刷新核对当前方案，再决定是否重试。");
      return false;
    } finally {
      locked.current = false;
      setPending(false);
    }
  };
  return (
    <section
      className="wp"
      aria-label="每周养生方案"
      aria-busy={busy || pending}
    >
      <fieldset disabled={busy || pending}>
        <div className="wp-head">
          <div>
            <p className="wp-label">个性化养生</p>
            <h3>
              {current === idx ? "本周安排" : "第 " + w.index + " 周安排"}
            </h3>
          </div>
          <button
            type="button"
            aria-expanded={questions}
            onClick={() => setQuestions(!questions)}
          >
            <ClipboardPenLine size={16} />
            {questions ? "收起问卷" : "生活问卷"}
          </button>
        </div>
        {plan.youth ? (
          <p>成长和饮食有疑问时，请家长与儿科医生核对。</p>
        ) : (
          <PersonalCare
            key={plan.revision}
            plan={plan}
            open={() => setQuestions(true)}
          />
        )}
        {questions ? (
          <WeeklyQuestions
            key={plan.revision}
            plan={plan}
            send={async action => {
              const ok = await submit(action);
              if (ok) setQuestions(false);
              return ok;
            }}
          />
        ) : null}
        <div className="wp-navigation">
          <button
            type="button"
            aria-label="上一周"
            disabled={!idx}
            onClick={() => setIdx(idx - 1)}
          >
            <ArrowLeft size={18} />
          </button>
          <select
            ref={picker}
            aria-label="选择周次"
            value={idx}
            onChange={e => setIdx(Number(e.target.value))}
          >
            {plan.weeks.map((week, i) => (
              <option key={week.index} value={i}>
                第 {week.index} 周　{range(week)}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="下一周"
            disabled={idx + 1 === plan.weeks.length}
            onClick={() => setIdx(idx + 1)}
          >
            <ArrowRight size={18} />
          </button>
        </div>
        {onAsk && (
          <button type="button" onClick={() => onAsk(w.index)}>
            向 AI 提问 · 第 {w.index} 周
          </button>
        )}
        {idx !== current && current >= 0 ? (
          <button type="button" onClick={() => setIdx(current)}>
            回到本周
          </button>
        ) : null}
        <div className="wp-body">
          <div>
            <div className="wp-lead">
              <div className="wp-seasons">
                {w.terms.map(t => (
                  <span key={t.start}>
                    <b>{t.name}</b> {t.start.slice(5)}
                    {t.start !== t.end ? " 至 " + t.end.slice(5) : ""}
                  </span>
                ))}
              </div>
              <p>{w.focus}</p>
              <p>{w.climate}</p>
            </div>
            <dl className="wp-list">
              {weeklyTopics.map(k => {
                const Icon = icons[k];
                return (
                  <div key={k}>
                    <dt>
                      <Icon size={17} aria-hidden />
                      {weeklyTopicLabels[k]}
                      {w.adjusted.includes(k) ? <small>已调整</small> : null}
                    </dt>
                    <dd>{w.actions[k]}</dd>
                  </div>
                );
              })}
            </dl>
            {plan.guides &&
              w.terms.map(t => {
                const guide = plan.guides!.find(
                  g =>
                    g.name === t.name &&
                    g.start <= t.start &&
                    t.end < g.endExclusive
                );
                if (!guide)
                  return (
                    <p key={t.start} role="alert">
                      本周详情日期有变化，请刷新方案。
                    </p>
                  );
                const meal = guide.meal;
                const routine = w.adjusted.includes("sleep")
                  ? w.actions.sleep
                  : guide.routine;
                return (
                  <details className="wp-guide" key={t.start}>
                    <summary>
                      <span>
                        {t.name} · {t.start.slice(5)}
                        {t.end !== t.start ? " 至 " + t.end.slice(5) : ""}
                      </span>
                      <strong>起居、穿衣{meal ? "与" + meal.dish : ""}</strong>
                    </summary>
                    <p>
                      <b>起居　</b>
                      {routine}
                    </p>
                    <p>
                      <b>穿衣　</b>
                      {guide.clothing}
                    </p>
                    {meal && (
                      <>
                        {w.adjusted.includes("diet") && (
                          <p>本周以已确认的饮食调整为准。以下菜汤仅作参考。</p>
                        )}
                        <p>
                          <b>{meal.dish}　</b>
                          {meal.ingredients}
                        </p>
                        <p>
                          <b>做法　</b>
                          {meal.method}
                        </p>
                        <p>
                          <b>替换　</b>
                          {meal.alternative}
                        </p>
                      </>
                    )}
                    <small>{plan.kitchenNote}</small>
                  </details>
                );
              })}
            <p className="wp-care">
              <strong>注意事项　</strong>
              {w.caution}
            </p>
          </div>
          <div>
            <p className="wp-review">
              <strong>本周回顾</strong>
              {w.review}
            </p>
            <CheckIn
              key={plan.start + "-" + idx + "-" + plan.revision}
              week={w}
              send={submit}
            />
            <small>
              周次从开通日算起，按北京时间划分。就医和用药请遵医嘱。
            </small>
          </div>
        </div>
      </fieldset>
      {pending || busy ? (
        <p role="status" className="wp-feedback">
          正在更新，请稍候…
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="wp-warning wp-feedback">
          {error}
        </p>
      ) : null}
    </section>
  );
}
export default WeeklyPlanPanel;
