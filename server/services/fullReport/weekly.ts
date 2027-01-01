import { menuProfile, mergeMenuChoices } from "./menuTaste";
import { screening } from "./personalCare";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { getSolarTermsOfYear } from "../../../shared/bazi/solarTerms";
import {
  healthAlert,
  healthNotice,
  type ChatReply,
} from "../../../shared/fullReportChat";
import {
  weeklyPlanSchema,
  publicWeeklyPlan,
  type PublicWeeklyPlan,
  type WeeklyGuide,
  weeklyEvent,
  weeklyTopics,
  weeklyTopicLabels,
  weeklyDifficultyLabels,
  type WeeklyEvent,
  type WeeklyPlan,
  type WeeklyWeek,
  type WeeklyAnswers,
  type WeeklyTopic,
} from "../../../shared/fullReportWeekly";
import { privateContext, type Libraries, type Reading } from "./dossier";
import { interfaceText as cn, validBookId } from "./language";
import { applyWeekLimits } from "./weekRanges";
import { menuReason, seasonKitchen } from "./book/seasonKitchen";
import { hideMenu, movementRestricted } from "./plans";
import {
  weeklyAlternatives,
  limitedOption,
  limitedDietOption,
} from "./weeklyAlternatives";
import type { SeasonTerm } from "./seasons/verify";

// 日程只保留主题。选菜用配色编号，预防提醒用开通年龄，不保存单购者生辰。
export type WeeklyMonth = Pick<Reading, "start" | "endExclusive"> & {
  events: Array<{ theme: Reading["events"][number]["theme"]; basis?: unknown }>;
};
export function scheduleMonths(
  months: readonly Reading[],
  start: string,
  endExclusive: string
): WeeklyMonth[] {
  return months
    .filter(m => m.start < endExclusive && start < m.endExclusive)
    .map(m => {
      const event = m.events.find(e => e.basis) ?? m.events[0];
      return {
        start: m.start,
        endExclusive: m.endExclusive,
        events: event ? [{ theme: event.theme }] : [],
      };
    });
}
type Context = {
  subjectId: string;
  lib: Libraries;
  months?: readonly WeeklyMonth[];
};
export type WeeklyAdvisor = (input: {
  question: string;
  choices: string[];
}) => Promise<ChatReply>;
type Feedback = WeeklyWeek["followUp"];
const addDays = (date: string, count: number) =>
  new Date(Date.parse(date) + count * 86_400_000).toISOString().slice(0, 10);
const initial = (prompt = "这周执行起来有困难吗？"): Feedback => ({
  status: "ask",
  alert: "none",
  options: [],
  prompt,
});

function checkYear(start: string, endExclusive: string) {
  z.iso.date().parse(start);
  z.iso.date().parse(endExclusive);
  const expected =
    String(Number(start.slice(0, 4)) + 1) +
    (start.endsWith("-02-29") ? "-02-28" : start.slice(4));
  if (endExclusive !== expected) throw Error("请核对年度方案的起止日期");
}

// 年度从开通日算，以北京交节日为界。每周分段并保留末尾不足七天的安排。
function seasonTimeline(start: string, lib: Libraries) {
  const year = Number(start.slice(0, 4));
  const terms = new Map(lib.seasons.terms.map(t => [t.longitude, t]));
  return [year - 1, year, year + 1].flatMap(getSolarTermsOfYear).map(t => {
    const data = terms.get(t.longitude);
    if (!data || data.nameCN !== t.name) throw Error("时节资料不完整");
    return { date: t.beijingTime.slice(0, 10), data, isJie: t.isJie };
  });
}
function duringWeek(
  timeline: ReturnType<typeof seasonTimeline>,
  start: string,
  end: string
) {
  return timeline.flatMap(({ date, data }, i) => {
    const next = timeline[i + 1]?.date;
    if (date > end || (next && next <= start)) return [];
    return [
      {
        start: date < start ? start : date,
        end: next && next <= end ? addDays(next, -1) : end,
        data,
      },
    ];
  });
}
const appointmentLabels = {
  visit: "复诊",
  checkup: "体检",
  vaccination: "接种",
};
const calendarCue = {
  事業: "若工作加时，先留用餐和休息时间。",
  收支: "对账前先约好结束时间。",
  合約: "若要签约，把往返时间也算进去。",
  家庭: "若需陪伴家人，提前分好日常事务。",
  感情: "若安排见面，先说好方便的时段。",
  出行: "出发前先确认用餐地点和休息时间。",
};
function climateConflict(t: SeasonTerm, a: WeeklyAnswers) {
  return (
    (a.climate === "hot" && t.focus === "cold") ||
    (a.climate === "cold" && t.focus === "heat")
  );
}
function climateActivity(a: WeeklyAnswers) {
  if (a.limitedActivity === "yes") return "";
  if (a.climate === "rain")
    return "若路滑或有雷雨警报，暂停户外安排，留在安全的室内。";
  if (a.climate === "hot") return "避开高温，在清凉室内按体力分段活动。";
  if (a.climate === "cold") return "先在暖和的室内热身，按天气决定是否外出。";
  return "";
}
const dietWithRestrictions =
  "先确认用餐时间和可用食材，按已确认的饮食要求安排。";
const restrictedAction = "先记下需要协助的时段，有医嘱时按医嘱安排。";
const restrictedReview = "这周活动是否方便？记下哪些时段需要协助。";
const quietActivity = "找个方便的时间，和信任的人聊聊近况。";
function weeklyActions(t: SeasonTerm, a: WeeklyAnswers, limited: boolean) {
  const conflict = climateConflict(t, a);
  // 情志条目也可能包含走动，不能绕过活动限制或实际天气。
  const avoidWalking =
    t.focus === "activity" && (limited || (a.climate && a.climate !== "mild"));
  const activity = limited
    ? restrictedAction
    : climateActivity(a) || cn(t.activity);
  return {
    diet: (a.away === "yes" ? "出发前先选好用餐地点。" : "") + cn(t.diet),
    sleep:
      a.nightShift === "yes"
        ? "按班表预留主睡眠时段，不为早起缩短休息时间。"
        : cn(conflict ? "睡前收起手機，留足休息時間。" : t.sleep),
    activity,
    stress: conflict || avoidWalking ? quietActivity : cn(t.stress),
  };
}

// 随书方案沿用签发受众。独立周方案和未记受众的旧档保持原样。
const youthActions = {
  parent: {
    sleep: [
      "睡前和孩子一起把玩具放回原处，留一段安静的时间。",
      "家人轮流讲一小段睡前故事。",
      "睡前关掉背景声音，和孩子轻声说说今天的事。",
    ],
    diet: [
      "核对孩子已经能接受的食材，由家长准备。",
      "把适合孩子的食材单独列在家庭清单上。",
      "和照顾孩子的家人核对本周的用餐安排。",
    ],
    activity: [
      "一起看窗外的颜色和光影，让孩子按自己的节奏回应。",
      "一起翻看一本图画书，留意孩子在哪一页停留。",
      "从家里选一张照片，给孩子讲讲当时的事。",
    ],
    stress: [
      "孩子需要安静时，先把临时安排放一放。",
      "和家人说好谁能在忙的时候接手。",
      "留意孩子喜欢的相处方式，记下一件小事。",
    ],
  },
  student: {
    sleep: [
      "睡前整理好明天的课本，把屏幕放到一边。",
      "睡前把没做完的事记下来，明天再接着做。",
      "提前收好书包，给休息留出时间。",
    ],
    diet: [
      "和家人商量本周的用餐时间。",
      "和家人核对学校的餐单，记下需要避开的食材。",
      "选一道家人熟悉的菜，一起准备材料。",
    ],
    activity: [
      "选一项自己喜欢、条件允许的课余活动。",
      "和家人一起听一段喜欢的音乐。",
      "和同学轮流分享一段有趣的阅读。",
    ],
    stress: [
      "把最难的一步写成问题，找老师讨论。",
      "今天只选一个卡住的地方，和家人聊聊。",
      "换个角度讲一次错题，记下没想明白的地方。",
    ],
  },
};
export function createWeeklyPlan({
  subjectId,
  start,
  endExclusive,
  lib,
  answers,
  kitchen,
  months,
}: Context & {
  start: string;
  endExclusive: string;
  answers?: unknown;
  kitchen?: WeeklyPlan["kitchen"];
}): WeeklyPlan {
  if (!validBookId(subjectId)) throw Error("找不到年度方案");
  checkYear(start, endExclusive);
  const { preferences: a, note } = privateContext(
    { subjectId, role: "user" },
    { subjectId, pillars: [], startMonth: start.slice(0, 7) },
    answers
  );
  if (a.appointments?.some(x => x.date < start || x.date >= endExclusive))
    throw Error("预约日期不在方案有效期内");
  const alert = healthAlert(a.supplement ?? "");
  const limitedDiet = hideMenu(a);
  const limited = movementRestricted(a);
  const timeline = seasonTimeline(start, lib);
  const topic = (id: string) => {
    const result = lib.prevention.topics.find(t => t.id === id);
    if (!result) throw Error("预防指引缺失");
    return result;
  };
  const weeks = Array.from({ length: 53 }, (_, offset): WeeklyWeek => {
    const from = addDays(start, offset * 7);
    const until = addDays(from, 6);
    const end = until < endExclusive ? until : addDays(endExclusive, -1);
    const parts = duringWeek(timeline, from, end);
    const dominant =
      parts[1] && parts[1].end >= addDays(parts[1].start, 3)
        ? parts[1].data
        : parts[0].data;
    const entries = parts.map(({ data }) => weeklyActions(data, a, limited));
    const action = (key: WeeklyTopic) =>
      entries.length === 1 || entries[0][key] === entries[1][key]
        ? entries[0][key]
        : entries[0][key] +
          " " +
          parts[1].start.slice(5) +
          " 起，" +
          entries[1][key];
    const focus =
      a.goal ??
      (a.nightShift === "yes"
        ? "sleep"
        : a.away === "yes"
          ? "diet"
          : climateConflict(dominant, a)
            ? a.climate === "hot"
              ? "heat"
              : "cold"
            : dominant.focus);
    const appointments = (a.appointments ?? [])
      .filter(x => x.date >= from && x.date <= end)
      .sort((l, r) => l.date.localeCompare(r.date))
      .map(
        x =>
          x.date.slice(5) +
          " 已约" +
          appointmentLabels[x.kind] +
          "，以机构确认时间为准。"
      );
    // 命书只提供日程背景，疾病和治疗不从命盘推断。
    const context = Array.from(
      new Set(
        months
          ?.filter(m => m.start <= end && m.endExclusive > from)
          .map(m => m.events.find(e => e.basis)?.theme ?? m.events[0]?.theme)
          .filter(Boolean)
          .map(theme => calendarCue[theme])
      )
    ).join("");
    const safety = Array.from(
      new Set(parts.map(({ data }) => cn(data.exception)))
    );
    const climate =
      a.climate === "hot" || a.climate === "cold"
        ? topic(a.climate === "hot" ? "heat" : "cold")
        : undefined;
    if (climate) safety.push(cn(climate.exceptions));
    if (limited) safety.push(cn(topic("activity").exceptions));
    const short = end < until;
    const primary = topic(focus);
    const focusLabel = weeklyTopics.find(k => k === focus);
    const heading = focusLabel
      ? weeklyTopicLabels[focusLabel]
      : cn(primary.title);
    const medical = healthNotice(alert);
    const period = short ? "这几天挑一项试做。" : "每天选一项，周末回看。";
    const youth = kitchen?.youth;
    const options = youth && youthActions[youth];
    const task = (k: WeeklyTopic) =>
      options ? options[k][offset % options[k].length] : action(k);
    return {
      index: offset + 1,
      start: from,
      end,
      focus: youth
        ? parts.map(p => p.data.nameCN).join("、") +
          " · " +
          (youth === "parent" ? "陪伴孩子" : "学习与休息") +
          "。" +
          period
        : [
            heading,
            period + context + (note && alert === "none" ? cn(note) : ""),
          ].join(" · "),
      terms: parts.map(({ data, start, end }) => ({
        name: data.nameCN,
        start,
        end,
      })),
      climate: youth
        ? "根据本周天气和当地通知调整活动。"
        : climate
          ? cn(climate.action)
          : a.climate === "rain"
            ? "出门前查看降雨和路况，天气不稳就调整行程。"
            : a.climate === "mild"
              ? "按当天气温与路况选择活动时间。"
              : cn(dominant.climate),
      actions: {
        diet: limitedDiet ? dietWithRestrictions : task("diet"),
        sleep: task("sleep"),
        activity: task("activity"),
        stress: task("stress"),
      },
      review: youth
        ? youth === "parent"
          ? "孩子这周最喜欢哪一段陪伴？"
          : "哪个办法让你更容易开始学习？"
        : short
          ? "最后一天记下容易坚持的一件事。"
          : limited
            ? restrictedReview
            : cn(
                a.goal ||
                  a.nightShift === "yes" ||
                  a.away === "yes" ||
                  climateConflict(dominant, a)
                  ? primary.track
                  : dominant.track
              ),
      caution: [
        medical,
        ...appointments,
        ...(youth ? ["请以实际照护需要和已有医嘱为先。"] : safety),
      ]
        .filter(Boolean)
        .join(" "),
      followUp: initial(),
      adjusted: [],
    };
  });
  return weeklyPlanSchema.parse({
    subjectId,
    start,
    endExclusive,
    ...(kitchen ? { kitchen } : {}),
    revision: 0,
    answers: a,
    weeks,
  });
}

export { hideMenu };

// 舊單的每段須連續覆蓋原週次，防止錯位的節氣或已確認調整套到其他日期。
function checkWeeks(
  plan: Pick<WeeklyPlan, "weeks" | "start" | "endExclusive">,
  timeline: ReturnType<typeof seasonTimeline>
) {
  const lastDay = addDays(plan.endExclusive, -1);
  for (const [index, w] of Array.from(plan.weeks.entries())) {
    const from = addDays(plan.start, 7 * index);
    const until = addDays(from, 6);
    const end = until < lastDay ? until : lastDay;
    const parts = duringWeek(timeline, from, end);
    if (
      w.index !== index + 1 ||
      w.start !== from ||
      w.end !== end ||
      w.terms.length !== parts.length ||
      parts.some(({ start, end, data }, i) => {
        const t = w.terms[i];
        return t.start !== start || t.end !== end || t.name !== data.nameCN;
      })
    )
      throw Error("本周日期和节气不一致");
  }
}

// 舊候選號只有週次、版本、主題及序號。同帳多單並存時，用原單綁定，保留已預覽的選項。
function readingOptionId(subjectId: string, id: string) {
  if (!/^\d+-\d+-(?:diet|sleep|activity|stress)-\d+$/.test(id)) return id;
  return createHash("sha256")
    .update(JSON.stringify([subjectId, id]))
    .digest("hex");
}

// 只投影該週已確認的選項，不按待選、預覽、跳過或拒絕的文字改動其他日期。
export function confirmedWeekLimits(
  week: Pick<WeeklyWeek, "actions" | "adjusted">
) {
  const adjusted = week.adjusted ?? [];
  return {
    diet: adjusted.includes("diet") && limitedDietOption(week.actions.diet),
    activity:
      adjusted.includes("activity") && limitedOption(week.actions.activity),
  };
}

// 舊單可能仍有不適用的菜譜或走動選項。週頁與問答共用副本，不覆寫原單。
function readWithRestrictions(
  original: WeeklyWeek,
  limited: boolean,
  caution: boolean
): WeeklyWeek {
  const week = {
    ...original,
    adjusted: original.adjusted ?? [],
    actions: { ...original.actions },
  };
  const accepted = confirmedWeekLimits(week);
  if (limited || accepted.activity) {
    if (!limitedOption(week.actions.activity))
      week.actions.activity = restrictedAction;
    if (/走|散步|步行/.test(week.actions.stress))
      week.actions.stress = quietActivity;
    if (week.index !== 53) week.review = restrictedReview;
    if (
      week.followUp.topic === "activity" &&
      week.followUp.options.some(o => !limitedOption(o.text))
    )
      week.followUp = initial("活动条件已变化，请重新选择适合的做法。");
  }
  if (accepted.diet && week.index !== 53 && !limited && !accepted.activity)
    week.review = "这周用餐时，哪些配料还需要核对？";
  if (caution && !week.adjusted.includes("diet"))
    week.actions.diet = dietWithRestrictions;
  return week;
}
export function weekForReading(week: WeeklyWeek, answers: WeeklyAnswers) {
  return readWithRestrictions(
    week,
    movementRestricted(answers),
    hideMenu(answers)
  );
}

// 通过单购或赠送的权益校验后才投影。旧单沿用原有周次和版本，不向存储回写菜谱。
// 按北京交节日起算，跨年周和跨节周使用各自实际菜式。
export function weekMenu(plan: WeeklyPlan, week: WeeklyWeek) {
  if (hideMenu(plan.answers) || confirmedWeekLimits(week).diet) return [];
  return weekKitchen(plan, week);
}
export function climateClothing(climate: WeeklyAnswers["climate"]) {
  return climate
    ? seasonKitchen(
        ({ hot: "立夏", cold: "立冬", rain: "雨水", mild: "秋分" } as const)[
          climate
        ],
        0
      ).clothing
    : undefined;
}
// 饮食限制只收起食谱。按周查穿衣仍使用同一节气和当地气候，不带出食材。
export function weekClothing(plan: WeeklyPlan, week: WeeklyWeek) {
  const override = climateClothing(plan.answers.climate);
  return weekKitchen(plan, week).map(({ start, end, name, meal }) => ({
    start,
    end,
    name,
    clothing: override ?? meal.clothing,
  }));
}
function weekKitchen(plan: WeeklyPlan, week: WeeklyWeek) {
  const year = Number(plan.start.slice(0, 4));
  const calendar = [year - 1, year, year + 1].flatMap(getSolarTermsOfYear);
  const first = calendar.findLastIndex(
    t => t.isJie && t.beijingTime.slice(0, 10) <= plan.start
  );
  if (first < 0) return [];
  return week.terms.flatMap(t => {
    const index = calendar.findLastIndex(
      item => item.beijingTime.slice(0, 10) <= t.start
    );
    if (index < first || calendar[index].name !== t.name) return [];
    return [
      {
        start: t.start,
        end: t.end,
        name: t.name,
        meal: seasonKitchen(
          t.name,
          index - first >= 24 ? 1 : 0,
          plan.kitchen,
          plan.answers.menuStyle,
          menuProfile(plan.answers.supplement)
        ),
      },
    ];
  });
}
export function weeklyView(plan: WeeklyPlan, lib: Libraries): PublicWeeklyPlan {
  const view = publicWeeklyPlan(plan);
  const { start, endExclusive, answers } = view;
  if (plan.kitchen?.age !== undefined) view.ageAtIssue = plan.kitchen.age;
  if (plan.kitchen?.youth) view.youth = plan.kitchen.youth;
  view.menuReason = cn(menuReason(plan.kitchen, answers.menuStyle));
  checkYear(start, endExclusive);
  const timeline = seasonTimeline(start, lib);
  checkWeeks(view, timeline);
  const first = timeline.findLastIndex(t => t.date <= start && t.isJie);
  if (first < 0) throw Error("找不到开通节月");
  const safety = lib.prevention.topics.find(t => t.id === "foodSafety");
  const rest = lib.prevention.topics.find(t => t.id === "sleep");
  if (!safety || !rest) throw Error("生活安排缺少核对依据");
  const climate = answers.climate;
  const clothing = climateClothing(climate);
  const caution = hideMenu(plan.answers);
  const limited = movementRestricted(plan.answers);
  view.weeks = view.weeks.map(week => {
    const follow = week.followUp;
    for (const opt of follow.options)
      opt.id = readingOptionId(plan.subjectId, opt.id);
    if (follow.selectedId)
      follow.selectedId = readingOptionId(plan.subjectId, follow.selectedId);
    return readWithRestrictions(week, limited, caution);
  });
  const seasonalGuides: WeeklyGuide[] = [];
  // 对齐书内第 13 个节月。开通日可能在当月的第二个节气，不能按首次出现次数换菜。
  for (
    let i = first;
    i < timeline.length && timeline[i].date < endExclusive;
    i++
  ) {
    const { date, data } = timeline[i];
    const until = timeline[i + 1]?.date;
    if (until && until <= start) continue;
    const k = seasonKitchen(
      data.nameCN,
      i - first >= 24 ? 1 : 0,
      plan.kitchen,
      answers.menuStyle,
      menuProfile(plan.answers.supplement)
    );
    const routine = view.youth
      ? k.routine
      : answers.nightShift === "yes"
        ? weeklyActions(data, answers, limited).sleep
        : limited || climate || caution
          ? rest.action
          : k.routine;
    seasonalGuides.push({
      name: data.nameCN,
      start: date < start ? start : date,
      endExclusive: until && until < endExclusive ? until : endExclusive,
      clothing: cn(clothing ?? k.clothing),
      routine: cn(routine),
      ...(!caution
        ? {
            meal: {
              dish: cn(k.dish),
              ingredients: cn(k.ingredients),
              method: cn(k.method + "　選菜理由　" + k.reason),
              alternative: cn(k.alternative),
            },
          }
        : {}),
    });
  }
  const guides = applyWeekLimits(
    seasonalGuides,
    view.weeks,
    confirmedWeekLimits,
    (guide, week, limits) => {
      if (limits.diet) delete guide.meal;
      if (limits.activity || limits.diet) guide.routine = week.actions.sleep;
    }
  );
  if (
    view.weeks.some(week =>
      week.terms.some(
        t =>
          !guides.some(
            g =>
              g.name === t.name && g.start <= t.start && t.end < g.endExclusive
          )
      )
    )
  )
    throw Error("本周日期和节气不一致");
  return {
    ...view,
    guides,
    checks: screening(view.ageAtIssue).map(cn),
    kitchenNote: caution
      ? "请按已确认的饮食要求安排。暂不推荐具体菜谱。"
      : view.youth
        ? "请由家长核对食材和进食能力。"
        : cn(safety.action),
  };
}

async function suggest(
  week: WeeklyWeek,
  event: Extract<WeeklyEvent, { type: "report" }>,
  answers: WeeklyAnswers,
  advisor?: WeeklyAdvisor,
  youth?: keyof typeof youthActions
): Promise<Feedback> {
  const { topic, difficulty, supplement = "" } = event;
  const alert = healthAlert(supplement, healthAlert(answers.supplement ?? ""));
  const safe = (
    status: "failed" | "medical",
    prompt: string,
    level: Feedback["alert"] = "none"
  ): Feedback => ({
    topic,
    difficulty,
    status,
    alert: level,
    options: [],
    prompt: prompt + " 已保留原安排。",
  });
  if (alert !== "none") return safe("medical", healthNotice(alert), alert);
  // 只传备选做法给模型，保留当地气候条件的工作留在服务端。
  const guard = topic === "activity" ? climateActivity(answers) : "";
  const current = week.actions[topic];
  const candidates = weeklyAlternatives(
    topic,
    difficulty,
    supplement,
    answers,
    guard && current.startsWith(guard) ? current.slice(guard.length) : current
  );
  if (youth && !candidates.avoidMovement && !candidates.avoidMenu) {
    candidates.choices = youthActions[youth][topic]
      .filter(v => !current.endsWith(v))
      .slice(0, 2);
  }
  const failure = () => safe("failed", "暂时无法提供替代方案，请稍后再试。");
  if (!advisor || !candidates.choices.length) return failure();
  // 问卷、自由原文、身份和医疗信息不发给模型。服务只允许从服务端备选中选择。
  try {
    const labels =
      weeklyTopicLabels[topic] +
      " · " +
      weeklyDifficultyLabels[difficulty] +
      candidates.constraint;
    const reply = await advisor({
      question: "本周" + labels + "。哪种调整更容易做到？",
      // 限制與補充原文留在本地，只用中性的執行方式供模型排序。
      choices: candidates.avoidMenu
        ? candidates.choices.map(text =>
            text.includes("点餐前") ? "用餐前核对。" : "按清单备餐。"
          )
        : candidates.avoidMovement
          ? candidates.choices.map(text =>
              text.includes("哪段时间")
                ? "记录方便的时段。"
                : "记下困难，留待下次讨论。"
            )
          : [...candidates.choices],
    });
    if (reply.alert === "medical" || reply.alert === "emergency")
      return safe("medical", healthNotice(reply.alert), reply.alert);
    if (reply.status === "refused")
      return safe("failed", "这项调整无法提供，请修改条件后再试。");
    if (
      reply.status !== "answered" ||
      reply.alert !== "none" ||
      typeof reply.choice !== "number" ||
      !Number.isInteger(reply.choice) ||
      !candidates.choices[reply.choice]
    )
      return failure();
    const prefix = candidates.avoidMovement ? "" : guard;
    const options = candidates.choices.map(text => ({
      id: randomUUID(),
      text: prefix + text,
    }));
    if (reply.choice === 1) options.reverse();
    return {
      topic,
      difficulty,
      status: "options",
      alert: "none",
      options,
      prompt: labels + "。推荐先试第一项，哪种更合适？",
    };
  } catch {
    return failure();
  }
}

export async function updateWeeklyPlan({
  subjectId,
  plan,
  lib,
  months,
  event,
  advisor,
}: Context & {
  plan: WeeklyPlan;
  event: unknown;
  advisor?: WeeklyAdvisor;
}): Promise<WeeklyPlan> {
  // parse 返回新副本。调用者用版本条件更新，失败或冲突时保留数据库中的原方案。
  const next = weeklyPlanSchema.parse(plan);
  if (subjectId !== next.subjectId) throw Error("找不到年度方案");
  checkYear(next.start, next.endExclusive);
  const e = weeklyEvent.parse(event);
  if (e.revision !== next.revision) throw Error("方案已更新，请刷新后再试");
  if (e.type === "preferences" || e.type === "clear") {
    // 未回传表示保留私有原文，显式空串表示单独移除。
    const values = e.type === "preferences" ? { ...e.values } : undefined;
    if (values) {
      // 与问卷一致。旧端漏传或跳过时保留已知限制，明确解除和整表清除另行处理。
      if (next.answers.restrictFood === "yes" && values.restrictFood !== "no")
        values.restrictFood = "yes";
      values.supplement = mergeMenuChoices(
        next.answers.supplement,
        values.supplement
      );
      if (!values.supplement) delete values.supplement;
    }
    const updated = createWeeklyPlan({
      subjectId,
      lib,
      months,
      kitchen: e.type === "clear" && !months ? undefined : next.kitchen,
      start: next.start,
      endExclusive: next.endExclusive,
      answers: values ? { subjectId, values } : undefined,
    });
    updated.revision = next.revision + 1;
    return updated;
  }
  checkWeeks(next, seasonTimeline(next.start, lib));
  const w = next.weeks[e.week - 1];
  const prior = w.followUp;
  if (e.type === "report") {
    w.followUp = await suggest(
      w,
      e,
      next.answers,
      advisor,
      next.kitchen?.youth
    );
  } else if (e.type === "choose" || e.type === "confirm") {
    const chosen = prior.options.find(
      o => readingOptionId(subjectId, o.id) === e.id
    );
    if (
      !prior.topic ||
      !chosen ||
      (prior.topic === "activity" &&
        movementRestricted(next.answers) &&
        !limitedOption(chosen.text)) ||
      prior.alert !== "none" ||
      !(prior.status === "options" || prior.status === "preview")
    )
      throw Error("请重新选择可用方案");
    if (e.type === "choose") {
      w.followUp = {
        ...prior,
        status: "preview",
        selectedId: chosen.id,
        prompt:
          "只改本周的" +
          weeklyTopicLabels[prior.topic] +
          "。这个做法可以接受吗？",
      };
    } else {
      if (prior.status !== "preview" || prior.selectedId !== chosen.id)
        throw Error("请先核对所选方案");
      w.actions[prior.topic] = chosen.text;
      if (!w.adjusted.includes(prior.topic)) w.adjusted.push(prior.topic);
      w.followUp = {
        ...initial(
          "已更新本周的" +
            weeklyTopicLabels[prior.topic] +
            "。执行中还有困难吗？"
        ),
        status: "accepted",
        topic: prior.topic,
      };
      const following = next.weeks[e.week];
      if (following && following.followUp.status === "ask")
        following.followUp = initial(
          "上周调整了" +
            w.adjusted.map(k => weeklyTopicLabels[k]).join("、") +
            "，试下来还合适吗？"
        );
    }
  } else {
    const [status, prompt] =
      e.type === "reject"
        ? (["rejected", "保留原安排。可以换个条件再试。"] as const)
        : e.type === "skip"
          ? (["skipped", "已跳过这次回访，随时可以再调整。"] as const)
          : (["okay", "已记下。这周继续按原安排进行。"] as const);
    w.followUp = { ...initial(prompt), status };
  }
  next.revision++;
  return weeklyPlanSchema.parse(next);
}
