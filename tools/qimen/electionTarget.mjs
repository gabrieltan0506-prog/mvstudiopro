import { excludedEarthGod, excludedElectionGod } from "./electionGods.mjs";
import { electionHour } from "./electionHour.mjs";
import { electionPatternIssue } from "./combinations.mjs";
import { electionDirection } from "./doorDirections.mjs";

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
    !!cell.earthGod &&
    !excludedElectionGod(cell.god) &&
    !excludedEarthGod(cell.earthGod) &&
    electionDirection(cell) &&
    !electionPatternIssue(cell, board.pillars) &&
    cell.direction === item.direction
  );
}

// 离线传递时字段次序可能改变。原盘只含普通对象、数组和基本值。
export function sameRecord(expected, value) {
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
