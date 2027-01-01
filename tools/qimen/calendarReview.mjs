import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";
import { ganzhiFromIndex, ganzhiIndex } from "../../shared/bazi/constants.ts";
import { branchPalace, chart, relation } from "./chart.mjs";

// W09 ¶1523、5297–5300、5367、5382。年支投问事原盘，不按学生宫反求考试年。
export function studyYears(c) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    return [];
  const y = Number(c.time.slice(0, 4));
  const current = y - Number(Date.parse(c.time + "+08:00") < lichunOfYear(y));
  const [g, b] = c.pillars[0],
    idx = ganzhiIndex(g, b);
  const years = [];
  for (let offset = -4; offset <= 1; offset++) {
    const year = current + offset;
    if (year < 1901 || year > 2099) continue;
    const { stem, branch } = ganzhiFromIndex(idx + offset);
    years.push({
      year,
      pillar: stem + branch,
      n: branchPalace(branch),
      offset,
    });
  }
  return years;
}

// 只分组当前窗口内相邻且落宫相同的流年。窗口边缘绝不外推。
// W09 ¶5297–5300 的戌亥同乾和 ¶5367 的未申同坤，均保留各年干支。
export function studySpans(years) {
  const spans = [];
  for (const row of years) {
    const last = spans.at(-1);
    const end = row.year < 2099 ? lichunOfYear(row.year + 1) : null;
    if (last?.n === row.n && last.rows.at(-1).year + 1 === row.year) {
      last.rows.push(row);
      last.end = end;
    } else {
      spans.push({ n: row.n, start: lichunOfYear(row.year), end, rows: [row] });
    }
  }
  return spans;
}

// 仅提取已知时刻的年柱。点选时仍回到学生原问事盘，不能用复核时刻的盘代替。
export function checkStudyTime(c, time) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    throw Error("请先核对问事原盘");
  const pillar = chart(time).pillars[0];
  return { pillar, n: branchPalace(pillar[1]) };
}

// W09 ¶5510 的会议例只用于复核已经给出的公历日期和已选实方。
// 只知日期时按日间日柱，不能用座位、问局时干或新盘的星门替代。
export function checkMeetingDay(c, date, target, clock = "12:00") {
  if (
    c?.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.manual ||
    !c.time ||
    !Number.isInteger(target) ||
    !c.cells[target] ||
    target === 5
  )
    throw Error("请先在原盘选择实际方位");
  if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date))
    throw Error("请填完整的会议日期");
  if (typeof clock !== "string" || !/^\d\d:\d\d$/.test(clock))
    throw Error("请填完整的会议时间");
  const pillar = chart(date + "T" + clock).pillars[2],
    n = branchPalace(pillar[1]);
  return { pillar, n, target, match: n === target };
}

// W09 ¶1523、5510。一个地支周期只作查历范围，不据日支推定会议吉凶。
export function meetingCycle(c, date, target, clock = "12:00") {
  const first = checkMeetingDay(c, date, target, clock);
  const start = Date.parse(date + "T00:00:00Z"),
    matches = [];
  let last = date;
  for (let i = 0; i < 12; i++) {
    const day = new Date(start + i * 86400000).toISOString().slice(0, 10);
    if (day > "2099-12-31") break;
    const v = i === 0 ? first : checkMeetingDay(c, day, target, clock);
    if (v.match) matches.push({ date: day, pillar: v.pillar });
    last = day;
  }
  return { first, last, matches };
}

// 比赛双方始终在同一层比较，不能拿个人转宫的落点替代日、月原宫。
export function contestPair(c, first, second) {
  const a = c.cells[first],
    b = c.cells[second];
  if (first === second) return "双方同在" + a.name + "宫，不能据此断平局";
  const label = cell => cell.name + "宫" + cell.phase;
  const verb = relation(first, second);
  if (verb === "比和") return label(a) + "与" + label(b) + "比和";
  const swap = verb === "生我" || verb === "克我";
  return (
    label(swap ? b : a) +
    (verb.includes("生") ? "生" : "克") +
    label(swap ? a : b)
  );
}

export function contestLabels(contest, near = "unknown") {
  const { a, b, solo } = contest;
  if (!solo) return [a.label, b.label];
  if (near === "unknown" || near === "equal") return null;
  if (near !== "first" && near !== "second")
    throw Error("请核对双方与赛场的距离");
  const [host, away] =
    near === "first" ? ["第一方", "第二方"] : ["第二方", "第一方"];
  return [host + "（" + a.label + "）", away + "（" + b.label + "）"];
}

// W09 ¶5468。日月比双方，时干另作平台。同宫保留两个角色，不能据此判平局。
export function contestRoles(c, solo) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    return;
  const role = (label, i) => {
    const stem = c.pillars[i][0];
    return { label, stem, n: c.locate(stem) };
  };
  const a = role(solo ? "近场一方" : "来问一方", 2),
    b = role(solo ? "远场一方" : "对手", 1),
    crowd = role("赛场与观众", 3);
  return {
    a,
    b,
    crowd,
    solo,
    interaction: relation(a.n, b.n),
    comparison: contestPair(c, a.n, b.n),
    // 赛场不是第三位参赛者，原例的后段转宫也不进入当前双方的比较。
    limits: [...new Set([a.n, b.n])].flatMap(n => {
      const cell = c.cells[n],
        marks = palaceLabels(n, cell, c.chief);
      return marks.length ? [cell.name + "宫" + marks.join("、")] : [];
    }),
  };
}

// 不传录入时间时只比先后。实际赛程另核是否已经发生，不能用预告或报道代填。
export function contestStage(
  c,
  start,
  end = "",
  recordedAt,
  { startMinute = false, endMinute = false } = {}
) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    throw Error("请使用阴盘问事原盘");
  const stamp = value => {
    if (
      typeof value !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(value)
    )
      throw Error("请填写完整的北京时间");
    const ms = Date.parse(value + "+08:00");
    if (
      !Number.isFinite(ms) ||
      new Date(ms + 28800000).toISOString().slice(0, 19) !==
        (value.length === 16 ? value + ":00" : value)
    )
      throw Error("请核对实际比赛日期与时间");
    return ms;
  };
  const ask = stamp(c.time),
    open = stamp(start),
    close = end === "" ? null : stamp(end);
  if (typeof startMinute !== "boolean" || typeof endMinute !== "boolean")
    throw Error("请核对赛程时间精度");
  if (
    (startMinute && start.length !== 16) ||
    (endMinute && end && end.length !== 16)
  )
    throw Error("只知时分时请勿填写秒数");
  if (recordedAt !== undefined) {
    if (!Number.isFinite(recordedAt)) throw Error("请核对录入时间");
    if (open > recordedAt) throw Error("开赛尚未发生，请只填实际开赛时间。");
    if (close !== null && close > recordedAt)
      throw Error("终场尚未发生，请先留空。");
  }
  // 按北京时间整秒回验，只知时分时最晚至第 59 秒。终场必须比开赛晚至少一秒。
  const cutoff =
    recordedAt === undefined ? Infinity : Math.floor(recordedAt / 1000) * 1000;
  const lastClose =
    close === null
      ? Infinity
      : Math.min(cutoff, close + (endMinute ? 59000 : 0));
  if (open >= lastClose) throw Error("终场必须晚于开赛，跨日请填次日日期");
  if (ask < open) return "赛前提问。只核对时间顺序，不据此判定预测命中。";
  const lastOpen = Math.min(
    cutoff,
    open + (startMinute ? 59000 : 0),
    lastClose - 1000
  );
  if (close === null)
    return ask < lastOpen
      ? "开赛秒数不详，无法确认是否为赛前提问。终场未核实。"
      : "已到开赛时间，终场未核实。不能计作赛前提问。";
  const firstClose = Math.max(close, open + 1000);
  if (ask < lastClose && (ask < lastOpen || ask >= firstClose)) {
    const stages = [
      ask < lastOpen && "赛前",
      "赛中",
      ask >= firstClose && "赛后",
    ].filter(Boolean);
    return "秒数不详，提问可能在" + stages.join("、") + "。请核对实际时间。";
  }
  return ask < lastClose
    ? "赛中提问，只供过程复盘。"
    : "终场或赛后提问，只供赛后复盘。";
}
