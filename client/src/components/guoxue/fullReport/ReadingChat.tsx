import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, X } from "lucide-react";
import {
  healthAlert,
  healthNotice,
  type ChatReference,
  type ChatReply,
  type ChatRequest,
  type ChatScope,
} from "@shared/fullReportChat";
import type { DeskClient, OpenReading } from "./ReadingDesk";
type Line = { question: string; reply: ChatReply };
export function ReadingChat({
  api,
  reading,
  points,
  initial,
  close,
  handleDenied,
  refreshCredits,
}: {
  api: DeskClient;
  reading: OpenReading;
  points: number;
  initial: ChatReference;
  close: () => void;
  handleDenied: (error: unknown) => boolean;
  refreshCredits?: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const [scope, setScope] = useState<ChatScope>(
    initial.week && reading.plan ? "weekly" : reading.view ? "report" : "weekly"
  );
  const [question, setQuestion] = useState("");
  const [ref, setRef] = useState<ChatReference>(initial);
  const [lines, setLines] = useState<Line[]>([]);
  const [conversation, setConversation] = useState(() => crypto.randomUUID());
  const [request, setRequest] = useState<ChatRequest>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);
  const [prior, setPrior] = useState<ReturnType<typeof healthAlert>>("none");
  const alert = healthAlert(question, prior);
  useEffect(() => {
    const el = box.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [lines, busy]);
  function reset(next: ChatScope, target: ChatReference = {}) {
    setConversation(crypto.randomUUID());
    setQuestion("");
    setError("");
    setLines([]);
    setRef(target);
    setScope(next);
    setPrior("none");
    setRequest(undefined);
  }
  // 养生可引用节月和提醒前的养生页。生时页、附表不参与定位。
  const pages = reading.view?.pages;
  const wellnessPages = new Set(
    pages ? [...Object.values(pages.months), pages.alerts - 1] : []
  );
  const currentWeek =
    reading.plan?.weeks.find(
      w => w.start <= reading.today && w.end >= reading.today
    )?.index ?? 1;
  // 运段首日只用于定位印本流年，不能转成日历或周次授权。
  const initialPhase = !!(
    initial.page &&
    initial.year &&
    initial.date &&
    !initial.month
  );
  const phase =
    initialPhase && ref.date === initial.date && ref.page === initial.page;
  // 切换范围只保留定位，不跨会话传递问题或问卷。
  function changeScope(next: ChatScope) {
    if (phase) return reset(next);
    if (next === "weekly") {
      const date = ref.date;
      const week = date
        ? reading.plan?.weeks.find(w => w.start <= date && date <= w.end)
        : undefined;
      reset(next, date ? { date, week: week?.index } : {});
    } else if (ref.date) {
      reset(next, { date: ref.date });
    } else {
      reset(next, ref.month ? { month: ref.month } : {});
    }
  }
  const missingWeek = scope === "weekly" && !!ref.date && !ref.week;
  const reference =
    scope === "weekly" ? { week: ref.week ?? currentWeek } : ref;
  const position = ref.date ?? ref.month ?? (ref.year ? ref.year + " 年" : "");
  // 逐日引用可切到节月再返回，恢复原来的页、年、月、日。生时首日只用于定位运段。
  const calendarDay =
    scope === "report" && !initialPhase ? initial.date : undefined;
  const dayOption = calendarDay ?? (!phase ? ref.date : undefined);
  const selected = phase
    ? "phase"
    : ref.date
      ? "d" + ref.date
      : ref.page
        ? "p" + ref.page
        : ref.month
          ? "m" + ref.month
          : ref.year
            ? "y" + ref.year
            : "";
  function choose(v: string) {
    if (phase || v === "phase") {
      setConversation(crypto.randomUUID());
      setLines([]);
      setError("");
    }
    if (v === "phase" || (calendarDay && v === "d" + calendarDay))
      return setRef(initial);
    const n = v.slice(1);
    setRef(
      !v
        ? {}
        : v.startsWith("d")
          ? { date: n }
          : v.startsWith("p")
            ? { page: Number(n) }
            : v.startsWith("m")
              ? { month: n }
              : { year: Number(n) }
    );
  }
  async function send() {
    if (missingWeek || !question.trim() || sending.current) return;
    if (alert !== "none") {
      setPrior(alert);
      return;
    }
    if (!request) {
      setRequest({
        scope,
        question: question.trim(),
        reference,
        confirmedPoints: points,
        requestId: crypto.randomUUID(),
        conversationId: conversation,
      });
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const reply = await api.chat
        .mutate({ id: reading.id, request })
        .finally(refreshCredits);
      setLines(prev => [...prev, { question: request.question, reply }]);
      setQuestion("");
      setRequest(undefined);
      if (reply.alert !== "none") setPrior(reply.alert);
    } catch (e) {
      if (handleDenied(e)) return;
      setError(
        e instanceof Error && /^[\u3400-\u9fff]/.test(e.message)
          ? e.message
          : "回执未确认，请用原问题重试，或返回书架核对。"
      );
    } finally {
      setBusy(false);
      sending.current = false;
    }
  }
  return (
    <dialog
      className="rd-dialog"
      ref={box}
      aria-label="阅读问答"
      onCancel={e => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header className="rd-head">
        <h3>阅读问答</h3>
        <div className="rd-actions">
          <button
            className="rd-btn"
            disabled={busy}
            onClick={() => reset(scope)}
          >
            新对话
          </button>
          <button
            className="rd-btn"
            disabled={busy}
            aria-label="关闭问答"
            onClick={close}
          >
            <X size={16} />
          </button>
        </div>
      </header>
      <fieldset className="rd-scope" disabled={busy || !!request}>
        <select
          aria-label="提问范围"
          value={scope}
          onChange={e => changeScope(e.target.value as ChatScope)}
        >
          {reading.view && <option value="report">命书</option>}
          {reading.view && reading.plan && (
            <option value="wellness">个性化养生</option>
          )}
          {reading.plan && <option value="weekly">每周安排</option>}
        </select>
        {scope === "weekly" ? (
          <select
            aria-label="周次"
            value={missingWeek ? "" : reference.week}
            onChange={e => setRef({ week: Number(e.target.value) })}
          >
            {missingWeek && (
              <option value="" disabled>
                该日期不在方案内，请选择周次
              </option>
            )}
            {reading.plan?.weeks.map(w => (
              <option key={w.index} value={w.index}>
                第 {w.index} 周 · {w.start}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label="引用页或月份"
            value={selected}
            onChange={e => choose(e.target.value)}
          >
            <option value="">全部范围</option>
            {scope === "report" && initialPhase && (
              <option value="phase">
                第 {initial.page} 页 · {initial.year} 年生时奇门 ·{" "}
                {initial.date} 起
              </option>
            )}
            {dayOption && (
              <option value={"d" + dayOption}>
                {dayOption}
                {scope === "report" ? " · 八字流日" : ""}
              </option>
            )}
            {scope === "report" &&
              reading.view?.years.map(y => (
                <option key={y.year} value={"y" + y.year}>
                  {y.year} 年
                </option>
              ))}
            {reading.view?.months.map(m => (
              <option key={m.id} value={"m" + m.id}>
                {m.id} · {m.pillar}月
              </option>
            ))}
            {Array.from({ length: reading.pages }, (_, i) => i + 1)
              .filter(n => scope === "report" || wellnessPages.has(n))
              .map(n => (
                <option key={n} value={"p" + n}>
                  命书第 {n} 页
                  {!ref.date && ref.page === n && position
                    ? " · " + position
                    : ""}
                </option>
              ))}
          </select>
        )}
      </fieldset>
      <div className="rd-feed" ref={feed} aria-live="polite">
        {reading.recent.length > 0 && (
          <details>
            <summary>最近的回答 · 以提问时的安排为准</summary>
            {reading.recent.map((m, i) => (
              <Exchange key={i} line={m} />
            ))}
          </details>
        )}
        {!lines.length && (
          <p>
            {scope === "weekly"
              ? "可就所选周次提问。调整方案请用免费的周回访。"
              : "可从年份、节月或书页提问。"}
            请勿填写姓名、联系方式或病历。
          </p>
        )}
        {lines.map((m, i) => (
          <Exchange key={i} line={m} />
        ))}
        {busy && <p>正在查阅所选内容…</p>}
      </div>
      <footer>
        {error && (
          <p className="rd-error" role="alert">
            {error}
          </p>
        )}
        <textarea
          aria-label="问题"
          rows={3}
          maxLength={500}
          readOnly={busy || !!request}
          placeholder="想进一步了解哪一项？"
          value={question}
          onChange={e => {
            setQuestion(e.target.value);
            setPrior(healthAlert(e.target.value, prior));
          }}
        />
        {alert !== "none" ? (
          <p role="alert" className="rd-error">
            {healthNotice(alert)} 本次不扣积分。其他问题请开启新对话。
          </p>
        ) : (
          <>
            <small>成功回答每次 {points} 积分。拒答与失败不扣积分。</small>
            <div className="rd-actions">
              <button
                className="rd-btn primary"
                disabled={missingWeek || !question.trim() || busy}
                onClick={send}
              >
                <ArrowUp size={16} />
                {request
                  ? error
                    ? "重试原问题"
                    : "确认发送 · " + points + " 积分"
                  : "核对问题"}
              </button>
              {request && (
                <button
                  className="rd-btn"
                  disabled={busy}
                  onClick={() => {
                    setRequest(undefined);
                    setError("");
                  }}
                >
                  取消
                </button>
              )}
            </div>
          </>
        )}
      </footer>
    </dialog>
  );
}
export function Exchange({ line: { question, reply } }: { line: Line }) {
  return (
    <article>
      <strong>{question}</strong>
      <p>{reply.answer}</p>
      {reply.sources.map(s =>
        s.url ? (
          <a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer">
            {s.title} ↗
          </a>
        ) : (
          <small key={s.id}>{s.title}</small>
        )
      )}
    </article>
  );
}
