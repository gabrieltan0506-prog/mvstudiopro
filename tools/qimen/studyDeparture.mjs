import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { branchPalace } from "./chart.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// 《实战案例精解》纸344–349。按用户裁定，同条件只取动身候选月，不沿翻宫取年。
export function studyDeparture(
  c,
  me,
  client,
  { present, clientSex, target, targetPresent, kinship }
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
  // 同为日干也要回到本盘母亲的原宫，不能借用另一问的取人结果。
  const day = c.pillars[2][0];
  if (
    (client.target !== undefined && client.target !== "self") ||
    client.stem !== day ||
    client.n !== c.locate(day) ||
    (client.base !== undefined && client.base !== c.cells[client.n])
  )
    return { reason: "请核对本次问事原盘中母亲的日干与原宫。" };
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
  return { months, origin: me.n };
}

const stamp = ms =>
  new Date(ms + 28800000).toISOString().slice(0, -1).replace("T", " ");

export function bindStudyDeparture(root, r, focus) {
  const result = r.data.studyDeparture;
  if (!result?.months) return;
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
    "从问时起分别核对最近的辰月和巳月。北京时间，含起点、不含终点。点击节月回看巽宫。"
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
    reviewBoard(r.c, "留学动身 · 问事原盘", [
      [result.origin, "儿子甲"],
      [result.months[0].n, "辰、巳"],
    ])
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
