import { ring } from "./yinPan";
import { BRANCHES, STEMS, type Branch, type Stem } from "./constants";

type Cell = {
  shiftedOuter?: string;
  n: number;
  ground: string;
  star: string;
  door: string;
};
type Board = {
  method?: string;
  chief: number;
  gate: number;
  pillars: readonly string[];
  dun: string;
  cells: Record<number, Cell> | Cell[];
};
const cycle = "戊己庚辛壬癸丁丙乙";
function room(c: Board, n: number) {
  const cell = Array.isArray(c.cells)
    ? c.cells.find(x => x.n === n)
    : c.cells[n];
  if (!cell) throw Error("暗干缺原宫");
  return cell;
}

// W09 ¶1237、2919–2937、2960–2978。坤二的寄干与主干同走。
// 书面横读时，右侧由外向内。外沿改为竖列后，主干在上。
export function normalHidden(c: Board, n: number, vertical = false) {
  if (n === 5) return "";
  const at = (p: number) => ring.findIndex(x => x === p);
  const source = ring[(at(c.chief) + at(n) - at(c.gate) + 8) % 8];
  const pair = room(c, source).ground;
  if (pair.length === 1) return pair;
  const reverse =
    (!vertical && [2, 7, 6].includes(n)) ||
    (n === c.gate && n === 1 && pair[1] === c.pillars[3][0]);
  return reverse ? pair[1] + pair[0] : pair;
}

// 用户实务按寄后的盘面同宫判定。与星门伏吟分别检查。
export function isHiddenRepeat(c: Pick<Board, "chief" | "gate" | "method">) {
  return (
    (!c.method || c.method === "yinpan") &&
    c.chief === c.gate &&
    ring.some(n => n === c.chief)
  );
}

// W21 ¶20 时干入中，W26 ¶387 旬首入中。
export function hiddenVariants(c: Board, n: number, head: string) {
  const hour = c.pillars[3][0];
  const first = hour === "甲" ? head : hour;
  const fly = (stem: string) =>
    cycle[(cycle.indexOf(stem) + (c.dun === "阳" ? 1 : -1) * (n - 5) + 9) % 9];
  return { first, a: fly(first), b: fly(head) };
}

export function outerStems(c: Board) {
  if (c.method && c.method !== "yinpan") return [];
  const north = room(c, 1);
  // 布局试转直接带走原宫暗干，包括寄干顺序，不按转后值使重新排。
  if (north.shiftedOuter !== undefined)
    return ring.map(n => {
      const text = room(c, n).shiftedOuter;
      if (!text) throw Error("试转暗干不完整");
      return { n, text };
    });
  const full = north.star === "蓬" && north.door === "休";
  const [hour, branch] = Array.from(c.pillars[3]);
  const ix = STEMS.indexOf(hour as Stem),
    j = BRANCHES.indexOf(branch as Branch);
  const head = cycle[((ix - j + 12) % 12) / 2];
  if (ix < 0 || j < 0 || !head) throw Error("暗干时柱无效");
  return ring.map(n => {
    if (isHiddenRepeat(c)) return { n, text: hiddenVariants(c, n, head).b };
    if (!full) return { n, text: normalHidden(c, n, true) };
    const { a, b } = hiddenVariants(c, n, head);
    return { n, text: a === b ? a : a + "／" + b };
  });
}
