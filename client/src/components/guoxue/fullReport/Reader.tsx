import React, { useRef, useState, type CSSProperties } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MessageCircleQuestion,
} from "lucide-react";
import {
  phaseLabel,
  dayTiming,
  relevantAction,
  ratingRange,
  ratingTrendColor,
  selectReportAxis,
  basicScoreBands,
  extendedScoreBands,
  type ReportReminder,
  type ReadingCitation,
  type WellnessGuide,
  type WellnessIndex,
  type FullReportView,
  type ReportPoint,
  type ViewMonth,
  type ViewYear,
} from "@shared/fullReportView";
import { nearDays } from "./nearDays";
import { BirthPan } from "./BirthPan";
import "./Reader.css";

type Reference = {
  year?: number;
  month?: string;
  date?: string;
  page?: number;
};
type Props = {
  today?: string;
  initialMonth?: number;
  printedPages?: number;
  onMonth?: (month?: number) => void;
  view: FullReportView;
  onAsk: (ref: Reference) => void;
  weekly?: {
    start: string;
    endExclusive: string;
    open: (date: string) => void;
  };
};
type Section = "year" | "month" | "day" | "chart" | "agenda";
const sections = [
  ["year", "流年"],
  ["month", "节月"],
  ["day", "日历"],
  ["chart", "命盘"],
  ["agenda", "提醒"],
] as const;
const end = (s: string) =>
  new Date(Date.parse(s) - 86400000).toISOString().slice(0, 10);
const range = (x: { start: string; endExclusive: string }) =>
  x.start + " 至 " + end(x.endExclusive);
const short = (s: string) => s.slice(5).replace("-", "/");
const yearChannels = ["work", "money", "home", "capacity"] as const;
const monthChannels = ["work", "money"] as const;
const defaultNames = {
  work: "工作",
  money: "收支",
  home: "家庭",
  capacity: "承载",
};
const dates = (r: Pick<ReportReminder, "start" | "endExclusive">) =>
  r.start === end(r.endExclusive)
    ? r.start
    : r.start + " 至 " + end(r.endExclusive);

function Phases({ period }: { period: ViewYear | ViewMonth }) {
  return (
    <div className="rr-phase">
      {period.phases.map(t => (
        <span key={t.start}>
          {dates(t)}　{phaseLabel(t, " · ")}
        </span>
      ))}
    </div>
  );
}

function ReadingLinks({ items }: { items: ReadingCitation[] }) {
  return (
    <ul className="rr-citations">
      {items.map(s => (
        <li key={s.url + s.title}>
          <a
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            {s.publisher} · {s.title} ↗
          </a>
          <p>{s.locator}</p>
          <p>
            {s.region}　{s.version}　核查于 {s.checkedAt}
          </p>
        </li>
      ))}
    </ul>
  );
}
function WellnessNotes({
  term,
  guide,
}: {
  term: WellnessIndex;
  guide: WellnessGuide;
}) {
  const topic = guide.comparisons[term.comparison];
  const excerpts = [
    term.excerpt,
    ...topic.readings.filter(i => i !== term.excerpt),
  ].map(i => guide.excerpts[i]);
  return (
    <>
      <details className="rr-practice">
        <summary>替代安排与每周记录</summary>
        <p>替代　{term.alternative}</p>
        <p>记录　{term.track}</p>
        {term.citations?.length ? (
          <>
            <h4>本期安排依据</h4>
            <ReadingLinks items={term.citations} />
          </>
        ) : null}
        <p className="rr-caption">{guide.safety}</p>
      </details>
      <details className="rr-comparison">
        <summary>典籍与现代资料对照</summary>
        <h4>{topic.title}</h4>
        <p>
          <b>适用对象</b>　{topic.audience}
        </p>
        <p>
          <b>适用限制</b>　{topic.exceptions}
        </p>
        <p>
          <b>就医提示</b>　{topic.seekCare}
        </p>
        <h4>传统观点</h4>
        <p>{topic.traditional}</p>
        {!topic.readings.includes(term.excerpt) && (
          <p className="rr-caption">
            本季节引仅说明时令背景。
            {topic.readings.length
              ? "同题引文另列。"
              : "本题没有对应的古籍原文。"}
          </p>
        )}
        {excerpts.map((p, i) => (
          <details key={p.quote}>
            <summary>
              {i === 0 ? term.name + "所在季节的" : "同题"}原文与白话 · 《素问》
              {p.chapter}
            </summary>
            <blockquote>「{p.quote}」</blockquote>
            <p className="rr-caption">
              节引自《黄帝内经·素问》，字形转为简体。
            </p>
            <p>
              <b>白话</b>　{p.plain}
            </p>
            <p>{p.context}</p>
            <ReadingLinks items={p.citations} />
          </details>
        ))}
        <h4>现代指引与证据</h4>
        <p>{topic.modern}</p>
        <p>
          <b>证据</b>　{topic.evidence}
        </p>
        <p>
          <b>相通处</b>　{topic.agreement}
        </p>
        <p>
          <b>差异</b>　{topic.difference}
        </p>
        <p>
          <b>尚不确定</b>　{topic.uncertainty}
        </p>
        <details>
          <summary>现代资料来源与核查日期</summary>
          <ReadingLinks items={topic.citations} />
        </details>
        <details>
          <summary>时令与地区适用范围</summary>
          <p>{guide.scope}</p>
          <ReadingLinks items={[guide.calendar]} />
        </details>
      </details>
    </>
  );
}

// 只滚动日期列表，避免整页移动或目标行被吸顶表头遮住。
function revealDate(list: HTMLElement, row: Element) {
  const header = list.firstElementChild;
  if (!header) return;
  const rect = row.getBoundingClientRect();
  const above = rect.top - header.getBoundingClientRect().bottom;
  const below = rect.bottom - list.getBoundingClientRect().bottom;
  if (above < 0) list.scrollTop += Math.floor(above);
  else if (below > 0) list.scrollTop += Math.ceil(below);
}

function Calendar({
  month,
  scales,
  marks,
  date,
  table,
  pick,
}: {
  month: ViewMonth;
  scales: readonly number[];
  marks: ReportReminder[];
  date: string;
  table: boolean;
  pick: (d: string) => void;
}) {
  const dates = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const list = dates.current;
    const row = list?.querySelector('button[aria-pressed="true"]');
    if (list && row) revealDate(list, row);
  }, [date, table]);
  const shift = (new Date(month.start).getUTCDay() + 6) % 7;
  const weekdays = Array.from("一二三四五六日");
  const extent = 2;
  const entries = month.days.map(({ date: d, score, signals, plan }, i) => {
    const focus = marks.some(r => r.start <= d && d < r.endExclusive);
    const level = scales.filter(n => score >= n).length - 1;
    return (
      <button
        type="button"
        key={d}
        className={"rr-day rr-bin" + level}
        aria-label={
          d +
          "，总分 " +
          score.toFixed(1) +
          signals.join("、") +
          (plan ? "，宜" + plan.doLabel + "，防" + plan.watchLabel : "") +
          (focus ? "，重点日" : "")
        }
        data-focus={focus}
        aria-pressed={date === d}
        onClick={() => pick(d)}
      >
        <span>
          {table ? d : !i || d.endsWith("-01") ? short(d) : d.slice(-2)}
        </span>
        {table && <span>周{weekdays[(shift + i) % 7]}</span>}
        <b>{score.toFixed(1)}</b>
        {plan && (
          <small>
            {signals.join("、") ||
              "宜" + plan.doLabel + " 防" + plan.watchLabel}
          </small>
        )}
      </button>
    );
  });
  return (
    <>
      {table ? (
        <div
          ref={dates}
          className="rr-dates"
          onFocus={e => {
            if (e.target.matches("button:focus-visible"))
              revealDate(e.currentTarget, e.target);
          }}
        >
          <div className="rr-day">
            <span>公历日期</span>
            <span>星期</span>
            <span>总分</span>
          </div>
          {entries}
        </div>
      ) : (
        <>
          <div className="rr-trend" aria-label="每日分数趋势，中线为3.0分">
            {month.days.map(d => {
              const h = Math.max(2, (48 * Math.abs(d.score - 3)) / extent);
              const tip =
                d.date +
                " · " +
                d.score.toFixed(1) +
                "分" +
                (d.plan
                  ? " · 宜" + d.plan.doLabel + " 防" + d.plan.watchLabel
                  : "");
              return (
                <button
                  type="button"
                  key={d.date}
                  aria-label={tip}
                  title={tip}
                  aria-pressed={d.date === date}
                  onClick={() => pick(d.date)}
                >
                  <i
                    style={{
                      height: h + "%",
                      top: (d.score >= 3 ? 50 - h : 50) + "%",
                      background: ratingTrendColor(d.score),
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div className="rr-calendar">
            {weekdays.map(w => (
              <span key={w}>{w}</span>
            ))}
            {Array.from({ length: shift }, (_, i) => (
              <i key={i} />
            ))}
            {entries}
          </div>
          <div className="rr-scale">
            {scales.map((n, i) => (
              <span key={n} className={"rr-bin" + i}>
                {ratingRange(i)}
              </span>
            ))}
          </div>
        </>
      )}
      <p className="rr-caption">
        圆点标出文化提醒日。公历日期按北京时间标注，交节当天归入新节月。总分以
        3.0 为中点，依次为缓行、留意、普通、顺利、把握。＋表示机会，－提醒核对。
      </p>
    </>
  );
}

function Timing({
  period,
  date,
  jump,
  heading,
  through,
}: {
  period: ViewMonth | ViewYear;
  date?: string;
  jump?: (start: string) => void;
  through?: string;
  heading: string;
}) {
  const rows = period.timing?.filter(
    t => !date || (t.start <= date && date < t.endExclusive)
  );
  if (!rows?.length) return null;
  return (
    <section className="rr-timing" aria-label={heading}>
      <h4>{heading}</h4>
      {rows.map(t => (
        <div key={t.start} data-weight={t.weight}>
          <div>
            <b>{t.weight}</b>
            {!date &&
              (jump && through && t.start < through ? (
                <button
                  type="button"
                  onClick={() => jump(t.start)}
                  aria-label={"查看 " + t.start + " 的日历"}
                >
                  {range(t)} <ArrowRight size={14} />
                </button>
              ) : (
                <span>{range(t)}</span>
              ))}
          </div>
          <p>{t.detail}</p>
        </div>
      ))}
    </section>
  );
}

function Matrix({
  names,
  rows,
  selected,
  pick,
  table,
}: {
  names: typeof defaultNames;
  rows: ViewYear[] | ViewMonth[];
  selected: string;
  pick: (id: string) => void;
  table: boolean;
}) {
  const annual = !("id" in rows[0]);
  const channels = annual ? yearChannels : monthChannels;
  const label = (row: ViewMonth | ViewYear) =>
    "id" in row ? row.id : String(row.year);
  const cell = (
    row: ViewYear | ViewMonth,
    k: (typeof yearChannels)[number]
  ): ReportPoint => (row as ViewYear)[k];
  return (
    <>
      <table
        className={
          "rr-matrix " + (annual ? "rr-annual " : "") + (table ? "rr-list" : "")
        }
        aria-label={annual ? "逐年对照" : "逐月对照"}
      >
        <thead>
          <tr>
            <th scope="col">{annual ? "流年" : "节月"}</th>
            {channels.map(k => (
              <th scope="col" key={k}>
                {names[k]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const id = label(row),
              active = selected === id;
            return (
              <tr key={id} data-current={active}>
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => pick(id)}
                  >
                    {id}
                    <small>{row.pillar}</small>
                  </button>
                </th>
                {channels.map(k => {
                  const point = cell(row, k);
                  return (
                    <td key={k}>
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={id + " " + names[k] + " " + point.label}
                        onClick={() => pick(id)}
                        data-level={point.level}
                      >
                        {point.label}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!table && (
        <div className="rr-legend">
          <span data-level="-1">先解牵制</span>
          <span data-level="0">核对条件</span>
          <span data-level="1">可谈落实</span>
        </div>
      )}
      <p className="rr-caption">
        {annual
          ? "立春换年，首年从起算日开始。"
          : "月份按交节所在的公历月命名。"}
        选择一行查看对应安排。
      </p>
    </>
  );
}

function Natal({ view, onAsk }: Props) {
  const a = view.analysis;
  return (
    <div className="rr-split">
      <div>
        <h3>四柱与藏干</h3>
        <div className="rr-pillars">
          {a.cards.map(c => (
            <div key={c.name}>
              <span>
                {c.name}柱 · {c.area}
              </span>
              <strong>{c.pillar}</strong>
              <b>{c.god}</b>
              {c.hidden.map(h => (
                <small key={h.stem}>
                  {h.stem} {h.god}
                </small>
              ))}
            </div>
          ))}
        </div>
        {view.pages && (
          <button
            type="button"
            className="rr-link"
            onClick={() => onAsk({ page: view.pages!.natal })}
          >
            <MessageCircleQuestion size={16} />
            问四柱 · 第 {view.pages.natal} 页
          </button>
        )}
        <h3>五行分量</h3>
        <div className="rr-strength">
          <span>五行</span>
          <span>可用与受制</span>
          <span>可用</span>
          <span>受制</span>
        </div>
        {a.strengths.map(s => (
          <div className="rr-strength" key={s.element}>
            <b>{s.element}</b>
            <div>
              <i style={{ width: s.available + "%" }} />
              <i style={{ width: s.constrained + "%" }} />
            </div>
            <strong>{s.available}</strong>
            <span>{s.constrained}</span>
          </div>
        ))}
        <p className="rr-caption">
          实色为可用，斜纹为受制。藏干可重叠，各行分量不相加。
        </p>
        <p>
          旺点　{a.power.join("、") || "分看各支"}　／　贵点　
          {a.noble.join("、") || "没有单独贵点"}
        </p>
        {view.pages && (
          <button
            type="button"
            className="rr-link"
            onClick={() => onAsk({ page: view.pages!.strength })}
          >
            <MessageCircleQuestion size={16} />
            问五行分量 · 第 {view.pages.strength} 页
          </button>
        )}
      </div>
      <div className="rr-detail">
        <h3>{view.youth ? "一起练习" : "三条工作线"}</h3>
        {a.careerLines.map(l => (
          <div className="rr-line" key={l.title}>
            <h4>{l.title}</h4>
            <p>{l.plan}</p>
            <p>{l.review}</p>
          </div>
        ))}
        {view.pages && (
          <button
            type="button"
            className="rr-ask"
            onClick={() => onAsk({ page: view.pages!.themes })}
          >
            <MessageCircleQuestion size={17} />
            {view.youth ? "问问日常练习" : "问问三条工作线"} · 第{" "}
            {view.pages.themes} 页
          </button>
        )}
      </div>
    </div>
  );
}

function Agenda({
  view,
  open,
  onAsk,
}: {
  view: FullReportView;
  open: (section: "year" | "day" | "month", key: string) => void;
  onAsk: Props["onAsk"];
}) {
  const page = view.pages?.alerts;
  const [filter, setFilter] = useState("");
  const options = Array.from(
    new Set(
      view.reminders.filter(r => r.kind === "conditional").map(r => r.title)
    )
  );
  const appointments = view.reminders
    .filter(r => r.kind === "appointment")
    .sort((a, b) => a.start.localeCompare(b.start));
  const selected = view.reminders.filter(
    r => r.kind === "conditional" && (!filter || r.title === filter)
  );
  return (
    <div className="rr-split">
      <div>
        {page && (
          <>
            <div className="rr-heading">
              <h3>逐年核对清单</h3>
              <button
                type="button"
                className="rr-ask"
                onClick={() => onAsk({ page })}
              >
                <MessageCircleQuestion size={16} />
                问一问 · 第 {page} 页
              </button>
            </div>
            <p className="rr-caption">点选年份，查看这一年的重点和分段安排。</p>
            <div
              className="rr-events rr-annual-list"
              role="group"
              aria-label="逐年核对清单"
            >
              {view.years.map(y => (
                <button
                  type="button"
                  key={y.year}
                  onClick={() => open("year", String(y.year))}
                >
                  <span>
                    {y.year} {y.pillar}
                    <small>{y.start} 起</small>
                  </span>
                  <span>
                    {y.home.label}。{y.work.label}，{y.money.label}。
                  </span>
                  <ArrowRight size={15} />
                </button>
              ))}
            </div>
          </>
        )}
        <div className="rr-heading">
          <h3>按条件核对</h3>
          <select
            aria-label="提醒主题"
            value={filter}
            onChange={e => setFilter(e.target.value)}
          >
            <option value="">全部主题</option>
            {options.map(x => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <p className="rr-caption">下列情况出现时再处理。点日期查看当月做法。</p>
        <div className="rr-events">
          {selected.map(r => (
            <button
              type="button"
              key={r.month + r.title}
              onClick={() => open("month", r.month)}
            >
              <span>
                {r.month}
                <small>{r.title}</small>
              </span>
              <span>{r.detail}</span>
              <ArrowRight size={15} />
            </button>
          ))}
        </div>
      </div>
      <div className="rr-detail">
        <h3>重点日 · 文化提醒</h3>
        <div className="rr-events">
          {view.reminders
            .filter(r => r.kind === "focus")
            .map(r => (
              <button
                key={r.start + r.title}
                type="button"
                onClick={() => open("day", r.start)}
              >
                <span>{dates(r)}</span>
                <span>
                  {r.title} · {r.detail}
                </span>
                <ArrowRight size={15} />
              </button>
            ))}
        </div>
        <h3>已登记的日程</h3>
        {appointments.length ? (
          <div className="rr-events">
            {appointments.map(r => (
              <button
                type="button"
                key={r.start + r.title}
                onClick={() => open("day", r.start)}
              >
                <span>{r.start}</span>
                <span>{r.title}</span>
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        ) : (
          <p>这段时间没有已登记的预约。</p>
        )}
        <p className="rr-caption">预约以实际通知为准，勿按日分改期。</p>
      </div>
    </div>
  );
}

export function Reader({
  view,
  onAsk,
  today,
  initialMonth,
  printedPages,
  onMonth,
  weekly,
}: Props) {
  if (!view.months.length || !view.years.length)
    return <p role="alert">这份命书缺少阅读日期，请重新载入。</p>;
  return (
    <Reading
      view={view}
      today={today}
      initialMonth={initialMonth}
      printedPages={printedPages}
      onMonth={onMonth}
      onAsk={onAsk}
      weekly={weekly}
      key={view.months[0].id + view.scope}
    />
  );
}

function Reading({
  view,
  onAsk,
  today: beijingDay,
  weekly,
  initialMonth,
  printedPages,
  onMonth,
}: Props) {
  const detail = useRef<HTMLDivElement>(null);
  const restored = initialMonth ? view.months[initialMonth - 1] : undefined;
  const [section, setSection] = useState<Section>(restored ? "month" : "year");
  const [table, setTable] = useState(false);
  const pages = view.pages;
  const names = view.youth
    ? { ...defaultNames, work: view.learningLabel!, money: "物品" }
    : defaultNames;
  const today =
    beijingDay ?? new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const week = nearDays(view, today);
  const [date, setDate] = useState(
    restored?.start ?? week[0]?.date ?? view.months[0].start
  );
  const current = selectReportAxis(view, "day", date);
  // 年度覆盖可能长于节月。范围外的运段只切换命盘，不伪造日历日期。
  const [outsidePhase, setOutsidePhase] = useState<string>();
  const [yearId, setYear] = useState(current.year.year);
  const m = current.month!,
    day = current.day!;
  const y = view.years.find(v => v.year === yearId)!;
  const idx = view.months.indexOf(m);
  const marks = view.reminders.filter(
    r => r.kind === "focus" && r.month === m.id
  );
  const annual = section === "year",
    monthly = section === "month";
  const ref: Reference = annual
    ? selectReportAxis(view, "year", y.year).reference
    : monthly
      ? selectReportAxis(view, "month", m.id).reference
      : current.reference;
  const linked = view.months.filter(t => t.year === y.year);
  const outsideCalendar = outsidePhase !== undefined || m.year !== y.year;
  // 命盘与年度切换同一流年。跨年才换节月，同年保留已选日期。
  const selectYear = (year: number) => {
    if (year !== yearId) setOutsidePhase(undefined);
    setYear(year);
    const first = view.months.find(x => x.year === year);
    if (first && m.year !== year) setDate(first.start);
  };
  const activate = (key: Section, value?: string) => {
    if (key === "year" && value) selectYear(Number(value));
    if (key === "month" || key === "day") {
      const t = value ? selectReportAxis(view, key, value) : current;
      onMonth?.(view.months.indexOf(t.month!) + 1);
      setOutsidePhase(undefined);
      setYear(t.year.year);
      setDate(t.day?.date ?? (t.month!.id === m.id ? date : t.month!.start));
    }
    if (key !== "day" && key !== "month") onMonth?.();
    setSection(key);
  };
  const period = annual ? y : m;
  const cycle = view.palette.cycle;
  const stage = annual
    ? 2
    : monthly || section === "day"
      ? idx < 12
        ? 3
        : 4
      : 0;
  const phase = m.phases.find(p => p.start <= date && date < p.endExclusive);
  const timing = dayTiming(date, current.year.timing, m.timing);
  const palette = {
    "--fr-main": cycle?.[stage]?.ink ?? view.palette.main,
    "--fr-accent": cycle?.[(stage + 1) % 5]?.ink ?? view.palette.accent,
    "--fr-paper": cycle?.[stage]?.paper ?? view.palette.paper,
  } as CSSProperties;
  return (
    <section
      className="fr-reader"
      lang="zh-Hans"
      aria-label="命书阅读"
      style={palette}
    >
      <nav aria-label="命书章节">
        {sections.map(([key, name]) => (
          <button
            type="button"
            key={key}
            aria-pressed={section === key}
            disabled={outsideCalendar && (key === "month" || key === "day")}
            onClick={() => activate(key)}
          >
            {name}
          </button>
        ))}
      </nav>
      {outsideCalendar && (
        <p role="status" className="rr-caption">
          所选时段仅提供年度内容。节月和日历范围为 {view.months[0].start} 至{" "}
          {end(view.months.at(-1)!.endExclusive)}。
          <button
            type="button"
            className="rr-link"
            onClick={() => activate("month", view.months.at(-1)!.id)}
          >
            查看最后一个节月 {view.months.at(-1)!.id}
          </button>
        </p>
      )}
      {y.birthReading &&
        (annual || section === "chart" ? (
          <BirthPan
            key={y.year}
            cards={view.analysis.cards}
            years={view.years}
            year={y}
            date={outsidePhase ?? date}
            // 服务端按原印本排除日程附表，年度提醒之后仅可能多一页生时盘。
            onAskPhase={
              pages &&
              view.scope === "basic" &&
              printedPages === pages.alerts + 1
                ? start =>
                    onAsk({ year: y.year, page: printedPages, date: start })
                : undefined
            }
            onPhase={row => {
              const month = linked.find(
                t => t.start < row.endExclusive && t.endExclusive > row.start
              );
              setOutsidePhase(month ? undefined : row.start);
              if (month && !(row.start <= date && date < row.endExclusive))
                setDate(month.start > row.start ? month.start : row.start);
            }}
            onYear={v =>
              section === "chart" ? selectYear(v) : activate("year", String(v))
            }
          />
        ) : (
          <button
            type="button"
            className="rr-link rr-birth-jump"
            onClick={() => activate("year", String(y.year))}
          >
            查看生时奇门与{y.year}年岁运 <ArrowRight size={16} />
          </button>
        ))}
      {week.length > 0 && section !== "chart" && (
        <section aria-label="近期日程" className="rr-week">
          <div className="rr-heading">
            <h3>近期日程</h3>
            <button type="button" onClick={() => activate("day", today)}>
              回到今天 · {short(today)}
            </button>
          </div>
          <div className="rr-week-days">
            {week.map((d, i) => (
              <button
                type="button"
                key={d.date}
                aria-label={
                  d.date +
                  "，总分 " +
                  d.score.toFixed(1) +
                  "，" +
                  d.reminders.length +
                  " 项提醒" +
                  (d.plan
                    ? "，宜" + d.plan.doLabel + "，防" + d.plan.watchLabel
                    : "")
                }
                aria-pressed={section === "day" && d.date === date}
                onClick={() => activate("day", d.date)}
              >
                <span>{i ? short(d.date) : "今天"}</span>
                <strong>{d.score.toFixed(1)}</strong>
                {d.plan && (
                  <span className="rr-week-plan">
                    宜{d.plan.doLabel}
                    <br />防{d.plan.watchLabel}
                  </span>
                )}
                {d.reminders.length > 0 && <span>{d.reminders.length}项</span>}
              </button>
            ))}
          </div>
          {week.some(d => d.reminders.length) ? (
            <div className="rr-upcoming">
              {week.flatMap(d =>
                d.reminders.map((r, i) => (
                  <button
                    type="button"
                    key={d.date + "-" + i}
                    onClick={() => activate("day", d.date)}
                  >
                    <time dateTime={d.date}>{short(d.date)}</time>
                    <span>
                      {r.kind === "focus" ? "文化提醒 · " : ""}
                      {r.title}　{r.detail}
                    </span>
                    <ArrowRight size={15} />
                  </button>
                ))
              )}
            </div>
          ) : (
            <p className="rr-caption">这段时间没有重点日或已登记的预约。</p>
          )}
          <small>北京时间 · 分数仅供日程参考，预约以实际时间为准。</small>
        </section>
      )}
      {pages && (
        <label className="rr-bookmark">
          <span>原书对照</span>
          <select
            aria-label="按书页定位"
            value={
              annual
                ? "y" + y.year
                : section === "chart" || section === "agenda"
                  ? section
                  : "m" + m.id
            }
            onChange={e => {
              const target = e.target.value;
              if (target === "chart" || target === "agenda") activate(target);
              else
                activate(
                  target.startsWith("y") ? "year" : "month",
                  target.slice(1)
                );
            }}
          >
            <option value="chart">
              第 {pages.natal}、{pages.strength}、{pages.themes} 页 ·
              {view.youth ? "命盘与练习" : "命盘与工作线"}
            </option>
            <optgroup label="流年">
              {view.years.map(v => (
                <option key={v.year} value={"y" + v.year}>
                  第 {pages.annual}–{pages.actions} 页 · {v.year} {v.pillar}年
                </option>
              ))}
            </optgroup>
            <optgroup label="节月与日历">
              {view.months.map(t => (
                <option key={t.id} value={"m" + t.id}>
                  第 {pages.months[t.id]} 页 · {t.id} {t.pillar}月
                </option>
              ))}
            </optgroup>
            <option value="agenda">第 {pages.alerts} 页 · 重大提醒</option>
          </select>
        </label>
      )}
      {section === "chart" ? (
        <Natal view={view} onAsk={onAsk} />
      ) : section === "agenda" ? (
        <Agenda view={view} open={activate} onAsk={onAsk} />
      ) : (
        <div className="rr-split">
          <div>
            <div className="rr-heading">
              <h3>
                {annual
                  ? view.years.length + "年大势"
                  : monthly
                    ? "逐月行动"
                    : "每日总分"}
              </h3>
              <div className="rr-switch">
                {["图表", "表格"].map((name, i) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={table === !!i}
                    onClick={() => setTable(!!i)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            {!annual && (
              <div className="rr-picker">
                <button
                  type="button"
                  aria-label="上一节月"
                  disabled={!idx}
                  onClick={() =>
                    activate(
                      section,
                      monthly
                        ? view.months[idx - 1].id
                        : view.months[idx - 1].start
                    )
                  }
                >
                  <ChevronLeft size={18} />
                </button>
                <select
                  aria-label="选择节月"
                  value={m.id}
                  onChange={e => {
                    const t = view.months.find(x => x.id === e.target.value)!;
                    activate(section, monthly ? t.id : t.start);
                  }}
                >
                  {view.months.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.id} · {t.pillar}　{short(t.start)}–
                      {short(end(t.endExclusive))}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="下一节月"
                  disabled={idx === view.months.length - 1}
                  onClick={() =>
                    activate(
                      section,
                      monthly
                        ? view.months[idx + 1].id
                        : view.months[idx + 1].start
                    )
                  }
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
            {section === "day" ? (
              <>
                <label className="rr-direct">
                  跳到日期
                  <input
                    type="date"
                    value={date}
                    min={view.months[0].start}
                    max={end(view.months[view.months.length - 1].endExclusive)}
                    onChange={e => {
                      const next = e.currentTarget.value;
                      if (
                        view.months.some(x => x.days.some(d => d.date === next))
                      )
                        activate("day", next);
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="rr-day-jump"
                  onClick={() => {
                    detail.current?.focus({ preventScroll: true });
                    detail.current?.scrollIntoView({ block: "start" });
                  }}
                >
                  <span>
                    {short(date)}　
                    {day.plan
                      ? "宜" + day.plan.doLabel + " · 防" + day.plan.watchLabel
                      : day.score.toFixed(1) + " 分"}
                  </span>
                  <span>看当天安排 ↓</span>
                </button>
                <Calendar
                  month={m}
                  scales={
                    view.scope === "basic"
                      ? basicScoreBands
                      : extendedScoreBands
                  }
                  marks={marks}
                  table={table}
                  date={date}
                  pick={d => activate("day", d)}
                />
              </>
            ) : (
              <Matrix
                names={names}
                rows={annual ? view.years : linked}
                selected={annual ? String(y.year) : m.id}
                table={table}
                pick={id => activate(section, id)}
              />
            )}
          </div>
          <div
            ref={detail}
            tabIndex={-1}
            className="rr-detail"
            aria-live="polite"
          >
            <div className="rr-heading">
              <h3>
                {annual
                  ? y.year + " " + y.pillar
                  : monthly
                    ? m.id + " " + m.pillar
                    : date}
              </h3>
              <button
                type="button"
                className="rr-ask"
                onClick={() => onAsk(ref)}
              >
                <MessageCircleQuestion size={16} />
                问一问{ref.page ? " · 第 " + ref.page + " 页" : ""}
              </button>
            </div>
            {(annual || (monthly && !m.phases.length)) && (
              <p className="rr-caption">{range(period)}</p>
            )}
            {annual ? (
              <>
                <p>{y.summary}</p>
                <Timing
                  period={y}
                  heading="这一年，分时段看轻重"
                  through={linked.at(-1)?.endExclusive}
                  jump={start => activate("day", start)}
                />
                <h4>年度提醒</h4>
                <p>{y.remedy}</p>
                <Phases period={y} />
                <h4>这一年要留意什么</h4>
                <p>
                  {names.work} · {y.work.label}　{names.money} · {y.money.label}
                  　家庭 · {y.home.label}
                </p>
                {pages && (
                  <button
                    type="button"
                    className="rr-link"
                    onClick={() => onAsk({ year: y.year, page: pages.annual })}
                  >
                    <MessageCircleQuestion size={16} />
                    询问第 {pages.annual} 页的机会与风险
                  </button>
                )}
                {linked.length ? (
                  <>
                    <h4>查阅节月</h4>
                    <div className="rr-month-links">
                      {linked.map(t => (
                        <button
                          type="button"
                          key={t.id}
                          onClick={() => activate("month", t.id)}
                        >
                          {t.id}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="rr-caption">
                    本年只列年度安排。逐月范围为 {view.months[0].start} 至{" "}
                    {end(view.months.at(-1)!.endExclusive)}。
                  </p>
                )}
              </>
            ) : monthly ? (
              <>
                {m.phases.length > 0 && <Phases period={m} />}
                <h4>{m.tag}</h4>
                <p>{m.tendency}</p>
                <Timing period={m} heading="这个月，先处理什么" />
                <h4>触发条件</h4>
                <p>{m.check}</p>
                <h4>做法</h4>
                <p>{m.action}</p>
                <h4>
                  {view.youth
                    ? "本年安排"
                    : view.scope === "basic"
                      ? "化解与安排"
                      : "复查"}
                </h4>
                <p>{m.remedy}</p>
                {marks.length > 0 && (
                  <>
                    <h4>重点日 · 文化提醒</h4>
                    <div className="rr-events">
                      {marks.map(r => (
                        <button
                          type="button"
                          key={r.start + r.title}
                          onClick={() => activate("day", r.start)}
                        >
                          <span>{dates(r)}</span>
                          <span>
                            {r.title} · {r.detail}
                          </span>
                          <ArrowRight size={15} />
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {m.events.map(e => (
                  <details key={e.theme}>
                    <summary>{e.theme} · 准备与复查</summary>
                    <p>{e.prepare}</p>
                    <p>{e.review}</p>
                  </details>
                ))}
                <button
                  type="button"
                  className="rr-link"
                  onClick={() => activate("day")}
                >
                  查看本月日历 <ArrowRight size={16} />
                </button>
              </>
            ) : (
              <>
                <div className="rr-path" aria-label="当日所属大运流年和节月">
                  {phase && <span>{phaseLabel(phase, " · ")}</span>}
                  <button
                    type="button"
                    onClick={() => activate("year", String(m.year))}
                  >
                    {m.year} {m.yearPillar}年
                  </button>
                  <button type="button" onClick={() => activate("month", m.id)}>
                    {m.pillar}月 · {current.wellness[0]?.name}
                  </button>
                </div>
                {timing.year && !timing.same && (
                  <Timing
                    period={current.year}
                    date={date}
                    heading="流年提醒"
                  />
                )}
                <Timing
                  period={m}
                  date={date}
                  heading={
                    timing.yearLabel
                      ? timing.yearLabel + " · 本月提醒"
                      : "本月提醒"
                  }
                />
                <p className="rr-score">
                  <strong>{day.score.toFixed(1)}</strong> / 5　
                  {day.signals.join("、") || "日程参考"}
                </p>
                {day.plan && (
                  <div className="rr-advice">
                    <p>
                      <b>宜做</b> {day.plan.action}
                    </p>
                    <p>
                      <b>留意</b> {day.plan.caution}
                    </p>
                  </div>
                )}
                {current.reminders
                  .filter(r => r.kind === "appointment")
                  .map(r => (
                    <p className="rr-appointment" key={r.title}>
                      {r.title}　{r.detail}
                    </p>
                  ))}
                {current.reminders
                  .filter(r => r.kind === "focus")
                  .map(r => (
                    <p className="rr-appointment" key={r.title}>
                      文化提醒 · {r.title}　{r.detail}
                    </p>
                  ))}
                <h4>本节月的安排</h4>
                <p>
                  {view.scope === "basic" ? relevantAction(m, date) : m.action}
                </p>
                <h4>{view.youth ? "四时生活" : "个性化养生"}</h4>
                {weekly &&
                  weekly.start <= date &&
                  date < weekly.endExclusive && (
                    <button
                      type="button"
                      className="rr-link"
                      onClick={() => weekly.open(date)}
                    >
                      查看当天所在周的方案 <ArrowRight size={16} />
                    </button>
                  )}
                {current.wellness.map(t => (
                  <div key={day.date}>
                    <p>
                      {t.label}　{short(t.start)} 至{" "}
                      {short(end(t.endExclusive))}
                    </p>
                    <p>{t.advice}</p>
                    {t.clothing && <p>穿衣　{t.clothing}</p>}
                    {t.menu && (
                      <details className="rr-meal">
                        <summary>菜汤做法 · {t.menu.dish}</summary>
                        <p>{t.menu.ingredients}</p>
                        <p>{t.menu.method}</p>
                        <p>替换　{t.menu.alternative}</p>
                      </details>
                    )}
                    <p className="rr-caption">{t.caution}</p>
                    {view.youth ? (
                      <>
                        <p>{t.alternative}</p>
                        <p>回看　{t.track}</p>
                        <ReadingLinks
                          items={view.guide.comparisons[t.comparison].citations}
                        />
                      </>
                    ) : (
                      <WellnessNotes guide={view.guide} term={t} />
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  className="rr-link"
                  onClick={() => activate("month")}
                >
                  回看 {m.id} 的条件与做法 <ArrowRight size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      )}
      <footer>
        传统文化参考。分值不代表成功率、收益或健康风险，实际安排以已确认的条件为准。
      </footer>
    </section>
  );
}
