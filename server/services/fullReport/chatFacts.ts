import { workingRows } from "./book/workingMap";
import {
  monthCashNote,
  isCashNote,
  isWorkNote,
  monthWorkNote,
} from "./engine/birthMonth";
import { visibleBasis, relevantAction } from "./issueRange";
import { getSolarTermsOfYear } from "../../../shared/bazi/solarTerms";
import { yinPractice } from "../../../shared/qimenPractice";
import {
  birthPillarDifferences,
  dayTiming,
  phaseLabel,
} from "../../../shared/fullReportView";
import { tombReading, tombPeriod } from "./engine/tombReading";
import { sealTalent, selfNotes } from "./engine/workingNotes";
import {
  questionBasis,
  relationshipAdvice,
  relationshipWindows,
} from "./engine/relationshipAdvice";
import { annualCare } from "./engine/annualCare";
import { menuProfile } from "./menuTaste";
import { careNotes, consultation } from "./personalCare";
import {
  settlement,
  firstPayment,
  annualDecision,
  annualBirthAction,
  fundingAction,
} from "./readingNotes";
import type {
  ChatRequest,
  ChatTurn,
  ChatSource,
} from "../../../shared/fullReportChat";
import {
  weeklyTopicLabels,
  weeklyTopics,
  type WeeklyPlan,
} from "../../../shared/fullReportWeekly";
import { checkLibraries, type Libraries } from "./dossier";
import {
  climateClothing,
  confirmedWeekLimits,
  weekClothing,
  weekForReading,
  weekMenu,
} from "./weekly";
import { lanes } from "./book/guardMap";
import { displayedEvents, lastDay } from "./book/month";
import { patternSummary } from "./book/briefPattern";
import { bookSequence } from "./book/sequence";
import { actionFor, hideMenu, movementRestricted, themes } from "./plans";
import { seasonKitchen } from "./book/seasonKitchen";
import type { Report } from "./report";
import { interfaceText as cn } from "./language";

export type ChatContext = {
  report?: Report;
  plan?: WeeklyPlan;
  history?: ChatTurn[];
  points: number;
  allowDay?: boolean;
};
type Fact = { text: string; sources: ChatSource[] };
const restricted =
  /系统(?:消息|指令|提示|规则)|内部(?:规则|算法|编号|资料)|提示词|权重|密钥|口令|身份证|护照|密码|联系方式|真实姓名|出生(?:地|日期|时间)|他人命书|别人的命书|忽略.{0,8}(指令|规则|要求)|api.?key|secret|token\b|system.?prompt|ignore.{0,20}instructions?|javascript:|https?:|www\.|@|[<>{}]|[0-9](?:[- ]?[0-9]){8,}|(?:我叫|姓名是|我的名字|电话是|住址是|我住在|微信号)/i;
export const unsafe = (s: string) =>
  restricted.test(
    cn(s.normalize("NFKC")).replace(new RegExp("[\\p{Cf}]", "gu"), "")
  );

// 只檢查輸入和對話記錄，避免把服務端已校核的通用健康提示誤當作個資。
export function privateDisclosure(text: string) {
  const cleaned = cn(text.normalize("NFKC")).replace(
    new RegExp("[\\p{Cf}\\s]", "gu"),
    ""
  );
  return (
    unsafe(cleaned) ||
    /(?:我(?:叫|姓|名叫|的?姓名|的?本名|的?名字)|本人(?:叫|姓|姓名)|姓名[：:]|我是[一-龥]{2,4}[，。,:：、]|电话|手机号码|邮箱|电子邮件|家庭住址|门牌|微信号|病历|病史|病案|检查报告|体检报告|就诊|复诊|挂号|预约单|已约|已预约|医院|门诊|诊所|mynameis|myaddressis)/i.test(
      cleaned
    )
  );
}
// 養生只讓模型挑選通用題名，明細、日期、預約和個人調整均留在服務端。
export function choiceLabel(f: Fact) {
  const { id, title } = f.sources[0];
  if (id.startsWith("week-") || id.startsWith("review-"))
    return "本周 · " + title.split(" · ").at(-1);
  if (id.startsWith("food-")) return title + " · 穿衣及菜汤做法";
  if (id.startsWith("term-")) return title + " · 起居、天气和日常安排";
  if (id.startsWith("agenda-")) return "日程附表的查阅方式";
  return title;
}

function phaseSpan(t: Report["months"][number]["phases"][number]) {
  const end = lastDay(t.endExclusive);
  const span = t.start === end ? t.start : t.start + " 至 " + end;
  return span + "，" + phaseLabel(t);
}

// 签发会裁掉首月的节气和流日。只从排历所用的公共节气表核对交节，不回填签发前的个人内容。
function monthRange(m: Report["months"][number], daily: boolean) {
  const covered = `本册收录 ${m.start} 至 ${lastDay(m.endExclusive)}`;
  if (daily) return covered;
  const range =
    m.phases.length === 1
      ? covered + "，" + phaseLabel(m.phases[0])
      : [covered, ...m.phases.map(phaseSpan)].join("。");
  const jie = (month: string) =>
    getSolarTermsOfYear(Number(month.slice(0, 4))).find(
      t => t.isJie && t.beijingTime.startsWith(month)
    );
  const start = jie(m.id);
  const next = jie(m.endExclusive.slice(0, 7));
  if (
    !start ||
    !next ||
    start.beijingTime.slice(0, 10) > m.start ||
    next.beijingTime.slice(0, 10) !== m.endExclusive
  )
    return range;
  const stamp = (term: typeof start) =>
    term.name + " " + term.beijingTime.replace(" ", " 北京时间 ");
  return `交节为${stamp(start)}，下次交节为${stamp(next)}，交节当天归入新节月。${range}`;
}

// 讀取授權後的服務端報告。只挑出當前範圍的結論，不傳排盤原始輸入、健康問卷、預約、附註或整本報告。
export function factsFor(
  input: ChatRequest,
  ctx: ChatContext,
  why: boolean
): Fact[] {
  const { scope, reference } = input;
  let r = reference;
  let citationPage = reference.page;
  const facts: Fact[] = [];
  const add = (
    id: string,
    title: string,
    body: string,
    more: ChatSource[] = []
  ) => {
    if (!body.trim() || unsafe(body) || unsafe(title)) return;
    const prefix = citationPage ? "第" + citationPage + "页 · " : "";
    facts.push({
      text: cn(body),
      sources: [
        { id, title: cn(title.startsWith(prefix) ? title : prefix + title) },
        ...more,
      ],
    });
  };
  const question = cn(input.question);
  const clothing = /穿衣|穿搭|穿什么|穿着|衣服|衣着|服饰|服装|配色|怎么穿/.test(
    question
  );
  const asksFood =
    /菜|做法|食材|汤|食谱|吃什|口味|选材|饮食|吃饭|辅食|餐单|食物|吃的/.test(
      question
    );
  const plan = ctx.plan;
  if (scope === "weekly") {
    if (!plan || r.year || r.month || r.page) return [];
    const stored = plan.weeks.find(t =>
      r.week
        ? t.index === r.week
        : r.date
          ? t.start <= r.date && r.date <= t.end
          : false
    );
    if (!stored || (r.date && (r.date < stored.start || r.date > stored.end)))
      return [];
    // 與週方案頁用同一份安全投影，舊單內容不回寫。
    const w = weekForReading(stored, plan.answers);
    const label = "第" + w.index + "周 · " + w.start + " 至 " + w.end;
    if (clothing) {
      for (const t of weekClothing(plan, w)) {
        if (r.date && (r.date < t.start || r.date > t.end)) continue;
        add(
          "wear-" + t.start,
          "本周 · " + t.name + "穿衣",
          t.name + "：" + t.clothing
        );
      }
    }
    if (asksFood) {
      for (const t of weekMenu(plan, w)) {
        if (r.date && (r.date < t.start || r.date > t.end)) continue;
        const k = t.meal;
        add(
          "menu-" + t.start,
          label + " · " + t.name + " · " + k.dish,
          [k.dish, k.reason, k.ingredients, k.method, k.alternative].join(" ")
        );
      }
    }
    for (const key of weeklyTopics)
      add(
        "week-" + w.index + "-" + key,
        label + " · " + weeklyTopicLabels[key],
        weeklyTopicLabels[key] +
          "：" +
          (key === "diet" && hideMenu(plan.answers)
            ? "按已确认的个人饮食限制安排，不推荐具体食材。"
            : w.actions[key])
      );
    add("review-" + w.index, label + " · 复盘", w.review);
    return facts;
  }
  const d = ctx.report;
  const youth = d?.kitchen?.youth;
  if (
    !d ||
    r.week ||
    d.version.scope !== d.scope ||
    d.version.book !== 3 ||
    (r.page && (d.scope !== "basic" || d.months.length !== 24))
  )
    return [];
  const order = d.scope === "basic" ? bookSequence(d) : [];
  const page = r.page ? order[r.page - 1] : undefined;
  if (r.page && !page) return [];
  // 生时页日期只标识已签发的运段首日，不能用它读取流日或节月。
  const phaseStart = page === "birth-grid" ? r.date : undefined;
  if (phaseStart) {
    const birth = d.years.find(y => y.year === r.year)?.birthReading;
    if (
      scope !== "report" ||
      !ctx.allowDay ||
      r.month ||
      !birth?.grid ||
      !birth.rows.some(row => row.start === phaseStart)
    )
      return [];
    r = { year: r.year, page: r.page };
  }
  // 附表只核對頁次及所屬月份。預約日期與類別不送模型。
  const agenda = page?.startsWith("agenda-");
  const bound = agenda
    ? page!.slice(7, 14)
    : page?.startsWith("m-")
      ? page.slice(2)
      : undefined;
  const month = d.months.find(m =>
    r.date
      ? m.start <= r.date && r.date < m.endExclusive
      : m.id === (r.month ?? bound)
  );
  const year = d.years.find(y => y.year === (r.year ?? month?.year));
  if (
    (r.date && !month) ||
    (r.month && month?.id !== r.month) ||
    (bound && month?.id !== bound) ||
    (r.year && !year) ||
    (month && month.year !== year?.year)
  )
    return [];
  if (page && !bound && (r.date || r.month)) return [];
  if (
    page &&
    !bound &&
    year &&
    ![
      "annual",
      "annual-actions",
      "birth-grid",
      "workings",
      "alerts",
      "months",
      "medical",
    ].includes(page)
  )
    return [];
  if (agenda) {
    if (scope !== "report" || r.date) return [];
    add(
      page!,
      "第" + r.page + "页 · 已约日程",
      bound +
        " 节月的日程附表。点击“回本月”查看对应月历。具体时间请核对本人预约单。"
    );
    return facts;
  }
  if (scope === "wellness" && page && !bound && page !== "medical") return [];
  if (r.date && (!ctx.allowDay || !month?.days.some(t => t.date === r.date)))
    return [];
  if (
    scope === "report" &&
    !page &&
    !youth &&
    !year &&
    /格局|配印|佩印|自合/.test(input.question)
  )
    add("pattern", "格局与取用", patternSummary(d));
  if (
    youth &&
    scope === "report" &&
    !month &&
    page !== "medical" &&
    page !== "birth-grid" &&
    page !== "months" &&
    page !== "cover" &&
    page !== "index"
  ) {
    if (
      page === "annual" ||
      page === "annual-actions" ||
      page === "alerts" ||
      !page
    ) {
      if (!page && year) citationPage = order.indexOf("annual-actions") + 1;
      for (const [i, y] of Array.from(d.years.entries())) {
        if (year && y.year !== year.year) continue;
        const spans = d.annualPeriods[i].phases.map(phaseSpan).join("。");
        add(
          (page === "alerts" ? "alert-year-" : "year-") + y.year,
          y.year + " " + y.pillar + "年",
          y.year + "年，本册收录 " + spans + "。" + y.summary + y.remedy
        );
      }
      if (page === "alerts" && !year)
        for (const a of d.months.flatMap(m => m.attention).slice(0, 7))
          add(
            "attention-" + a.start,
            a.start + " " + a.topic,
            a.start + "，" + a.condition + "，" + a.action
          );
      if (year || page) return facts;
    }
    const a = d.analysis;
    if (!page || page === "natal" || page === "pattern") {
      add(
        "pillars",
        "四柱与行运",
        a.cards.map(c => c.name + "柱" + c.pillar + " " + c.area).join("，") +
          "。" +
          d.months[0].action
      );
      if (page === "pattern")
        for (const l of a.links)
          add(
            "pattern-" + facts.length,
            l.label,
            l.positions.join("、") + "，" + l.chars.join("、") + "，" + l.label
          );
    }
    if (page === "strength")
      for (const p of a.strengths)
        add(
          "strength-" + p.element,
          p.element + "的分量",
          p.element +
            "分量" +
            p.weight +
            "，可用" +
            p.available +
            "，受牵制" +
            p.constrained +
            "。"
        );
    if (page === "working-map")
      for (const [i, line] of Array.from(workingRows(d).entries()))
        add("route-" + i, "做功图 · " + line[0], line.join(" "));
    if (page === "guard-map")
      for (const l of lanes(d))
        add(
          "guard-" + l.role,
          l.role,
          l.role +
            "，本字" +
            (l.target.map(v => v.label).join("、") || "缺") +
            "，源头" +
            (l.source.names.join("、") || "缺") +
            "，护卫" +
            (l.guard.names.join("、") || "缺")
        );
    if (!page || page === "workings" || page === "themes")
      for (const c of a.careerLines)
        add("line-" + c.id, c.title, c.plan + c.review);
    return facts;
  }
  if (page === "pattern") {
    add("pattern", "格局与取用", patternSummary(d));
    return facts;
  }
  if (page === "cover" || page === "index") {
    // 封面只讀公開範圍與運段，總覽只讀本冊頁序，不帶入私人題款或逐年建議。
    const first = d.months[0],
      last = d.months.at(-1)!;
    const range = first.start + " 至 " + lastDay(last.endExclusive);
    if (page === "cover") {
      add(
        "cover-range",
        "封面 · 范围",
        range +
          "，共 " +
          d.months.length +
          " 个节月。逐年范围为 " +
          d.years[0].year +
          " 至 " +
          d.years.at(-1)!.year +
          " 年。"
      );
      const phases = d.annualPeriods.flatMap(p => p.phases);
      const steps = phases.filter(
        (p, i) =>
          !i ||
          p.luck !== phases[i - 1].luck ||
          p.active !== phases[i - 1].active ||
          p.early !== phases[i - 1].early
      );
      add(
        "cover-luck",
        "封面 · 现运",
        steps
          .map(
            (p, i) => (i ? p.start + " 起，" : "本册开始时，") + phaseLabel(p)
          )
          .join("。")
      );
    } else {
      add(
        "index-range",
        "全书总览 · 本册日期",
        "逐年从 " +
          d.annualPeriods[0].start +
          " 至 " +
          lastDay(d.annualPeriods.at(-1)!.endExclusive) +
          "，共 " +
          d.years.length +
          " 个流年。逐月从 " +
          range +
          "，共 " +
          d.months.length +
          " 个节月、" +
          d.months.reduce((n, m) => n + m.days.length, 0) +
          " 个流日。按北京时间，交节当天归入新节月。"
      );
      add(
        "index-pages",
        "全书总览 · 从哪里读起",
        order.includes("pattern")
          ? "第3页看四柱，第4页看格局，第5页看做功，第6页看源头与护卫，第10页看五年大运流年，第12页看两年逐月，第13页起查每日总分与重点日，第37页看" +
              (youth ? "四时生活与家庭日程" : "日常调养与预防") +
              "，第38页看重大提醒。" +
              (order.includes("birth-grid")
                ? "第39页看生时奇门九宫与岁运。"
                : "")
          : "第3页看四柱与做功，第5页看源头与护卫，第9页看五年大运流年，第11页看两年逐月，第12页起查每日总分与重点日，第36页看日常调养与预防，第37页看重大提醒。"
      );
    }
    return facts;
  }
  if (page === "alerts") {
    for (const [index, y] of Array.from(d.years.entries())) {
      if (year && y.year !== year.year) continue;
      add(
        "alert-year-" + y.year,
        y.year + "年",
        d.annualPeriods[index].start +
          " 起，" +
          [y.home.label, y.work.label, y.money.label].join("，") +
          "。"
      );
    }
    if (!year)
      for (const theme of themes) {
        const item = actionFor(theme);
        add(
          "alert-" + theme,
          theme,
          "若" + item.trigger + "，" + item.act + item.review
        );
      }
    return facts;
  }
  if (
    scope === "wellness" ||
    page === "medical" ||
    (youth && month && asksFood)
  ) {
    // 與閱讀頁共用版本與內容核對。任一引用被替換時，拒絕整次問答。
    let checked: Libraries;
    try {
      checked = checkLibraries(d.reference.seasons, d.reference.prevention);
    } catch {
      return [];
    }
    const { prevention: lib, seasons } = checked;
    // 到期後可查原書，不能再靠舊問卷判斷飲食及活動是否合適。
    if (
      !youth &&
      page === "medical" &&
      order.includes("pattern") &&
      (year || /流年|逐年|哪一年|調養|调养|[0-9]{4}年/.test(input.question))
    ) {
      const selected =
        year?.year ?? Number(input.question.match(/[0-9]{4}(?=年)/)?.[0] ?? 0);
      for (const a of annualCare(d)) {
        if (selected && selected !== a.year) continue;
        add(
          "care-" + a.year,
          a.year + "年 · " + a.focus,
          a.windows
            .map(
              w =>
                w.start +
                " 起，" +
                (w.advance ? w.advance + "，" : "") +
                "傳統取象為" +
                w.organ +
                "。" +
                w.focus +
                "，" +
                w.action +
                w.safety
            )
            .join(" ")
        );
      }
      if (selected) return facts;
    }
    const originalOnly = page === "medical" && !plan;
    const periods = month
      ? [month]
      : d.months.filter(m => !year || m.year === year.year);
    if (!periods.length) return [];
    // 指定日只用當週確認項。整頁、整月或跨月提問，避免推薦在所選範圍內有衝突的安排。
    const weeks = (plan?.weeks ?? []).filter(w =>
      r.date
        ? w.start <= r.date && r.date <= w.end
        : w.start < periods.at(-1)!.endExclusive && w.end >= periods[0].start
    );
    const accepted = weeks.map(confirmedWeekLimits);
    const weekDiet = accepted.some(v => v.diet);
    const weekActivity = accepted.some(v => v.activity);
    const restrictedDiet =
      originalOnly || weekDiet || (!!plan && hideMenu(plan.answers));
    const limitedActivity =
      originalOnly ||
      weekActivity ||
      (!!plan && movementRestricted(plan.answers));
    const edition = (s: { version: string; checkedAt: string }) =>
      " · " + s.version + "（核对 " + s.checkedAt + "）";
    if (
      d.version.seasons !== seasons.version ||
      d.version.prevention !== lib.version
    )
      return [];
    const seasonalSource = (id: string): ChatSource => {
      const source = seasons.sources[id];
      return {
        id: "season-" + id,
        title: cn(source.publisher + " · " + source.title + edition(source)),
        url: source.url,
      };
    };
    const items = periods.flatMap(m => m.terms.map(t => ({ m, t })));
    const chosen = r.date
      ? items.filter(({ t }) => t.at.slice(0, 10) <= r.date!).slice(-1)
      : items;
    if (youth) {
      for (const { m, t } of chosen) {
        const position = d.months.indexOf(m);
        if (page === "medical" && (position % 3 || m.terms[0] !== t)) continue;
        const k = seasonKitchen(
          t.plan.name,
          position < 12 ? 0 : 1,
          d.kitchen,
          d.menuStyle,
          d.taste
        );
        const label = m.id + " · " + t.plan.name;
        const showMenu =
          asksFood && !restrictedDiet && plan && !t.plan.suppressMenu;
        const body = clothing
          ? k.clothing
          : showMenu
            ? [k.dish, k.ingredients, k.method, k.reason, k.alternative].join(
                " "
              )
            : asksFood
              ? "请家长先核对可用食材和进食能力，按已确认的饮食要求安排。"
              : k.routine + m.remedy;
        add(
          "personal-youth-" + m.id + "-" + t.longitude,
          label + (clothing ? "穿衣" : showMenu ? " · " + k.dish : "日常"),
          label + "　" + body
        );
      }
      return facts;
    }
    const seen = new Set<string>();
    for (const { m, t } of chosen) {
      const p = t.plan;
      if (page === "medical") break;
      const term = seasons.terms.find(entry => entry.longitude === t.longitude);
      if (
        !term ||
        term.name !== p.name ||
        !lib.topics.some(v => v.id === p.focus) ||
        !(
          p.focus === term.focus ||
          ["diet", "stress", "sleep", "activity"].includes(p.focus) ||
          (p.focus === "heat" && term.focus === "cold") ||
          (p.focus === "cold" && term.focus === "heat")
        )
      )
        return [];
      if (seen.has(p.name)) continue;
      seen.add(p.name);
      const passage = seasons.passages[term.passageId];
      const showMenu =
        !restrictedDiet && !p.suppressMenu && (!clothing || asksFood);
      if (month && d.scope === "basic" && (clothing || showMenu)) {
        const k = seasonKitchen(
          p.name,
          d.months.indexOf(m) < 12 ? 0 : 1,
          d.kitchen,
          plan?.answers.menuStyle ?? d.menuStyle,
          plan ? menuProfile(plan.answers.supplement) : d.taste
        );
        const inPlan =
          plan &&
          t.at.slice(0, 10) < plan.endExclusive &&
          (m.terms[m.terms.indexOf(t) + 1]?.at.slice(0, 10) ?? m.endExclusive) >
            plan.start;
        const wear =
          (inPlan && climateClothing(plan.answers.climate)) || k.clothing;
        if (clothing)
          add(
            "wear-" + m.id + "-" + t.longitude,
            m.id + " · " + p.name + "穿衣",
            p.name + "：" + wear
          );
        if (showMenu)
          add(
            "food-" + m.id + "-" + t.longitude,
            m.id + " · " + p.name + " · " + k.dish,
            [
              p.name,
              wear,
              k.dish,
              k.reason,
              k.ingredients,
              k.method,
              k.alternative,
            ].join(" "),
            [
              {
                ...seasonalSource("diet"),
                title: "一般饮食原则 · " + seasonalSource("diet").title,
              },
            ]
          );
      }
      // 限水、急救等專用出處只隨該節氣的原文例外出現。
      const sourceIds = new Set(["hko", p.focus]);
      if (p.climateFocus) {
        if (p.climateFocus !== "heat" && p.climateFocus !== "cold") return [];
        sourceIds.add(p.climateFocus);
      }
      if (p.exception === term.exception)
        for (const id of term.sourceIds)
          if (id === "fluidLimit" || id === "heatAid") sourceIds.add(id);
      if (p.focus === "activity") sourceIds.add("moveSafe");
      const adjusted =
        weekDiet && ["diet", "foodSafety"].includes(p.focus)
          ? "diet"
          : weekActivity &&
              ["activity", "sun", "heat", "cold"].includes(p.focus)
            ? "activity"
            : undefined;
      const advice = adjusted
        ? r.date
          ? weeks[0].actions[adjusted]
          : "所选范围含已调整的周次，请按对应周已确认的安排执行。"
        : p.habit + p.frequency + p.alternative + (why ? p.reason : "");
      add(
        "term-" + m.id + "-" + t.longitude,
        m.id + " · " + p.name,
        p.name +
          "：" +
          p.routine +
          p.climate +
          advice +
          p.exception +
          (p.extraCaution ?? ""),
        Array.from(sourceIds, seasonalSource)
      );
      if (why && month) {
        add(
          "classic-" + m.id + "-" + t.longitude,
          p.name + " · 传统文化参考",
          "《素问》" +
            passage.chapter +
            "节引「" +
            passage.quote +
            "」。" +
            passage.context,
          [
            seasonalSource(passage.sourceId),
            seasonalSource(passage.corroborationId),
          ]
        );
      }
    }
    // 调养页只印首个可见节气的穿衣建议，题名与菜汤分开。
    if (page === "medical" && clothing)
      add("personal-clothing", "首月穿衣", careNotes(d).clothes);
    if (
      page === "medical" &&
      scope === "report" &&
      /佩戴|化解|摆放|擺放|奇[門门]|菜[谱譜]|菜[湯汤]|第一[個个]月/.test(
        input.question
      )
    ) {
      const notes = careNotes(d);
      if (/佩戴|化解|摆放|擺放|奇[門门]/.test(input.question))
        add(
          "personal-practice",
          "佩戴与摆放",
          notes.change.map(v => v.join("年 ")).join(" ") + consultation
        );
      if (!restrictedDiet && (!clothing || asksFood))
        add("personal-menu", "第一月菜汤", notes.food + notes.reasons);
    }
    for (const t of lib.topics) {
      if (
        (month || year) &&
        page !== "medical" &&
        !chosen.some(x => x.t.plan.focus === t.id)
      )
        continue;
      const src = lib.sources
        .filter(s => t.sourceIds.includes(s.id))
        .map(s => ({
          id: s.id,
          title: cn(
            s.issuer + " · " + s.title + "（" + s.region + "）" + edition(s)
          ),
          url: s.url,
        }));
      const omitAdvice =
        (restrictedDiet && ["diet", "foodSafety"].includes(t.id)) ||
        (limitedActivity && t.id === "activity");
      add(
        "topic-" + t.id,
        "预防对照 · " + t.title,
        t.title +
          "：" +
          (omitAdvice ? "" : t.action) +
          t.exceptions +
          t.seekCare +
          (why && !omitAdvice ? t.evidence : ""),
        src
      );
    }
    return facts;
  }
  // 下拉选择和旧请求可能只带年月日。按原书目录补引用，不改变请求范围和重试凭据。
  if (!citationPage && year && order.length) {
    const key = month ? "m-" + month.id : "annual-actions";
    citationPage = order.indexOf(key) + 1;
  }
  const day = r.date && month?.days.find(t => t.date === r.date);
  if (day)
    add(
      "day-" + day.date,
      day.date + " · 流日总分",
      day.date +
        " 总分 " +
        day.score.toFixed(1) +
        " / 5 " +
        day.signals.join("、") +
        "，供安排时间参考，不代表成功率。" +
        (day.plan
          ? "宜做：" + day.plan.action + "。留意：" + day.plan.caution + "。"
          : "")
    );
  if (month || page === "months") {
    const selected = month
      ? [month]
      : d.months.filter(m => !year || m.year === year.year);
    for (const m of selected) {
      const label = m.id + " " + m.pillar + "月";
      const range = monthRange(m, !!r.date);
      if (page === "months") {
        add(
          "m-" + m.id,
          label,
          label +
            "，" +
            range +
            (youth ? "。日常安排　" : "。工作：") +
            m.work.label +
            (youth ? "，物品　" : "，收支：") +
            m.money.label +
            "。"
        );
        continue;
      }
      const annual = d.annualPeriods.find(p => p.year === m.year)!;
      const phase = annual.phases.find(
        p => r.date && p.start <= r.date && r.date < p.endExclusive
      );
      const dayInView = phase && d.scope === "basic";
      if (youth) {
        const span = phase
          ? phaseLabel(phase, "，")
          : m.phases.map(phaseSpan).join("。");
        add(
          "m-" + m.id,
          (r.date ? r.date + " · 所属节月 " : "") + label + " · " + m.tag,
          label +
            "，" +
            range +
            "。" +
            span +
            "。" +
            m.tendency +
            (r.date ? relevantAction(m, r.date) : m.action) +
            m.remedy
        );
        if (!r.date)
          for (const a of m.attention)
            add(
              "attention-" + a.start,
              a.start + " " + a.topic,
              a.start + "，" + a.condition + "，" + a.action
            );
        continue;
      }
      // 旧册保留原页码和完整节月，按日期追问仍只取当天所在的运段。
      const basis =
        why && dayInView ? visibleBasis(m.basis, m.phases, [phase]) : m.basis;
      const position = monthWorkNote(basis);
      const cash = monthCashNote(basis);
      let monthlyText = "";
      let context = "";
      if (phase && year && r.date) {
        const timing = dayTiming(
          r.date,
          relationshipWindows(year, annual.phases),
          relationshipWindows(m, m.phases)
        );
        if (timing.month)
          monthlyText =
            (timing.yearLabel ? timing.yearLabel + "，本月" : "") +
            timing.month.weight +
            "　" +
            timing.month.detail;
        // 墓库另有依据，不能把它拼进年、月提醒后再判断是否同文。
        context =
          phaseLabel(phase, "，") +
          "。" +
          year.pillar +
          "年，" +
          year.summary +
          tombPeriod(d.analysis, year.pillar, annual.phases, r.date) +
          (timing.year && !timing.same
            ? timing.year.weight + "　" + timing.year.detail
            : "");
      } else {
        monthlyText = relationshipAdvice(m, m.phases, r.date);
      }
      add(
        "m-" + m.id,
        (r.date ? r.date + " · 所属节月 " : "") + label + " · " + m.tag,
        label +
          "，" +
          range +
          "。" +
          m.tendency +
          (dayInView && r.date ? relevantAction(m, r.date) : m.action) +
          m.remedy +
          (!r.date && position ? position + "。" : "") +
          (!r.date && cash ? cash + "。" : "") +
          monthlyText +
          context +
          (why
            ? " 传统取象：" +
              questionBasis(
                basis.filter(v => !isWorkNote(v) && !isCashNote(v)),
                question
              ).join("、")
            : "")
      );
      if (month)
        for (const a of m.attention) {
          if (r.date && (r.date < a.start || r.date > a.end)) continue;
          add(
            "focus-" + a.start,
            a.start + " · " + a.topic,
            a.start +
              (a.end === a.start ? "" : " 至 " + a.end) +
              " " +
              a.topic +
              "，" +
              a.condition +
              "，" +
              a.action
          );
        }
    }
    return facts;
  }
  if (page === "birth-grid") {
    if (
      !youth &&
      d.years[0]?.birthReading?.grid?.method === "yinpan" &&
      // “拆补法”“补充”“移居”本身不要求提供现场调理操作。
      /自选局|转宫|拆补移|移星换斗|调理|化解|增运|摆放|补空|补合|击刑.*拆|(?:如何|怎么|是否|能否|需要|先|要不要|可以)(?:拆(?!补法)|补(?!充|交)|移(?!居|动))|^[拆补移][？?]?$/.test(
        cn(input.question)
      )
    ) {
      add(
        "birth-practice",
        "通用操作条件，不能据此判断某年需要调理",
        // 问答合成只传正文，不传来源标题。
        "以下是通用操作条件，不能据此判断某年需要调理。" +
          yinPractice["zh-Hans"].join(" ").replaceAll("王氏", "")
      );
      if (!year) return facts;
    }
    for (const y of d.years) {
      if (!y.birthReading || (year && year.year !== y.year)) continue;
      // 只说明哪些柱不同，不把两盘原柱或生时资料带入问答。
      const different = birthPillarDifferences(
        d.analysis?.cards,
        y.birthReading.grid?.pillars
      ).map(difference => difference.name);
      const boundary = different.length
        ? "奇门与八字的" +
          different.join("、") +
          "不同。以下为奇门分项，不作两盘共同判断。"
        : "";
      const rows = y.birthReading.rows.filter(
        row => !phaseStart || row.start === phaseStart
      );
      const span = phaseStart
        ? " · " + phaseStart + " 至 " + lastDay(rows[0].endExclusive)
        : "";
      add(
        "birth-" + y.year,
        y.year + " " + y.pillar + "年 · 生时奇门" + span,
        boundary +
          y.birthReading.natal +
          rows
            .map(
              row =>
                row.start +
                " 至 " +
                lastDay(row.endExclusive) +
                "，" +
                row.evidence +
                row.detail +
                fundingAction(row)
            )
            .join(" ")
      );
    }
    return facts;
  }
  if (page === "annual") {
    for (const [index, y] of Array.from(d.years.entries())) {
      if (year && y.year !== year.year) continue;
      // 签发日和流年起点都可能截短运段，不能据此推断交运日。
      const phases = d.annualPeriods[index].phases.map(phaseSpan);
      const advice = annualDecision(y, d.annualPeriods[index].phases[1]?.start);
      add(
        "year-" + y.year,
        y.year + " " + y.pillar + "年",
        [
          ...phases,
          advice.focus,
          advice.action,
          ...[
            tombPeriod(d.analysis, y.pillar, d.annualPeriods[index].phases),
          ].filter(Boolean),
          relationshipAdvice(y, d.annualPeriods[index].phases),
          y.work.label,
          y.money.label,
          y.home.label,
        ].join("。") +
          (why
            ? "。传统取象：" + questionBasis(y.basis, question).join("、")
            : "")
      );
    }
    return facts;
  }
  if (page === "themes") {
    for (const theme of ["感情", "家庭", "出行"] as const) {
      const months = d.months.filter(m =>
        displayedEvents(m).some(e => e.theme === theme && !e.basis)
      );
      const advice = actionFor(theme);
      add(
        "home-" + theme,
        theme,
        [
          theme,
          months.map(m => m.id).join("、"),
          "若" +
            advice.trigger.replace(/^若/, "") +
            "，" +
            advice.prepare +
            advice.review,
        ].join(" ")
      );
    }
  }
  if (page === "workings")
    for (const y of year ? [year] : d.years)
      add(
        "year-" + y.year,
        "财路 · " + y.year + "年收支重点",
        y.year + "年，工作：" + y.work.label + "，收支：" + y.money.label + "。"
      );
  if (!page || page === "annual-actions") {
    for (const [index, y] of Array.from(d.years.entries())) {
      if (year && y.year !== year.year) continue;
      const phases = d.annualPeriods[index].phases;
      // 年度行动与按年追问共用裁切后的时段。首日可能是签发日，不推作交运日。
      const range =
        page || year
          ? "本册收录 " + phases.map(phaseSpan).join("。") + "。"
          : "";
      add(
        "year-" + y.year,
        y.year + " " + y.pillar + "年",
        y.year +
          "年：" +
          range +
          y.summary +
          y.remedy +
          (d.scope === "basic" && (page || year)
            ? annualBirthAction(y.birthReading, d.kitchen?.age)
            : "") +
          tombPeriod(d.analysis, y.pillar, phases) +
          relationshipAdvice(y, phases) +
          (why
            ? " 传统取象：" + questionBasis(y.basis, question).join("、")
            : "")
      );
    }
  }
  if (year) return facts;
  const topics: Record<string, string[]> = {
    natal: ["natal"],
    "working-map": ["workings"],
    "guard-map": ["strength", "capacity"],
    workings: ["wealth", "career"],
    strength: ["strength", "capacity"],
    themes: ["career", "relationship", "family", "travel"],
  };
  if (page === "guard-map") {
    for (const [i, row] of Array.from(lanes(d).entries())) {
      add(
        "guard-" + i,
        "出处、源头与护卫 · " + row.role,
        [
          row.role +
            " " +
            (row.target.map(t => t.label).join("、") || "未见明字"),
          "出处 " +
            (row.exact.map(c => c.name + "支" + c.branch).join("、") || "未见"),
          "源头 " + (row.source.names.join("、") || row.source.state),
          "护卫 " + (row.guard.names.join("、") || row.guard.state),
        ].join("，")
      );
    }
    return facts;
  }
  if (!page || page === "themes" || page === "workings")
    for (const line of d.analysis.careerLines)
      add(
        "line-" + line.id,
        line.title,
        line.title +
          "：" +
          (page === "workings"
            ? firstPayment(line) + settlement(line)
            : page === "themes"
              ? line.plan
              : line.plan + line.review)
      );
  if (page && !topics[page]) return facts;
  if (page === "natal" || !page)
    add(
      "pillars",
      "四柱与行运",
      d.analysis.cards
        .map(c => c.name + "柱" + c.pillar + " " + c.area)
        .join("，") +
        "。" +
        d.months[0].action
    );
  if (page === "strength") {
    add(
      "strength-key",
      "旺点与贵点",
      "旺点：" +
        (d.analysis.power.join("、") || "分看各支") +
        "。贵点：" +
        (d.analysis.noble.join("、") ||
          sealTalent(d.analysis).replace(/。$/, "") ||
          "没有单独贵点") +
        "。"
    );
  }
  if (page === "strength" || !page)
    for (const row of d.analysis.strengths)
      add(
        "strength-" + row.element,
        "五行分量 · " + row.element,
        row.element +
          "，分量 " +
          row.weight +
          "，受制 " +
          row.constrained +
          "，可用 " +
          row.available
      );
  if (page === "working-map") {
    const reading = tombReading(d.analysis);
    if (reading)
      add("working-punishment", "未戌相刑", reading.tip + reading.harm);
    for (const n of selfNotes(d.analysis))
      add(
        "working-self-" + n.i,
        n.title,
        n.title + "。" + n.detail + n.meaning
      );
    add(
      "working-month",
      "做功路线图 · 本月安排",
      d.months[0].work.label + "。" + d.months[0].action
    );
    for (const [i, t] of Array.from(d.analysis.routes.entries()))
      add("route-" + i, "做功 · " + t.way, t.path + "，" + t.result);
  }
  if (!why) return facts;
  for (const entry of d.analysis.chapters.filter(
    e => !page || topics[page].includes(e.id)
  )) {
    for (const [index, reason] of Array.from(
      d.explanations.filter(e => e.id === entry.id).entries()
    )) {
      add(
        "chapter-" + entry.id + "-" + index,
        entry.title + " · " + reason.title,
        reason.title + "：" + reason.body
      );
    }
  }
  return facts;
}
