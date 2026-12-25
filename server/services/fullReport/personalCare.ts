import type { Report } from "./report";
import { seasonKitchen } from "./book/seasonKitchen";

// 只把实际年龄用于预防提醒。四柱不参与医疗风险计算。
export function screening(age?: number) {
  if (age === undefined)
    return ["未提供年齡，不推算檢查期限。可在個人化調整中選填病史與家族史。"];
  if (age < 18)
    return [
      "未滿十八歲，請由監護人與兒科醫師核對成長紀錄和例行保健，不套用成人篩查。",
    ];
  const pressure =
    age >= 40
      ? "若未確診高血壓，回看過去一年有沒有量過血壓。若沒有，可約一次常規量測。"
      : "若上次血壓正常且沒有較高風險，可與醫師商量每三至五年量一次血壓。";
  const colon =
    age >= 45 && age <= 75
      ? "若無症狀且屬一般風險，找出上次大腸癌篩查的方式與日期；未做過可向醫師詢問糞便檢測或腸鏡。"
      : age > 85
        ? "一般風險且沒有症狀時，不再例行篩查大腸癌。若有血便或排便習慣改變，應及時就醫。"
        : age > 75
          ? "是否繼續篩查取決於過往檢查與健康狀況，請與醫師個別商議。"
          : "若直系親屬有大腸癌病史，記下親屬確診年齡，請醫師評估篩查時點。";
  return [pressure, colon];
}
export const consultation = "奇門遁甲佈局：催官、催財、健康相關佈局另詢。";
export function careNotes(d: Report) {
  const [a, b] = d.years;
  const terms = d.months[0].terms;
  const dishes = terms.map(t =>
    seasonKitchen(t.plan.name, 0, d.kitchen, d.menuStyle, d.taste)
  );
  const phase = d.annualPeriods.find(p => p.phases.length > 1)?.phases[1];
  const month = d.analysis.cards[1].pillar[1],
    day = d.analysis.cards[2].pillar[0];
  const occasion = phase
    ? phase.start + " 起，若臨時加單，先留出用餐和休息時間再答應交期。"
    : "每逢交節，對照一次下月已答應的工作量。";
  return {
    intro:
      day +
      "日生於" +
      month +
      "月。" +
      "在「" +
      a.work.label +
      "」的日子，把會面排在正餐前後，避免兩場接連擠掉午飯。" +
      occasion,
    food:
      terms.map((t, i) => t.plan.name + "做" + dishes[i].dish).join("，") +
      "。",
    reasons: terms
      .map((t, i) => t.plan.name + "　" + dishes[i].reason)
      .join(" "),
    clothes: terms[0].plan.name + "：" + dishes[0].clothing,
    change: [a, b].map(y => [String(y.year), y.remedy]),
  };
}
