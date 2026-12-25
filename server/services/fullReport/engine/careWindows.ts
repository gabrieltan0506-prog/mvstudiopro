import type { careGuards } from "./careGuards";
import type { Report } from "../report";
type Phase = Report["annualPeriods"][number]["phases"][number];
type Guard = ReturnType<typeof careGuards>;

// 第34课的传统部位象独列。功能是日常可观察的变化，安全措施看实际场景，不给疾病或事故定概率。
export function careWindow(
  p: Phase,
  g: Guard,
  work: string,
  fallback: [string, string],
  scene: string
) {
  const has = (kind: string, a: string, b: string) =>
    g.branch.events.some(
      e => e.kind === kind && e.chars.includes(a) && e.chars.includes(b)
    );
  const dry = g.branch.events.some(
    e =>
      e.kind === "harm" &&
      e.chars.includes("酉") &&
      e.chars.includes("戌") &&
      e.from &&
      e.chars[e.places.indexOf(e.from)] === "戌"
  );
  const watch = g.review || g.branchReview;
  const row = (
    organ: string,
    focus: string,
    action: string,
    safety: string
  ) => ({
    start: p.start,
    endExclusive: p.endExclusive,
    active: p.active,
    organ,
    focus,
    action,
    safety,
  });
  if (has("sixClash", "子", "午"))
    return row(
      "心、腎",
      "睡眠",
      "晚間會談後，記下入睡時間、夜醒次數和翌日精神。",
      watch
        ? "隔早若仍打瞌睡，改搭車赴約。途中犯睏，到安全處停車。"
        : "晚歸先安排接送，疲倦時不要駕車。"
    );
  if (has("harm", "子", "未")) {
    if (dry)
      return row(
        "心包、腎、肺",
        "呼吸",
        "留意平常走同一段路是否更容易氣促。若有變化，及早就醫。",
        watch
          ? "暑天辦事避開正午，排隊時找陰涼處歇腳。"
          : "暑天外出先查天氣，在陰涼處安排休息。"
      );
    return row(
      "心包、腎",
      "排尿",
      "外出辦事時，留意夜尿次數與平日相比有無持續改變。",
      watch
        ? "夜間起身先開燈，床邊到洗手間的通道別放雜物。"
        : "夜裡起身先開燈，走道保持明亮。"
    );
  }
  if (has("sixCombine", "巳", "申") && /外拍|駐場/.test(scene))
    return row(
      "大腸",
      "排便",
      "外拍或駐場時，對照在家時的排便頻率，留意是否腹脹。",
      "開拍前巡一次動線，電線繞開走道，器材箱靠邊放。"
    );
  if (has("sixCombine", "巳", "申"))
    return row(
      "大腸",
      "排便",
      "作息改變時，留意排便次數、糞便形態及腹部感受。",
      "在外用餐時，生熟食物分開夾取，不共用夾子。"
    );
  if (dry)
    return row(
      "肺、咽喉",
      "呼吸與發聲",
      "若連日開會，留意聲音沙啞或咳嗽是否在休息後仍持續。",
      g.affected.length
        ? "到陌生會場先認清安全出口，文件箱勿堵住疏散通道。"
        : "開會前確認出口位置，保持疏散通道暢通。"
    );
  if (has("halfCombine", "巳", "酉"))
    return row(
      "肺、口齒",
      "咀嚼",
      "留意咬食時有無不適，刷牙若反覆出血，約牙醫檢查。",
      /續訂|增購/.test(scene)
        ? "續約訊息留到停妥車再回覆，別邊開車邊看手機。"
        : "駕車前先設好導航，行駛中別操作手機。"
    );
  const stress = g.branch.events.find(e =>
    ["sixClash", "harm", "punishment", "triplePunishment"].includes(e.kind)
  );
  const organ = stress
    ? Array.from(
        new Set(
          g.branch.buried
            .filter(s => s.order === 0 && stress.places.includes(s.at))
            .map(
              s =>
                ({
                  甲: "膽",
                  乙: "肝",
                  丙: "小腸",
                  丁: "心",
                  戊: "胃",
                  己: "脾",
                  庚: "大腸",
                  辛: "肺",
                  壬: "膀胱",
                  癸: "腎",
                })[s.stem]
            )
        )
      ).join("、")
    : "無突出組合";
  return row(
    organ,
    fallback[0],
    fallback[1],
    watch
      ? "返程先確認精神狀態，犯睏時別開車。"
      : "安排「" + work + "」時留足轉程時間，停妥車再接電話。"
  );
}
