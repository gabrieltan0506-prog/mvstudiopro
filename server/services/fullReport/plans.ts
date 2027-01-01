import { foods } from "../../../shared/fullReportMealOptions";
import { contrastFor } from "./engine/monthContrast";
import { withoutTaste } from "./menuTaste";
import { mealChoices } from "../../../shared/fullReportWeekly";
import { healthAlert } from "../../../shared/fullReportChat";
import { briefs } from "./briefs";
import { z } from "zod";
import { toSimplifiedChinese } from "../simplifiedChinese";

export const themes = ["事業", "合約", "收支", "家庭", "感情", "出行"] as const;
type Theme = (typeof themes)[number];
type Topic = "diet" | "sleep" | "activity" | "stress";
const question = z.enum(["yes", "no", "skip"]);
const civilDate = z.iso.date();
export const preferences = z.strictObject({
  ...mealChoices,
  goal: z.enum(["diet", "sleep", "activity", "stress"]).optional(),
  climate: z.enum(["hot", "cold", "rain", "mild"]).optional(),
  nightShift: question.optional(),
  away: question.optional(),
  limitedActivity: question.optional(),
  supplement: z.string().trim().max(2000).optional(),
  appointments: z
    .array(
      z.strictObject({
        date: civilDate,
        kind: z.enum(["checkup", "visit", "vaccination"]),
      })
    )
    .optional(),
});
export type Preferences = z.infer<typeof preferences>;

// “不碰”和“吃不了”也能描述非饮食安排。只在食材前后识别，避免把上行的偏好拼到下行。
const ingredient = [
  ...foods,
  ..."海鲜 鱼类 虾 蟹 肉 荤 蛋 奶 牛奶 乳制品 豆类 花生 坚果 面粉 辣".split(
    " "
  ),
].join("|");
const avoid = "不(?:能|可)?[碰沾食]|戒食|吃不了|喝不了|避免食用";
const avoidFood = new RegExp(
  `(?:${avoid})(?:${ingredient})|(?:${ingredient})我?(?:${avoid})`
);

// 僅在服務端識別明確限制。時間偏好不影響菜譜，補充原文不傳給模型。
export function hideMenu(answers: Preferences): boolean {
  if (answers.restrictFood === "yes") return true;
  if (!answers.supplement) return false;
  const note = toSimplifiedChinese(answers.supplement.normalize("NFKC"));
  const text = note.replace(new RegExp("[\\p{Z}\\p{C}\\p{P}]", "gu"), "");
  return (
    healthAlert(text) !== "none" ||
    avoidFood.test(note.replace(new RegExp("[\\p{Zs}\\p{Cf}\\t]", "gu"), "")) ||
    /忌|禁|限食|不(?:能|可以|方便|可|宜|想|要)?(?:吃|喝|食用|饮用|摄入|加(?!班))|素食|吃素|茹素|不耐|无麸质|戒糖|低盐|低钠|低钾|限[水盐钠钾糖]|清真|过敏|allerg|intoleran|vegetarian|vegan|glutenfree|dairyfree|nutfree/i.test(
      text
    )
  );
}

// 活動限制不等於疾病或已就醫，明確的行動困難也要避開步行安排。
export function movementRestricted(a: Preferences): boolean {
  if (a.limitedActivity === "yes") return true;
  if (!a.supplement) return false;
  return /(?:不能|无法|不宜|不可|不方便|不可以|禁止|没法)(?:走|步行|站立|运动|活动|散步|行走)|行动不便|活动受限|卧床|走不了|轮椅/.test(
    toSimplifiedChinese(a.supplement.normalize("NFKC")).replace(/\s+/g, "")
  );
}

type Term = Record<Topic, string> & {
  name: string;
  focus: string;
  climate: string;
  reason: string;
  frequency: string;
  alternative: string;
  exception: string;
  track: string;
  topicIds: string[];
};
type Advice = {
  id: string;
  action: string;
  alternative: string;
  track: string;
  exceptions: string;
};
type Month = {
  id: string;
  start: string;
  endExclusive: string;
  tag: string;
  topics: readonly string[];
  action: string;
  tendency: string;
  basis: readonly string[];
};
const names: Record<Topic, string> = {
  diet: "飲食",
  sleep: "作息",
  activity: "活動",
  stress: "情志",
};
const visits = {
  checkup: "已約體檢",
  visit: "已約覆診",
  vaccination: "已約接種",
};

// 命盤僅決定哪個生活情境值得預先騰出時間。健康內容只由選答、實況和已核指引選取。
export function planFor(
  m: Month,
  term: Term,
  guidance: readonly Advice[],
  a: Preferences
) {
  const reference = (id: string) => {
    const item = guidance.find(x => x.id === id);
    if (!item) throw Error("節氣所需的預防資料缺漏");
    return item;
  };
  const climateId: "heat" | "cold" | undefined =
    a.climate === "hot" ? "heat" : a.climate === "cold" ? "cold" : undefined;
  const away = a.away === "yes";
  const shift = a.nightShift === "yes";
  const constrained = movementRestricted(a);
  const daily = a.goal ?? (shift ? "sleep" : away ? "diet" : undefined);
  const conflict =
    (a.climate === "hot" && term.focus === "cold") ||
    (a.climate === "cold" && term.focus === "heat");
  const key = daily ?? (conflict ? climateId : undefined) ?? term.focus;
  const modern = reference(key);
  const usePersonal = key !== term.focus;
  const brief = briefs[term.name];
  if (!brief) throw Error("節氣缺少月曆短句");
  const habit = usePersonal ? modern.action : brief[1];
  const options = {
    hot: () => reference("heat").action,
    cold: () => reference("cold").action,
    rain: () => "若路滑或有雷雨警報，取消戶外安排，留在安全的室內。",
    mild: () => "出門前按當日天氣和路況選擇時段。",
  };
  const limited =
    constrained && ["activity", "cold", "heat", "sun"].includes(key);
  const suppressMenu = hideMenu(a);
  const restrictedDiet =
    (key === "diet" || key === "foodSafety") && suppressMenu;
  const alternative = usePersonal ? modern.alternative : term.alternative;
  const hotActivity =
    a.climate === "hot" &&
    !limited &&
    ["activity", "heat", "sun"].includes(key);
  const week = usePersonal ? modern.track : term.track;
  const regular =
    a.nightShift === "no"
      ? "每天按平日作息留一段空檔。"
      : "按實際班表留一段空檔。";
  const routine = shift
    ? "輪班時以主睡眠為準，醒後再安排。"
    : away
      ? "出發前先確認用餐和休息的地方。"
      : regular;
  const context =
    m.topics.some(t => toSimplifiedChinese(t) === "出行") && a.away !== "no"
      ? "若需往返，先把交通時間從可用時段扣掉。"
      : "若這件事臨時加時，先挪動能改期的那一項。";
  return {
    name: term.name,
    focus: key,
    label: restrictedDiet
      ? "核對飲食要求"
      : limited
        ? "活動調整"
        : hotActivity
          ? "避開高溫"
          : daily
            ? names[daily]
            : conflict
              ? "按天氣調整"
              : brief[0],
    context: "「" + m.tag + "」期間，" + context,
    reason: limited
      ? "按目前方便的活動範圍調整，先確認能得到哪些協助。"
      : restrictedDiet
        ? "依照已確認的飲食要求選擇餐點。"
        : conflict && !daily
          ? "以你填寫的實際冷暖調整。"
          : a.goal
            ? "你選擇先照顧" + names[a.goal] + "。"
            : shift
              ? "按輪班時段安排休息。"
              : away
                ? "配合外出時的用餐條件。"
                : term.reason,
    suppressMenu,
    climateFocus: climateId,
    climate: a.climate ? options[a.climate]() : term.climate,
    routine,
    habit: restrictedDiet
      ? "按已確認的飲食要求安排，先核對可用食材。"
      : limited
        ? "先記錄需要協助的時段，有醫囑時依照醫囑安排。"
        : hotActivity
          ? "先避開高溫，改在清涼室內按體力分段活動。"
          : habit,
    frequency: restrictedDiet
      ? "每次備餐或點餐前核對一次。"
      : limited
        ? "按已確認的活動安排，每週回看一次。"
        : key === "activity" && usePersonal
          ? "按週分段，週末檢視合計時數。"
          : usePersonal
            ? "每日安排一次，週末檢視是否合用。"
            : brief[2],
    alternative: restrictedDiet
      ? "外食前先核對配料，不確定時改選已確認合適的餐點。"
      : limited
        ? "先和能協助的人商量方便的時間。"
        : hotActivity
          ? "找不到涼爽場所便延後，等天氣合適再安排。"
          : alternative,
    week: restrictedDiet
      ? "這週用餐時，哪些配料還需要核對？"
      : limited
        ? "本週記下活動是否方便，哪些時段需要協助。"
        : week,
    exception: usePersonal ? modern.exceptions : term.exception,
    extraCaution:
      climateId && climateId !== key
        ? reference(climateId).exceptions
        : undefined,
    check: "本週留下最容易做到的一項，下週只調整一個時段。",
  };
}

export function appointmentsFor(m: Month, a: Preferences) {
  return a.appointments
    ?.filter(v => v.date >= m.start && v.date < m.endExclusive)
    .sort((x, y) => x.date.localeCompare(y.date))
    .map(v => ({ date: v.date, title: visits[v.kind] }));
}
// 自填文字留在私有輸入，不回顯原文、不當成病史或指令。只採用清楚表達的安排偏好。
export function scheduleNote(text?: string) {
  text = withoutTaste(text ?? "");
  if (!text) return undefined;
  const v = toSimplifiedChinese(text);
  const preferred = v.match(
    new RegExp(
      "^(?:我)?(?:只方便|希望|想|偏好)(?:在)?(清晨|上午|午休|下午|傍晚|晚饭后)(?:安排|活动|练习|进行)?[。！]?$",
      "u"
    )
  );
  if (!preferred) return "另有文字補充，請在安排前核對原意。";
  const names: Record<string, string> = { 晚饭后: "晚飯後" };
  return (
    "按你補充的偏好，先在" +
    (names[preferred[1]] ?? preferred[1]) +
    "留一段空檔。"
  );
}

type Action = [string, string, string, string];
const actions: Record<Theme, Action> = {
  事業: [
    "有人要求先出樣件或增加一輪試做",
    "先備一頁範圍說明，標出交件人和驗收人。",
    "先約好範圍和驗收條件，再試做一小段。",
    "交件後核對回覆，將新增要求另列。",
  ],
  合約: [
    "對方提出改主體、改權限或延後驗收",
    "把舊版、修訂版與往來紀錄並排。",
    "逐項核對誰簽、誰付、誰驗收及到期日。",
    "簽完把雙方持有的版本及附件逐一對齊。",
  ],
  收支: [
    "預計到帳的日期與實際支付錯開",
    "分列已收到、待收和已答應的支出。",
    "只把已到帳部分列入可用款。",
    "月末以流水核對，未收部分記下次聯絡日。",
  ],
  家庭: [
    "家人臨時需要陪伴或共同支付費用",
    "先問當事人需要誰在場、要多久。",
    "確認分工，將交通和照護留出空檔。",
    "約定下一次聯絡，確認分工是否還合用。",
  ],
  感情: [
    "雙方都願意再見面或談下一步",
    "先各自提出方便的時段及不方便的事。",
    "把一件具體安排談清，給對方改期的空間。",
    "見面後分開確認感受和下次安排，不替對方決定。",
  ],
  出行: [
    "要去現場、探親或臨時改期",
    "核實地址、交通、聯絡人及能否改期。",
    "出門前看實際路況，需要時改為遠端。",
    "到達後確認回程與下一次交接，避開趕場。",
  ],
};
export function actionFor(theme: Theme) {
  const [trigger, prepare, act, review] = actions[theme];
  return { theme, trigger, prepare, act, review };
}
export function eventsFor(m: Month) {
  const chosen = new Set<Theme>();
  for (const raw of m.topics) {
    const key = themes.find(
      t => toSimplifiedChinese(t) === toSimplifiedChinese(raw)
    );
    if (key) chosen.add(key);
  }
  if (!chosen.size || !m.basis.length)
    throw Error(m.id + " 缺事件主題或推演依據");
  const focus = contrastFor(m);
  return Array.from(chosen).map(theme => ({
    ...actionFor(theme),
    ...(focus?.theme === theme
      ? { trigger: focus.trigger, act: focus.act }
      : {}),
    scenario: m.tendency,
    action: m.action,
  }));
}
