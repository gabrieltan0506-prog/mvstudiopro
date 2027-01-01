import {
  withEarthGods,
  excludedEarthGod,
  excludedElectionGod,
} from "./electionGods.mjs";
import { electionHour } from "./electionHour.mjs";
import { electionDirection, restRestriction } from "./doorDirections.mjs";
import { doorPhase, starPhase } from "../../shared/qimenInk.ts";
import { combinationBlocks, electionPatternIssue } from "./combinations.mjs";
import { marksAt, palaceHarms } from "../../shared/bazi/yinMarks.ts";
import {
  controls,
  generates,
  stemYinYang,
  STEM_ELEMENT,
} from "../../shared/bazi/constants.ts";
import { pairUses } from "./layoutPairs.mjs";
import { patternConditions } from "./patternConditions.mjs";
import { chart, manualChart, branchPalace, ring } from "./chart.mjs";
import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";

// 限本人自问。日、时按发问局的地支定位，不能用后排的时局替换（W01 ¶117–120，W09 ¶1523、5510）。
export const electionTopics = {
  work: "工作、休闲、贵人缘与姻缘",
  launch: "开店营业",
  business: "经营与出资核对",
};
// 用户实务。只在显式查询时使用普通通则，避免扩大人生指引日期表的收录范围。
export const projectTopics = Object.freeze({
  signing: "签约",
  projectStart: "项目启动",
});
// 王氏原书 W09 ¶516、917、1523，后天方位。用事取其目标宫方位，不把图上的左、右当作东西方向的现场坐标。
const directions = [
  "",
  "正北",
  "西南",
  "正东",
  "东南",
  "中央",
  "西北",
  "正西",
  "东北",
  "正南",
];
// 本次逐盘审定独立留档。只确认这一盘的时、方，事项按 W15 ¶1909 / W22 ¶1077 限于投资洽谈。
// 逐盘审定独立于按规则入选，不能倒推为开业或收款。
const approvals = [
  {
    date: "2026-12-28",
    start: "12:55",
    end: "14:55",
    pillars: "丙午 庚子 丙子 乙未",
    n: 8,
    door: "开",
    sky: "戊",
    ground: "丙",
    star: "蓬",
    god: "玄武",
    pattern: "青龙回首",
    topic: "business",
    name: "洽谈投资项目、核对出资条件",
  },
];
function reviewedFor(date, start, end, board) {
  if (board.exclusions.length) return [];
  return approvals.flatMap(a => {
    if (
      a.date !== date ||
      start < a.start ||
      end > a.end ||
      a.pillars !== board.pillars.join(" ")
    )
      return [];
    const cell = board.cells[a.n];
    if (
      !cell?.pass ||
      !electionDirection(cell) ||
      electionPatternIssue(cell, board.pillars) ||
      !["door", "sky", "ground", "star", "god"].every(k => cell[k] === a[k])
    )
      return [];
    return [
      {
        topic: a.topic,
        n: a.n,
        name: a.name,
        direction: cell.direction,
        pattern: a.pattern,
        source: "逐盘审定",
      },
    ];
  });
}

const gates = ["休", "生", "开"];
const timeText = m =>
  String(Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");
const zone = 480 * 60000;
const civilDay = 86400000;

// 天地盘主干和寄干同查刑墓，值符甲另查。格局配对仍按天地盘次序。
export function room(v, board) {
  return assessRoom(v, board, false);
}
function assessRoom(v, board, earthOnly) {
  const { chief } = board;
  const blocks = combinationBlocks(v, board);
  const n = v.n;
  const details = palaceHarms(n, v, chief);
  const harms = [...new Set(details.map(item => item.mark))];
  const labels = [
    ...new Set(
      details.map(({ mark, stem }) =>
        ["击刑", "入墓"].includes(mark) ? stem + mark : mark
      )
    ),
  ];
  // 腾蛇只影响它所在的宫，不作整局禁用，也不把八神计入四害。
  const snake = !earthOnly && excludedElectionGod(v.god) === "腾蛇";
  const status =
    v.door === "景"
      ? "中性"
      : !gates.includes(v.door)
        ? "不取"
        : snake
          ? "腾蛇不取"
          : harms.length
            ? "有四害"
            : blocks.length
              ? "格局不取"
              : "三门无害";
  return {
    ...v,
    harms,
    labels,
    blocks,
    direction: directions[n],
    status,
    pass: gates.includes(v.door) && !harms.length && !snake && !blocks.length,
  };
}

// 现场布局与按时择吉共用整局禁项、宫位和门方，不在这里评定择吉事项。
export function boardExclusions(c) {
  if (c.method !== "yinpan") throw Error("宫位复核仅用于道家阴盘");
  // 整局禁用，星、门有一种伏吟或反吟即止。不能改动问事、应期和生时盘的读法。
  const exclusions = c.patterns.filter(x => /伏吟|反吟/.test(x));
  // 《遁甲演义》五不遇时，时干克日干且阴阳相同。按实际干支判断，不只列十个示例。
  const dayStem = c.pillars[2][0],
    hourStem = c.pillars[3][0];
  if (
    stemYinYang(hourStem) === stemYinYang(dayStem) &&
    controls(STEM_ELEMENT[hourStem], STEM_ELEMENT[dayStem])
  )
    exclusions.push("五不遇时");
  return exclusions;
}

export function boardEvidence(c) {
  return assessBoard(c, false);
}
function assessBoard(c, earthOnly) {
  const exclusions = boardExclusions(c);
  const cells = Object.fromEntries(
    Object.values(c.cells).map(v => [v.n, assessRoom(v, c, earthOnly)])
  );
  const [year, month, day, hour] = c.pillars.map(p => c.locate(p[0]));
  const doors = gates.map(door =>
    Object.values(cells).find(v => v.door === door)
  );
  return {
    pillars: c.pillars,
    ju: c.ju,
    dun: c.dun,
    center: c.center,
    chief: c.chief,
    gate: c.gate,
    patterns: c.patterns,
    exclusions,
    day,
    hour,
    year,
    month,
    doors,
    cells,
  };
}

// 逐日审定的例外仅用于普通择吉，不能污染问事、现场或其他年份。
const excludedDates = new Set(["2027-01-05"]);
export function electionDateExclusion(date) {
  return excludedDates.has(date) ? "此日已审定不取" : "";
}

// 在同类事项定位后，另核取用宫的正向组合。只临吉门或门宫相生不够。
const favorable = [
  "天遁",
  "地遁",
  "人遁",
  "真诈",
  "休诈",
  "重诈",
  "三奇之灵（吉道清灵）",
];
export function goodPattern(c, target) {
  return favorablePattern(withEarthGods(c), target);
}
// 实务裁定仅用于催运纳吉。自选布局仍按原九组，寄干只查限制，不补主格。
export function electionMainPair(target) {
  if (
    !["休", "生", "开"].includes(target.door) ||
    target.pressure ||
    target.harms?.includes("入墓")
  )
    return;
  const key = target.sky[0] + target.ground[0];
  if (key === "丁乙")
    return {
      name: "天运昌气",
      ref: "《奇门旨归》卷三、《奇门法窍》卷六，逢吉门。W35 ¶500 另名玉女奇生",
    };
  if (key === "丁丙") return { name: "星随月转", ref: "W35 ¶514、W36 ¶500" };
  const pair = pairUses[key];
  if (pair) return { name: pair[0], ref: "W35 ¶" + pair[3] };
}
function favorablePattern(c, target) {
  const hits = patternConditions(c, target.n);
  // 保留兼格供小字标注，未兼成诈遁的十种主格也可独立过格局一关。
  return (
    favorable.map(name => hits.find(v => v.name === name)).find(Boolean) ??
    electionMainPair(target)
  );
}

// 外部传入的盘一律按原时复排。自选局即便与原局同局数，也没有原局的定局四数。
export function originalElectionChart(c) {
  if (c?.manual) throw Error("择吉不能使用自选局");
  return checkedQuestionChart(c);
}

// 现场可自选局数，但遁、四柱和八宫仍由问时决定。复核后只使用新盘。
export function checkedQuestionChart(c) {
  if (c?.method !== "yinpan") throw Error("择日复核仅用于道家阴盘");
  if (c.purpose !== "question" || typeof c.time !== "string" || !c.time.trim())
    throw Error("择吉需要起问或复核时刻，不能直接用生时盘。");
  const original =
    c.manual === true ? manualChart(c.time, c.ju) : chart(c.time);
  if (
    typeof c.locate !== "function" ||
    ["ju", "sum", "dun", "chief", "gate", "center", "head", "term"].some(
      key => c[key] !== original[key]
    ) ||
    ["four", "pillars", "patterns"].some(
      key =>
        !Array.isArray(c[key]) ||
        c[key].length !== original[key].length ||
        original[key].some((v, i) => c[key][i] !== v)
    ) ||
    ring.some(
      n =>
        c.cells?.[n]?.shiftedOuter !== undefined ||
        Object.entries(original.cells[n]).some(
          ([key, v]) => c.cells?.[n]?.[key] !== v
        )
    )
  )
    throw Error("盘面与原问时间不符，请重新起局");
  return original;
}

export function electionEvidence(c) {
  return evaluateQuestion(originalElectionChart(c));
}

// 仅向内部对照页返回逐事项差别，不产生可供选印的时段或人工核准项。
export function compareElectionGods(time, topic) {
  const project = Object.hasOwn(projectTopics, topic) ? topic : undefined;
  if (
    typeof time !== "string" ||
    (!project && !Object.hasOwn(electionTopics, topic))
  )
    throw Error("请用奇门催运纳吉的时刻和事项复核八神。");
  const c = chart(time, "yinpan");
  if (!periodEnd(time)) return [];
  const sky = evaluateQuestion(c, "sky", project);
  if (sky.exclusions.length) return [];
  const other = withEarthGods(c);
  const earth = evaluateQuestion(other, "earth", project);
  const facts = (board, item) => ({
    god: board.cells[item.n].god,
    pass: item.pass,
    pattern: item.pattern,
    reason: item.reason,
  });
  return sky.cases.flatMap(item => {
    if (item.topic !== topic) return [];
    const { name, n, direction } = item;
    const match = earth.cases.find(
      v => v.topic === topic && v.n === n && v.name === name
    );
    if (!match) throw Error("两盘事项或取用方不一致，请重新核对。");
    if (!item.pass && !match.pass) return [];
    if (sky.cells[n].god === earth.cells[n].god) return [];
    return [
      {
        name,
        n,
        direction,
        head: c.head,
        sky: facts(sky, item),
        earth: facts(earth, match),
        center: c.head === c.center,
      },
    ];
  });
}

// 只描述本宫。手填开业的整局、时神和禁日另列，不能遮掉这里的限制。
export function electionRoomLimit(v, compareOnly = false) {
  if (v.pass) return "";
  const limits = [...v.labels, ...v.blocks];
  const sky =
      compareOnly === "earth"
        ? excludedEarthGod(v.god)
        : excludedElectionGod(v.god),
    earth = compareOnly ? "" : excludedEarthGod(v.earthGod);
  if (sky && sky === earth) limits.unshift("天地盘临" + sky);
  else {
    if (earth) limits.unshift("地盘临" + earth);
    if (sky) limits.unshift((compareOnly ? "" : "天盘") + "临" + sky);
  }
  return v.name + v.door + "门" + limits.join("、");
}

// 整局、时神和审定日期单独处理。按同一顺序取各事项自身的限制。
function itemLimit(target, { fit, pattern, issue, pending, compareOnly }) {
  if (!target.pass) return electionRoomLimit(target, compareOnly);
  if (fit && !electionDirection(target))
    return (
      restRestriction(target) ||
      (controls(target.phase, doorPhase[target.door])
        ? target.direction +
          target.phase +
          "克" +
          target.door +
          "门" +
          doorPhase[target.door] +
          "，宫克门不取"
        : target.door + "门不取" + target.direction)
    );
  return issue || pending || (fit && !pattern ? "缺少同宫好格局" : "");
}

const missedOpen = "时干未临开门";

// 手填开业按拟办盘复核。既要保留普通开店分项，也不能用宫内限制遮住主干禁格。
export function launchItemLimit(board, launch) {
  const gate = board.cells[launch.n];
  const issue = electionPatternIssue(gate, board.pillars);
  const reason =
    itemLimit(gate, { fit: launch.fit, pattern: launch.pattern, issue }) ||
    (launch.fit ? "" : missedOpen);
  return issue && issue !== reason ? reason + "，" + issue : reason;
}

// 日历内部只接收刚按当前时刻排出的原局，不重复排盘。
// 只核对书里有对应关系的子事项，不把通用象意、固定吉格或异业个案当作择吉依据。
function evaluateQuestion(c, compareOnly = false, project) {
  const earthOnly = compareOnly === "earth";
  const { cells, ...board } = assessBoard(c, earthOnly);
  const { exclusions, doors } = board;
  // 单盘仅供分源对照。实选保留原天盘与四害，另取地盘判格，两盘禁神只挡本方。
  const patternBoard = compareOnly ? c : withEarthGods(c);
  for (const cell of Object.values(cells)) {
    if (!compareOnly) cell.earthGod = patternBoard.cells[cell.n].god;
    if (!gates.includes(cell.door)) continue;
    const blocked = earthOnly
      ? excludedEarthGod(cell.god)
      : excludedElectionGod(cell.god) || excludedEarthGod(cell.earthGod);
    if (blocked) {
      cell.status = blocked + "不取";
      cell.pass = false;
    }
  }
  // 仅普通择吉按本段真实日、时支复核。共享问事盘、现场自选局仍沿用 boardEvidence。
  const hourGod = electionHour(c.pillars);
  if (hourGod.kind === "exclude") exclusions.push(hourGod.name);
  const dateExclusion = electionDateExclusion(c.time?.slice(0, 10));
  if (dateExclusion) exclusions.push(dateExclusion);
  const [year, month, hour] = [board.year, board.month, board.hour].map(
    n => cells[n]
  );
  const [rest, profit, open] = doors;
  const cases = [];
  function note(
    topic,
    name,
    target,
    source,
    fit,
    reason,
    pending = "",
    pattern = ""
  ) {
    // 普通择吉只查所往方。日干仍参加五不遇时、悖格等，不以本人宫作第二道筛选。
    const positive = pattern ? null : favorablePattern(patternBoard, target);
    const selectedPattern = pattern || positive?.name;
    const inRange = electionDirection(target);
    const issue = electionPatternIssue(target, board.pillars);
    const pass =
      !exclusions.length &&
      target.pass &&
      inRange &&
      !issue &&
      fit &&
      !pending &&
      !!selectedPattern;
    // 时神只增加一道限制，保留同宫已有的四害、方位和格局原因。
    const blocked = itemLimit(target, {
      fit,
      pattern: selectedPattern,
      issue,
      pending,
      compareOnly,
    });
    cases.push({
      topic,
      name,
      n: target.n,
      direction: target.direction,
      source: positive ? source + "、" + positive.ref : source,
      ...(selectedPattern && fit && { pattern: selectedPattern }),
      pass,
      fit,
      reason:
        hourGod.kind === "exclude" && blocked
          ? [...exclusions, blocked].join("、")
          : exclusions.join("、") || blocked || reason,
    });
  }
  if (project !== undefined) {
    if (!Object.hasOwn(projectTopics, project))
      throw Error("请核对奇门催运纳吉的项目事项。");
    for (const target of doors)
      note(
        project,
        projectTopics[project],
        target,
        "用户实务 · 奇门催运纳吉通则",
        true,
        "按实际所往方筛备选"
      );
    return { ...board, hourGod, cases, cells };
  }
  // W09 ¶3483 只用于区分年、月、时所代表的人，不把问事时的支持关系移入择吉。
  note("work", "向上级汇报", year, "W09 ¶3483", true, "年干宫取上级");
  const peerPending = month.sky[0] === "辛" && month.ground[0] === "戊";
  note(
    "work",
    "与直属主管或同事沟通",
    month,
    "W09 ¶3483",
    true,
    "月干宫取直属主管或同事",
    peerPending ? "辛加戊的同事沟通取法待核" : ""
  );
  note("work", "安排下属工作", hour, "W09 ¶3483", true, "时干宫取下属");
  note(
    "launch",
    "开店营业",
    open,
    "W24 ¶3565",
    hour.n === open.n,
    hour.n === open.n ? "时干临开门" : missedOpen
  );
  const hasCapital = profit.sky.includes("戊");
  const star = starPhase[profit.star];
  // 星与门的生克只核关系。格名取本宫主干，不能把寄戊当作天盘主戊。
  const starHelps =
    generates(star, doorPhase.生) || generates(doorPhase.生, star);
  note(
    "business",
    "经营中的资本与利润",
    profit,
    "W09 ¶3617",
    hasCapital,
    !hasCapital ? "戊与生门不同宫" : "戊与生门同宫，只作经营核算",
    "",
    hasCapital && starHelps ? electionMainPair(profit)?.name : ""
  );
  // 此处求见直接取休门，与按年干定位上级汇报分开。
  note("work", "预约拜见领导", rest, "W06 ¶58", true, "求见取休门");
  // 沿用逐盘核对的开门取方。两个用途都不据日期、海报或人工审定入选。
  // W22 ¶1078 的墓迫另外核地盘丙。只取主干，寄干仍参与全宫禁项。
  const headBack = open.sky[0] === "戊" && open.ground[0] === "丙";
  const buried = marksAt(open.n, open, "丙").includes("入墓");
  note(
    "business",
    "核对投资项目与出资条件",
    open,
    "W22 ¶1077–1078、974，W15 ¶1909–1910、1811（同文）",
    headBack && !open.pressure && !buried,
    !headBack
      ? "开门主干不合戊加丙"
      : buried || open.pressure
        ? "戊丙遇墓迫"
        : open.god === "玄武"
          ? "开门临玄武，只核出资条件，另查资料真伪"
          : "开门戊加丙，只核出资条件",
    "",
    "青龙回首"
  );
  // 开门临九地偏向缓进，同宫见天辅才取经营规划，不能泛用所有重诈。
  const plan =
    patternBoard.cells[open.n].god === "九地" &&
    open.star === "辅" &&
    open.sky[0] === "丁";
  note(
    "business",
    "细定经营方案、安排长期分工",
    open,
    "W09 ¶3454，W22 ¶980、1113，W15 ¶1817、1945",
    plan,
    !plan
      ? "未同时见开门、天辅、九地及丁奇"
      : "天辅临开门，丁奇乘九地，只看稳步经营",
    "",
    "重诈"
  );
  return { ...board, hourGod, cases, cells };
}

// 问时截段、整月和出图复核共用同一组交节及换时边界。复核只取第一段。
export function* dayPeriods(date, minute, project) {
  const dayMs = Date.parse(date + "T00:00Z");
  const terms = getSolarTermsOfYear(Number(date.slice(0, 4)))
    .map(t => ({
      name: t.name,
      minute: Math.ceil((t.utcMs + zone - dayMs) / 60000),
    }))
    .filter(t => t.minute > 0 && t.minute < 1375);

  for (let h = 0; h < 12; h++) {
    const from = Math.max(h * 120 - 65, minute);
    const end = h * 120 + 55;
    if (from >= end) continue;
    const bounds = [
      from,
      ...terms.map(t => t.minute).filter(t => t > from && t < end),
      end,
    ];
    for (let j = 0; j < bounds.length - 1; j++) {
      const at = timeText(bounds[j]);
      const actual = chart(date + "T" + at, "yinpan");
      const hour = actual.pillars[3];
      const board = evaluateQuestion(actual, false, project);
      yield {
        // 保留逐时起盘的原始边界，避免换行或拼册时把旧盘挂到别的日期。
        window: actual.time + "/" + timeText(bounds[j + 1]),
        start: at,
        endExclusive: timeText(bounds[j + 1]),
        hour,
        month: actual.pillars[1],
        term: actual.term,
        board,
        check: board.cases.filter(v => v.pass),
        reviewed: project
          ? []
          : reviewedFor(date, at, timeText(bounds[j + 1]), board),
      };
    }
  }
}

// 整分钟的布局筛选保留原分段键。按秒复核或实际动身须另取交节截止。
export function layoutEnd(time) {
  if (time.length !== 16 || time.slice(11) >= "22:55")
    return cutoff(time, true);
  const [h, m] = time.slice(11).split(":").map(Number);
  return dayPeriods(time.slice(0, 10), h * 60 + m).next().value?.endExclusive;
}

// 取第一个不可用的北京时间（不含）。节气在分内时不能把余下数秒当作前盘。
export function periodEnd(time) {
  return cutoff(time, false);
}

// 普通择吉在晚子时不排。布局可按实刻起局，子时跨日须标明次日和交节秒。
export function layoutWindow(time) {
  const end = cutoff(time, true);
  return (
    time.replace("T", " ") +
    "–" +
    (end < time.slice(11, 16) ? "次日" : "") +
    end +
    "（不含结束时刻）"
  );
}

// 逐时休门允许在同一个时辰内改填开局。按北京时间回到该时辰的起点，
// 若已经交节，只能从交节后首个可填的整秒起算。整月预选仍按原分段。
export function layoutTrialWindow(time) {
  const local = Date.parse(time + "Z");
  const start =
    Math.floor((local + 65 * 60000) / 7200000) * 7200000 - 65 * 60000;
  const lastTerm = getSolarTermsOfYear(Number(time.slice(0, 4)))
    .filter(t => t.utcMs + zone <= local)
    .at(-1);
  const first = Math.max(
    start,
    Date.UTC(1901, 0, 1),
    lastTerm ? Math.ceil(lastTerm.utcMs / 1000) * 1000 + zone : -Infinity
  );
  const stamp = new Date(first).toISOString().slice(0, 19).replace(/:00$/, "");
  return layoutWindow(stamp);
}

function cutoff(time, layout) {
  const [h, m, second = 0] = time.slice(11).split(":").map(Number);
  const minute = h * 60 + m;
  if (!layout && minute >= 1375) return undefined;
  const change = Math.floor((minute + 65) / 120) * 120 + 55;
  const end = time.startsWith("2099-12-31T") ? Math.min(change, 1440) : change;
  const at = Date.parse(time + "+08:00");
  const next = getSolarTermsOfYear(Number(time.slice(0, 4))).find(
    t => t.utcMs > at
  );
  if (next && next.utcMs < at + ((end - minute) * 60 - second) * 1000)
    return new Date(Math.ceil(next.utcMs / 1000) * 1000 + zone)
      .toISOString()
      .slice(11, 19)
      .replace(/:00$/, "");
  return timeText(end % 1440);
}

export function electionCalendar(time, days = 9, project) {
  if (
    typeof time !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(time) ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 31
  )
    throw Error("请提供北京时间和一至三十一天的日历范围");
  const base = chart(time, "yinpan");
  const source = evaluateQuestion(base, false, project);
  const start = Date.parse(time + "Z");
  const midnight = Math.floor(start / civilDay) * civilDay;
  const minute = (start - midnight) / 60000;
  const cycles = [{ time, preview: false, board: source }];
  const rows = [];
  for (let i = 0; i < days; i++) {
    const dayMs = midnight + i * civilDay;
    const date = new Date(dayMs).toISOString().slice(0, 10);
    if (date > "2099-12-31") throw Error("日期超出支持范围");
    // 当天日柱用于地支定位，不以单个时辰的盘面代表整天。
    const pillar = chart(date + "T00:00", "yinpan").pillars[2];
    // 含问局所在的阴盘日。22:55 后已交下一日，当晚不另列子时。
    const offset = i - Number(minute >= 1375);
    const cycle = Math.max(0, Math.floor(offset / 9));
    // 各轮独立定局。首轮以问时起局，后续按用户约定每九日重排，以首日零点子时作预排。
    if (!cycles[cycle]) {
      const next = date + "T00:00";
      cycles.push({
        time: next,
        preview: true,
        board: evaluateQuestion(chart(next, "yinpan"), false, project),
      });
    }
    const origin = cycles[cycle].board;
    const slot = branch => origin.cells[branchPalace(branch)];
    // 九日轮次按原问时算，出发只列尚未开始的整分钟。22:54:59 仍属当日。
    const periods = Array.from(
      dayPeriods(date, i === 0 ? Math.ceil(minute) : 0, project),
      p => ({
        ...p,
        room: slot(p.hour[1]),
      })
    );
    const n = slot(pillar[1]).n;
    // 逐时盘只是复查。日期、时辰分别回查原局，不要求日时同支。
    const matches = palace =>
      electionDateExclusion(date)
        ? []
        : origin.cases.filter(v => v.pass && v.n === palace);
    const candidates = periods.length ? matches(n) : [];
    rows.push({
      date,
      pillar,
      cycle,
      dayInCycle: offset < 0 ? 0 : (offset % 9) + 1,
      room: origin.cells[n],
      candidates,
      periods: periods.map(p => ({
        ...p,
        candidates: p.board.hourGod.kind === "exclude" ? [] : matches(p.room.n),
      })),
    });
  }
  return {
    time,
    pillars: base.pillars,
    dun: base.dun,
    ju: base.ju,
    cycles,
    rows,
  };
}

export function electionMonth(month, project) {
  if (
    typeof month !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    month < "1901-01" ||
    month > "2099-12"
  )
    throw Error("请选择 1901 年至 2099 年的有效月份（YYYY-MM）");
  const [year, number] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return electionCalendar(month + "-01T00:00", days, project);
}
