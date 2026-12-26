import { electionPatternIssue } from "./combinations.mjs";
import { electionDirection } from "./doorDirections.mjs";
export function eligibleTarget(board, item) {
  const cell = board.cells[item.n];
  return (
    !board.exclusions.length &&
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
export function activities(period, item) {
  const names = inTopic(period, item.topic)
    .filter(v => v.n === item.n)
    .map(v =>
      v.name === "经营中的资本与利润" ? "核算经营中的资本与利润" : v.name
    );
  return [...new Set(names)].join("、");
}
