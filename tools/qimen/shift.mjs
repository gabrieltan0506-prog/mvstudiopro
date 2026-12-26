import { doorPressure } from "../../shared/bazi/yinMarks.ts";
import { ring, relation } from "./chart.mjs";
import { boardEvidence, electionEvidence, room } from "./election.mjs";

// 只在现场问事盘上试转。顺逆两条路径到达同一位置时只列一次。
// W03 ¶174、251–254、280–283，W05 ¶368–369。转后事生人及同宫例外按本次实务口径。
// 只取实务指定的十个门方。即使事生人或同宫，其余方位也不纳入。
const allowedDirections = {
  休: [7, 6],
  生: [9, 7, 6],
  开: [1, 7, 8],
  景: [3, 4],
};
const steps = [1, -1, 2, -2, 3, -3, 4];
function project(c, source, delta, focus) {
  const to = n => ring[(ring.indexOf(n) + delta + 8) % 8];
  const chief = to(c.chief);
  const cells = {};
  for (const n of ring) {
    const dest = to(n);
    const place = c.cells[dest];
    const { door, star, god, sky, ground } = c.cells[n];
    // 宫名、方位、五行、旬空和驿马留在原方。天、地盘上的寄干各随所在宫。
    cells[dest] = room(
      {
        ...place,
        from: n,
        door,
        star,
        god,
        sky,
        ground,
        pressure: doorPressure(dest, door),
      },
      { chief, head: c.head, pillars: c.pillars }
    );
  }
  const day = to(source.day),
    hour = to(source.hour);
  const affected = [...new Set([day, hour])];
  const concentrated = day === hour;
  // 坎一为天蓬、休门本位，离九为其对宫。星盘与门盘各自整圈同步。
  const repeated = [1, 9].some(
    n => cells[n].star === "蓬" || cells[n].door === "休"
  );
  const clear = affected.every(n => cells[n].harms.length === 0);
  const eligible = affected.every(n => !cells[n].blocks.length);
  const supports = concentrated || relation(day, hour) === "生我";
  const selected = focus === "day" ? day : hour;
  const inRange = allowedDirections[cells[selected].door].includes(selected);
  return {
    delta,
    cells,
    chief,
    gate: to(c.gate),
    center: c.center,
    host: to(2),
    day,
    hour,
    affected,
    clear,
    supports,
    inRange,
    repeated,
    pass: inRange && clear && eligible && supports && !repeated,
  };
}

// 确认项只针对本次盘和所问的事情，不能从格名表自动推定。
export function shiftReview(c, { onSite, favorable, focus = "hour" } = {}) {
  if (c?.method !== "yinpan") throw Error("移星换斗仅用于道家阴盘。");
  if (onSite !== true) throw Error("请先在实际使用的场所起问事盘。");
  if (!["hour", "day"].includes(focus)) throw Error("请明确原用神宫。");
  // 旧原盘保留完整证据。手动布局仅复核宫位，不生成任何择吉事项。
  const source = c.manual === true ? boardEvidence(c) : electionEvidence(c);
  const original = {
    ...source,
    host: 2,
    ...(c.manual === true && { manual: true }),
  };
  const n = source[focus],
    main = source.cells[n];
  const involved = [...new Set([source.day, source.hour])];
  const blockedRoom = involved
    .map(i => source.cells[i])
    .find(cell => cell.blocks.length);
  const blocked = source.exclusions.length
    ? "原局不符合取用条件。"
    : blockedRoom
      ? blockedRoom.direction +
        "见" +
        blockedRoom.blocks.join("、") +
        "，本次不取。"
      : involved.some(i =>
            ["腾蛇", "螣蛇", "騰蛇"].includes(source.cells[i].god)
          )
        ? "相关宫临腾蛇，本次不取。"
        : !Object.hasOwn(allowedDirections, main.door)
          ? "原用神宫未得休、生、开或可取的景门。"
          : main.sky.startsWith("庚")
            ? "用神宫天盘主干为庚，默认不荐。"
            : !main.harms.length
              ? "原用神宫未受阻，无须以此法转宫。"
              : "";
  const awaitingReview = !blocked && favorable !== true;
  const reason = awaitingReview
    ? "请先核实原用神宫的格局适合所问之事。"
    : blocked;
  const trials = reason ? [] : steps.map(d => project(c, source, d, focus));
  return {
    original,
    focus,
    n,
    involved,
    awaitingReview,
    reason,
    trials,
    choices: trials.filter(t => t.pass),
  };
}
