import { disputeMovements, kunFillWindows } from "./timing.mjs";
import { xunKongOf } from "../../shared/bazi/relations.ts";
import { ganzhiIndex } from "../../shared/bazi/constants.ts";
import { chart, relation } from "./chart.mjs";
import { route } from "./read.mjs";
import { names } from "./patternBook.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { compass } from "../../shared/qimenFace.ts";
import { reviewBoard } from "./reviewBoard.mjs";

// W02 ¶211–215、270–275。只取本人自占或普通面问的日月两方。
// 使用时间重起原局，不能传入生时盘、手选局或布局试转盘。
export function disputeReview(time, { role, otherHere, method } = {}) {
  if (method !== "yinpan")
    throw Error(
      "诉讼复盘只核道家阴盘。请切回道家阴盘，其他问事仍可用三种排法。"
    );
  if (!["原告", "被告"].includes(role) || typeof otherHere !== "boolean")
    throw Error("请确认本人身份与对方是否在场。");
  const c = chart(time, method);
  function side(label, i, here) {
    const stem = c.pillars[i][0],
      n = c.locate(stem);
    return { label, stem, n, ...route(c, n, here) };
  }
  const me = side(role, 2, true),
    other = side(role === "原告" ? "被告" : "原告", 1, otherHere);
  const year = c.locate(c.pillars[0][0]),
    hour = c.locate(c.pillars[3][0]);
  const pair = (a, b) => ({
    primary: relation(a, b),
    year: relation(a, year),
    chief: relation(a, c.chief),
    hour: relation(a, hour),
  });
  const origin = pair(me.n, other.n),
    current = pair(me.dest, other.dest);
  const shared = [me, other].filter(p => p.dest === c.chief).map(p => p.label);
  const chiefNote =
    shared.length === 2
      ? "双方同临值符，无法据此区分。"
      : shared.length === 1
        ? shared[0] + "与值符同宫，按实务取象为该方的支持线索。"
        : "双方均未与值符同宫。";
  // 转看宫只读原有符号。己辛等格名中的“墓”不参与四害判断。
  const hidden = outerStems(c);
  const rooms = [
    ...new Set([
      me.n,
      me.dest,
      other.n,
      other.dest,
      year,
      hour,
      c.chief,
      ...(c.cells[2].void ? [2] : []),
    ]),
  ].map(n => {
    const x = c.cells[n],
      sky = x.sky[0],
      ground = x.ground[0];
    return {
      n,
      hidden: hidden.find(h => h.n === n).text,
      marks: palaceLabels(n, x, c.chief),
      pair: sky + "加" + ground,
      name: names[sky + ground][0][0],
      lodged: [
        x.sky[1] && "天盘寄" + x.sky[1],
        x.ground[1] && "地盘寄" + x.ground[1],
      ]
        .filter(Boolean)
        .join("、"),
    };
  });
  const windows = kunFillWindows(time);
  const { voidBranches } = xunKongOf(ganzhiIndex(...c.pillars[3]));
  return {
    c,
    me,
    other,
    year,
    hour,
    origin,
    current,
    chiefNote,
    rooms,
    windows,
    voidBranches,
  };
}

export function showDispute(main, r) {
  const { c, me, other, year, hour, origin, current, chiefNote, rooms } = r;
  const add = (parent, tag, txt) => {
    const el = document.createElement(tag);
    el.textContent = txt;
    parent.append(el);
    return el;
  };
  const article = add(main, "article", ""),
    guide = add(article, "section", "");
  guide.className = "lead";
  guide.id = "disputeReading";
  add(guide, "small", "本人自占或普通面问　·　" + c.time.replace("T", " "));
  add(guide, "h2", "双方与裁判");
  const marks = [];
  for (const [i, p] of [me, other].entries()) {
    const title = (i ? "对方" : "本人") + "（" + p.label + "）";
    marks.push([p.n, p.label + (p.reason ? "原宫" : ""), i + 1]);
    if (p.reason) marks.push([p.dest, p.label + "转看", i + 1]);
    add(
      guide,
      "p",
      title +
        "取" +
        (i ? "月" : "日") +
        "干" +
        p.stem +
        (p.stem === "甲" ? "随值符" : "") +
        "，" +
        compass[p.n] +
        (p.reason
          ? "。" +
            p.reason +
            "，按" +
            p.method +
            "转看" +
            compass[p.dest] +
            "，原宫保留。"
          : "，看原宫。")
    );
  }
  const reading = (a, b, rel) =>
    compass[a] +
    c.cells[a].phase +
    "与" +
    compass[b] +
    c.cells[b].phase +
    "，" +
    {
      我生: "我生对方",
      我克: "我克对方",
      克我: "对方克我",
      生我: "对方生我",
      同宫: "双方同宫",
      比和: "双方比和",
    }[rel];
  if (me.reason || other.reason)
    add(guide, "small", "原宫参看　" + reading(me.n, other.n, origin.primary));
  add(
    guide,
    "p",
    "双方互动　" + reading(me.dest, other.dest, current.primary) + "。"
  );
  const review = add(article, "section", "");
  add(review, "h3", "裁判取用分开看");
  const seat = n => compass[n] + c.cells[n].phase;
  add(
    review,
    "p",
    "王氏课堂　年干" +
      c.pillars[0][0] +
      "在" +
      seat(year) +
      "，取法官或法院。时干" +
      c.pillars[3][0] +
      "在" +
      seat(hour) +
      "，按 W02 取案件。"
  );
  const tie = (label, rel) =>
    ({
      同宫: "本人与" + label + "同宫",
      比和: "本人与" + label + "比和",
      我生: "本人宫生" + label + "宫",
      我克: "本人宫克" + label + "宫",
      生我: label + "宫生本人宫",
      克我: label + "宫克本人宫",
    })[rel];
  add(
    review,
    "p",
    tie("年干", current.year) + "，" + tie("时干", current.hour) + "。"
  );
  add(review, "p", "实务参看　值符在" + seat(c.chief) + "。" + chiefNote);
  add(
    review,
    "p",
    "双方生克只描述互动。同宫、相生或相克均不能证明裁判倾向，也不能估算胜率、判决日期或回款。"
  );
  add(
    review,
    "small",
    "W02 ¶211–215、270–275 · W04 ¶341–342 · W09 ¶2029–2037、2069–2077。W04 另取时干看旁听者与亲友，此处不混用。"
  );
  // 北京时间输入精确到秒，显示首个已交节的整秒，判断重叠仍用毫秒。
  const second = s =>
    new Date(Math.ceil(Date.parse(s + "Z") / 1000) * 1000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
  const render = p =>
    p.pillar +
    (p.unit === "year" ? "年" : "月") +
    (p.current ? "（当前）" : "") +
    "　" +
    second(p.start) +
    " 至 " +
    second(p.endExclusive) +
    " 前";
  if (r.windows) {
    const periods = add(article, "section", "");
    periods.id = "kunPeriods";
    add(periods, "h3", "西南逢空 · 复核填实");
    add(
      periods,
      "p",
      "时旬空" +
        r.voidBranches.join("") +
        "。西南坤宫临" +
        c.cells[2].door +
        "门，本宫配未、申。按宫支查年、月，与时旬空支分开。"
    );
    for (const group of r.windows) {
      const row = add(periods, group.branch === "未" ? "div" : "details", "");
      row.className = "row";
      row.dataset.branch = group.branch;
      if (group.branch === "申") add(row, "summary", "同宫另一支 · 申");
      for (const w of [group.year, group.month])
        if (w) add(row, "p", render(w));
      if (!group.year || !group.month)
        add(row, "small", "仅列历法范围内的完整区间。");
      if (group.overlap) add(row, "small", "年、月重叠，只作一条线索。");
    }
    // 坤空临开是本次实务例的盘面特征，不能据此建立通用裁判规则。
    if (c.cells[2].door === "开") {
      add(
        periods,
        "p",
        "开门取象　法官是开门的象意之一（W11 ¶47、W27 ¶503）。诉讼课仍以年干看裁判。"
      );
      add(
        periods,
        "p",
        "实务观察　开门落坤逢空，可在未年或未月核对有无判决进展。实际时间以法院通知为准。"
      );
    } else {
      add(
        periods,
        "p",
        "此处只列坤宫填实时间。开门在别宫，不能照搬开门落坤的判决观察例。"
      );
    }
    add(
      periods,
      "small",
      "北京时间，按立春换年、交节换月。W09 ¶1523 只说明宫支对应。双方谁先行动另查原宫冲填（W04 ¶343）。"
    );
  }
  const movement = add(article, "details", "");
  movement.id = "disputeMovements";
  add(movement, "summary", "双方原宫冲填 · 核对哪一方先有动作");
  add(
    movement,
    "p",
    "按问时日、月干原宫查，同一时段合列。含当期，最多查一轮十二支。这里只核对双方行动，不推裁判日期。"
  );
  for (const unit of ["month", "year"]) {
    const list = add(movement, "details", "");
    list.dataset.unit = unit;
    add(list, "summary", unit === "month" ? "按节月" : "按流年");
    const rows = disputeMovements(c.time, unit);
    if (!rows.length) add(list, "p", "历法范围内没有完整的对应时段。");
    for (const row of rows) {
      const hit = add(list, "div", "");
      hit.className = "row";
      add(
        hit,
        "b",
        row.hits
          .map(
            ({ side, base, kind }) =>
              [me, other][side].label + " · " + compass[base] + kind
          )
          .join("，")
      );
      add(hit, "p", render(row));
    }
  }
  add(movement, "small", "W04 ¶343 · 北京时间，实际进展以当事人记录为准。");
  const aside = add(main, "aside", "");
  aside.id = "disputeBoard";
  aside.append(
    reviewBoard(c, c.pillars.join("　"), [
      ...marks,
      [year, "年干", 3],
      [hour, "时干", 4],
      [c.chief, "值符", 5],
      ...(r.windows ? [[2, "待填", 6]] : []),
    ])
  );
  for (const entry of rooms) {
    const { n, pair, name, hidden, marks: harms } = entry,
      x = c.cells[n];
    const row = add(aside, "div", "");
    row.className = "row";
    row.dataset.disputeRoom = n;
    add(
      row,
      "b",
      compass[n] +
        "　" +
        x.god +
        " · 天" +
        x.star +
        (n === c.chief ? "、天禽" : "") +
        " · " +
        x.door +
        "门"
    );
    add(
      row,
      "p",
      pair +
        "（" +
        name +
        "）" +
        (entry.lodged ? "，" + entry.lodged : "") +
        "　暗干" +
        hidden +
        "。" +
        (harms.length ? harms.join("、") + "。" : "未见四害。")
    );
  }
}
