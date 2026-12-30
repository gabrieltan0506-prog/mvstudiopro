import { z } from "zod";

export const weeklyTopics = ["diet", "sleep", "activity", "stress"] as const;
export const weeklyDifficulties = [
  "time",
  "budget",
  "taste",
  "place",
  "other",
] as const;
export type WeeklyTopic = (typeof weeklyTopics)[number];
export type WeeklyDifficulty = (typeof weeklyDifficulties)[number];
export const weeklyTopicLabels = {
  diet: "饮食",
  sleep: "起居",
  activity: "运动",
  stress: "情志",
};
export const weeklyDifficultyLabels = {
  time: "时间不合适",
  budget: "预算有限",
  taste: "口味或习惯不合适",
  place: "场地不方便",
  other: "其他困难",
};

const topic = z.enum(weeklyTopics);
const difficulty = z.enum(weeklyDifficulties);
const text = z.string().min(1);
const index = z.int().min(1).max(53);
const revision = z.int().nonnegative();
const base = { week: index, revision };
const id = text.max(64);
const selection = z.enum(["yes", "no", "skip"]).optional();
export const mealChoices = {
  menuStyle: z.enum(["quick", "steam", "plant", "seasonal"]).optional(),
  restrictFood: selection,
};
export const weeklyAnswers = z.strictObject({
  ...mealChoices,
  goal: topic.optional(),
  nightShift: selection,
  away: selection,
  limitedActivity: selection,
  climate: z.enum(["hot", "cold", "rain", "mild"]).optional(),
  supplement: z.string().trim().max(2000).optional(),
  appointments: z
    .array(
      z.strictObject({
        date: z.iso.date(),
        kind: z.enum(["checkup", "visit", "vaccination"]),
      })
    )
    .optional(),
});
export type WeeklyAnswers = z.infer<typeof weeklyAnswers>;
export const weeklyEvent = z.discriminatedUnion("type", [
  z.strictObject({
    ...base,
    type: z.literal("preferences"),
    values: weeklyAnswers,
  }),
  z.strictObject({ ...base, type: z.literal("clear") }),
  z.strictObject({
    ...base,
    type: z.literal("report"),
    confirmed: z.literal(true),
    topic,
    difficulty,
    supplement: z.string().trim().max(500).optional(),
  }),
  z.strictObject({ ...base, type: z.literal("choose"), id }),
  z.strictObject({ ...base, type: z.literal("confirm"), id }),
  z.strictObject({ ...base, type: z.enum(["reject", "skip", "okay"]) }),
]);
export type WeeklyEvent = z.infer<typeof weeklyEvent>;

const followUp = z.strictObject({
  status: z.enum([
    "ask",
    "options",
    "preview",
    "accepted",
    "rejected",
    "skipped",
    "okay",
    "failed",
    "medical",
  ]),
  alert: z.enum(["none", "medical", "emergency"]),
  prompt: text,
  options: z.array(z.strictObject({ id, text })).max(2),
  topic: topic.optional(),
  difficulty: difficulty.optional(),
  selectedId: id.optional(),
});
const date = z.iso.date();
const week = z.strictObject({
  index,
  start: date,
  end: date,
  focus: text,
  climate: text,
  terms: z
    .array(z.strictObject({ name: text, start: date, end: date }))
    .min(1)
    .max(2),
  actions: z.record(topic, text),
  review: text,
  caution: text,
  followUp,
  adjusted: z.array(topic).max(4).default([]),
});
export type WeeklyWeek = z.infer<typeof week>;
// 北京公历日，周首尾均含当天。年度的 endExclusive 是第一天无权访问的日期。
export const weeklyPlanSchema = z.strictObject({
  subjectId: text.max(128).refine(s => s === s.trim()),
  answers: weeklyAnswers.default({}),
  kitchen: z
    .strictObject({
      // 只保留食衣搭配，原始四柱和运程不进周方案。
      cycles: z
        .array(
          z.strictObject({
            term: z.string().min(2).max(4),
            year: z.union([z.literal(0), z.literal(1)]),
            main: z.int().min(0).max(4),
            partner: z.int().min(0).max(4),
            use: z.enum(["補", "洩", "制", "平"]),
            change: z
              .strictObject({
                date,
                main: z.int().min(0).max(4),
                partner: z.int().min(0).max(4),
              })
              .optional(),
          })
        )
        .max(48)
        .optional(),
      tone: z.int().min(0).max(4),
      accent: z.int().min(0).max(4),
      age: z.int().min(0).max(130).optional(),
      youth: z.enum(["parent", "student"]).optional(),
    })
    .optional(),
  start: date,
  endExclusive: date,
  revision,
  weeks: z.array(week).length(53),
});
export type WeeklyPlan = z.infer<typeof weeklyPlanSchema>;
// 只用于阅读。每个节气区间共用一份详情，原存档及用户输入不含这些字段。
export type WeeklyGuide = {
  name: string;
  start: string;
  endExclusive: string;
  clothing: string;
  routine: string;
  meal?: {
    dish: string;
    ingredients: string;
    method: string;
    alternative: string;
  };
};
export type PublicWeeklyPlan = Omit<
  WeeklyPlan,
  "subjectId" | "answers" | "kitchen"
> & {
  answers: Omit<WeeklyAnswers, "supplement">;
  hasSupplement: boolean;
  guides?: WeeklyGuide[];
  kitchenNote?: string;
  checks?: string[];
  ageAtIssue?: number;
  youth?: "parent" | "student";
  menuReason?: string;
};
export function publicWeeklyPlan(plan: WeeklyPlan): PublicWeeklyPlan {
  const {
    start,
    endExclusive,
    revision,
    weeks,
    answers: { supplement, ...answers },
  } = weeklyPlanSchema.parse(plan);
  return {
    start,
    endExclusive,
    revision,
    weeks,
    answers,
    hasSupplement: !!supplement,
  };
}
