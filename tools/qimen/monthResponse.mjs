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
  if (!eligible(chart, pan, row, part)) return null;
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
  return { topics, sites: siteRows(chart, pan, places) };
}

function siteRows(chart, pan, places) {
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
  return sites;
}

// 逐月核对不生成应期。收支方向取自八字，月支只能定位，不能给交易和资金加分。
// 未发生三层再逢时，依据当令段内已有的触发条件给核对项，不读实绩。
function eligible(chart, pan, row, part) {
  return !(
    pan.purpose !== "birth" ||
    pan.method !== "yinpan" ||
    pan.manual ||
    !sameBirthPillars(chart, pan) ||
    !part.adult ||
    !row.parts.includes(part) ||
    !part.to ||
    part.from >= part.to ||
    part.layers[0].firstTrial
  );
}

// 同一段只扣掉已有应期的事项，其余仍独立核对。共有宫位不重复列拆补步骤。
export function monthlyCare(chart, pan, row, part, signal = null) {
  if (!eligible(chart, pan, row, part)) return null;
  const covered = topic => signal?.topics.some(item => item.topic === topic);
  if (covered("work") && covered("cash")) return null;
  const [luck, , month] = part.layers;
  const topics = [];
  const places = new Map();
  const include = (cell, label) => {
    const link = branchMatch(row.n, cell.n);
    if (!link || !palaceLabels(cell.n, cell, pan.chief).length) return false;
    if (!places.has(cell.n)) places.set(cell.n, { n: cell.n, link, roles: [] });
    places.get(cell.n).roles.push(label);
    return true;
  };
  const work = part.work;
  const platform = pan.cells[pan.locate(pan.pillars[3][0])];
  if (!covered("work")) {
    if (work.source === "分歧") {
      topics.push({
        topic: "work",
        basis: "双方方向相反。",
        action: "只核书面授权和交接日期，不据此调整方位。",
      });
    } else {
      const blocked = !row.platform.shared && include(platform, "岗位");
      const direction = work.month || row.platform.direction;
      if (blocked || direction < 0) {
        const basis = blocked
          ? "岗位原宫受限。"
          : work.source === "同向"
            ? "八字与奇门都见工作阻力。"
            : work.monthOpposed
              ? "八字流月正负并见，奇门单看岗位有阻力。"
              : "仅" + work.source + "见工作阻力。";
        const action =
          blocked && direction > 0
            ? "把可争取的机会与已生效的任命分开，核实授权范围和生效日。"
            : work.background > 0
              ? "运年仍有支持，先确认本月哪一步需要补签或复核，保留交接凭据。"
              : "将任务、验收人、交接期限写在同一张清单上，先处理卡住下一步的事项。";
        topics.push({ topic: "work", basis, action });
      }
    }
  }
  if (!covered("cash")) {
    const { capital, sales } = capitalAndSales(pan);
    const fund = include(capital, "资金戊"),
      trade = include(sales, "生门");
    const cues = [],
      actions = [];
    if (month.opposed) {
      cues.push("月内财项正负并见");
      actions.push("收入与支出逐笔对齐日期，分清账面金额和实际结余");
    } else if (month.level < 0) {
      cues.push("流月财项有阻");
      actions.push("先列本月必付项目和已经到账的金额，再核对差额");
    } else if (part.level < 0) {
      cues.push(
        month.level > 0 ? "月层有财路，运年综合仍有压力" : "本段收支有压力"
      );
      actions.push("将一次性进账与每月固定支出分开，确认下期仍能动用的余额");
    }
    if (luck.constraint) {
      cues.push("当令庚合乙印");
      actions.push("核对合同及验收凭据，借入款与家人支援单列");
    }
    if (fund || trade) {
      cues.push(
        fund && trade
          ? capital.n === sales.n
            ? "资金与生门共用宫受限"
            : "资金和交易两处分别受限"
          : fund
            ? "资金宫受限"
            : "生门宫受限"
      );
      if (trade) actions.push("逐单确认交付、验收和付款条件");
      if (fund) actions.push("查清可用余额与暂不能动用的款项");
    }
    if (part.funding) {
      cues.push("月支与资金宫" + row.capital);
      actions.push("核对支持方、到账凭证和用途，承诺金额不计入实收");
    }
    if (cues.length)
      topics.push({
        topic: "cash",
        basis: cues.join("，") + "。",
        action: actions.join("。") + "。",
      });
  }
  if (!topics.length) return null;
  const shared = [];
  for (const { n } of signal?.sites ?? []) {
    if (!places.has(n)) continue;
    shared.push(
      places.get(n).roles.join("、") +
        "与上项同在" +
        compass[n] +
        "，核对一次即可。"
    );
    places.delete(n);
  }
  return {
    topics,
    sites: siteRows(chart, pan, places),
    ...(shared.length ? { shared } : {}),
  };
}
