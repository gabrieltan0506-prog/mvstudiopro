import { electionHour } from "./electionHour.mjs";
import { dayPeriods } from "./election.mjs";
import { compass } from "../../shared/qimenFace.ts";
import { electionPatternIssue } from "./combinations.mjs";
import { electionDirection } from "./doorDirections.mjs";
export function verifyPeriod(row, period) {
  const [, month, day, hour] = period.board.pillars;
  if (
    !row.periods.includes(period) ||
    period.window !==
      row.date + "T" + period.start + "/" + period.endExclusive ||
    row.pillar !== day ||
    period.hour !== hour ||
    period.month !== month ||
    !sameRecord(electionHour(period.board.pillars), period.board.hourGod)
  )
    throw Error("时段与原盘不符，请重新选择已入选的时段和方位");
}

export function eligibleTarget(board, item) {
  const cell = board.cells[item.n];
  const current = electionHour(board.pillars);
  return (
    !board.exclusions.length &&
    current.kind !== "exclude" &&
    sameRecord(current, board.hourGod) &&
    !!item.pattern &&
    item.pass !== false &&
    cell?.pass &&
    electionDirection(cell) &&
    !electionPatternIssue(cell, board.pillars) &&
    cell.direction === item.direction
  );
}

// 离线传递时字段次序可能改变。原盘只含普通对象、数组和基本值。
function sameRecord(expected, value) {
  if (expected === value) return true;
  if (
    !expected ||
    !value ||
    typeof expected !== "object" ||
    typeof value !== "object"
  )
    return false;
  if (Array.isArray(expected) !== Array.isArray(value)) return false;
  const keys = Object.keys(expected);
  return (
    keys.length === Object.keys(value).length &&
    keys.every(
      key => Object.hasOwn(value, key) && sameRecord(expected[key], value[key])
    )
  );
}

// check 与 board.cases 可能共用对象。按原时刻另排一次，不拿同一份旧条目互相核准。
function inTopic(period, topic) {
  const { board, window, start, endExclusive, reviewed, check } = period;
  const candidates = [...reviewed, ...check].filter(
    v => v.topic === topic && eligibleTarget(board, v)
  );
  if (!candidates.length) return [];
  const date = window?.slice(0, 10);
  if (window !== date + "T" + start + "/" + endExclusive) return [];
  const [h, m] = start.split(":").map(Number);
  const fresh = dayPeriods(date, h * 60 + m).next().value;
  if (fresh?.window !== window || !sameRecord(fresh.board, board)) return [];
  return candidates.filter(item => {
    const options = reviewed.includes(item) ? fresh.reviewed : fresh.check;
    return options.some(v => sameRecord(v, item));
  });
}
export function verifySelection(row, period, item) {
  verifyPeriod(row, period);
  if (!item || !inTopic(period, item.topic).includes(item))
    throw Error("请重新选择已入选的时段和方位");
}
// 同题、同时、同方只排一张。保留入选原对象，逐盘核定的格名优先。
export function chosenDirections(period, topic) {
  const seen = new Map();
  for (const item of inTopic(period, topic)) {
    const first = seen.get(item.n);
    if (!first || (!first.pattern && item.pattern)) seen.set(item.n, item);
  }
  return [...seen.values()];
}
// 核对范围和入选用途共用名称。休门四用同取一方，不拆成四条独立判定。
export function activityLabel({ name }) {
  if (name === "预约拜见领导") return name + "、休闲、求贵人缘、求姻缘";
  if (name === "经营中的资本与利润") return "核算" + name;
  return name;
}
export function activities(period, item) {
  const matches = inTopic(period, item.topic).filter(v => v.n === item.n);
  // 逐盘确认的洽谈已涵盖自动核资，不能隐藏同方的其他不同事项。
  const reviewed = matches.some(
    v => period.reviewed.includes(v) && v.pattern === "青龙回首"
  );
  const names = matches
    .filter(v => !(reviewed && v.name === "核对投资项目与出资条件"))
    .map(activityLabel);
  return [...new Set(names)].join("、");
}

// 出发时段按北京民用钟。提前约半小时指在对向停留，不包含到达该处的路程。
export function departurePlan(period, item, date, fromTime) {
  const direction = compass[item.n],
    opposite = compass[10 - item.n];
  if (
    !direction ||
    item.n === 5 ||
    direction !== item.direction ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(period.start)
  )
    throw Error("请核对出发时间和方位");
  const [h, m] = period.start.split(":").map(Number);
  const before = h * 60 + m - 30;
  const minutes = (before + 1440) % 1440;
  const ready =
    (before < 0 ? "前一日 " : "") +
    String(Math.floor(minutes / 60)).padStart(2, "0") +
    ":" +
    String(minutes % 60).padStart(2, "0");
  const side = opposite.replace(/^正/, "") + "侧";
  const direct = "可直接向" + direction + "出发时，在所选时段内动身。";
  // 只有从问时起查才比较准备时间。整月按完整时段举例，不以查询月初作问时。
  if (fromTime) {
    const at = clock => Date.parse(date + "T" + clock + "+08:00");
    const asked = Date.parse(fromTime + "+08:00");
    const end = at(period.endExclusive);
    // 交节或换时后，旧段不能再用“已提前到场”保留。
    if (!(asked < end)) throw Error("请按问时重新选择未结束的时段");
    const prepared = asked + 30 * 60000;
    if (prepared > at(period.start)) {
      const tight = prepared >= end;
      return {
        opposite,
        direction,
        direct,
        via:
          "若需转向，" +
          (tight
            ? "仅适合已提前到目的地" +
              side +
              "的人。停留约 30 分钟后，须在 " +
              period.endExclusive +
              " 前向" +
              direction +
              "出发。若来不及，请另选时段。"
            : "请预留到目的地" +
              side +
              "的路程时间，停留约 30 分钟后，在 " +
              period.start +
              " 至 " +
              period.endExclusive +
              " 之间向" +
              direction +
              "出发，不含结束时刻。若来不及，请另选时段。"),
        short: tight
          ? "转向须提前到目的地" +
            side +
            "，停约 30 分钟后在时段内往" +
            direction
          : "转向请预留路程，到目的地" +
            side +
            "停约 30 分钟后在时段内往" +
            direction,
      };
    }
  }
  return {
    ready,
    opposite,
    direction,
    direct,
    via:
      "若不能直达，以 " +
      period.start +
      " 出发为例，约 " +
      ready +
      " 到目的地" +
      side +
      "，停留约 30 分钟，再向" +
      direction +
      "出发。请另留路程时间。",
    short:
      "如需转向，约 " +
      ready +
      " 到目的地" +
      side +
      "，停约 30 分钟再往" +
      direction,
  };
}
