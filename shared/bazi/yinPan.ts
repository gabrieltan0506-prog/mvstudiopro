import {
  termNumbers,
  type RotatingMethod,
  type TermRule,
} from "./qimenCalendar";
/** 三种定局分别计算，九宫转盘共用。不得直接传入局数。 */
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
  const dir = dun === "阳" ? 1 : -1;
  const hour = branches.indexOf(pillars[3][1]),
    step = stems.indexOf(pillars[3][0]);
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
      pressure: [
        "",
        "生死",
        "伤杜",
        "开惊",
        "开惊",
        "",
        "景",
        "景",
        "伤杜",
        "休",
      ][n].includes(door),
    };
  }
  const locate = (g: string) => {
    if (g === "甲") return host(target);
    const n = ring.find(x => cells[x].sky.includes(g));
    if (!n || g.length !== 1) throw Error("无法定位天干");
    return n;
  };
  const marks = (n: number, g?: string) => {
    const result: string[] = [];
    if (cells[n].void) result.push("空亡");
    if (cells[n].pressure) result.push("门迫");
    if (g && [3, 2, 8, 9, 4, 4]["戊己庚辛壬癸".indexOf(g)] === n)
      result.push("击刑");
    // 王氏第十讲 10:25–12:09、13:31–13:55，六仪论刑，三奇和值符甲论墓。
    // 同干不能既算击刑又算入墓。不同天干分别判断，保留同宫不同取用。
    else if (
      g &&
      ({ 甲: 2, 乙: 2, 丙: 6, 丁: 8 } as Record<string, number>)[g] === n
    )
      result.push("入墓");
    return result;
  };
  const flags = [target, start, base].includes(5) ? ["中五按寄坤处理"] : [];
  if (!timing && lunarBranch !== pillars[0][1])
    flags.push(
      "四柱按立春取" + pillars[0][1] + "年，四数按春节取" + lunarBranch + "年"
    );
  return {
    method: period?.method ?? ("yinpan" as const),
    timing: timing && period ? { ...period.rule, ...timing } : undefined,
    pillars,
    four: timing ? [] : four,
    sum: timing ? null : sum,
    ju,
    dun,
    cells,
    center: earth[5],
    head,
    chief: host(target),
    gate: host(start),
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
