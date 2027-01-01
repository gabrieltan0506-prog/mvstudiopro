import { expect, it, vi } from "vitest";
import { buildBaziChart } from "../../../shared/bazi";
import { createFullReport } from "./report";
import { planFor } from "./plans";
import {
  publicWeeklyPlan,
  type WeeklyAnswers,
  type WeeklyPlan,
} from "../../../shared/fullReportWeekly";
import { seasonKitchen } from "./book/seasonKitchen";
import { interfaceText } from "./language";
import { periodFrom } from "./period";
import { currentSolarMonth } from "./solarMonth";
import { checkLibraries } from "./dossier";
import seasons from "./seasons/seasons.json";
import prevention from "./prevention/prevention.json";
import {
  createWeeklyPlan,
  confirmedWeekLimits,
  weekForReading,
  weeklyView,
  hideMenu,
  updateWeeklyPlan,
  type WeeklyAdvisor,
} from "./weekly";
const lib = checkLibraries(seasons, prevention);
const subjectId = "weekly-test-only";
function create(values: WeeklyAnswers = {}) {
  return createWeeklyPlan({
    subjectId,
    lib,
    start: "2027-01-01",
    endExclusive: "2028-01-01",
    answers: { subjectId, values },
  });
}
const success: WeeklyAdvisor = async ({ choices }) => ({
  status: "answered",
  alert: "none",
  provider: "hydrogen",
  choice: 0,
  answer: choices[0],
  sources: [],
});
const report = {
  type: "report",
  confirmed: true,
  topic: "activity",
  difficulty: "time",
};
function send(
  plan: WeeklyPlan,
  action: object,
  advisor: WeeklyAdvisor = success
) {
  return updateWeeklyPlan({
    subjectId,
    lib,
    plan,
    event: { week: 1, revision: plan.revision, ...action },
    advisor,
  });
}
it("当地冷暖覆盖相反季节的复盘和情志，活动受限时不从情志另开步行建议", () => {
  const cold = create({ climate: "cold" });
  const summer = cold.weeks.find(
    w => w.terms.length === 1 && w.terms[0].name === "大暑"
  )!;
  expect(summer.review).toContain("衣物");
  expect(summer.actions.stress).not.toContain("凉处");
  const hot = create({ climate: "hot" });
  const winter = hot.weeks.find(
    w => w.terms.length === 1 && w.terms[0].name === "小寒"
  )!;
  expect(winter.review).toContain("休息点");
  const restricted = create({ limitedActivity: "yes" });
  const spring = restricted.weeks.find(
    w => w.terms.length === 1 && w.terms[0].name === "立春"
  )!;
  expect(spring.actions.stress).not.toMatch(/同走|步行/);
  expect(spring.actions.activity).toContain("医嘱");
});
it.each(["hot", "rain", "cold"] as const)(
  "本周确认后仍保留 %s 限制，下周追问，再次反馈不重复当前方案",
  async climate => {
    const plan = create({ climate });
    const advisor = vi.fn(success);
    const pending = await send(
      plan,
      { ...report, supplement: "只能在午休安排 test-private" },
      advisor
    );
    expect(JSON.stringify(advisor.mock.calls)).not.toContain("test-private");
    const option = pending.weeks[0].followUp.options[0];
    expect(option.text).toContain(plan.weeks[0].actions.activity);
    const preview = await send(pending, { type: "choose", id: option.id });
    expect(preview.weeks[0].actions).toEqual(plan.weeks[0].actions);
    const saved = await send(preview, { type: "confirm", id: option.id });
    expect(saved.weeks[0].actions).toEqual({
      ...plan.weeks[0].actions,
      activity: option.text,
    });
    expect(saved.weeks[1].actions).toEqual(plan.weeks[1].actions);
    expect(saved.weeks[1].followUp.prompt).toContain("上周调整了运动");
    const again = await send(saved, {
      ...report,
      supplement: "只能在午休安排",
    });
    expect(again.weeks[0].followUp.options).toHaveLength(1);
    expect(again.weeks[0].followUp.options[0].text).not.toBe(option.text);
    const refused = await send(again, { type: "reject" });
    expect(refused.weeks[0].actions).toEqual(saved.weeks[0].actions);
    await expect(
      send(refused, { type: "choose", id: option.id })
    ).rejects.toThrow(/重新选择/);
  }
);
it("拒答、超时、无效编号、跳过都保留安排，疾病提示不访问模型", async () => {
  const plan = create({ limitedActivity: "yes" });
  const choices = await send(plan, report);
  expect(
    choices.weeks[0].followUp.options.every(v => /医嘱|活动限制/.test(v.text))
  ).toBe(true);
  const skipped = await send(choices, { type: "skip" });
  expect(skipped.weeks[0].actions).toEqual(plan.weeks[0].actions);
  const advisor = vi.fn(success);
  advisor
    .mockRejectedValueOnce(Error("test timeout"))
    .mockResolvedValueOnce({
      status: "refused",
      alert: "none",
      provider: "local",
      answer: "无法提供",
      sources: [],
    })
    .mockResolvedValueOnce({
      status: "answered",
      alert: "none",
      provider: "hydrogen",
      answer: "内文不可用",
      choice: 9,
      sources: [],
    });
  for (let n = 0; n < 3; n++) {
    const failed = await send(plan, report, advisor);
    expect(failed.weeks[0].followUp).toMatchObject({
      status: "failed",
      options: [],
    });
    expect(failed.weeks[0].actions).toEqual(plan.weeks[0].actions);
  }
  const alert = await send(plan, { ...report, supplement: "胸痛" }, advisor);
  expect(alert.weeks[0].followUp).toMatchObject({
    status: "medical",
    alert: "emergency",
    options: [],
  });
  expect(advisor).toHaveBeenCalledTimes(3);
});
it("改问卷不回显原文，省略保留、空串单独删除、整份清除移除日程", async () => {
  const base = create({
    supplement: "仅测试隐藏",
    appointments: [{ date: "2027-01-05", kind: "visit" }],
  });
  const visible = publicWeeklyPlan(base);
  expect(JSON.stringify(visible)).not.toContain("仅测试隐藏");
  const kept = await send(base, {
    type: "preferences",
    values: { ...visible.answers, nightShift: "yes" },
  });
  expect(kept.answers.supplement).toEqual(base.answers.supplement);
  const removed = await send(kept, {
    type: "preferences",
    values: { ...visible.answers, supplement: "" },
  });
  expect(removed.answers).not.toHaveProperty("supplement");
  expect(removed.weeks[0].caution).toContain("复诊");
  const cleared = await send(removed, { type: "clear" });
  expect(cleared.answers).toEqual({});
  expect(cleared.weeks[0].caution).not.toContain("已约复诊");
});

it.each(["2026-12-23", "2027-01-01", "2027-11-08", "2028-02-29"])(
  "单购旧单 %s 动态补全每日详情，跨节气与赠书第十三月一致",
  start => {
    const endExclusive = start.endsWith("-02-29")
      ? "2029-02-28"
      : Number(start.slice(0, 4)) + 1 + start.slice(4);
    const plan = createWeeklyPlan({ lib, subjectId, start, endExclusive });
    const view = weeklyView(plan, lib);
    expect(plan).not.toHaveProperty("guides");
    expect(view).not.toHaveProperty("subjectId");
    expect(view.weeks).toEqual(plan.weeks);
    const guides = view.guides!;
    expect(guides.length).toBeGreaterThanOrEqual(24);
    expect(guides.length).toBeLessThanOrEqual(26);
    expect(guides[0].start).toBe(start);
    expect(guides.at(-1)?.endExclusive).toBe(endExclusive);
    const calendar = periodFrom(currentSolarMonth(start));
    for (const [i, g] of Array.from(guides.entries())) {
      if (i) expect(guides[i - 1].endExclusive).toEqual(g.start);
      const month = calendar.findIndex(
        m => m.start <= g.start && g.start < m.endExclusive
      );
      expect(month).toBeGreaterThanOrEqual(0);
      const recipe = seasonKitchen(g.name, month < 12 ? 0 : 1);
      expect(g.meal?.dish).toBe(interfaceText(recipe.dish));
      expect(g.meal?.ingredients).toContain("1人份");
      expect(
        [g.meal?.method, g.meal?.alternative, g.routine, g.clothing].every(
          Boolean
        )
      ).toBe(true);
    }
    const corrupt = structuredClone(plan);
    corrupt.weeks[0].terms[0].name = "不是有效节气";
    expect(() => weeklyView(corrupt, lib)).toThrow(/日期和节气/);
  }
);
it("受限活动与轮班不提供步行作息，不向模型揭露医嘱或复诊背景，原方案保留限制", async () => {
  const plan = create({
    nightShift: "yes",
    limitedActivity: "yes",
    climate: "hot",
  });
  const guide = weeklyView(plan, lib).guides!;
  expect(
    guide.every(g => g.routine.includes("班表") && g.clothing.includes("浅色"))
  ).toBe(true);
  const advisor = vi.fn(success);
  const alternatives = await send(plan, report, advisor);
  expect(advisor).toHaveBeenCalledOnce();
  expect(JSON.stringify(advisor.mock.calls)).not.toMatch(
    /医嘱|复诊|受限|活动限制|班表|炎热/
  );
  expect(
    alternatives.weeks[0].followUp.options.map(o => o.text).join("")
  ).toMatch(/医嘱.*复诊/);
});
it("疾病或饮食限制不显示菜谱，不回传补充原文；时间偏好不误挡", () => {
  expect(hideMenu({ supplement: "希望在午休" })).toBe(false);
  for (const supplement of [
    "不能吃蘿蔔",
    "我對花生過敏",
    "不吃肉",
    "我有胃病",
    "我需低鈉飲食",
    "喜爱食材：牛肉\n我吃不了牛肉",
    "不碰豬肉",
    "牛肉我不沾",
    "不食海鮮",
    "戒食雞蛋",
  ]) {
    const original = create({ supplement });
    expect(original.weeks[0].actions.diet).toContain("已确认的饮食要求");
    original.weeks[0].actions.diet = "旧版测试食材";
    const view = weeklyView(original, lib);
    expect(view.weeks[0].actions.diet).toContain("已确认的饮食要求");
    expect(original.weeks[0].actions.diet).toBe("旧版测试食材");
    expect(view.guides!.every(g => !g.meal && g.routine && g.clothing)).toBe(
      true
    );
    expect(JSON.stringify(view)).not.toContain(supplement);
  }
});

it("本地饮食约束在单购、旧单、节气正文和周详情一致，非饮食时段不误挡", async () => {
  for (const supplement of [
    "gluten free",
    "Gluten-Free",
    "不可以吃豆類",
    "吃素",
    "不要加乳製品",
    "須限鉀",
    "不\u200b吃雞蛋",
    "乳糖不耐受",
  ])
    expect(hideMenu({ supplement })).toBe(true);
  expect(hideMenu({ supplement: "只能在下午吃饭" })).toBe(false);
  expect(hideMenu({ supplement: "周末不加班" })).toBe(false);
  expect(hideMenu({ supplement: "喜爱食材：牛肉\n不碰手机" })).toBe(false);
  expect(hideMenu({ supplement: "吃不了早饭，午休方便" })).toBe(false);
  const values = { supplement: "不可以吃豆類", goal: "diet" as const };
  const base = create(values);
  const restored = await send(base, {
    type: "preferences",
    values: { goal: "diet" },
  });
  const view = weeklyView(restored, lib);
  expect(view.guides?.some(g => g.meal)).toBe(false);
  expect(
    view.weeks.every(w => w.actions.diet.includes("已确认的饮食要求"))
  ).toBe(true);
  const m = {
    id: "2027-01",
    start: base.start,
    endExclusive: base.endExclusive,
    tag: "交件",
    topics: ["事業"],
    action: "核对",
    tendency: "待定",
    basis: ["范围"],
  };
  for (const term of lib.seasons.terms) {
    const p = planFor(m, term, lib.prevention.topics, values);
    expect(p.habit + p.alternative + p.week).not.toMatch(/豆類|水果|蔬果/);
    expect(p.habit).toContain("飲食要求");
  }
  const removed = await send(restored, {
    type: "preferences",
    values: { supplement: "" },
  });
  expect(weeklyView(removed, lib).guides?.every(g => g.meal)).toBe(true);
});

it("回访不会把否定或混合时段变成方便时段", async () => {
  for (const supplement of [
    "上午無法安排",
    "下午有事，晚上才行",
    "早上忙，下午方便",
    "午休已被佔用",
  ]) {
    const advisor = vi.fn(success);
    const reply = await send(create(), { ...report, supplement }, advisor);
    expect(reply.weeks[0].followUp.status).toBe("options");
    expect(JSON.stringify(advisor.mock.calls)).not.toMatch(
      /方便时段为|花一点时间安排/
    );
  }
});

it("旧单错位时拒绝展示、回访和写入，清除仍可恢复", async () => {
  const plan = create();
  plan.weeks[12].terms[0].start = plan.weeks[12].terms[0].end;
  expect(() => weeklyView(plan, lib)).toThrow(/日期和节气/);
  const advisor = vi.fn(success);
  await expect(send(plan, report, advisor)).rejects.toThrow(/日期和节气/);
  expect(advisor).not.toHaveBeenCalled();
  const reset = await send(plan, { type: "clear" });
  expect(weeklyView(reset, lib).weeks).toHaveLength(53);
  reset.weeks[11].index = 10;
  expect(() => weeklyView(reset, lib)).toThrow(/日期和节气/);
});

it("同旬不同盘只改变生活情境，不从命盘推测饮食限制或健康日程", async () => {
  const profiles = [1991, 1983].map(year => {
    const chart = buildBaziChart({
      year,
      month: 8,
      day: 19,
      hour: 10,
      minute: 0,
      gender: "female",
      timezoneOffsetMinutes: 480,
      trueSolarTime: false,
      autoChinaDst: false,
    });
    const id = "test-person-" + year;
    const owner = { subjectId: id, role: "user" as const };
    const input = {
      subjectId: id,
      pillars: Object.values(chart.pillars).map(p => p.ganzhi),
      luck: chart.luck.steps.map(l => ({
        start: l.startLocal.slice(0, 10),
        pillar: l.ganzhi,
      })),
      startMonth: "2026-12",
    };
    const { months } = createFullReport(owner, input, lib);
    return createWeeklyPlan({
      subjectId: id,
      lib,
      start: "2027-01-01",
      endExclusive: "2028-01-01",
      months,
    });
  });
  const [a, b] = profiles;
  expect(a.weeks.some((w, i) => w.focus !== b.weeks[i].focus)).toBe(true);
  expect(a.weeks.map(w => w.actions)).toEqual(b.weeks.map(w => w.actions));
  expect(a.weeks.map(w => w.caution)).toEqual(b.weeks.map(w => w.caution));
  const advisor = vi.fn(success);
  await expect(
    updateWeeklyPlan({
      subjectId: b.subjectId,
      plan: a,
      lib,
      event: { ...report, week: 1, revision: 0 },
      advisor,
    })
  ).rejects.toThrow(/找不到年度方案/);
  expect(advisor).not.toHaveBeenCalled();
});

it("补充的明确活动限制优先于当周热天安排，不代填全年问卷", async () => {
  const original = create({ climate: "hot", limitedActivity: "skip" });
  const advisor = vi.fn(success);
  const result = await send(
    original,
    { ...report, supplement: "這週無法走路" },
    advisor
  );
  expect(result.weeks[0].followUp.status).toBe("options");
  const options = result.weeks[0].followUp.options;
  expect(options.map(o => o.text).join("")).not.toMatch(/走|分段活动|室内/);
  expect(JSON.stringify(advisor.mock.calls)).not.toMatch(
    /无法|醫|走|复诊|受限|限制/
  );
  const preview = await send(result, { type: "choose", id: options[0].id });
  const updated = await send(preview, { type: "confirm", id: options[0].id });
  expect(updated.answers).toEqual(original.answers);
  expect(updated.weeks[1].actions).toEqual(original.weeks[1].actions);
  expect(updated.weeks[0].actions.activity).toBe(options[0].text);
});

it("年度问卷的行动限制覆盖旧单、已存候选和换周后的提示", async () => {
  const base = create({ supplement: "我行動不便", limitedActivity: "skip" });
  expect(
    base.weeks.every(
      w => !/走|步行|散步/.test(w.actions.activity + w.actions.stress)
    )
  ).toBe(true);
  const old = await send(create(), report);
  const id = old.weeks[0].followUp.options[0].id;
  const pending = await send(old, { type: "choose", id });
  pending.answers = base.answers;
  const view = weeklyView(pending, lib);
  expect(view.weeks[0].followUp.options).toEqual([]);
  expect(
    view.weeks.every(
      w => !/走|步行|散步/.test(w.actions.activity + w.actions.stress)
    )
  ).toBe(true);
  await expect(send(pending, { type: "confirm", id })).rejects.toThrow(
    /重新选择/
  );
  const retry = await send(pending, {
    ...report,
    supplement: "只能在午休安排",
  });
  expect(retry.weeks[0].followUp.options[0].text).toContain(
    "在午休花一点时间安排。"
  );
  const nextId = retry.weeks[0].followUp.options[0].id;
  const preview = await send(retry, { type: "choose", id: nextId });
  const saved = await send(preview, { type: "confirm", id: nextId });
  const restored = weeklyView(saved, lib);
  expect(restored.weeks[0].actions.activity).toBe(
    retry.weeks[0].followUp.options[0].text
  );
  expect(restored.answers.limitedActivity).toBe("skip");
  saved.weeks[0].actions.activity =
    "先去户外走路。" + saved.weeks[0].actions.activity;
  expect(weeklyView(saved, lib).weeks[0].actions.activity).not.toContain(
    "走路"
  );
  expect(JSON.stringify(restored)).not.toContain("行动不便");
  expect(JSON.stringify(restored)).not.toContain("行動不便");
});

it("单购与赠送同版同周不能互用候选，旧单预览仍能从原单确认", async () => {
  const a = await send(create({ climate: "hot" }), report);
  const other = "test-gift-only";
  const b = await updateWeeklyPlan({
    subjectId: other,
    plan: { ...create({ climate: "cold" }), subjectId: other },
    lib,
    event: { ...report, week: 1, revision: 0 },
    advisor: success,
  });
  const own = a.weeks[0].followUp.options[0],
    foreign = b.weeks[0].followUp.options[0];
  expect(own.text).not.toBe(foreign.text);
  expect(own.id).not.toBe(foreign.id);
  await expect(send(a, { type: "choose", id: foreign.id })).rejects.toThrow(
    /重新选择/
  );
  for (const plan of [a, b]) {
    const f = plan.weeks[0].followUp;
    f.options.forEach((o, i) => {
      o.id = "1-0-activity-" + i;
    });
    f.status = "preview";
    f.selectedId = f.options[0].id;
  }
  const view = weeklyView(a, lib);
  const bound = view.weeks[0].followUp;
  const otherBound = weeklyView(b, lib).weeks[0].followUp;
  expect(bound.selectedId).toBe(bound.options[0].id);
  expect(bound.selectedId).not.toBe(otherBound.selectedId);
  expect(bound.selectedId).not.toContain(subjectId);
  expect(weeklyView(a, lib).weeks[0].followUp).toEqual(bound);
  expect(a.weeks[0].followUp.selectedId).toBe("1-0-activity-0");
  await expect(
    send(a, { type: "confirm", id: otherBound.selectedId })
  ).rejects.toThrow(/重新选择/);
  await expect(
    send(a, { type: "confirm", id: "1-0-activity-0" })
  ).rejects.toThrow(/重新选择/);
  const applied = await send(a, { type: "confirm", id: bound.selectedId });
  expect(applied.weeks[0].actions.activity).toBe(own.text);
});

it("只在确认后限制跨节气的七天，拒绝、再次回访和其他周不污染", async () => {
  const appointments = [
    { date: "2027-02-14", kind: "visit" },
    { date: "2027-02-14", kind: "checkup" },
    { date: "2027-02-14", kind: "vaccination" },
  ];
  const original = createWeeklyPlan({
    subjectId,
    lib,
    start: "2027-02-06",
    endExclusive: "2028-02-06",
    answers: { subjectId, values: { appointments } },
  });
  const base = weeklyView(original, lib);
  const w = original.weeks[1];
  expect(w.terms).toHaveLength(2);
  const advisor = vi.fn(success);
  const event = (plan: WeeklyPlan, action: object) =>
    send(plan, { week: 2, ...action }, advisor);
  const diet = { ...report, topic: "diet", supplement: "这周不能吃豆腐" };
  const candidate = await event(original, diet);
  const pick = candidate.weeks[1].followUp.options[0];
  const preview = await event(candidate, { type: "choose", id: pick.id });
  const rejected = await event(preview, { type: "reject" });
  for (const saved of [candidate, preview, rejected]) {
    expect(confirmedWeekLimits(saved.weeks[1])).toEqual({
      diet: false,
      activity: false,
    });
    expect(weeklyView(saved, lib).guides).toEqual(base.guides);
  }
  const selected = await event(preview, { type: "confirm", id: pick.id });
  expect(confirmedWeekLimits(selected.weeks[1])).toEqual({
    diet: true,
    activity: false,
  });
  const pending = await event(selected, {
    ...report,
    supplement: "这周无法走路",
  });
  const id = pending.weeks[1].followUp.options[0].id;
  const confirmed = await event(await event(pending, { type: "choose", id }), {
    type: "confirm",
    id,
  });
  expect(confirmed.answers).toEqual(original.answers);
  const view = weeklyView(confirmed, lib);
  const week = view.weeks[1];
  expect(confirmedWeekLimits(week)).toEqual({ diet: true, activity: true });
  expect(weekForReading(confirmed.weeks[1], confirmed.answers)).toEqual(week);
  expect(week.caution).toBe(w.caution);
  expect(week.actions.stress + week.review + week.actions.activity).not.toMatch(
    /步行|慢走|同走/
  );
  expect(JSON.stringify(advisor.mock.calls)).not.toMatch(
    /豆腐|走路|复诊|体检|接种|协助/
  );
  expect(JSON.stringify(confirmed)).not.toMatch(/这周不能吃豆腐|这周无法走路/);
  for (let i = 0; i < 365; i++) {
    const day = new Date(Date.parse(original.start) + i * 86400000)
      .toISOString()
      .slice(0, 10);
    const parts = view.guides!.filter(
      g => g.start <= day && day < g.endExclusive
    );
    expect(parts).toHaveLength(1);
    const current = parts[0],
      before = base.guides!.find(g => g.start <= day && day < g.endExclusive)!;
    expect(current.clothing).toBe(before.clothing);
    if (day >= week.start && day <= week.end) {
      expect(current.meal).toBeUndefined();
      expect(current.routine).toBe(week.actions.sleep);
    } else {
      expect(current.meal).toEqual(before.meal);
      expect(current.routine).toBe(before.routine);
    }
  }
  const again = await event(confirmed, {
    ...report,
    topic: "diet",
    supplement: "只能在午休安排",
  });
  const alt = again.weeks[1].followUp.options[0];
  const changed = await event(
    await event(again, { type: "choose", id: alt.id }),
    { type: "confirm", id: alt.id }
  );
  expect(confirmedWeekLimits(changed.weeks[1])).toEqual({
    diet: true,
    activity: true,
  });
  expect(weeklyView(changed, lib).guides).toEqual(view.guides);
});

it("早期缺少调整记录的原单按默认值回读，不从待选或相同句子推断已确认", () => {
  const legacy = create().weeks[0];
  Reflect.deleteProperty(legacy, "adjusted");
  legacy.actions.diet = "这周只选已确认合适的餐点，点餐前先核对配料。";
  expect(confirmedWeekLimits(legacy)).toEqual({ diet: false, activity: false });
  const projected = weekForReading(legacy, { supplement: "这周不能吃鸡蛋" });
  expect(projected.adjusted).toEqual([]);
  expect(projected.actions.diet).toContain("已确认的饮食要求");
  expect(legacy).not.toHaveProperty("adjusted");
});
