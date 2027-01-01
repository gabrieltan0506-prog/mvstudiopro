import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { normalHidden, outerStems } from "../../shared/bazi/yinHidden.ts";
import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";
import { branchPalace, ring } from "./chart.mjs";
import { consult, isTimingPoint, rankGroupOf, route } from "./read.mjs";
import { tracePalace } from "./relatives.mjs";
import { rankSchedule } from "./timing.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { observedFields, observedRange } from "./observedTime.mjs";

// 一段只画一盘。同宫角色合注，刑墓等归原宫，不能拿转入宫替代。
export function rankPalaces(c, slot) {
  const group = rankGroupOf(slot.roles[0]?.point);
  if (!group || c.method !== "yinpan" || c.manual || c.purpose !== "question")
    throw Error("请重新选择本次升迁问盘");
  const active = branchPalace(slot.pillar[1]);
  const hits = new Map();
  for (const { point, action } of slot.roles) {
    const n = point.n;
    if (
      !group.includes(point) ||
      !isTimingPoint(c.time, point) ||
      c.locate(point.stem) !== n ||
      (n === active
        ? "填实"
        : n + active !== 10
          ? null
          : c.cells[n].void
            ? "冲实"
            : "冲动") !== action
    )
      throw Error("时段与升迁原宫不符");
    if (!hits.has(n))
      hits.set(n, {
        n,
        action,
        names: [],
        limits: palaceLabels(n, c.cells[n], c.chief),
      });
    hits.get(n).names.push(point.role.split("（")[0] + point.stem);
  }
  return [...hits.values()];
}

// W09 ¶3494–3519、W24 ¶3456–3480 同案异时。只对照原问盘当年的四段节月，隐干不并入通用动象。
export function rankMoveNote(c, slot) {
  const points = rankGroupOf(slot.roles[0]?.point);
  const self = points?.find(p => p.kind === "self");
  if (
    !self?.rankFaceSelf ||
    !isTimingPoint(c.time, self) ||
    !/^2006-03-17T(?:19:46|20:45)(?::00)?$/.test(c.time) ||
    c.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual ||
    !["壬辰", "癸巳", "乙未", "丙申"].includes(slot.pillar)
  )
    return "";
  const month = rankSchedule(c.time, self, {
    unit: "month",
    direction: "future",
    count: 2,
  }).find(s => s.start === slot.start && s.endExclusive === slot.endExclusive);
  if (
    month?.pillar !== slot.pillar ||
    month.roles.length !== slot.roles.length ||
    month.roles.some(
      ({ point, action }, i) =>
        point !== slot.roles[i].point || action !== slot.roles[i].action
    )
  )
    return "";
  const kun = c.cells[2];
  if (
    self.stem !== "乙" ||
    self.n !== 6 ||
    !["post", "boss"].every(kind =>
      points.some(p => p.kind === kind && p.stem === "丙" && p.n === 2)
    ) ||
    !kun.horse ||
    !kun.void ||
    kun.ground !== "癸乙" ||
    route(c, 2, true).dest !== 4 ||
    c.chief !== 4 ||
    normalHidden(c, 2) !== "壬" ||
    normalHidden(c, 6) !== "丁"
  )
    return "复排与书例的岗位、转宫或隐干不符，暂不对照。";
  const job = month.roles.some(r => r.point.kind === "post");
  return (
    "升迁书例 · W09 ¶3494–3519、W16、W34 记 20:45，W24 ¶3456–3480、W32 记 19:46。同一问，均为丙戌时。本人日乙在乾，岗位时丙与上级年丙同落坤，坤空近转巽，与值符同宫。" +
    (job
      ? "书中以马星和壬看调动，未明说壬在哪一层。对照原图和复排，坤的地盘是癸乙，隐干是壬。书中七、八月以坤宫填实为据，这里按未、申节月查对。"
      : "书中明说乾宫隐干见丁、巽冲乾。这里按辰、巳节月查对本人原宫，不能把岗位转入巽当作任命日期。") +
    "原文没有后续任命记录。"
  );
}

function line(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

// W09 ¶4157 的子年来自翻宫，合表戊子行则是月干填实。翻宫不写回时段。
export function rankOpportunity(c, point, { unit, direction }) {
  if (
    !point?.rankFaceSelf ||
    !isTimingPoint(c.time, point) ||
    direction !== "future" ||
    !["month", "year"].includes(unit) ||
    !/^2007-04-15T15:41(?::00)?$/.test(c.time) ||
    c.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual ||
    c.dun !== "阳" ||
    c.ju !== 6 ||
    c.pillars.join("") !== "丁亥甲辰己卯壬申" ||
    point.n !== 6 ||
    point.stem !== "己" ||
    c.cells[6].sky !== "己" ||
    c.cells[6].ground !== "戊" ||
    c.chief !== 1 ||
    c.cells[1].sky !== "戊"
  )
    return null;
  const group = rankGroupOf(point);
  const near = route(c, point.n, true);
  if (
    near.reason !== "空亡" ||
    near.dest !== 8 ||
    !group?.some(
      p => p.kind === "post" && p.stem === "壬" && p.n === near.dest
    ) ||
    !group.some(p => p.kind === "peer" && p.stem === "甲" && p.n === c.chief)
  )
    return null;
  const [first] = tracePalace(c, point.stem).paths.future[0];
  if (
    first.stem !== "戊" ||
    first.n !== branchPalace("子") ||
    first.n !== c.chief
  )
    return null;
  return { original: point.n, near: near.dest, next: first.n };
}

export function rankOpportunityView(c, { original, near, next }, focus) {
  const box = document.createElement("details");
  box.className = "rank-term rank-opportunity";
  line(box, "summary", "原书对照 · 乾六逢空看艮八，为什么又翻到坎一？");
  line(
    box,
    "p",
    "王氏 W09 第 4138–4157 段。日干己在乾六逢空，本人面问，近看岗位时干壬所在的艮八。查当年时机仍看乾六，辰、巳月冲乾，戌、亥月填乾。"
  );
  box.append(
    reviewBoard(
      c,
      "升迁原问 · 从乾六分两路看",
      [
        [original, "日己原宫", 5],
        [near, "近空参看岗位", 3],
        [next, "地盘戊翻到天盘戊", 4],
      ],
      { focus }
    )
  );
  line(
    box,
    "p",
    "另看下一步，从乾六的地盘戊找到坎一的天盘戊。书中说，若当年错过机会，2008 戊子年子填坎，仍可能在原单位发展。合表中月干甲也随值符落坎，戊子填的是月干原宫。本人应期不加一段，翻一步也不等于一年。"
  );
  line(
    box,
    "p",
    "第 4158、4161–4164 段。来问者当时说单位计划在四、五月改制。原单位提升是老师的判断，未见后来是否任命的回访。"
  );
  return box;
}

// 只说明两次原问的取用差异，不增删本盘角色和冲填时段。
export function rankSourceNote(c, anchor) {
  const points = rankGroupOf(anchor);
  if (
    !points?.some(p => p.rankFaceSelf) ||
    !isTimingPoint(c.time, anchor) ||
    c.method !== "yinpan" ||
    c.manual ||
    c.purpose !== "question"
  )
    return "";
  const has = (kind, stem, n) =>
    points.some(p => p.kind === kind && p.stem === stem && p.n === n) &&
    c.locate(stem) === n;
  if (
    /^2007-02-27T09:34(?::00)?$/.test(c.time) &&
    has("self", "壬", 1) &&
    has("peer", "壬", 1) &&
    c.cells[7].ground === "癸" &&
    c.locate("癸") === 6
  )
    return "书例对照（W09 第3961–3964段）　日干和月干都是壬，同在坎宫。原断以“兑宫癸”论直属主管九月有变动。按图，兑宫地盘为癸，天盘癸在乾宫。此例不改月干取用。本人年底工作变动与次年子年填坎论升职分开看，均未见后续回访。";
  if (
    /^2007-05-14T09:36(?::00)?$/.test(c.time) &&
    has("self", "戊", 6) &&
    has("peer", "乙", 7)
  )
    return "书例对照（W09 第4010–4014、4024、4035段）　本人戊在乾宫，原断十、十一月有离岗之象。月干乙在兑宫，酉月填兑只看接替人动向。6 月 6 日前是沟通期限，八月回访只说事情办成，未说明任命或交接日期。";
  return "";
}

// W09 ¶3479–3483、3517–3518、3963、4014、4191。同宫只共享时段，不共享回访。
const records = {
  self: ["正式职级变动", "当事人工作变动"],
  post: ["岗位调整", "岗位任命", "实际履职"],
  boss: ["上级提名"],
  peer: ["接替人动向", "直属主管变动", "同级人员变动"],
};
const instant = text => Date.parse(text + "+08:00");

export function rankObservation(
  c,
  slot,
  query,
  point,
  day,
  clock,
  now = Date.now(),
  event = records[point?.kind]?.[0]
) {
  rankPalaces(c, slot);
  const row = rankSchedule(c.time, query.anchor, query).find(
    s => s.start === slot.start
  );
  if (
    !row ||
    row.pillar !== slot.pillar ||
    row.endExclusive !== slot.endExclusive ||
    row.current !== slot.current ||
    row.roles.length !== slot.roles.length ||
    !row.roles.some(v => v.point === point) ||
    row.roles.some(
      ({ point: p, action }, i) =>
        p !== slot.roles[i].point || action !== slot.roles[i].action
    )
  )
    throw Error("请重新选择本次升迁时段和对应的角色。");
  if (!records[point.kind].includes(event))
    throw Error("请核对本段角色与回访事项。");
  const { start, end } = observedRange(event, day, clock, now);
  const from = instant(row.start),
    until = instant(row.endExclusive),
    asked = instant(c.time);
  const match =
    start >= until || end <= from
      ? "与本段不重合"
      : start < from || end > until
        ? "仅部分时段与本段重合，请核对时刻"
        : "落在本段";
  const order =
    end <= asked
      ? "早于问时，仅作回看"
      : start > asked
        ? "在问时之后"
        : start === asked && end === asked + 1 && clock.length === 8
          ? "与盘面问时同刻"
          : "包含问时，无法确定先后";
  const limit =
    {
      岗位任命: "只核任命时间，实际履职另核。",
      实际履职: "只核履职时间，不据此推定职级变动。",
      当事人工作变动: "工作有变动，不代表正式职级改变。",
      直属主管变动: "仅核直属主管的动向，不推定有人接替或本人升职。",
      同级人员变动: "仅核同级人员的动向，不推定此人参与竞争。",
    }[event] ?? "只核时间，不代表已获任命。";
  return event + "记录" + match + "。" + order + "。" + limit;
}

function rankRecordView(c, slot, query) {
  const box = document.createElement("div");
  box.className = "rank-record";
  // 嵌在应期切换表单内，录入本段实况不应触发上层重排。
  box.onchange = e => e.stopPropagation();
  if (rankGroupOf(query.anchor)?.length === 1) {
    showEvents(box, query.anchor);
    return box;
  }
  const pick = line(box, "div", "");
  pick.className = "when-pick";
  const label = line(pick, "label", "核对已发生的事项（选填）");
  const select = line(label, "select", "");
  select.add(new Option("请选择本段事项", ""));
  for (const { point } of slot.roles)
    select.add(
      new Option(
        point.role.split("（")[0] + " · " + point.palace + "宫",
        point.kind
      )
    );
  const fields = line(box, "div", "");
  select.oninput = () => {
    fields.replaceChildren();
    const point = slot.roles.find(v => v.point.kind === select.value)?.point;
    if (point) showEvents(fields, point);
  };
  return box;

  function showEvents(fields, point) {
    if (point.kind === "peer")
      line(
        fields,
        "p",
        "接替人动向仅在已知此人涉及接替时填写。直属主管或同级人员的变动另填，沟通不作正式交接。"
      );
    if (point.kind === "self")
      line(
        fields,
        "p",
        "当事人工作变动和职级变化可能发生在不同年份。只填已确认的事项。"
      );
    if (point.kind === "post")
      line(
        fields,
        "p",
        "岗位调整、任命和实际履职可以不同日。只填已知的事项，各自与本段比较。"
      );
    for (const event of records[point.kind]) {
      const entry = observedFields(event, (day, clock, now) =>
        rankObservation(c, slot, query, point, day, clock, now, event)
      );
      entry.dataset.event = event;
      fields.append(entry);
    }
  }
}

// 录入资格看当前时刻，候选和“当期”仍看原问。跨节只补本段，不重画已有回访。
export function whenRankStarts(slot, signal, enable) {
  const start = instant(slot.start);
  if (signal.aborted) return;
  if (start <= Date.now()) return enable();
  let timer;
  function stop() {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
    signal.removeEventListener("abort", stop);
  }
  function check() {
    clearTimeout(timer);
    const wait = start - Date.now();
    if (wait > 0) {
      // 流年、节月可能超过浏览器单次计时上限。唤醒后再核实际时钟。
      timer = setTimeout(check, Math.min(wait, 2147483647));
      return;
    }
    stop();
    enable();
  }
  signal.addEventListener("abort", stop);
  document.addEventListener("visibilitychange", check);
  check();
}

export function rankSlotView(c, slot, label, query, focus, signal) {
  const box = document.createElement("details");
  box.className = "rank-slot";
  const single = rankGroupOf(query.anchor)?.length === 1;
  line(
    box,
    "summary",
    single
      ? label +
          " · 核对" +
          query.anchor.role.split("（")[0] +
          "的工作与职级变动"
      : "在九宫盘合看本段"
  );
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.children.length > 1) return;
    let groups;
    try {
      groups = rankPalaces(c, slot);
    } catch (e) {
      line(box, "p", e.message);
      return;
    }
    const at = branchPalace(slot.pillar[1]);
    const marks = [[at, slot.pillar[1] + "临", 5]];
    for (const g of groups)
      marks.push([
        g.n,
        g.names.join("、") + " · " + g.action,
        g.n === at ? 5 : 2,
      ]);
    box.append(reviewBoard(c, label + " · 问事原盘", marks, { focus }));
    for (const { n, names, limits } of groups) {
      const cell = c.cells[n];
      line(
        box,
        "p",
        names.join("、") +
          "　" +
          cell.name +
          "宫 · " +
          cell.god +
          "、天" +
          cell.star +
          "、" +
          cell.door +
          "门。" +
          (limits.length
            ? "原宫见" + limits.join("、") + "，不能据冲填断定有利。"
            : "") +
          (names.length > 1 ? "同宫只记一次。" : "")
      );
    }
    const note = rankMoveNote(c, slot);
    if (note) line(box, "small", note);
    whenRankStarts(slot, signal, () => {
      if (box.isConnected) box.append(rankRecordView(c, slot, query));
    });
  };
  return box;
}

// W14 ¶400–424 题头的甲午月与14:33有异。仅做独立课例回查。
// 取交节前最后一个整分钟对照表头月干，绝不把这个分钟写回真实问时。
export function rankTermCase() {
  const term = getSolarTermsOfYear(2006).find(v => v.name === "小暑");
  const previous = new Date(
    (Math.ceil(term.utcMs / 60000) - 1) * 60000 + 28800000
  )
    .toISOString()
    .slice(0, 16);
  function read(time) {
    const { c, data } = consult(time, "rank", { present: true });
    const periods = rankSchedule(time, data.timing[0], {
      unit: "year",
      direction: "past",
      count: 2,
    })
      .filter(s => s.start < "2002-01-01" && s.endExclusive > "2001-01-01")
      .reverse();
    return { c, periods, points: data.timing };
  }
  const earlier = read(previous),
    asked = read("2006-07-07T14:33");
  const signature = c => {
    const outer = new Map(outerStems(c).map(v => [v.n, v.text]));
    return ring
      .map(n => {
        const x = c.cells[n];
        return [x.god, x.star, x.sky, x.door, x.ground, outer.get(n)].join("");
      })
      .join("/");
  };
  const printed =
    "六合英己死戊庚/太阴芮乙癸惊庚丙/腾蛇柱辛开丙丁/值符心壬休丁己/九天蓬戊生己乙癸/九地任庚伤乙癸辛/玄武冲丙杜辛壬/白虎辅丁景壬戊";
  for (const row of [earlier, asked]) {
    const c = row.c;
    if (
      c.dun !== "阴" ||
      c.ju !== 1 ||
      c.chief !== 4 ||
      c.gate !== 3 ||
      signature(c) !== printed ||
      c.pillars.join("") !==
        (row === asked ? "丙戌乙未丁酉丁未" : "丙戌甲午丁酉丁未") ||
      row.periods.map(s => s.pillar).join("") !== "庚辰辛巳" ||
      row.periods.some(
        s =>
          rankPalaces(c, s)
            .map(g => g.n + g.action)
            .join("") !== (row === asked ? "6冲动" : "6冲动4填实")
      )
    )
      throw Error("教材盘与复排记录有变，请重新核对。");
  }
  return { earlier, asked, jie: term.beijingTime };
}
export function rankTermView() {
  const box = document.createElement("details");
  box.className = "rank-term";
  line(box, "summary", "教材复核 · 提拔未成与小暑换月");
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.children.length > 1) return;
    let result;
    try {
      result = rankTermCase();
    } catch (e) {
      line(box, "p", e.message);
      return;
    }
    const { earlier, asked, jie } = result;
    const self = asked.points.find(p => p.kind === "self");
    const before = earlier.points.find(p => p.kind === "peer"),
      after = asked.points.find(p => p.kind === "peer");
    line(
      box,
      "p",
      "原书记录 14:33，月柱写甲午。按北京时间，" +
        jie +
        " 交小暑，问时已是乙未月。交节前后同属丁未时，八宫的星、门、神、天地盘干和暗干相同。"
    );
    box.append(
      reviewBoard(asked.c, "2006 年 7 月 7 日 · 阴遁一局", [
        [self.n, "日时同干丁", 1],
        [before.n, "原书月干甲随值符", 2],
        [after.n, "复排月干乙", 3],
      ])
    );
    line(
      box,
      "p",
      "本人日干丁与岗位时干丁同在乾宫，白虎、天辅、景门迫。按日干取本人时，月干可看直属主管或同级，原书甲在巽，复排乙在艮，不能混用。"
    );
    line(
      box,
      "p",
      "当事人只说 2001 年曾有提拔意向，最终未成。立春前庚辰、立春后辛巳，辰、巳都落巽，均冲动本人乾宫。只有沿用原书甲午月，才另见主管宫填实。两段对应同一件往事。"
    );
    line(
      box,
      "small",
      "W14 第 400–424 段，角色取法见 W09 第 3477–3479 段。冲填为事后复核，原文未给任命日期。"
    );
  };
  return box;
}
