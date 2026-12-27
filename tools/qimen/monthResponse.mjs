import {
  adultSegment,
  sameBirthPillars,
  firstEntryTrial,
} from "./sameBirthPillars.mjs";
import { capitalAndSales, branchMatch } from "../../shared/bazi/yinBusiness.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { compass } from "../../shared/qimenFace.ts";
import { pressureNotes } from "./pressureReview.mjs";
import { checkAt } from "./periodJoint.mjs";

// 沿用应期生产者的运、年、月交集，不从整月评分或复盘实绩倒推应期。
export function monthSignals(chart, pan, segment, timing) {
  if (
    pan.purpose !== "birth" ||
    pan.method !== "yinpan" ||
    pan.manual ||
    !sameBirthPillars(chart, pan) ||
    !segment.luck ||
    !segment.from ||
    !segment.to ||
    !adultSegment(chart, segment) ||
    !["stem", "branch"].includes(segment.half) ||
    segment.monthAsLuck ||
    segment.approximate ||
    firstEntryTrial(segment)
  )
    return [];
  const result = [];
  for (const { luck, annual, months } of timing.overlap) {
    for (const m of months) {
      if (!m.work && !m.cash) continue;
      const subject = annual.title + "（" + annual.star + "）";
      const basis =
        "运" +
        luck.by +
        "、年" +
        annual.by +
        "、月" +
        m.by +
        "均" +
        annual.verb +
        "原局" +
        subject +
        "。" +
        (new Set([luck.by, annual.by, m.by]).size < 3
          ? "同字重复不加权。"
          : "");
      for (const topic of ["work", "cash"]) {
        if (!m[topic]) continue;
        result.push({
          topic,
          basis,
          conflict: topic === "work" && timing.work?.board.state === "help",
          no: m.no,
          pillar: m.pillar,
          start: m.start,
          end: m.end,
          seal:
            topic === "cash" &&
            annual.char === "乙" &&
            annual.type === "stemCombine" &&
            ["正印", "偏印"].includes(annual.star) &&
            !!timing.cash?.constraint,
        });
      }
    }
  }
  return result;
}

// 同一宫可有几个角色，合列一次。只核与本月直接相关的事项宫，不能把对宫的刑墓移到本宫。
export function monthResponse(chart, pan, row, part, signals) {
  const hits = signals.filter(
    v =>
      v.start === part.from &&
      v.end === part.to &&
      v.pillar === row.pillar &&
      v.no === row.no
  );
  if (!hits.length) return null;
  const topics = [],
    places = new Map();
  const mark = (n, name) => {
    const link = branchMatch(row.n, n);
    if (!link) return;
    if (!places.has(n)) places.set(n, { n, link, roles: [] });
    places.get(n).roles.push(name);
  };
  for (const topic of ["work", "cash"]) {
    const rows = hits.filter(h => h.topic === topic);
    if (!rows.length) continue;
    const basis = [...new Set(rows.map(r => r.basis))].join("");
    let action;
    if (topic === "work") {
      if (part.work.source === "分歧" || rows.some(v => v.conflict)) {
        action =
          (part.work.source === "分歧"
            ? "本月事业判断相反"
            : "岁运中明印受制与岗位获助并见") +
          "，暂不合断。只核实职责、授权与交接记录，不据此布置。";
      } else {
        mark(pan.locate(pan.pillars[3][0]), "岗位");
        action =
          "明印受冲克，先核岗位职责、审批人和交接期限。把口头提名与正式任命分开记录，不能据此推定升迁或离职。";
      }
    } else {
      const { capital, sales } = capitalAndSales(pan);
      mark(capital.n, "资金戊");
      mark(sales.n, "生门");
      action = rows.some(h => h.seal)
        ? "财印同时受牵制，先核对合同、验收凭据与付款条件。把借款和家人支援单列，再核对经营实收能否覆盖固定支出。"
        : "将订单、验收和到账分开核对。已交付未收款的，逐笔确认付款人和期限。到账再扣成本费用，不能以成交推结余。";
    }
    topics.push({ topic, basis, action });
  }
  const sites = [];
  for (const { n, link, roles } of places.values()) {
    const c = pan.cells[n];
    const limits = palaceLabels(n, c, pan.chief);
    if (!limits.length) continue;
    const title = roles.join("、") + " · " + compass[n] + " · 与月支" + link;
    const review =
      checkAt(chart, pan, n) +
      pressureNotes(c).join("") +
      (limits.includes("空亡")
        ? roles.includes("资金戊")
          ? "资金先看银行实收，未到账的款项不计入可用余额。"
          : roles.includes("生门")
            ? "交易先查订单和验收回执，不以意向代替成交。"
            : "岗位先看书面授权与生效日期。"
        : "");
    sites.push({ n, title, direction: compass[n], review });
  }
  return { topics, sites };
}
