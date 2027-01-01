import { isHiddenRepeat, outerStems } from "../../../../shared/bazi/yinHidden";
import {
  birthBusiness,
  businessYear,
  capitalAndSales,
  fundingNote,
  fundingSources,
} from "../../../../shared/bazi/yinBusiness";
import { Converter } from "opencc-js";
import { workEvidence } from "./jointWork";
import { periodGuidance } from "../../../../shared/bazi/qimenYears";
import type {
  BirthGrid,
  BirthPalaces,
} from "../../../../shared/fullReportView";
import { qimenLabels } from "../../../../shared/qimenMethod";
import {
  projectYinPeriod,
  restoreYinPan,
  type BirthSeed,
} from "../../../../shared/bazi/yinBirth";
import {
  branchPalace,
  validPillar,
  palace,
  type YinPan,
} from "../../../../shared/bazi/yinPan";
import type { Phase, CalendarMonth } from "./calendar";
import { monthCashEvidence, monthWorkEvidence } from "./birthMonth";
import type { MonthLayer } from "./monthContrast";

export type BirthInput = { subjectId: string; seed: BirthSeed };
type Year = {
  pillar: string;
  work: { level: number };
  money: { level: number };
  home: { level: number };
};
type Projection = ReturnType<typeof projectYinPeriod>;
const toTraditional = Converter({ from: "cn", to: "tw" });
function guidanceText(text: string) {
  return toTraditional(text).replaceAll("幹", "干").replaceAll("偏兇", "偏凶");
}

// 只补充条件，不改动原有分值、结论、应期或大运交接。
function traditional(s: string) {
  return s
    .replaceAll("盘", "盤")
    .replaceAll("闰", "閏")
    .replaceAll("补", "補")
    .replaceAll("门", "門")
    .replaceAll("击", "擊")
    .replaceAll("开", "開")
    .replaceAll("伤", "傷")
    .replaceAll("惊", "驚")
    .replaceAll("兑", "兌")
    .replaceAll("离", "離")
    .replaceAll("阳", "陽")
    .replaceAll("阴", "陰");
}
function phaseNote(
  pan: YinPan,
  points: Projection[],
  year: Year,
  student: boolean,
  cash: ReturnType<typeof capitalAndSales>,
  monthPair?: string,
  early = false,
  workPressure = false,
  aligned = false
) {
  const { yearStem: a, yearBranch: b, luck } = points[0];
  if (!luck) throw Error("缺少大運當令字");
  const { reason } = periodGuidance(pan, points, early, !!monthPair);
  const stage = monthPair
    ? "起運前以月柱代運，" + monthPair + "。"
    : early
      ? "尚未交運，先看下步大運。"
      : "大運以" + luck.symbol + "當令。";
  const contact = cash && !monthPair && businessYear(cash, b.n);
  const cell = pan.cells[points[0].platform];
  const sources =
    aligned && cash && !monthPair && !student
      ? fundingSources(pan, points)
      : [];
  const funding = sources.length > 0;
  const warning = funding ? fundingNote(cell) : "";
  const evidence =
    stage +
    guidanceText(reason) +
    (contact ? "若有經營，" + guidanceText(contact) : "") +
    (funding
      ? guidanceText(
          "资金与岗位同宫，流年有生助。" +
            cell.god +
            "、天" +
            cell.star +
            "星、" +
            cell.door +
            "门，" +
            cell.sky[0] +
            "加" +
            cell.ground[0] +
            "。" +
            sources.map(x => x.text).join("")
        )
      : "");
  // 只把同一运段、同一事项的共同判断写入长短两版。宫位定位不推导收支。
  if (workPressure && !student && !monthPair && year.work.level === -1) {
    return {
      evidence,
      detail:
        "本段崗位交接需要留意。化解建議　交接前請接手人獨立試做一次，先補齊所缺的資料與權限。",
      short: "崗位交接前請接手人獨立試做一次，確認資料和權限齊備。",
      theme: "工作",
    };
  }
  if (funding) {
    return {
      evidence,
      detail:
        guidanceText(warning) +
        "支援來源待核，先看實際到帳日期與金額。未兌現的款項先不列入可用資金。",
      short:
        (sources.some(x => x.limited) ? "臨時支援只作應急。" : "") +
        "支援與借款另記，營業收入只計實收。",
      theme: "資金核對",
    };
  }
  const at = (p: Projection["yearStem"]) =>
    p.symbol + "在" + traditional(p.name + "宮，見" + p.door + "門");
  return {
    evidence,
    detail:
      a.n === b.n
        ? "年干" +
          a.symbol +
          "與年支" +
          b.symbol +
          "同在" +
          traditional(a.name + "宮，見" + a.door + "門。")
        : "年干" + at(a) + "。年支" + at(b) + "。",
    short: "",
    theme: "歲運對照",
  };
}

// 从签发用的同一张盘取值，不用阅读日重排。中五的地盘干寄坤，不另造星门。
function birthGrid(pan: YinPan): BirthGrid {
  const { method, pillars, dun, ju, chief, gate } = pan;
  return {
    method,
    pillars: [...pillars],
    dun,
    ju,
    chief,
    gate,
    day: pan.locate(pillars[2][0]),
    hour: pan.locate(pillars[3][0]),
    cells: [4, 9, 2, 3, 5, 7, 8, 1, 6].map(n => {
      if (n === 5)
        return {
          n,
          name: palace(n),
          sky: "",
          ground: pan.center,
          star: "",
          door: "",
          god: "",
          void: false,
          horse: false,
          pressure: false,
        };
      const { name, sky, ground, star, door, god, horse, pressure } =
        pan.cells[n];
      return {
        n,
        name,
        sky,
        ground,
        star,
        door,
        god,
        void: pan.cells[n].void,
        horse,
        pressure,
      };
    }),
  };
}

// 同宫只标暗干伏吟，不改星门、四害或八字日分。与纸本外沿共用同一排法。
export function birthHiddenNote(grid: BirthGrid) {
  if (!isHiddenRepeat(grid)) return "";
  const hidden = outerStems(grid).find(edge => edge.n === grid.chief);
  if (!hidden) throw Error("生時盤暗干缺失");
  return traditional(
    "暗干伏吟，按旬首入中，" +
      palace(grid.chief) +
      "宮暗干" +
      hidden.text +
      "。"
  );
}

function locateSymbol(grid: BirthGrid, symbol: string): number {
  if (symbol === "甲") return grid.chief;
  if ("子丑寅卯辰巳午未申酉戌亥".includes(symbol)) return branchPalace(symbol);
  return grid.cells.find(c => c.sky.includes(symbol))?.n ?? 0;
}

// 阅读与纸本从固定盘逐字复算，返回白名单字段，拒绝混入别年的落宫。
export function checkedBirthPalaces(
  grid: BirthGrid,
  year: string,
  active: string,
  value?: BirthPalaces
): BirthPalaces | undefined {
  if (
    !validPillar(year) ||
    !/^[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]{1,2}$/.test(active)
  )
    return undefined;
  const luck = Array.from(active, c => locateSymbol(grid, c));
  const yearStem = locateSymbol(grid, year[0]),
    yearBranch = locateSymbol(grid, year[1]);
  if (
    !value ||
    !yearStem ||
    !yearBranch ||
    luck.includes(0) ||
    !Array.isArray(value.luck) ||
    value.luck.length !== luck.length ||
    luck.some((n, i) => n !== value.luck[i]) ||
    value.yearStem !== yearStem ||
    value.yearBranch !== yearBranch
  )
    return undefined;
  return { luck, yearStem, yearBranch };
}

function rowPalaces(points: Projection[]): BirthPalaces {
  return {
    luck: points.map(p => p.luck!.n),
    yearStem: points[0].yearStem.n,
    yearBranch: points[0].yearBranch.n,
  };
}

// 全书仅按首段决定是否出现经营对照，跨首运不会改写出生盘说明。
function businessNote(
  grid: BirthGrid,
  first: Pick<Phase, "active" | "luck">,
  student: boolean,
  age?: number
) {
  if (student || first.active === first.luck || (age !== undefined && age < 18))
    return "";
  return guidanceText(birthBusiness(grid));
}

export function birthReader(
  input: {
    subjectId?: string;
    pillars: readonly string[];
    birthPan?: BirthInput;
    ageAtIssue?: number;
    editorial?: { audience?: string };
  },
  first: Phase,
  workPressureStarts?: ReadonlySet<string>
) {
  if (input.birthPan === undefined) return;
  if (
    !input.birthPan ||
    !input.subjectId?.trim() ||
    input.birthPan.subjectId !== input.subjectId
  )
    throw Error("生時盤與命主不符");
  const { seed } = input.birthPan;
  const pan = restoreYinPan(seed, input.pillars);
  const grid = birthGrid(pan);
  const student = input.editorial?.audience === "student";
  const trade = businessNote(grid, first, student, input.ageAtIssue);
  const cash = trade ? capitalAndSales(pan) : null;
  const signs = (c: YinPan["cells"][number]) => c.name + "宮" + c.door + "門";
  const name = traditional(qimenLabels[pan.method]);
  const how = pan.timing
    ? traditional(
        (pan.timing.repeat ? "闰" : "") +
          pan.timing.chosen +
          pan.timing.yuan +
          "，符頭" +
          pan.timing.fuTou +
          (pan.method === "zhirun"
            ? "，按芒種、大雪超九日置閏"
            : "，按交節時刻換局")
      )
    : "四數相加 " +
      pan.four.join("＋") +
      "＝" +
      pan.sum +
      "，" +
      (pan.sum! % 9 ? "除九餘" + pan.ju : "整除取九");
  const natal = traditional(
    name +
      " · " +
      pan.dun +
      "遁" +
      pan.ju +
      "局，日干" +
      pan.pillars[2][0] +
      "落" +
      signs(pan.cells[pan.locate(pan.pillars[2][0])]) +
      "，時干" +
      pan.pillars[3][0] +
      "落" +
      signs(pan.cells[pan.locate(pan.pillars[3][0])]) +
      "，值符在" +
      palace(pan.chief) +
      "宮，值使在" +
      palace(pan.gate) +
      "宮。" +
      birthHiddenNote(grid)
  );
  const rules =
    [
      how,
      pan.timing ? "僅按所選方法定局，歲運落宮為輔助對照" : "",
      pan.method === "yinpan" && seed.lunarBranch !== pan.pillars[0][1]
        ? "年柱按立春，定局按春節取" + seed.lunarBranch + "年"
        : "",
      seed.solar ? "採真太陽時" : "採當地標準時",
      seed.dst ? "已校正夏令時" : "",
      seed.advanced ? "按原課提前五分鐘交時" : "",
      seed.zi ? "子初換日" : "",
      pan.method === "yinpan" && seed.leap ? "閏月按同名月取數" : "",
    ]
      .filter(Boolean)
      .join("，") + "。";
  const readYear = (year: Year, phases: readonly Phase[]) => {
    const rows = phases.map(({ luck, active, start, endExclusive, early }) => {
      if (active === luck && luck === input.pillars[1] && !early) {
        const points = Array.from(active, symbol =>
          projectYinPeriod(pan, year.pillar, symbol)
        );
        const places = points.map(p => traditional(palace(p.luck!.n)));
        const pair = places
          .map((name, i) => active[i] + "落" + name + "宮")
          .join("、");
        const note = phaseNote(pan, points, year, student, cash, pair);
        return {
          start,
          endExclusive,
          luck,
          active,
          early,
          palaces: rowPalaces(points),
          ...note,
          luckPalace: places.join("、"),
        };
      }
      if (!luck.includes(active) || active.length !== 1)
        throw Error("流年與當令字不符");
      const point = projectYinPeriod(pan, year.pillar, active);
      const work = workEvidence(
        input.pillars,
        pan,
        year.pillar,
        luck,
        active,
        early
      );
      const note = phaseNote(
        pan,
        [point],
        year,
        student,
        cash,
        undefined,
        early,
        workPressureStarts?.has(start) === true &&
          !!work?.paired &&
          work.state === "pressure",
        !!work
      );
      // 一方无明确方向仍保留另一方的线索。同题相反不写入，单项不改全年分。
      if (work && !student && (input.ageAtIssue ?? 18) >= 18 && !note.short) {
        if (work.paired && work.state !== "help" && work.state !== "pressure") {
          const source = work.paired === "year" ? "年" : "月";
          note.evidence +=
            "八字運干" +
            active +
            "與流年干" +
            year.pillar[0] +
            "同制原局" +
            source +
            "干明印。";
          note.detail += "先核對授權與分工是否有變，不據此認定已調職。";
          note.short = "核對現有授權及分工。";
        } else if (!work.paired && work.state === "pressure") {
          const trigger = [point.yearStem, point.yearBranch].find(
            x => x.toPlatform === "克我" || x.n + point.platform === 10
          )!;
          note.evidence +=
            "奇門" +
            trigger.symbol +
            "落" +
            traditional(trigger.name) +
            "宮，" +
            (trigger.toPlatform === "克我"
              ? "克時干所在的"
              : "對沖時干所在的") +
            traditional(pan.cells[point.platform].name) +
            "宮。";
          note.detail += "工作安排可能受限，先確認由誰審批、誰能代辦。";
          note.short = "先確認審批與代辦人。";
        }
      }
      return {
        start,
        endExclusive,
        luck,
        active,
        early,
        palaces: rowPalaces([point]),
        ...note,
        luckPalace: traditional(palace(point.luck!.n)),
      };
    });
    return {
      name,
      natal: [natal, trade].filter(Boolean).join("\n"),
      rules,
      grid,
      rows,
    };
  };
  const aligned =
    pan.method === "yinpan" &&
    !input.editorial &&
    (input.ageAtIssue ?? 0) >= 18 &&
    input.pillars.every((v, i) => v === pan.pillars[i]);
  return Object.assign(readYear, {
    month(m: CalendarMonth, layers: readonly MonthLayer[]) {
      if (
        !aligned ||
        m.phases.length !== layers.length ||
        m.phases.some(p => p.active === p.luck)
      )
        return [];
      return [
        ...monthWorkEvidence(pan, m, layers),
        ...monthCashEvidence(pan, m, cash),
      ].filter(Boolean);
    },
  });
}
export type BirthReading = ReturnType<
  NonNullable<ReturnType<typeof birthReader>>
>;
export function shortBirthNote(p?: BirthReading) {
  if (!p?.rows.length) return "";
  const common = p.rows.every(x => x.short === p.rows[0].short);
  const steps = p.rows.map(
    (x, i) =>
      (i
        ? (x.start.slice(0, 4) !== p.rows[0].start.slice(0, 4)
            ? x.start.slice(0, 4) + "年"
            : "") +
          Number(x.start.slice(5, 7)) +
          "月" +
          Number(x.start.slice(8, 10)) +
          "日起"
        : "") +
      (x.active === x.luck
        ? "月柱代運，" +
          x.luckPalace
            .split("、")
            .map((n, j) => x.active[j] + "落" + n + "宮")
            .join("、")
        : (x.early ? "未交運先看" : "") +
          x.active +
          "落" +
          x.luckPalace +
          "宮") +
      (common ? "" : "。" + x.short)
  );
  return (
    " " +
    p.name +
    " · " +
    (common ? steps.join("，") + "。" + p.rows[0].short : steps.join(""))
  );
}
