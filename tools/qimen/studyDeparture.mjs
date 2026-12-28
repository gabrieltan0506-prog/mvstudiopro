import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { branchPalace } from "./chart.mjs";
import { checkedQuestionChart } from "./election.mjs";
import { findPerson } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { observedRange, observedFields } from "./observedTime.mjs";

const sources = new WeakMap();

function matchesFamily(c, client, me) {
  const original = checkedQuestionChart(c);
  const day = original.pillars[2][0];
  // W09 第 1970–1974 段。母亲在场决定阴阳取干，儿子不在场只影响转宫。
  const son = findPerson(original, {
    present: true,
    clientSex: "female",
    target: "son",
  });
  return (
    me.stem === son.stem &&
    me.n === son.n &&
    (client.target === undefined || client.target === "self") &&
    client.pillar === "日干" &&
    client.stem === day &&
    client.n === original.locate(day) &&
    (client.base === undefined || client.base === c.cells[client.n])
  );
}

// 《实战案例精解》纸344–349。按用户裁定，同条件只取动身候选月，不沿翻宫取年。
export function studyDeparture(
  c,
  me,
  client,
  { present, clientSex, target, targetPresent, kinship, matches }
) {
  if (c.method !== "yinpan" || c.purpose !== "question" || c.manual)
    return { reason: "只按问事阴盘核对这条留学原例。" };
  if (
    present !== true ||
    kinship !== "ordinary" ||
    clientSex !== "female" ||
    target !== "son" ||
    targetPresent !== false ||
    me?.present !== false ||
    client?.pillar !== "日干"
  )
    return {
      reason: "此例限母亲当面问不在场的儿子。其他身份或问法不沿用此例。",
    };
  if (!matchesFamily(c, client, me))
    return { reason: "请核对本次问事原盘中母亲的日干、儿子的取干及各自原宫。" };
  const base = c.cells[6];
  if (
    c.pillars[3][0] !== "乙" ||
    me.stem !== "甲" ||
    me.base !== base ||
    me.n !== 6 ||
    me.dest !== 6 ||
    c.chief !== 6 ||
    !base.horse ||
    base.void
  )
    return {
      reason:
        "此盘不符合时乙换甲、甲随值符在乾宫临马且不空的条件，不取原例月份。",
    };
  // 辰、巳均在公历春夏。从问时起各取第一次尚未结束的对应节月。
  // 若提问已在巳月，保留当月余段，辰月需到下一年。表尾不补造缺月。
  const at = Date.parse(c.time + "+08:00");
  const year = Number(c.time.slice(0, 4));
  const months = [];
  for (let y = year; y <= Math.min(2099, year + 1); y++) {
    for (const i of [3, 4]) {
      const m = monthSpanOf(y, i);
      const n = branchPalace(m.branch);
      if (
        n + me.n !== 10 ||
        m.end <= at ||
        months.some(x => x.pillar[1] === m.branch)
      )
        continue;
      months.push({
        year: y,
        pillar: m.stem + m.branch,
        n,
        start: Math.max(at, m.start),
        current: m.start <= at,
        endExclusive: m.end,
        startJie: m.startJie,
        endJie: m.endJie,
      });
    }
  }
  if (!months.length) return { reason: "后续辰、巳月超出历法范围。" };
  // 回验与页面共用同一份候选，不能在问后改写起止或替换其中一月。
  const result = Object.freeze({
    months: Object.freeze(months.map(m => Object.freeze(m))),
    origin: me.n,
  });
  // 独立复排也能查看候选，但回验只用原问绑定过三方身份的记录。
  if (typeof matches === "function")
    sources.set(result, {
      c,
      me,
      mother: c.cells[client.n],
      time: c.time,
      matches,
    });
  return result;
}

// 盘、母亲与儿子的记录都可能被原地修改，单看对象是否相同不够。
function currentDeparture(r) {
  const result = r.data?.studyDeparture;
  const source = sources.get(result);
  const { client, focus } = r.roles ?? {};
  if (
    !source ||
    source.c !== r.c ||
    source.time !== r.c.time ||
    r.c.manual ||
    r.c.purpose !== "question" ||
    r.c.method !== "yinpan" ||
    r.method !== r.c.method ||
    source.me !== r.positions?.[0] ||
    !source.matches(r) ||
    r.data.target !== "son" ||
    r.data.studyMode !== "abroad" ||
    r.roles?.present !== true ||
    client?.base !== source.mother ||
    !matchesFamily(r.c, client, source.me) ||
    focus?.base !== source.me.base ||
    focus?.present !== false ||
    focus.label !== "儿子" ||
    focus.pillar !== "时干" ||
    focus.base !== r.c.cells[focus.n] ||
    focus.stem !== "甲" ||
    focus.n !== result.origin ||
    source.me.stem !== focus.stem ||
    source.me.present !== focus.present ||
    source.me.n !== focus.n ||
    source.me.dest !== focus.n
  )
    throw Error("请核对本次母亲面问儿子留学的原盘和动身候选。");
  return result;
}

// 只比较当天实际已过的部分。日、分没有给齐时刻，不能按零点或零秒定节月。
export function checkStudyDeparture(r, day, clock = "", now = Date.now()) {
  const result = currentDeparture(r);
  const { start, end } = observedRange("动身", day, clock, now);
  const asked = Date.parse(r.c.time + "+08:00");
  if (end <= asked) return "动身记录早于本次问时，在核对范围之外。";
  const crosses = start < asked;
  const hits = result.months.filter(
    m => m.start < end && start < m.endExclusive
  );
  if (!hits.length)
    return crosses
      ? "所填时段跨过本次问时，问后部分在候选之外。"
      : "所填动身记录在本次候选之外。";
  const names = hits.map(m => m.year + " 年 " + m.pillar + "月").join("、");
  // 立夏日可能横跨连续两段。整段都在候选内，仍不能指定其中一个月。
  if (start < hits[0].start || end > hits.at(-1).endExclusive)
    return (
      (crosses ? "所填时段跨过本次问时，" : "") +
      "仅部分时段落在 " +
      names +
      "候选内，请核对更准确的动身时刻。"
    );
  if (hits.length > 1)
    return "可核时段均在候选内，横跨 " + names + "，具体节月待核。";
  return "所填动身记录在 " + names + "候选内。";
}

const stamp = ms =>
  new Date(ms + 28800000).toISOString().slice(0, -1).replace("T", " ");

export function bindStudyDeparture(root, r, focus) {
  if (!r.data.studyDeparture?.months) return;
  const result = currentDeparture(r);
  const section = document.createElement("section");
  section.id = "studyDeparture";
  const add = (tag, t) => {
    const el = document.createElement(tag);
    el.textContent = t;
    section.append(el);
    return el;
  };
  add("h3", "留学动身 · 冲乾的候选节月");
  add(
    "small",
    "从问时起分别核对最近的辰月和巳月。北京时间，含起点、不含终点。点击节月回看巽宫，点击图例回看各自宫位。"
  );
  for (const m of result.months) {
    const button = add(
      "button",
      m.year +
        " 年 " +
        m.pillar +
        "月 · " +
        (m.current ? "从问时起" : m.startJie) +
        "至" +
        m.endJie +
        " · 巽四冲乾六"
    );
    button.className = "review-row";
    button.setAttribute("aria-controls", "palaceInfo");
    button.type = "button";
    button.onclick = () => {
      if (section.isConnected) focus(m.n);
    };
    add("p", stamp(m.start) + " 至 " + stamp(m.endExclusive));
  }
  if (result.months.length < 2) add("small", "另一节月超出历法范围。");
  section.append(
    observedFields("动身", (date, clock, now) =>
      checkStudyDeparture(r, date, clock, now)
    )
  );
  // 时干换甲前后分开标。母亲与时干同宫时合列，不另转宫。
  const mother = r.roles.client;
  const hourStem = r.c.pillars[3][0];
  section.append(
    reviewBoard(
      r.c,
      "留学动身 · 问事原盘",
      [
        [mother.n, "母亲日干" + mother.stem],
        [r.c.locate(hourStem), "时干" + hourStem + "（换甲前）"],
        [result.origin, "儿子甲随值符"],
        [result.months[0].n, result.months.map(m => m.pillar[1]).join("、")],
      ],
      { focus }
    )
  );
  add(
    "p",
    "原例对读 · 2007 年 7 月 2 日 09:08 问事。《实战案例精解》第 347 页原话为“明年的 6 月以前”，又列辰、巳月。巳月在芒种结束，不能把公历六月初当成交节时刻。第 349 页只说已出国，未记实际出发年月。"
  );
  add(
    "small",
    "《实战技术揭秘》第 400–403 页另记 09:19，同盘只说临马可动。前书以乙入乾墓解释延迟，后书另写甲在乾入墓。两说分存，不改本盘入墓规则。回国另问，不能拿动身月推回程。"
  );
  root.querySelector("article .lead").after(section);
}
