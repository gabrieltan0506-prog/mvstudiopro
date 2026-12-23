import {
  type WeeklyAnswers,
  type WeeklyTopic,
  type WeeklyDifficulty,
  weeklyDifficultyLabels,
} from "../../../shared/fullReportWeekly";
import { hideMenu, movementRestricted } from "./plans";
import { interfaceText } from "./language";

// 候选只改变执行时间、地点或分工，不提出疗程，不解除已有的饮食与活动限制。
type Pair = readonly [string, string];
const alternatives: Record<WeeklyTopic, Record<WeeklyDifficulty, Pair>> = {
  diet: {
    time: [
      "前一晚选好明天的午餐，给用餐留出时间。",
      "把午休写进日程，午饭前不再加新的会。",
    ],
    budget: [
      "采购前先看家里还剩哪些合适的食材，按需补买。",
      "列出这周需要的食材，先比较单价再决定分量。",
    ],
    taste: [
      "在平时能吃、也喜欢的食材里换一种搭配。",
      "点餐时请把调味汁另放，按习惯和原有要求调整。",
    ],
    place: [
      "外出前找好方便用餐的地方，提前核对配料。",
      "在日常路线附近选一家能配合饮食要求的餐馆。",
    ],
    other: [
      "先把最容易安排的一餐定下来。",
      "挑一个不赶时间的日子，把下一次用餐写进日程。",
    ],
  },
  sleep: {
    time: [
      "把睡前能延期的杂务留到醒来后。",
      "按下一次起床时间倒推，先在日程上留出睡眠时间。",
    ],
    budget: [
      "用现有手机的勿扰模式，睡前先关闭工作通知。",
      "用手边的纸笔记下收工时间，无需另买设备。",
    ],
    taste: [
      "沿用熟悉的睡前习惯，先把工作消息留到醒来再回。",
      "从收起手机开始，在睡前留一段安静时间。",
    ],
    place: [
      "先和同住者商量一段方便安静休息的时间。",
      "睡前整理休息处，把会干扰休息的物品移开。",
    ],
    other: [
      "按自己的班表，提前安排下一段主要睡眠。",
      "今天先约好收工时间，睡前不再加新的待办。",
    ],
  },
  activity: {
    time: [
      "若能安全活动，把平常的走动分成几小段。",
      "在一段工作结束后，按体力在室内平地走一小段。",
    ],
    budget: [
      "在家里平坦的地方做熟悉的活动，不添置器械。",
      "把日常家务分段完成，量力而行。",
    ],
    taste: [
      "在能安全进行的活动中，选自己熟悉的一项试试。",
      "把独自活动换成与熟人相约，按自己的体力安排。",
    ],
    place: [
      "选安全、平坦的室内路线，留好休息的位置。",
      "场地不合适就另选时段，在家量力完成日常家务。",
    ],
    other: [
      "先记录一天中方便活动的时间，再安排熟悉的活动。",
      "先找一处方便停下休息的地方，按体力决定活动量。",
    ],
  },
  stress: {
    time: [
      "收工前只记下明天最先做的一件事。",
      "把不着急的消息留到明天，今晚少安排一件事。",
    ],
    budget: [
      "用已有的纸笔写下一件想放下的事。",
      "找信任的人聊聊近况，不另安排消费。",
    ],
    taste: [
      "不想说的时候，先独自写下感受。",
      "愿意交流时，先告诉对方想倾诉还是想商量。",
    ],
    place: [
      "不方便见面时，和信任的人约一次通话。",
      "暂时没有安静的地方，就先留一段不用回消息的时间。",
    ],
    other: [
      "选一件能分工的事，问问谁方便帮忙。",
      "这周只留一段自己能决定怎么用的空闲时间。",
    ],
  },
};
const limited: Pair = [
  "按既有医嘱安排，只记录哪段时间最方便活动。",
  "保持原有活动限制，记下困难，下次复诊时询问。",
];
// 本週回訪的臨時限制不代填全年問卷，也不推斷使用者已有醫囑。
const unavailable: Pair = [
  "先记下本周哪段时间需要协助，提前和能帮忙的人约好。",
  "这周只记录遇到的困难，暂不新增活动安排。",
];
// 已採用方案的固定句子也是舊單讀取依據。修改文案時須保留歷史對照。
const restrictedMeals: Pair = [
  "这周只选已确认合适的餐点，点餐前先核对配料。",
  "这周先列出能吃的食材，按清单准备最方便的一餐。",
];
function withoutSlot(text: string) {
  return text.replace(
    /^在(?:清晨|早上|上午|午休|中午|下午|傍晚|晚饭后|下班后|周末)花一点时间安排。/,
    ""
  );
}
export function limitedDietOption(text: string) {
  return restrictedMeals.includes(withoutSlot(text));
}
export function limitedOption(text: string) {
  const action = withoutSlot(text);
  return limited.includes(action) || unavailable.includes(action);
}
export function weeklyAlternatives(
  topic: WeeklyTopic,
  difficulty: WeeklyDifficulty,
  raw: string,
  answers: WeeklyAnswers,
  current: string
) {
  const s = interfaceText(raw);
  // 僅採用肯定且單一的時段，避免把「上午無法安排」或多時段比較當成偏好。
  const positive =
    s
      .trim()
      .match(
        /^(?:我)?(?:只方便|只能|可以|方便|希望|想|偏好)?(?:在)?(清晨|早上|上午|午休|中午|下午|傍晚|晚饭后|下班后|周末)(?:安排|活动|练习|进行|方便|有空|可以)?[。！!]?$/
      )?.[1] ?? "";
  const detected: WeeklyDifficulty = /预算|太贵|费用|便宜/.test(s)
    ? "budget"
    : /场地|地方|空间|只能在家/.test(s)
      ? "place"
      : /口味|不习惯|不喜欢/.test(s)
        ? "taste"
        : /时间|太忙|加班|轮班/.test(s) || positive
          ? "time"
          : "other";
  const key = difficulty === "other" ? detected : difficulty;
  const constrained = topic === "activity" && answers.limitedActivity === "yes";
  const lead = positive ? "在" + positive + "花一点时间安排。" : "";
  const constraint =
    (key !== difficulty ? "，" + weeklyDifficultyLabels[key] : "") +
    (positive ? "，方便时段为" + positive : "");
  const avoidMovement =
    topic === "activity" &&
    (movementRestricted(answers) ||
      movementRestricted({ supplement: raw }) ||
      limitedOption(current));
  const avoidMenu =
    topic === "diet" &&
    (hideMenu(answers) ||
      hideMenu({ supplement: raw }) ||
      limitedDietOption(current));
  const primary = avoidMenu
    ? restrictedMeals
    : constrained
      ? limited
      : avoidMovement
        ? unavailable
        : alternatives[topic][key];
  // 只加減時段前綴仍是同一做法，重新回訪時不再推薦。
  const choices = primary.filter(v => !current.endsWith(v)).map(v => lead + v);
  return { constraint, choices, avoidMovement, avoidMenu };
}
