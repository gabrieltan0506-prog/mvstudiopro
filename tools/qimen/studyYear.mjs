import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { ganzhiFromIndex, ganzhiIndex } from "../../shared/bazi/constants.ts";
import { yearGanzhiIndex } from "../../shared/bazi/pillars.ts";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";
import { branchPalace, relation } from "./chart.mjs";
import { studyYears } from "./calendarReview.mjs";
import { checkedQuestionChart } from "./election.mjs";
import { sameRecord } from "./electionTarget.mjs";

// W09 ¶1523、5240、5367。年支回看问事原宫。仅知干支时，不从相近年份猜轮次。
export function checkStudyYear(c, input) {
  if (
    c?.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.manual ||
    !c.time ||
    !c.cells
  )
    throw Error("请先核对问事原盘");
  if (!input || typeof input !== "object" || Object.keys(input).length !== 1)
    throw Error("请单独指定干支年或立春年");
  if (Object.hasOwn(input, "pillar")) {
    const { pillar } = input;
    if (
      typeof pillar !== "string" ||
      pillar.length !== 2 ||
      ganzhiIndex(pillar[0], pillar[1]) < 0
    )
      throw Error("请核对干支年，例如甲午");
    return {
      pillar,
      n: branchPalace(pillar[1]),
      year: null,
      start: null,
      end: null,
    };
  }
  const year = input.lichunYear;
  if (
    !Object.hasOwn(input, "lichunYear") ||
    !Number.isInteger(year) ||
    year < 1901 ||
    year > 2099
  )
    throw Error("请明确指定 1901 至 2099 的立春年");
  const { stem, branch } = ganzhiFromIndex(yearGanzhiIndex(year));
  return {
    pillar: stem + branch,
    n: branchPalace(branch),
    year,
    start: lichunOfYear(year),
    end: year === 2099 ? null : lichunOfYear(year + 1),
  };
}

// W09 ¶5297–5300、5367。年支回到原盘，孩子转宫后的去处不替代其原宫。
// 刑墓标出实际天盘干，不能转嫁给年支或另一同宫用神。
export function studyYearContext(c, child, match) {
  const { n } = checkStudyYear(c, { pillar: match?.pillar });
  if (match.n !== n || !child?.stem || c.locate(child.stem) !== child.n)
    throw Error("请核对学生和年支的原宫");
  const at = i => ({
    n: i,
    name: c.cells[i].name,
    marks: palaceLabels(i, c.cells[i], c.chief),
  });
  const student = at(child.n);
  return {
    student,
    annual: n === child.n ? student : at(n),
    same: n === child.n,
    variant: child.stem === "乙" && n === 6,
  };
}

// 仅知公历日期时，不能把交立春的整天指定为某一年。沿用北京时间整秒输入。
export function checkStudyDate(c, date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw Error("请填完整的公历日期");
  const year = Number(date.slice(0, 4));
  const midnight = Date.parse(date + "T00:00:00Z");
  if (
    !Number.isFinite(midnight) ||
    new Date(midnight).toISOString().slice(0, 10) !== date ||
    year < 1901 ||
    year > 2099
  )
    throw Error("请核对公历日期，支持 1901 至 2099 年");
  const start = midnight - 8 * 3600000,
    end = start + 86400000;
  const spring = Math.ceil(lichunOfYear(year) / 1000) * 1000;
  const boundaries =
    spring > start && spring < end ? [start, spring, end] : [start, end];
  return boundaries.slice(0, -1).map((from, i) => {
    const { stem, branch } = ganzhiFromIndex(
      yearGanzhiIndex(from < spring ? year - 1 : year)
    );
    const { pillar, n } = checkStudyYear(c, { pillar: stem + branch });
    return { pillar, n, start: from, endExclusive: boundaries[i + 1] };
  });
}

// W09 ¶5240 只取午年离宫的三项完整组合。天辅所在宫与学生原宫的
// 生克是师生关系的旁证，不能从一次回顾推定录取或老师的态度。
export function studyReading(c, child, match, fu) {
  const { student, annual, same } = studyYearContext(c, child, match);
  const cell = c.cells[annual.n];
  const notes = [
    match.pillar[1] +
      "填实" +
      cell.name +
      "宫，" +
      cell.god +
      "、天" +
      cell.star +
      "、" +
      cell.door +
      "门。",
  ];
  if (same) notes.push("年支与学生同宫，只看一次。");
  else if (annual.n + student.n === 10)
    notes.push("年支落在学生原宫的对宫，可回看当年学习节奏有无变化。");
  const affected = student.marks.length || annual.marks.length;
  if (affected) notes.push("学生原宫或年支所在宫见四害，不以吉论。");
  if (fu === undefined) return notes.join("");
  if (c.cells[fu]?.star !== "辅") throw Error("请核对原盘天辅位置");
  if (fu === annual.n) {
    if (!affected && fu === 9 && cell.god === "九天" && cell.door === "杜") {
      notes.push(
        "王氏原例以九天取上升、天辅看学业、杜门看技术。可对照这一年的实作与考试表现。"
      );
    } else notes.push("天辅与年支重合，只作一处旁证。");
  }
  if (fu === student.n) notes.push("天辅与学生同宫，不再分别比较。");
  else {
    const a = c.cells[fu],
      b = c.cells[student.n];
    const label = x => x.name + "宫" + x.phase;
    const rel = relation(fu, student.n);
    const reverse = rel === "生我" || rel === "克我";
    const verb = rel === "比和" ? "与" : rel.includes("生") ? "生" : "克";
    notes.push(
      "天辅与学生分看，" +
        label(reverse ? b : a) +
        verb +
        label(reverse ? a : b) +
        (rel === "比和" ? "比和" : "") +
        "。"
    );
    if (rel === "我克")
      notes.push("可核对师生沟通是否顺畅，不能据此认定老师有偏见。");
    if (fu !== annual.n) {
      const limits = palaceLabels(fu, a, c.chief);
      if (limits.length)
        notes.push("天辅所在宫见" + limits.join("、") + "，不凭此星判吉。");
    }
  }
  return notes.join("");
}

// W09 ¶5297–5300、5367。戌亥同乾、未申同坤，到下一座宫才另看。
// 年支只标记问事原盘，不移动学生，也不把换宫解释为成绩改变。
export function studyTransition(c, student) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    throw Error("请先核对问事原盘");
  const time = Date.parse(c.time + "+08:00");
  const y = Number(c.time.slice(0, 4));
  const year = y - Number(time < lichunOfYear(y));
  if (year < 1901) return null;
  const at = lichunYear => checkStudyYear(c, { lichunYear });
  const current = at(year);
  if (current.pillar !== c.pillars[0]) throw Error("请核对问时年柱");
  const span = [current];
  if (year > 1901) {
    const prev = at(year - 1);
    if (prev.n === current.n) span.unshift(prev);
  }
  let next = null;
  for (let i = year + 1; i <= Math.min(2099, year + 2); i++) {
    const row = at(i);
    if (row.n !== current.n) {
      next = row;
      break;
    }
    span.push(row);
  }
  const before = studyYearContext(c, student, current);
  const after = next ? studyYearContext(c, student, next) : null;
  return { span, current, next, before, after };
}

// W09 ¶5256–5259、5273–5278。本人普通面问，使用问时原宫。
// 班主任取年干，同校竞争者取月干，不从所查年月重取。
export function classTeacher(c, student) {
  return schoolRole(c, student, 0);
}
export function schoolPeer(c, student) {
  return schoolRole(c, student, 1);
}

function schoolRole(c, student, index) {
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual ||
    student.stem !== c.pillars[2][0] ||
    student.n !== c.locate(student.stem)
  )
    throw Error("请核对考生面测原盘");
  const key = index === 0 ? "年干" : "月干";
  const stem = c.pillars[index][0],
    n = c.locate(stem);
  const cell = c.cells[n],
    self = c.cells[student.n];
  const pos = x => x.name + "宫" + x.phase;
  const link = {
    同宫: "与考生同宫，只看一次",
    我生: pos(cell) + "生" + pos(self),
    生我: pos(self) + "生" + pos(cell),
    我克: pos(cell) + "克" + pos(self),
    克我: pos(self) + "克" + pos(cell),
    比和: pos(cell) + "与" + pos(self) + "比和",
  }[relation(n, student.n)];
  const marks = palaceLabels(n, cell, c.chief);
  const observation =
    index === 0
      ? "可核对老师反馈和自己的理解有无出入。"
      : (relation(n, student.n) === "我克"
          ? "原例用这一关系看同校竞争压力。"
          : "") + "把同卷排名和个人进步分开看，先比较自己历次的失分项。";
  const text =
    "问时" +
    key +
    stem +
    (stem === "甲" ? "随值符" : "") +
    "在" +
    cell.name +
    "宫，" +
    link +
    "。" +
    (marks.length ? "该宫见" + marks.join("、") + "，不以吉论。" : "") +
    (cell.star === "辅" ? key + "与天辅同宫，只取一处。" : "") +
    observation;
  return { n, stem, text, observation };
}

// 兄妹可能同宫，换人也可能沿用同一组年份。逐年表只能和本次问事的角色一起读。
const histories = new WeakMap();
const examQuestions = new WeakMap();
export function recordStudyYears(c, data, matches, roles) {
  data.studyYears = studyYears(c);
  if (data.studyMode === "exam") examQuestions.set(c, { data, roles });
  histories.set(data, {
    time: c.time,
    cells: c.cells,
    locate: c.locate,
    mode: data.studyMode,
    fu: data.studyFu,
    teacher: data.classTeacher && { ...data.classTeacher },
    peer: data.schoolPeer && { ...data.schoolPeer },
    matches,
  });
}

export function studyHistory(r) {
  const { data, c: input } = r;
  const source = histories.get(data);
  if (
    !source ||
    r.method !== "yinpan" ||
    input?.manual ||
    input?.time !== source.time ||
    input.cells !== source.cells ||
    input.locate !== source.locate ||
    data.studyMode !== source.mode ||
    data.studyFu !== source.fu ||
    !sameRecord(source.teacher, data.classTeacher) ||
    !sameRecord(source.peer, data.schoolPeer) ||
    !source.matches(r)
  )
    throw Error("请重新核对本次学业原盘和考生");
  const c = checkedQuestionChart(input);
  const years = studyYears(c);
  if (!sameRecord(years, data.studyYears))
    throw Error("请重新核对年支和学业原盘");
  return { years, family: familyReview(c, r, years) };
}

// 分阶段回查只传入原盘和考生，沿用逐年表的原问身份核对。
export function checkExamStudent(c, student) {
  const source = examQuestions.get(c);
  if (!source || !student?.base || student.base !== c.cells?.[student.n])
    throw Error("请核对考生与本次问事原盘");
  studyHistory({ ...source, c, method: c.method, positions: [student] });
}

export function studyFamilyReview(r) {
  return r.data?.studyYears ? studyHistory(r).family : null;
}

// W09 ¶5367、5377–5383。历年回顾以已经走完的立春年为限。
// “去年和今年”另核，不把当年并入前四年，不用亲子关系倒推年份。
function familyReview(c, { roles, data, positions }, years) {
  if (
    !["son", "daughter"].includes(data.target) ||
    !roles.present ||
    roles.client.pillar !== "日干"
  )
    return null;
  const child = positions[0],
    parent = roles.client;
  if (
    child.n !== roles.focus.n ||
    child.stem !== roles.focus.stem ||
    child.n !== c.locate(child.stem) ||
    parent.stem !== c.pillars[2][0] ||
    parent.n !== c.locate(parent.stem)
  )
    throw Error("请重新核对来问者与孩子原宫");
  const a = c.cells[child.n],
    b = c.cells[parent.n];
  const student = "孩子" + child.stem + "在" + a.name + "宫" + a.phase,
    client = "来问者" + parent.stem + "在" + b.name + "宫" + b.phase;
  const link = relation(child.n, parent.n);
  const label = {
    同宫: "两人同宫，不能以宫位分辨双方",
    比和: "两宫比和",
    我克: "孩子宫克来问者宫",
    克我: "来问者宫克孩子宫",
    生我: "来问者宫生孩子宫",
    我生: "孩子宫生来问者宫",
  }[link];
  const recent = years.filter(v => v.offset === -1 || v.offset === 0);
  if (recent.length !== 2) return null;
  const marks = [...new Set([child.n, parent.n])].flatMap(n =>
    palaceLabels(n, c.cells[n], c.chief).map(m => c.cells[n].name + "宫" + m)
  );
  return {
    recent,
    child: child.n,
    parent: parent.n,
    link,
    text:
      student +
      "，" +
      client +
      "。" +
      label +
      "。" +
      (marks.length ? marks.join("、") + "，不以吉论。" : "") +
      (link === "我克"
        ? "可回顾亲子意见不合时，谁在决定学习安排。"
        : "请对照双方实际讨论过的学习安排。"),
  };
}

export function studyPalaceLine(c, n) {
  const x = c.cells[n];
  const limits = palaceLabels(n, x, c.chief);
  return [
    x.name + "宫",
    x.god + "、天" + x.star + "、" + x.door + "门",
    x.sky + "加" + x.ground,
    x.horse ? "临马星" : "",
    limits.length ? limits.join("、") + "，不以吉论" : "未见四害",
  ]
    .filter(Boolean)
    .join(" · ");
}

// W20 ¶500 仅提出六月升学问题。按 W09 ¶1523–1524 查已知月份的月支，
// 公历月内的两段都回到问事原盘，不从学生宫反求报考或录取时间。
export function checkStudyMonth(c, value) {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    throw Error("请填写完整的公历年月");
  const [year, month] = value.split("-").map(Number);
  if (year < 1901 || year > 2099)
    throw Error("请核对公历月份，支持 1901 至 2099 年");
  const first = Date.UTC(year, month - 1, 1, -8);
  const end = Date.UTC(year, month, 1, -8);
  // 一月小寒前仍为上一立春年的子月。二月跨立春，年柱也要切换。
  return [month - 1, month].map(i => {
    const y = i < 2 ? year - 1 : year;
    const m = monthSpanOf(y, i < 2 ? i + 11 : i - 1);
    const { stem, branch } = ganzhiFromIndex(yearGanzhiIndex(y));
    const annual = checkStudyYear(c, { pillar: stem + branch });
    const n = branchPalace(m.branch);
    return {
      ...annual,
      start: Math.max(first, Math.ceil(m.start / 1000) * 1000),
      end: Math.min(end, Math.ceil(m.end / 1000) * 1000),
      month: {
        pillar: m.stem + m.branch,
        n,
        jie: m.startJie,
        marks: palaceLabels(n, c.cells[n], c.chief),
      },
    };
  });
}

// 旧记录省略秒仍按零秒。明确只知时分时，保留该分钟与各节月的交集。
export function studyRecord(c, value, minuteOnly = false) {
  if (
    typeof value !== "string" ||
    typeof minuteOnly !== "boolean" ||
    (minuteOnly && value.length !== 16) ||
    !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.test(
      value
    )
  )
    throw Error("请核对公历日期及北京时间");
  const day = checkStudyDate(c, value.slice(0, 10));
  const instant = value.length > 10 ? Date.parse(value + "+08:00") : null;
  const from = minuteOnly ? instant : day[0].start;
  const to = minuteOnly ? instant + 60000 : day.at(-1).endExclusive;
  return checkStudyMonth(c, value.slice(0, 7))
    .map(part => ({
      ...part,
      start: Math.max(part.start, from),
      end: Math.min(part.end, to),
    }))
    .filter(
      ({ start, end }) =>
        start < end &&
        (minuteOnly || instant === null || (instant >= start && instant < end))
    );
}

// W02 ¶219–220、279–281。仅看考生原宫，不拿转宫、天辅或年月支替代考生。
export function examPerformance(c, student) {
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual ||
    !student?.stem ||
    c.locate(student.stem) !== student.n
  )
    throw Error("请核对考生原宫");
  const cell = c.cells[student.n];
  const marks = palaceLabels(student.n, cell, c.chief);
  const both = marks.includes("门迫") && marks.some(m => m.endsWith("击刑"));
  const note = "考生原宫临" + cell.god;
  const limit = marks.length
    ? "，宫内见" + marks.join("、") + "，不以吉论。"
    : "。";
  if (cell.god === "玄武")
    return (
      note +
      limit +
      (both
        ? "复盘时先查有没有突然思路中断、原本会做却空下的题。"
        : "对照原卷，查有没有漏看题目条件。")
    );
  if (cell.god === "九地")
    return (
      note +
      limit +
      (both
        ? "先查卡在哪道题，再核对后面有多少题来不及做。"
        : "留意作答进度，给最后一部分留足时间。")
    );
  if (marks.length) return note + limit + "先查限时作答时容易出错的环节。";
  if (cell.god === "值符" || cell.god === "九天")
    return note + "，有利于临场发挥。仍要对照同难度限时练习的表现。";
  return "";
}
