import { expect, it, vi } from "vitest";
vi.mock("./writer", () => ({
  realBaziWriterDeps: {},
  createLimiter: () => {
    throw Error("不应调用成文");
  },
  writeWithFallback: () => {
    throw Error("不应调用成文");
  },
}));
import { buildBaziChart } from "../../../shared/bazi/chart";
import { getBirthQimenYears } from "../../../shared/bazi/qimenYears";
import {
  baziDiagnosisInputSchema,
  baziDiagnosisPrice,
  baziOutlookPlan,
} from "../../../shared/baziDiagnosis";
import { prepareBaziChart } from "./input";
import { outlookRanges } from "./outlook";
import { deriveBaziJobId, startBaziDiagnosis } from "./service";

const order = baziDiagnosisInputSchema.parse({
  requestId: "11111111-2222-4333-8444-555555555555",
  birth: { year: 1901, month: 2, day: 22, hour: 10, minute: 17 },
  gender: "male",
  span: "year3",
  topics: ["wealth"],
  startYear: 2026,
});
const now = Date.UTC(2026, 11, 26);
it("普通新单不加步，只有表尾不足时按所问年补排", () => {
  const normal = prepareBaziChart(
    { ...order, birth: { ...order.birth, year: 1995 } },
    now
  );
  expect(normal.chart.luck.steps.length).toBe(12);
  const { chart, years } = prepareBaziChart(order, now);
  expect(chart.luck.steps.length).toBe(13);
  expect(years.map(y => y.luckSegments.at(-1)?.luck?.ganzhi)).toEqual([
    "丁丑",
    "丁丑",
    "丁丑",
  ]);
  for (const method of ["yinpan", "zhirun", "chaibu"] as const) {
    const r = getBirthQimenYears(chart, { year: 2026 }, method);
    expect(r.years[0].segments.at(-1)?.from).toBe("2027-01-04 12:17:00");
  }
});
it("实交归属前一流年，倒数第二年也需查后运进气", () => {
  const birth = { ...order.birth, month: 4, day: 19 };
  const short = buildBaziChart({
    ...birth,
    gender: "female",
    autoChinaDst: true,
  });
  expect(() => getBirthQimenYears(short, { year: 2025 })).toThrow(
    "超出已排大运"
  );
  const r = prepareBaziChart(
    { ...order, birth, gender: "female", startYear: 2025, span: "year1" },
    now
  );
  expect(r.years[0].luckSegments[0]).toMatchObject({
    earlyEntry: { char: "乙" },
    luck: { ganzhi: "乙巳" },
  });
});
it("超界新请求在读规则和计费前被拦截，原请求仍直接取回", async () => {
  const read = vi.fn(async (): Promise<Buffer | null> => null);
  const stop = vi.fn(async () => {
    throw new Error("不应触发");
  });
  const deps = {
    read,
    charge: stop,
    ruleTable: stop,
    balance: stop,
    createIfAbsent: stop,
    log: () => {},
  };
  const user = { id: 42, role: "user" };
  for (const span of ["year1", "year3"] as const) {
    const input = {
      ...order,
      birth: { ...order.birth, year: 1900, month: 2, day: 5 },
      gender: "female" as const,
      span,
      startYear: 2099,
    };
    await expect(startBaziDiagnosis(user, input, deps)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "起算年份超出可推算范围，请调整后重试",
    });
  }
  read.mockResolvedValueOnce(Buffer.from("{}"));
  await expect(startBaziDiagnosis(user, order, deps)).resolves.toMatchObject({
    jobId: expect.any(String),
  });
  expect(stop).not.toHaveBeenCalled();
});
it("诊断年表允许末年2099，禁止把2100无分段的整柱回退当精确流年", () => {
  const input = {
    ...order,
    birth: { ...order.birth, year: 2090, month: 7, day: 25 },
  };
  for (const span of ["year1", "year3"] as const) {
    const startYear = span === "year1" ? 2099 : 2097;
    const r = prepareBaziChart({ ...input, span, startYear }, now);
    expect(r.years.at(-1)?.year).toBe(2099);
    expect(r.years.at(-1)?.luckSegments.length).toBe(2);
    expect(() =>
      prepareBaziChart({ ...input, span, startYear: startYear + 1 }, now)
    ).toThrow("起算年份超出可推算范围");
  }
});

it("加购取实际方案，补齐末步，计价和旧单口径不变", () => {
  const input = { ...order, span: "year1" as const, startYear: 2027 };
  for (const [outlookSpan, expected, price] of [
    ["half", 1, 610],
    ["step1", 2, 1010],
    ["step2", 4, 1910],
    ["step3", 6, 2810],
  ] as const) {
    const req = { ...input, maritalStatus: "married" as const, outlookSpan };
    const prepared = prepareBaziChart(req, now);
    const ranges = outlookRanges(
      prepared.chart,
      prepared.startYear,
      outlookSpan
    );
    expect(ranges).toHaveLength(expected);
    expect(ranges[0].fromYear).toBe(2027);
    expect(ranges.at(-1)?.toYear).toBe(2026 + 5 * expected);
    expect(baziDiagnosisPrice(req)).toBe(price);
  }
  const student = {
    ...input,
    maritalStatus: "single" as const,
    singleStage: "student" as const,
  };
  expect(baziOutlookPlan(student)).toMatchObject({ span: "step1", credits: 0 });
  expect(baziDiagnosisPrice({ ...student, outlookSpan: "step3" })).toBe(1910);
  expect(baziOutlookPlan({ ...input, outlookSpan: "step3" }).span).toBeNull();
});

it("主时段可算但展望超界时新单不扣；重复请求直接返回原单", async () => {
  const req = {
    ...order,
    span: "year1" as const,
    birth: { ...order.birth, year: 2090 },
    startYear: 2097,
    maritalStatus: "married" as const,
    outlookSpan: "step3" as const,
  };
  expect(
    prepareBaziChart({ ...req, outlookSpan: undefined }, now).years
  ).toHaveLength(1);
  const user = { id: 42, role: "user" };
  const read = vi
    .fn(async (): Promise<Buffer | null> => null)
    .mockResolvedValueOnce(Buffer.from("{}"));
  const stop = vi.fn(async () => {
    throw Error("不应触发");
  });
  const deps = {
    read,
    ruleTable: stop,
    charge: stop,
    balance: stop,
    createIfAbsent: stop,
    log: () => {},
  };
  await expect(startBaziDiagnosis(user, req, deps)).resolves.toEqual({
    jobId: deriveBaziJobId(user.id, req.requestId),
  });
  await expect(
    startBaziDiagnosis(
      user,
      { ...req, requestId: "99999999-2222-4333-8444-555555555555" },
      deps
    )
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
    message: "起算年份超出可推算范围，请调整后重试",
  });
  expect(stop).not.toHaveBeenCalled();
});
