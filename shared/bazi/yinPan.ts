import type { BirthGrid } from "../fullReportView";
import { doorPressure, marksAt } from "./yinMarks";
import {
  termNumbers,
  type RotatingMethod,
  type TermRule,
} from "./qimenCalendar";
/** 三种自动定局与手动复盘共用九宫转盘。复盘只替换局数。 */
export const ring = [1, 8, 3, 4, 9, 2, 7, 6] as const;
const stems = "甲乙丙丁戊己庚辛壬癸",
  branches = "子丑寅卯辰巳午未申酉戌亥";
const mod = (n: number, k: number) => ((n % k) + k) % k;
const host = (n: number) => (n === 5 ? 2 : n);
const slot = (n: number) => ring.findIndex(p => p === host(n));
const turn = (n: number, d: number) => ring[mod(slot(n) + d, 8)];
export const palace = (n: number) =>
  "〇坎坤震巽中乾兑艮离"[n] + "一二三四五六七八九"[n - 1];
const phase = (n: number) => " 水土木木土金金土火"[n];
export const branchPalace = (b: string) => {
  const i = branches.indexOf(b);
  if (i < 0 || b.length !== 1) throw Error("地支无效");
  return [1, 8, 8, 3, 4, 4, 9, 2, 2, 7, 6, 6][i];
};
export function relation(a: number, b: number) {
  if (a === b) return "同宫";
  const f = "木火土金水";
  return (["比和", "我生", "我克", "克我", "生我"] as const)[
    mod(f.indexOf(phase(b)) - f.indexOf(phase(a)), 5)
  ];
}
export const validPillar = (g: string) =>
  typeof g === "string" &&
  g.length === 2 &&
  stems.includes(g[0]) &&
  branches.includes(g[1]) &&
  (stems.indexOf(g[0]) - branches.indexOf(g[1])) % 2 === 0;
export type YinInput = {
  pillars: readonly string[];
  lunarBranch: string;
  lunarMonth: number;
  lunarDay: number;
  dun: "阳" | "阴";
};
export type YinCell = {
  n: number;
  name: string;
  phase: string;
  sky: string;
  ground: string;
  door: string;
  star: string;
  god: string;
  void: boolean;
  horse: boolean;
  pressure: boolean;
};
export function makeYinPan(input: YinInput) {
  return rotate(input);
}
export function makeTermPan(
  input: YinInput,
  method: RotatingMethod,
  rule: TermRule
) {
  if (method !== "chaibu" && method !== "zhirun")
    throw Error("时家定局方式无效");
  return rotate(input, { method, rule });
}
function rotate(
  { pillars, lunarBranch, lunarMonth, lunarDay, dun }: YinInput,
  period?: { method: RotatingMethod; rule: TermRule }
) {
  if (
    !Array.isArray(pillars) ||
    pillars.length !== 4 ||
    !pillars.every(validPillar) ||
    typeof lunarBranch !== "string" ||
    lunarBranch.length !== 1 ||
    !branches.includes(lunarBranch) ||
    !Number.isInteger(lunarMonth) ||
    lunarMonth < 1 ||
    lunarMonth > 12 ||
    !Number.isInteger(lunarDay) ||
    lunarDay < 1 ||
    lunarDay > 30 ||
    (dun !== "阳" && dun !== "阴")
  )
    throw Error("阴盘四柱或农历月日不完整");
  const hour = branches.indexOf(pillars[3][1]);
  const four = [
    branches.indexOf(lunarBranch) + 1,
    lunarMonth,
    lunarDay,
    hour + 1,
  ];
  const sum = four.reduce((a, b) => a + b);
  const timing = period
    ? termNumbers(period.method, period.rule, pillars[2])
    : undefined;
  if (timing && timing.dun !== dun) throw Error("用局节气与阴阳遁不符");
  const ju = timing ? timing.ju : sum % 9 || 9;
  const board = layout(pillars, dun, ju);
  if (!timing && lunarBranch !== pillars[0][1])
    board.flags.push(
      "四柱按立春取" + pillars[0][1] + "年，四数按春节取" + lunarBranch + "年"
    );
  return {
    method: period?.method ?? ("yinpan" as const),
    timing: timing && period ? { ...period.rule, ...timing } : undefined,
    four: timing ? [] : four,
    sum: timing ? null : sum,
    ...board,
  };
}

// 复盘沿用原法的四柱与遁，不继承原局的定局依据或中五寄宫提示。
export function replayPan(
  original: YinPan & { purpose?: "question" | "birth"; time?: string },
  ju: number
) {
  if (
    original.purpose !== "question" ||
    !original.time?.trim() ||
    "manual" in original
  )
    throw Error("生时原盘固定，只有问事原盘可自选局");
  if (!Number.isInteger(ju) || ju < 1 || ju > 9)
    throw Error("自选局数必须是 1 至 9 的整数");
  return {
    method: original.method,
    purpose: "question" as const,
    manual: true as const,
    timing: undefined,
    four: [],
    sum: null,
    ...layout(original.pillars, original.dun, ju),
  };
}

function layout(pillars: readonly string[], dun: YinInput["dun"], ju: number) {
  const dir = dun === "阳" ? 1 : -1;
  const hour = branches.indexOf(pillars[3][1]),
    step = stems.indexOf(pillars[3][0]);
  const fly = (n: number, d: number) => mod(n - 1 + dir * d, 9) + 1,
    earth: Record<number, string> = {};
  Array.from("戊己庚辛壬癸丁丙乙").forEach((g, j) => (earth[fly(ju, j)] = g));
  const xun = mod(step - hour, 12) / 2,
    head = "戊己庚辛壬癸"[xun],
    base = fly(ju, xun);
  const target = Number(
    Object.keys(earth).find(n => earth[+n] === (step ? pillars[3][0] : head))
  );
  const start = fly(base, step),
    ds = slot(target) - slot(base),
    dd = slot(start) - slot(base);
  const empty = [[6], [2, 7], [9, 2], [4], [8, 3], [1, 8]][xun],
    horse = [8, 6, 2, 4][hour % 4];
  const ground = (n: number) => earth[n] + (n === 2 ? earth[5] : "");
  const cells: Record<number, YinCell> = {};
  for (const n of ring) {
    const orig = turn(n, -ds),
      door = "休生伤杜景死惊开"[slot(turn(n, -dd))];
    cells[n] = {
      n,
      name: palace(n),
      phase: phase(n),
      sky: ground(orig),
      ground: ground(n),
      door,
      star: "蓬任冲辅英芮柱心"[slot(orig)],
      god: ["值符", "腾蛇", "太阴", "六合", "白虎", "玄武", "九地", "九天"][
        mod(dir * (slot(n) - slot(target)), 8)
      ],
      void: empty.includes(n),
      horse: n === horse,
      pressure: doorPressure(n, door),
    };
  }
  const locate = (g: string) => {
    if (g === "甲") return host(target);
    const n = ring.find(x => cells[x].sky.includes(g));
    if (!n || g.length !== 1) throw Error("无法定位天干");
    return n;
  };
  const marks = (n: number, g?: string) => marksAt(n, cells[n], g);
  const flags = [target, start, base].includes(5) ? ["中五按寄坤处理"] : [];
  const chief = host(target),
    gate = host(start);
  // 旬首单独入中时，符使也可能原本都在坤二。保留两者原位供复核。
  if (chief === 2 && gate === 2 && flags.length)
    flags.push(
      "寄坤前值符在" +
        (target === 5 ? "中五" : "坤二") +
        "，值使在" +
        (start === 5 ? "中五" : "坤二")
    );
  return {
    pillars,
    ju,
    dun,
    cells,
    center: earth[5],
    head,
    chief,
    gate,
    locate,
    marks,
    flags,
    patterns: [
      ["星", ds],
      ["门", dd],
    ].flatMap(([name, delta]) =>
      delta === 0
        ? [name + "伏吟"]
        : Math.abs(Number(delta)) === 4
          ? [name + "反吟"]
          : []
    ),
  };
}
export type YinPan = ReturnType<typeof makeYinPan>;

// 仅核验原局，不暴露可选局数或转宫的入口。各年若同时抄错，也须能从原四柱、遁局查出。
export function matchesBirthLayout(grid: BirthGrid): boolean {
  const { pillars, ju, dun, cells } = grid;
  if (
    !Array.isArray(pillars) ||
    pillars.length !== 4 ||
    !Array.from(pillars).every(validPillar) ||
    !Number.isInteger(ju) ||
    ju < 1 ||
    ju > 9 ||
    (dun !== "阴" && dun !== "阳") ||
    !Array.isArray(cells) ||
    cells.length !== 9
  )
    return false;
  const fixed = layout(pillars, dun, ju);
  if (
    grid.chief !== fixed.chief ||
    grid.gate !== fixed.gate ||
    grid.day !== fixed.locate(pillars[2][0]) ||
    grid.hour !== fixed.locate(pillars[3][0])
  )
    return false;
  return [4, 9, 2, 3, 5, 7, 8, 1, 6].every((n, i) => {
    const cell = cells[i];
    if (
      !cell ||
      cell.n !== n ||
      cell.name !== palace(n) ||
      "shiftedOuter" in cell
    )
      return false;
    if (n === 5)
      return (
        cell.ground === fixed.center &&
        cell.sky === "" &&
        cell.star === "" &&
        cell.door === "" &&
        cell.god === "" &&
        !cell.void &&
        !cell.horse &&
        !cell.pressure
      );
    const original = fixed.cells[n];
    return (
      cell.ground === original.ground &&
      cell.sky === original.sky &&
      cell.star === original.star &&
      cell.door === original.door &&
      cell.god === original.god &&
      cell.void === original.void &&
      cell.horse === original.horse &&
      cell.pressure === original.pressure
    );
  });
}
