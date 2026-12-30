import { youthReader } from "./engine/youthDays";
import { isDeepStrictEqual } from "node:util";
import type { QimenMethod } from "../../../shared/qimenMethod";
import {
  annualPillarAt,
  buildBaziChart,
  birthYinSeed,
} from "../../../shared/bazi";
import type { Purchase, ReportProfile } from "../../../shared/fullReportOrder";
import { toBaziEngineInput } from "../baziDiagnosis/input";
import { checkLibraries } from "./dossier";
import seasons from "./seasons/seasons.json";
import prevention from "./prevention/prevention.json";
import { createFullReport, foodCycles, type ReportInput } from "./report";
import { createWeeklyPlan, scheduleMonths } from "./weekly";
import { checkOrder } from "./book/sequence";
import { currentSolarMonth } from "./solarMonth";
import { exportBook } from "./book/export";
import { authorizeBookCommission } from "./language";
import { interactiveView } from "./interactive";
import { denied, root, type Vault, ReadingError } from "./vault";
import {
  type Member,
  type RecordItem,
  type Prepare,
  type Credits,
  sha,
} from "./access";

let checked: ReturnType<typeof checkLibraries> | undefined;
export function libraries() {
  return (checked ??= checkLibraries(seasons, prevention));
}
type Edition = Extract<Purchase, { product: "book" }>["edition"];
export function bookOptions(
  member: Member,
  subjectId: string,
  edition: Edition
) {
  // 订单只能由已核实站长身份的账号在专用入口签发。普通订单永不继承上次委托。
  if (edition === "ordinary") return { orderId: subjectId };
  if (!member.owner) denied();
  if (edition === "personal")
    return { orderId: subjectId, privateBookOwner: subjectId };
  const privateBookOwner = "account-" + member.id;
  return {
    orderId: subjectId,
    privateBookOwner,
    commission: authorizeBookCommission({
      subjectId,
      orderId: subjectId,
      requestedBy: privateBookOwner,
    }),
  };
}
export function reportFor(
  member: Member,
  item: Pick<RecordItem, "id" | "input" | "edition"> &
    Partial<Pick<RecordItem, "start" | "plan">>,
  answers?: RecordItem["plan"]["answers"]
) {
  if (!item.input || !item.edition || item.id !== item.input.subjectId)
    denied();
  const opt = bookOptions(member, item.id, item.edition);
  // 旧印本的周方案若已记下开书前换色，重读时保持原书搭配，不重排旧单。
  const { plan, start } = item;
  const printed =
    start && plan?.subjectId === item.id && plan.start === start
      ? plan.kitchen?.cycles?.slice(0, 2)
      : undefined;
  const keepPrintedMenu =
    !!start && printed?.some(c => c.change && c.change.date < start);
  const report = createFullReport(
    { role: "user", subjectId: item.id },
    item.input,
    libraries(),
    answers ? { subjectId: item.id, values: answers } : undefined,
    undefined,
    opt.privateBookOwner,
    "basic",
    { ...opt, issueDay: start, keepPrintedMenu }
  );
  // 有些旧印本已经裁掉换色日期，补色却仍按整月选。只认本单两节气
  // 都与旧算法重算一致的快照，不把存档里的任意颜色写回读本。
  const change = report.months[0].phases[1]?.start;
  if (printed && start && change && change < start && !item.input.editorial) {
    const previous = foodCycles(
      item.input,
      report.months.slice(0, 1),
      [true],
      keepPrintedMenu ? undefined : start
    );
    if (isDeepStrictEqual(previous, printed))
      report.kitchen.cycles.splice(0, previous.length, ...previous);
  }
  return report;
}
function profile(
  order: {
    requestId: string;
    profile: ReportProfile;
    qimenMethod?: QimenMethod;
  },
  start: string,
  includeBirth = true
): ReportInput {
  const { birth } = order.profile;
  if (Date.UTC(birth.year, birth.month - 1, birth.day) > Date.parse(start))
    throw new ReadingError("请核对出生日期。");
  const chart = buildBaziChart(toBaziEngineInput(order.profile));
  // 单购周方案不附生时盘，但按命盘安排日程时同样需要确定出生时刻。
  const dst = chart.timeBasis.chinaDst;
  if (dst?.ambiguous || dst?.nonexistent)
    throw new ReadingError(
      "出生时刻在夏令时跳时或重复区间，请先核对出生时分与时差。"
    );
  return {
    subjectId: order.requestId,
    ageAtIssue:
      Number(start.slice(0, 4)) -
      birth.year -
      Number(
        Number(start.slice(5, 7)) * 100 + Number(start.slice(8, 10)) <
          birth.month * 100 + birth.day
      ),
    ...(includeBirth
      ? {
          birthPan: {
            subjectId: order.requestId,
            seed: birthYinSeed(chart, order.qimenMethod),
          },
        }
      : {}),
    pillars: Object.values(chart.pillars).map(p => p.ganzhi),
    luck: chart.luck.steps.map(l => ({
      // 首步序号来自原盘。旧档或截取后的运表不能仅凭第一行推定童限。
      ...(l.step === 1 && l.startLocal === chart.luck.startLocal
        ? { step: l.step }
        : {}),
      // 交运日按原表，所属流年按同一时刻与立春比较。内部运表不留时分。
      transitionYear: annualPillarAt(
        Date.parse(l.startLocal.replace(" ", "T") + "Z") -
          chart.timeBasis.timezoneOffsetMinutes * 60_000
      ).ganzhiYear,
      start: l.startLocal.slice(0, 10),
      pillar: l.ganzhi,
    })),
    startMonth: currentSolarMonth(start),
  };
}
export const pdfKey = (id: number, digest: string) => {
  if (!/^[a-f0-9]{64}$/.test(digest)) denied();
  return root(id) + "books/" + digest + ".pdf";
};
export function issuer(vault: Vault, print = exportBook): Prepare {
  return async (member, order, start, endExclusive) => {
    const subjectId = order.requestId,
      lib = libraries();
    if (order.product === "wellness") {
      const personal = order.profile
        ? reportFor(member, {
            id: subjectId,
            start,
            input: profile(
              { requestId: subjectId, profile: order.profile },
              start,
              false
            ),
            edition: "ordinary",
          })
        : undefined;
      const schedule = personal
        ? scheduleMonths(personal.months, start, endExclusive)
        : undefined;
      return {
        language: null,
        ...(schedule ? { schedule } : {}),
        plan: createWeeklyPlan({
          subjectId,
          lib,
          start,
          endExclusive,
          months: schedule,
          kitchen: personal?.kitchen,
        }),
      };
    }
    const input = profile(order, start);
    // 只在新购命书时确定受众。重读旧单、清除问卷和单购周方案不重新分版。
    const reader = youthReader(input.ageAtIssue!);
    if (reader) input.youth = reader;
    // 同一份订购偏好只存入原有私密问卷，原命盘、订单摘要及 PDF 地址不另存原文。
    const answers = order.meal ? { subjectId, values: order.meal } : undefined;
    const report = reportFor(
      member,
      {
        input,
        start,
        id: subjectId,
        edition: order.edition,
      },
      order.meal
    );
    const view = interactiveView(report, { issueDay: start });
    if (view.months.length !== 24 || view.years.length !== 5)
      throw new ReadingError("命书资料不全，未扣积分。");
    const plan = createWeeklyPlan({
      subjectId,
      start,
      endExclusive,
      lib,
      answers,
      months: report.months,
      kitchen: report.kitchen,
    });
    const options = bookOptions(member, subjectId, order.edition);
    const out = await print({ role: "user", subjectId }, input, lib, {
      ...options,
      issueDay: start,
      answers,
    });
    if (
      !checkOrder(report, out.order) ||
      Buffer.from(out.pdf.subarray(0, 5)).toString() !== "%PDF-" ||
      out.languages.book !== report.locale ||
      out.pdf.length < 1024
    )
      throw new ReadingError("命书排印未通过，未扣积分。");
    const bytes = Buffer.from(out.pdf),
      digest = sha(bytes),
      key = pdfKey(member.id, digest);
    try {
      await vault.put(key, bytes, "0");
    } catch (error) {
      const exists = await vault.read(key);
      if (!exists || sha(exists.bytes) !== digest) throw error;
    }
    return { plan, input, pdf: digest, language: report.locale };
  };
}
export const credits: Credits = {
  async canPay(id, amount) {
    // 扣費先用個人餘額，不足才查團隊，兩份餘額不能相加抵扣。
    const { getCredits } = await import("../../credits");
    const { balance, teamCredits } = await getCredits(id);
    return balance >= amount || (teamCredits?.available ?? 0) >= amount;
  },
  async charge(id, amount, key) {
    const billing = await import("../../credits");
    try {
      return await billing.deductCreditsAmount(
        id,
        amount,
        "fullReport",
        key.startsWith("fullReportAnswer/")
          ? "独立阅读问答"
          : "命书或年度个性化养生",
        { chargeKey: key }
      );
    } catch (error) {
      if (error instanceof billing.InsufficientCreditsError)
        return { success: false, cost: 0 };
      throw error;
    }
  },
  async state(id, key, reverse) {
    return (await import("../../credits")).readChargeRefundState(
      id,
      key,
      reverse
    );
  },
  async refund(id, key, reverse) {
    await (
      await import("../../credits")
    ).refundChargeByKey({
      userId: id,
      chargeKey: key,
      refundKey: reverse,
      reason: key.startsWith("fullReportAnswer/")
        ? "问答未交付"
        : "命书或养生未成功开通",
      actionForLog: "fullReportRefund",
    });
  },
};
