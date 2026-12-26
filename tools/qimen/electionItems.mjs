import { compass } from "../../shared/qimenFace.ts";
import { electionPatternIssue } from "./combinations.mjs";
import { electionDirection } from "./doorDirections.mjs";
export function eligibleTarget(board, item) {
  const cell = board.cells[item.n];
  return (
    !board.exclusions.length &&
    !!item.pattern &&
    item.pass !== false &&
    cell?.pass &&
    electionDirection(cell) &&
    !electionPatternIssue(cell, board.pillars) &&
    cell.direction === item.direction
  );
}
// 同题、同时、同方只排一张。保留入选原对象，逐盘核定的格名优先。
function inTopic(period, topic) {
  return [...period.reviewed, ...period.check].filter(
    v => v.topic === topic && eligibleTarget(period.board, v)
  );
}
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
export function departurePlan(period, item) {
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
  return {
    ready,
    opposite,
    direction,
    direct: "可直接向" + direction + "出发时，在所选时段内动身。",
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
