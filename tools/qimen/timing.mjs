import { vacantBranches } from "./symbols.mjs";
import { BRANCH_CLASHES } from "../../shared/bazi/relations.ts";
import { wholePattern } from "./wholePattern.mjs";
import { palaceLabels, punishmentMeaning } from "../../shared/bazi/yinMarks.ts";
import { compass } from "../../shared/qimenFace.ts";
import { directionAnalysis } from "./directionTiming.mjs";
import { ganzhiFromIndex, ganzhiIndex } from "../../shared/bazi/constants.ts";
import {
  findSurroundingJie,
  lichunOfYear,
} from "../../shared/bazi/solarTerms.ts";
import { branchPalace, chart, palace, ring } from "./chart.mjs";
import { tombBranch } from "./tombReview.mjs";
import { moneyTiming } from "./moneyTiming.mjs";
import { isTimingPoint, rankGroupOf, loveGroupOf } from "./read.mjs";

const zone = 8 * 3600000;
const day = 86400000;
const first = Date.UTC(1901, 0, 1) - zone;
const limit = Date.UTC(2100, 0, 1) - zone;
const beijing = ms => new Date(ms + zone).toISOString().slice(0, -1);

// W09 ¶730、733–738、761。沿用阴盘四柱的时间界线，
// 不按定局的春节切年，不按中气切月，不把交节瞬间提前五分钟。
function bounds(at, unit) {
  if (unit === "year") {
    const y = new Date(at).getUTCFullYear();
    const year = at < lichunOfYear(y) ? y - 1 : y;
    return [lichunOfYear(year), lichunOfYear(year + 1)];
  }
  if (unit === "month") {
    const { prev, next } = findSurroundingJie(at);
    return [prev.utcMs, next.utcMs];
  }
  // W09 ¶723、761。阴盘子初 22:55，每两小时换时辰，固定北京时。
  const zi = (22 * 60 + 55) * 60000 - zone;
  const span = unit === "hour" ? day / 12 : day;
  const start = Math.floor((at - zi) / span) * span + zi;
  return [start, start + span];
}

// 会议查历与问事应期共用同一日界。输入为已经校验的北京时间戳。
export function yinpanDaySpan(at) {
  if (!Number.isFinite(at) || at < first || at >= limit)
    throw Error("超出历法范围");
  const [start, end] = bounds(at, "day");
  const label = t => beijing(t).slice(0, 16).replace("T", " ");
  return {
    start: start < first ? null : label(start),
    endExclusive: end >= limit ? null : label(end),
  };
}

const units = ["year", "month", "day", "hour"];

// 每个尺度都从问时原柱开始，按相同边界前后走。保留毫秒计算交集。
function* intervals(at, pillars, unit, step, forOverlap = false) {
  const pillar = pillars[units.indexOf(unit)];
  const origin = ganzhiIndex(pillar[0], pillar[1]);
  for (let i = 0; at >= first && at < limit; i++) {
    const [start, end] = bounds(at, unit);
    // 查交集或按固定周期逐段筛选时，调用方另核边界。直接查询仍要求完整区间。
    if (!forOverlap && (start < first || end > limit)) return;
    const { stem, branch } = ganzhiFromIndex(origin + step * i);
    yield { pillar: stem + branch, branch, start, end, current: i === 0 };
    at = step === 1 ? end : start - 1;
  }
}

// W09 ¶3668–3669 第一批货回报为亥月亥日。只取本宫同一地支的
// 交集，保留问时所在的交集，不把亥月戌日或整段交节日算作同支。
function sameBranchPeriods(at, pillars, unit, step, fills) {
  const other = unit === "month" ? "day" : "month";
  const matches = [];
  if (!fills.length) return matches;
  const last = fills[fills.length - 1];
  for (const p of intervals(at, pillars, other, step, true)) {
    if (step === 1 ? p.start >= last.end : p.end <= last.start) break;
    for (const f of fills) {
      if (f.branch !== p.branch) continue;
      const start = Math.max(f.start, p.start);
      const end = Math.min(f.end, p.end);
      if (start >= end) continue;
      matches.push({
        month: unit === "month" ? f.pillar : p.pillar,
        day: unit === "day" ? f.pillar : p.pillar,
        start: beijing(start),
        endExclusive: beijing(end),
        current: start <= at && at < end,
      });
    }
  }
  return matches;
}

// W09 ¶3152、3163。巽生离而离空，转乾后与巽相对。
// 两组各取最近数段，年支冲实原宫和转后两宫相对不能互换。
function compareLoveYears(at, pillars, step, count, { self, moved, partner }) {
  const rows = [];
  let original = 0,
    turned = 0;
  for (const p of intervals(at, pillars, "year", step)) {
    const n = branchPalace(p.branch);
    let trigger;
    if (n === 10 - self && original < count) {
      original++;
      trigger = p.branch + "冲实本人原宫" + palace(self);
    } else if (n === moved && turned < count) {
      turned++;
      trigger =
        p.branch +
        "临转入宫" +
        palace(moved) +
        "，与伴侣原宫" +
        palace(partner) +
        "相对";
    } else continue;
    rows.push({
      pillar: p.pillar,
      current: p.current,
      start: beijing(p.start),
      endExclusive: beijing(p.end),
      trigger,
    });
    if (original === count && turned === count) break;
  }
  return rows;
}

// W09 ¶3163 只谈三年。用立春起点核年份，不能按行号或仅按干支套用。
function loveYearEvidence(c, { self, moved, partner }, rows) {
  if (
    !/^2005-11-18T09:(10|45|50)(?::00)?$/.test(c.time) ||
    c.pillars.join("") !== "乙酉丁亥丙午癸巳" ||
    c.dun !== "阴" ||
    c.ju !== 7 ||
    self !== 9 ||
    moved !== 6 ||
    partner !== 4
  )
    return "";
  for (const row of rows) {
    const year = Number(row.start.slice(0, 4));
    row.source =
      year === 2006 || year === 2007
        ? "原断 · 认为这一年难成"
        : year === 2008
          ? "原断 · 认为有机会，未见成婚回访"
          : "历法推算 · 原断未提此年";
  }
  return (
    "原例对读 · W09 第 3158–3163 段中，来问者答“十一”只核对了往事。2006 至 2008 年是当时对未来的判断，未见后续婚讯。" +
    "W09 第 3121、3140 段分别记 09:10、09:45，W21 第 1019 段记 09:50，均为癸巳时阴七局。W24 第 3277 段和 W32 第 3170 段记 10:56 仍写癸巳，按本法 10:55 已换甲午时阴八局，分开复核。"
  );
}

// 分角色给出可回查的依据。同一地支在不同问题里指向不同对象。
function explain(point, c, unit, fill, opposite) {
  const cell = c.cells[point.n];
  if (point.topic === "money") {
    const flow = moneyTiming(c);
    if (!flow.eligible || point.n !== flow.n)
      throw Error("请重新核对资金与生门所在宫");
    // 每组各取最近一段。回看时仍按公历先后排列，避免把查询方向读成事件顺序。
    if (fill.length && opposite.length) {
      const a = fill[0],
        b = opposite[0];
      const suffix = { year: "年", month: "月", day: "日", hour: "时" }[unit];
      const describe = (z, kind) =>
        z.pillar + suffix + (z.current ? "（当期）" : "") + kind;
      const filled = describe(a, "填实"),
        moved = describe(b, cell.void ? "冲实" : "冲动");
      const pair = a.start < b.start ? [filled, moved] : [moved, filled];
      flow.analysis.push(
        `两组各取最近一段，按日历先后为${pair[0]}、${pair[1]}。王氏认为填实的力量较强，冲的力量较弱（W21 ¶84）。不能据此认定哪一段收款。`
      );
    }
    if (opposite.some(z => tombBranch(c, point.n, z.branch)))
      flow.analysis.push(
        "另参《神奇之门》第952段，按地支区别对宫与冲墓。只作对照，不增收款时段，也不解除原宫限制。"
      );
    return flow.analysis;
  }
  const jobSource = {
    delegate: "六亲代问",
    solo: "自占",
    present: "面测",
    remote: "遥测",
  };
  const reason = {
    self:
      point.topic === "job"
        ? `本次按${jobSource[point.jobSource]}确定求职者，只看求职者原宫的节月冲填，不能据此定下录用日期（W09 ¶3466、3472）。`
        : point.topic === "love"
          ? "问当事人何时有变化，按当事人原宫取期。若专问另一方，请切换对象（W02 ¶136、149）。"
          : point.rankTaiyinExample && unit === "year"
            ? "当事人原宫在离九，临太阴。原书另有太阴被冲的职级例（W09 ¶3478、4546–4571）。例中问的是2007年工作变化，答复另谈2008年职权。按盘复核，次年立春后子支冲离，时干岗位也在对宫坎一。原文未指明是哪一次冲，也未记录实际晋升结果。不能把子年当作升职年份。"
            : `问当事人职级，本次看${point.palace}宫，${point.fill}填实，${point.opposite}${cell.void ? "冲实" : "冲动"}。原书的子年填坎只指该例（W09 ¶3961）。`,
    post: "问岗位何时变动，取时干原宫。原书举坤宫填实的调动例，升职另核（W09 ¶3517–3518）。",
    boss: "年干代表上级，冲填只对照上级的动向，不能替代本人的职级变化（W09 ¶3483、3517）。",
    peer: "月干对照同级或直属主管。原书例中以酉月填兑看接替者，只有问接替时才须核实此人是否参与竞争（W09 ¶3479、4014）。",
    partner:
      "专问另一方的动向，按另一方原宫取期。问双方何时能成，不能只凭某一方的日期（W02 ¶136、149）。",
    goods:
      "按时干原宫看这一批货的动静。后续批次另查翻宫，不能按候选先后给每批货排日期（W09 ¶3664–3669）。",
  };
  const notes =
    point.kind === "seat"
      ? directionAnalysis(c, point, unit)
      : [
          "取" +
            point.stem +
            (point.stem === "甲" ? "随值符" : "") +
            "。" +
            reason[point.kind],
        ];
  notes.push(
    `本宫填实的提示较强，对宫${cell.void ? "冲实" : "冲动"}的提示较弱。时段先后不代表成败（W21 ¶84，W26 ¶451）。`
  );
  if (point.topic === "rank" && point.kind === "self" && cell.void)
    notes.push(
      `本次看${point.role}的职级，原宫${point.palace}逢空。先核实在职状态，有无离任或退休安排。不能据此断定离职，也不能把冲实当成升职（W09 ¶3477、3485）。`
    );
  if (point.topic === "rank") {
    const marks = palaceLabels(point.n, cell, c.chief);
    if (point.kind !== "post" && marks.length)
      notes.push(
        point.palace +
          "宫见" +
          marks.join("、") +
          "，不计助力。刑墓只归所标天干。"
      );
    if (opposite.some(z => tombBranch(c, point.n, z.branch)))
      notes.push(
        "另参《神奇之门》第952段，地支到对宫与六冲墓支分列。不能据此认定已经出墓、解除四害或获任命。"
      );
  }
  if (point.topic === "job") {
    notes.push(
      "原书面测例以未、申月填坤回看离职，以丑、寅月填对宫艮看求职。本次按求职者的原宫推算节月（W09 ¶4260、4264）。"
    );
    if (!point.jobFaceSelf)
      notes.push(
        "这里合用人物定位和面测例的取期方法，原书此例没有直接验证这种问法。"
      );
    // 取方和取期都从求职者原宫出发。书中举门迫、击刑，本盘另核实务四害。
    const marks = palaceLabels(point.n, cell, c.chief);
    let location = "求职地利 · " + point.palace + "宫对应" + compass[point.n];
    if (marks.length) {
      const other = ring.filter(
        n => !palaceLabels(n, c.cells[n], c.chief).length
      );
      location += "，本盘见" + marks.join("、") + "，不直接取该方。";
      location += other.length
        ? "另列未见四害的方位供核查，不分先后（" +
          other.map(n => compass[n]).join("、") +
          "）。"
        : "本盘没有未见四害的方位。";
    } else location += "，本盘原宫未见四害，此方仅供核查。";
    notes.push(
      location +
        "W09 第 3467 段举门迫、击刑等情况，本盘另查空亡和入墓。刑墓只归所标天干。换方或转宫不改求职者原宫的节月冲填。"
    );
  }
  // W21 ¶1285–1306 另谈子、丑、寅，未说明取法。原宫冲填不能穷尽所有月份。
  if (unit === "month" && point.topic === "love")
    notes.push(
      "这里只列所选对象原宫的冲填，不能排除其他月份，也不能据此断定分合。"
    );
  if (unit === "year" && point.loveContrast) {
    const { self, moved, partner } = point.loveContrast;
    notes.push(
      `对方原在${palace(partner)}宫，生本人${palace(self)}宫。本人逢空转入${palace(moved)}宫，转后与对方原宫相冲（W09 ¶3152）。`,
      "合看两人的年份时，先分清年支冲实本人原宫，还是年支到了转入宫。两者不能互换，也不能用来断定分合（W09 ¶3163）。"
    );
  }
  if (point.topic === "rank" && point.kind === "post") {
    const marks = palaceLabels(point.n, cell, c.chief);
    if (marks.length)
      notes.push(
        `岗位原宫受限，${point.palace}宫见${marks.join("、")}。冲填只核对岗位动向，不据此判定调任顺利或职级提高。`
      );
  }
  if (point.opposed && (fill.length || opposite.length))
    notes.push(
      "对宫另有取期对象。一方填实，另一方逢冲，同一时段只算一条时间线索，分别回看各自原宫。"
    );
  if (point.shared)
    notes.push("多个角色同宫，冲填时段相同，只算一组时间线索。");
  if (cell.void && cell.horse)
    notes.push(
      "原宫既逢空亡又临马星。空亡有迟象，马星主动、主快，两者并见不推算固定提前或延期天数（W21 ¶84，W02 ¶42）。"
    );
  else if (cell.void)
    notes.push(
      "原宫空亡，本宫支到为填实，对宫支到可看冲实。另有迟象，不能把转宫步数当作推迟的天数（W09 ¶4157，W21 ¶82–84）。"
    );
  else if (cell.horse)
    notes.push(
      point.topic === "job"
        ? "原宫临马星，有动得较快的提示，不换算具体天数（W02 ¶42）。"
        : "原宫临马星，有动得较快的提示，仍按所问跨度选年月或日时（W02 ¶42）。"
    );
  if (point.kind === "goods" && ["month", "day"].includes(unit))
    notes.push(
      "另查所列填实段中节月与日同支的部分。原书有亥月亥日启运的回报，仅供核对，不限定只有同支日才会动（W09 ¶3668）。"
    );
  return notes;
}

// W09 ¶4240–4266。原书的离职月份、求职期限和年支异文都不改节月候选。
function jobVariant(c, point, direction) {
  if (
    !point.jobFaceSelf ||
    !/^2007-01-08T11:52(?::00)?$/.test(c.time) ||
    point.stem !== "壬" ||
    point.n !== 2
  )
    return "";
  const marks = palaceLabels(2, c.cells[2], c.chief);
  if (!marks.includes("己击刑") || !marks.includes("甲入墓"))
    return "复排与书例的坤宫标记不符，暂不对照。";
  const { next } = findSurroundingJie(Date.parse("2007-03-06T00:00+08:00"));
  return (
    "W09 ¶4240–4266。书中说坤宫入墓、击刑。按本盘复核，值符甲入墓、地盘寄干己击刑，两项都不归日干壬。" +
    (direction === "past"
      ? "书中说的去年离职，按问时往前查 2006 年未、申月填坤。没有确切离职日。"
      : "往后看的 2007 年未、申月不能当作书中回顾的去年离职月份。") +
    "书中以丑、寅月填艮对照求职，另说“3月6日之前”。寅月止于" +
    next.name +
    "交节时刻 " +
    beijing(next.utcMs).replace("T", " ") +
    "，与原话的期限分开。未记实际录用结果。" +
    "书末另谈 2008、2009 年，却并列丑、寅年。按各年立春后分别为子、丑，保留异文，不据此推录用年份。"
  );
}

// W09 ¶4260、4264。整节月仍供双向查阅，单独标记问前离职和从问时起求职的部分。
function jobPeriods(at, direction, fill, opposite) {
  const past = direction === "past";
  const asked = beijing(at);
  return (past ? fill : opposite)
    .map(({ pillar, start, endExclusive }) => ({
      pillar,
      start: !past && start < asked ? asked : start,
      endExclusive: past && endExclusive > asked ? asked : endExclusive,
    }))
    .filter(row => row.start < row.endExclusive);
}

// 用户实务。六冲只取本次求测的时支，和用神原宫的冲填分开，不另排日期。
function originalHourClash(c, point) {
  const hour = c.pillars[3][1];
  const [a, b] = BRANCH_CLASHES.find(pair => pair.includes(hour));
  const branch = a === hour ? b : a;
  // W09 ¶1030–1032。双支同宫时，本宫填实支与本旬实际落空的支要分列。
  const vacant = c.cells[point.n].void ? vacantBranches(c, point.n) : "";
  const fill = vacant
    ? point.palace +
      "宫空亡，" +
      point.fill +
      "填实。本宫旬空为" +
      [...vacant].join("、") +
      "。"
    : "";
  return {
    hour,
    branch,
    vacant,
    note:
      "用户实务 · 原问" +
      hour +
      "时，" +
      branch +
      "冲" +
      hour +
      "。" +
      fill +
      "只在已有冲填时段中标出重合，不另定日期。",
  };
}

// W02 ¶42、149，W03 ¶19–21。问事对象由调用者明确选择。
// 两个方向都包含查询当期，同宫填和对宫冲分别取最近的 count 段。
export function timingWindows(time, point, options) {
  const { unit, direction, count } = options ?? {};
  if (
    !units.includes(unit) ||
    !["future", "past"].includes(direction) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 6
  )
    throw Error("请选择年、节月、日或时辰，过去或将来，每项查看一至六段");
  if (!isTimingPoint(time, point)) throw Error("请重新选择本次阴盘的应期对象");

  if (point.topic === "job" && unit !== "month")
    throw Error("求职应期只按节月查看");
  const c = chart(time, "yinpan");
  const cell = c.cells[point.n];
  const step = direction === "future" ? 1 : -1;
  const at = Date.parse(time + "+08:00");
  const fill = [],
    opposite = [],
    fills = [];
  let current;
  for (const p of intervals(at, c.pillars, unit, step)) {
    const n = branchPalace(p.branch);
    const row = {
      pillar: p.pillar,
      branch: p.branch,
      start: beijing(p.start),
      endExclusive: beijing(p.end),
      current: p.current,
      trigger: "",
    };
    if (p.current) current = row;
    if (n === point.n && fill.length < count) {
      row.trigger = p.branch + "填实" + point.palace + "宫";
      fill.push(row);
      fills.push(p);
    }
    if (n === 10 - point.n && opposite.length < count) {
      row.trigger =
        p.branch +
        "临" +
        palace(n) +
        "，" +
        (cell.void ? "冲实" : "冲动") +
        point.palace +
        "宫";
      if (unit === "year" && point.kind === "partner" && point.loveContrast)
        row.trigger += "（本人因空亡转宫后与对方原宫对冲）";
      if (point.topic === "money" || point.topic === "rank") {
        const note = tombBranch(c, point.n, p.branch);
        if (note) row.trigger += " · " + note;
      }
      opposite.push(row);
    }
    if (fill.length === count && opposite.length === count) break;
  }
  if (!current) throw Error("查询当期跨出 1901 至 2099 年，无法给出完整区间");
  const contrast =
    unit === "year" && point.loveContrast
      ? compareLoveYears(at, c.pillars, step, count, point.loveContrast)
      : null;
  // 书例校勘单列，不混入本盘的刑墓判断。
  const variant =
    point.topic === "rank" &&
    unit === "month" &&
    point.kind === "self" &&
    point.stem === "己" &&
    point.n === 6 &&
    cell.void &&
    cell.sky[0] === "己" &&
    cell.ground[0] === "戊"
      ? "原例对照 · W09 第4157–4164段以辰巳冲乾、戌亥填乾看工作机会。书例兼论入墓，未指明哪一干。第1024段列戊入乾墓，第十讲不取戊墓，己加戊只按本盘原有标记核对。原例没有后续任命记录。"
      : point.topic === "job"
        ? jobVariant(c, point, direction)
        : "";
  const analysis = explain(point, c, unit, fill, opposite);
  if (contrast && direction === "future") {
    // 同一立春年在原宫、双方对照和合表中沿用同一出处。
    const source = loveYearEvidence(c, point.loveContrast, [
      ...contrast,
      ...fill,
      ...opposite,
    ]);
    if (source) analysis.push(source);
  }
  const meaning = punishmentMeaning(point.n, cell);
  if (meaning) analysis.push(meaning);
  if (
    contrast?.some(a =>
      opposite.some(
        b => a.start === b.start && a.endExclusive === b.endExclusive
      )
    )
  )
    analysis.push(
      "两人流年对照与当前对象的对宫年份有重合，重复列出只为方便回查，不另计一次。"
    );
  // W21 ¶77 分整局与单星、单门。仅星门同伏或同反时补充全局快慢。
  const pattern = wholePattern(c);
  if (pattern)
    analysis.push(
      `星门全${pattern}，事情进展偏${pattern === "伏吟" ? "慢" : "快"}（W22 ¶1168–1169、W15 ¶2000–2001 同文）。` +
        ((cell.horse && pattern === "伏吟") || (cell.void && pattern === "反吟")
          ? "原宫与全局快慢并见，不能据此定谁先谁后。"
          : "") +
        "快慢只作参考，不代表事情能办成，不改原宫冲填，也不换算具体天数。"
    );
  if (cell.void)
    analysis.push(
      `这里看时间地支怎样冲实${point.palace}宫。原宫还在空亡时，不能反过来断它主动冲对方（王氏收课，Z-V34 27:03–27:48）。`
    );
  const warning =
    fill.length < count ||
    opposite.length < count ||
    (contrast && contrast.length < 2 * count)
      ? "已到历法边界，仅列出 1901 至 2099 年内的完整区间。"
      : "";
  const overlaps =
    point.kind === "goods" && ["month", "day"].includes(unit)
      ? sameBranchPeriods(at, c.pillars, unit, step, fills)
      : [];
  return {
    unit,
    direction,
    current,
    fill,
    opposite,
    warning,
    analysis,
    ...(direction === "future" && { hourClash: originalHourClash(c, point) }),
    ...(point.topic === "job" && {
      jobPeriods: jobPeriods(at, direction, fill, opposite),
    }),
    ...(variant ? { variant } : {}),
    contrast,
    oppositeLabel: cell.void ? "对宫冲实" : "对宫冲动",
    overlaps,
  };
}

// W09 ¶3661–3669、W21 ¶1184–1195。同批只核所属宫，不按日期给批次排序。
export function shipmentMonths(time, point) {
  if (
    !isTimingPoint(time, point) ||
    point.kind !== "goods" ||
    point.topic !== "goods"
  )
    throw Error("请先选择本次阴盘的单项产品");
  const c = chart(time, "yinpan");
  return { c, cycles: forwardMonths(c) };
}

// 从问时所在节月起，止于一个地支周期或历法边界。
export function forwardMonths(c) {
  const time = c.time;
  // 原盘已校验北京时间，既可到分钟，也可到秒。交节当分钟不截秒。
  const at = Date.parse(time + "+08:00");
  const cycles = [];
  // 小寒前的首段可能从上年开始。略过残段，但仍占用十二个月中的一段。
  let remaining = 12;
  for (const p of intervals(at, c.pillars, "month", 1, true)) {
    if (p.start >= first && p.end <= limit)
      cycles.push({
        n: branchPalace(p.branch),
        pillar: p.pillar,
        current: p.current,
        start: beijing(p.start),
        endExclusive: beijing(p.end),
      });
    if (--remaining === 0) break;
  }
  return cycles;
}

// W09 ¶3517–3518、4157–4164、4191。比较相同时间的不同对象，不以出现次数定结果。
export function rankSchedule(time, point, options) {
  const points = rankGroupOf(point);
  if (!points || !isTimingPoint(time, point))
    throw Error("请重新选择本次升迁问事对象");
  return roleSchedule(time, points, options);
}

// W02 ¶136、149，W09 ¶3152、3163、3174。只并排比较各自原宫的冲填，转后相对仍在异例另查。
export function loveSchedule(time, point, options) {
  const points = loveGroupOf(point);
  if (!points || !isTimingPoint(time, point))
    throw Error("请重新选择本次感情问事对象");
  return roleSchedule(time, points, options);
}

function roleSchedule(time, points, options) {
  const groups = new Map();
  for (const role of points) {
    const result = timingWindows(time, role, options);
    for (const [rows, action] of [
      [result.fill, "填实"],
      [result.opposite, result.oppositeLabel.replace(/^对宫/, "")],
    ]) {
      for (const { pillar, start, endExclusive, current, source } of rows) {
        let item = groups.get(start);
        if (!item) {
          item = { pillar, start, endExclusive, current, roles: [] };
          if (source) item.source = source;
          groups.set(start, item);
        }
        item.roles.push({ point: role, action });
      }
    }
  }
  const sorted = [...groups.values()].sort((a, b) =>
    a.start.localeCompare(b.start)
  );
  return options.direction === "past" ? sorted.reverse() : sorted;
}

// W09 ¶1523。坤宫本宫支有未、申，时旬所空的两支另查。
// 判决进展是实务观察项。只查问事原盘，不把转看宫或手选盘带入。
export function kunFillWindows(time) {
  const c = chart(time, "yinpan");
  if (!c.cells[2].void) return null;
  const at = Date.parse(time + "+08:00");
  const windows = [];
  for (const unit of ["year", "month"]) {
    const pending = new Set(["未", "申"]);
    for (const p of intervals(at, c.pillars, unit, 1, true)) {
      if (!pending.delete(p.branch)) continue;
      if (p.start >= first && p.end <= limit)
        windows.push({
          unit,
          pillar: p.pillar,
          branch: p.branch,
          current: p.current,
          start: beijing(p.start),
          endExclusive: beijing(p.end),
        });
      if (!pending.size) break;
    }
  }
  return ["未", "申"].map(branch => {
    const pick = unit =>
      windows.find(p => p.branch === branch && p.unit === unit);
    const year = pick("year"),
      month = pick("month");
    return {
      branch,
      year,
      month,
      overlap: !!(
        year &&
        month &&
        year.start < month.endExclusive &&
        month.start < year.endExclusive
      ),
    };
  });
}

// W04 ¶343。日月代表的双方看原宫冲填，按问时起一轮，不按转看宫定期。
export function disputeMovements(time, unit) {
  if (!["year", "month"].includes(unit)) throw Error("请选择流年或节月");
  const c = chart(time, "yinpan");
  const at = Date.parse(time + "+08:00");
  const anchors = [2, 1].map(i => c.locate(c.pillars[i][0]));
  const rows = [];
  let count = 0;
  for (const p of intervals(at, c.pillars, unit, 1, true)) {
    if (count++ === 12) break;
    if (p.start < first || p.end > limit) continue;
    const n = branchPalace(p.branch);
    const hits = [];
    for (const [side, base] of anchors.entries()) {
      const kind =
        n === base
          ? "填实"
          : n === 10 - base
            ? c.cells[base].void
              ? "冲实"
              : "冲动"
            : null;
      if (kind) hits.push({ side, base, kind });
    }
    if (hits.length)
      rows.push({
        unit,
        hits,
        pillar: p.pillar,
        current: p.current,
        start: beijing(p.start),
        endExclusive: beijing(p.end),
      });
  }
  return rows;
}
