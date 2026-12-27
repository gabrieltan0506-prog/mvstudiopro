import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { beijingTimeBasis } from "../../shared/bazi/yinBirth.ts";
import { branchPalace } from "./chart.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { watchPartialInput } from "./partialInput.mjs";

const sources = new WeakMap();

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
  const result = { months, origin: me.n };
  sources.set(result, { c, me, mother: c.cells[client.n], time: c.time });
  return result;
}

// 只比较当天实际已过的部分。日、分没有给齐时刻，不能按零点或零秒定节月。
export function checkStudyDeparture(r, day, clock = "", now = Date.now()) {
  const result = r.data?.studyDeparture;
  const source = sources.get(result);
  if (
    !source ||
    source.c !== r.c ||
    source.time !== r.c.time ||
    source.me !== r.positions?.[0] ||
    r.data.target !== "son" ||
    r.data.studyMode !== "abroad" ||
    r.roles?.present !== true ||
    r.roles.client?.base !== source.mother ||
    r.roles.focus?.base !== source.me.base ||
    r.roles.focus?.present !== false
  )
    throw Error("请核对本次母亲面问儿子留学的原盘和动身候选。");
  if (
    typeof day !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(day) ||
    typeof clock !== "string" ||
    (clock && !/^\d\d:\d\d(:\d\d)?$/.test(clock)) ||
    !Number.isFinite(now)
  )
    throw Error("请核对实际动身日期和时间。");
  const start = beijingTimeBasis(day + "T" + (clock || "00:00")).utcMs;
  if (start > now) throw Error("动身时间尚未到，请只核对已发生的记录。");
  const duration = !clock ? 86400000 : clock.length === 5 ? 60000 : 1;
  const end = Math.min(start + duration, now + 1);
  const hits = result.months.filter(
    m => m.start < end && start < m.endExclusive
  );
  if (!hits.length) return "所填动身记录在本次候选之外。";
  const names = hits.map(m => m.year + " 年 " + m.pillar + "月").join("、");
  // 立夏日可能横跨连续两段。整段都在候选内，仍不能指定其中一个月。
  if (start < hits[0].start || end > hits.at(-1).endExclusive)
    return "仅部分时段落在 " + names + "候选内，请核对更准确的动身时刻。";
  if (hits.length > 1)
    return "可核时段均在候选内，横跨 " + names + "，具体节月待核。";
  return "所填动身记录在 " + names + "候选内。";
}

function departureFields(r) {
  const box = document.createElement("div");
  box.innerHTML =
    '<div class="when-pick"><label>实际动身日（选填）<input type="date" min="1901-01-01" max="2099-12-31" autocomplete="off"></label>' +
    '<label>时分（选填）<input type="time" autocomplete="off" disabled></label>' +
    '<label>秒数（选填）<input type="text" inputmode="numeric" placeholder="00–59" autocomplete="off" disabled></label></div>' +
    "<small>仅核对已发生的出发记录，按北京时间填写。时刻不明请留空，只比较已过时段。换盘即清除，不保存。</small>" +
    '<p aria-live="polite"></p>';
  const [day, clock, second] = box.querySelectorAll("input");
  const out = box.querySelector("p");
  const check = () => {
    out.textContent = "";
    if (!day.validity.valid || !clock.validity.valid) {
      out.textContent = "请填完整的动身日期或时间。";
      return;
    }
    if (!day.value) return;
    if (second.value && !/^[0-5]\d$/.test(second.value)) {
      out.textContent = "请填写两位秒数（00–59），不确定时留空。";
      return;
    }
    try {
      out.textContent = checkStudyDeparture(
        r,
        day.value,
        clock.value + (second.value ? ":" + second.value : "")
      );
    } catch (e) {
      out.textContent = e.message;
    }
  };
  clock.oninput = () => {
    second.value = "";
    second.disabled = !clock.value || !clock.validity.valid;
    check();
  };
  day.oninput = () => {
    clock.value = "";
    clock.disabled = !day.value || !day.validity.valid;
    syncClock();
    clock.oninput();
  };
  second.oninput = check;
  const syncClock = watchPartialInput(clock, clock.oninput);
  watchPartialInput(day, day.oninput);
  return box;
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
  section.append(departureFields(r));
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
