import {
  birthBusiness,
  businessYear,
  capitalAndSales,
} from "../../../../shared/bazi/yinBusiness";
import { Converter } from "opencc-js";
import { projectedPractice } from "../../../../shared/qimenPractice";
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
import { palace, type YinPan } from "../../../../shared/bazi/yinPan";
import type { Phase } from "./calendar";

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
  early = false
) {
  const { yearStem: a, yearBranch: b, luck } = points[0];
  if (!luck) throw Error("缺少大運當令字");
  const same = luck.n === a.n || luck.n === b.n;
  const key =
    points.map(p => p.luck!).find(p => p.marks.length) ??
    (b.marks.length ? b : a.marks.length ? a : same ? luck : a);
  const theme = student
    ? "學業"
    : year.money.level < 0
      ? "收支"
      : year.work.level < 0
        ? "工作"
        : year.home.level < 0
          ? "家中安排"
          : ((
              {
                生: "收支",
                开: "工作",
                景: "文書",
                休: "日程",
                杜: "流程",
                死: "日程",
                惊: "溝通",
                伤: "日程",
              } as Record<string, string>
            )[key.door] ?? "工作");
  // 年支所落的门提示当年要核对的场景。先看岁运条件，再把建议落到原八字的主题。
  const checks: Record<string, Record<string, string>> = {
    學業: {
      休: "把一週的課表排開，給薄弱科目留固定的複習時間。",
      生: "選一個能累積作品的課題，先確認資料能否取得。",
      伤: "用限時練習找出最容易失分的一步。",
      杜: "先向院系核對先修要求和報名資格。",
      景: "提交申請前，逐份核對成績、證明和截止日。",
      死: "先補齊未結的課程，再決定是否加修。",
      惊: "面試前練習用一分鐘講清選題和自己的貢獻。",
      开: "把目標院校的招生條件和自己的準備逐項對照。",
    },
    收支: {
      休: "把近期能推遲的支出和固定開銷分開列。",
      生: "先核對一筆實際回款能否覆蓋交付成本。",
      伤: "重新估算返工和運輸費用由誰承擔。",
      杜: "對照付款條件，查清哪一筆還差驗收文件。",
      景: "把報價單和最終結算逐項對照。",
      死: "清點積壓庫存和未結尾款。",
      惊: "有爭議的費用逐筆留存確認記錄。",
      开: "接新單前先核實首款和交貨日。",
    },
    工作: {
      休: "先排好交接日期，留出接手人熟悉業務的時間。",
      生: "談新增業務時，把相應人手和預算一併談清。",
      伤: "先用一件樣品確認規格，再排整批工期。",
      杜: "把審批卡在哪一關、誰能簽字問清楚。",
      景: "向外發布前，先核對署名、數據和使用範圍。",
      死: same
        ? "交接時逐項簽收，記下未結事項的負責人和日期。"
        : "先結清上一項任務，再承諾下一個期限。",
      惊: "會後把爭議與已決事項分開記，請對方核對。",
      开: "換崗前確認職責、權限和考核方式。",
    },
  };
  const check =
    (early && pan.method === "yinpan" && theme === "溝通"
      ? "先把待確認的分歧列成清單，交接時逐項確認。"
      : undefined) ??
    checks[theme]?.[b.door] ??
    (
      {
        家中安排: "排定外出日期前，先問清家人哪天能接手。",
        文書: "送件前核對版本、署名與收件人。",
        日程: "給最容易延後的環節多留一天。",
        流程: "先試做一件，再定整批交付日期。",
        溝通: "會後把雙方承諾寫下來，請對方核對。",
      } as Record<string, string>
    )[theme];
  if (!check) throw Error("缺少流年對照内容");
  const { verdict, reason, action } = periodGuidance(
    pan,
    points,
    early,
    !!monthPair
  );
  const stage = monthPair
    ? "起運前以月柱代運，" + monthPair + "。"
    : early
      ? "尚未交運，先看下步大運。"
      : "大運以" + luck.symbol + "當令。";
  const contact = cash && !monthPair && businessYear(cash, b.n);
  const evidence =
    stage +
    guidanceText(reason) +
    (contact ? "若有經營，" + guidanceText(contact) : "");
  const judgment = guidanceText(verdict) + "。";
  const yin = pan.method === "yinpan";
  return {
    evidence,
    detail: judgment + (yin ? "化解建議　" + guidanceText(action) : "") + check,
    short:
      (yin ? judgment : "") +
      check +
      (yin
        ? guidanceText(projectedPractice(points, early, !!monthPair).short)
        : ""),
    theme,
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
  first: Phase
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
      "宮。"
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
  return (year: Year, phases: readonly Phase[]) => {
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
      const note = phaseNote(
        pan,
        [point],
        year,
        student,
        cash,
        undefined,
        early
      );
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
