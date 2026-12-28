import { relationshipLinks } from "./relationshipTiming.mjs";
import {
  pairedReview,
  tombReview,
  renRemoval,
  stemRoles,
} from "./tombReview.mjs";
import { compass } from "../../shared/qimenFace.ts";
import { beforeVoidClash } from "./voidPractice.mjs";
import { pressureNotes } from "./pressureReview.mjs";
import { names } from "./patternBook.mjs";
import { adultSegment, separateBirthReason } from "./sameBirthPillars.mjs";
import { workText } from "./workTiming.mjs";
import { palaceLabels, punishedStems } from "../../shared/bazi/yinMarks.ts";
import { punishmentPractice } from "../../shared/qimenPractice.ts";

// 只合并同一运段、同一事项已有的证据。核物取本项受阻的原宫，不借全年总评指定物件。
import { fundingSources, fundingNote } from "../../shared/bazi/yinBusiness.ts";
export { fundingNote };

function combination(c) {
  const pair = c.sky[0] + c.ground[0];
  const main = names[pair]?.[0]?.[0];
  return (
    c.god +
    "、天" +
    c.star +
    "星、" +
    c.door +
    "门，" +
    c.sky[0] +
    "加" +
    c.ground[0] +
    (main ? "（" + main + "）" : "") +
    (c.ground.length > 1 ? "，地盘寄" + c.ground.slice(1) : "") +
    "。"
  );
}
export function checkAt(chart, pan, n, includePair = true) {
  const cell = pan.cells[n];
  const marks = palaceLabels(n, cell, pan.chief);
  if (!marks.length) return "";
  const notes = [
    cell.name + "宫见" + marks.join("、") + "。",
    beforeVoidClash(cell),
  ];
  const pairNote = pairedReview(pan, n);
  for (const g of punishedStems(n, cell)) {
    notes.push(stemRoles(chart, pan, n, g));
    if (n === 4 && g === "壬") {
      if (!pairNote) notes.push(renRemoval);
      continue;
    }
    const p = punishmentPractice(n, g);
    notes.push(p.check, p.remove, p.absent, p.clear, p.add);
  }
  if (marks.some(m => m.endsWith("入墓")))
    notes.push(
      "先核实搁置的资源由谁启用，未落实前另备方案。",
      tombReview(pan, n)
    );
  if (pairNote && includePair) {
    if (n === 6) notes.push(stemRoles(chart, pan, 4, "壬"));
    notes.push(pairNote);
  }
  if (marks.includes("空亡")) notes.push("口头承诺先等书面确认。");
  if (marks.includes("门迫"))
    notes.push(
      "先查清受限条件。生时原盘不变。若考虑现场布局，须在实际场所另起问事盘。"
    );
  return notes.join("");
}

// 先限定同一事项实际涉及的宫，再合并同宫角色。两处同时出现时只在巽宫列一次刑墓合例。
function siteChecks(chart, pan, roles) {
  const places = new Map();
  for (const [n, role] of roles) {
    if (!places.has(n)) places.set(n, new Set());
    places.get(n).add(role);
  }
  const checks = [];
  for (const [n, labels] of places) {
    const review = checkAt(chart, pan, n, n !== 6 || !places.has(4));
    if (!review) continue;
    checks.push(
      [...labels].join("、") +
        " · " +
        compass[n] +
        " · " +
        review +
        pressureNotes(pan.cells[n]).join("")
    );
  }
  return checks.join("\n");
}

import { observe } from "../../server/services/fullReport/engine/indicators.ts";
import { marker } from "../../server/services/fullReport/engine/markers.ts";
import { bridgeView } from "./stemBridgeView.mjs";
import { stemBridgeReview } from "../../server/services/fullReport/engine/remedies.ts";
import { natalOf } from "../../server/services/fullReport/engine/structure.ts";
import { wealthConstraint } from "../../server/services/fullReport/engine/wealthConstraint.ts";
import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";

// 每次只比较同一事项。0 表示没有方向，不能作为相反证据。
export function agreement(a, b) {
  if (a && b) return a === b ? "同向" : "分歧";
  return a ? "八字" : b ? "奇门" : "";
}
export function periodJoint(chart, pan, s, timing) {
  const rows = [];
  if (
    pan.purpose !== "birth" ||
    pan.method !== "yinpan" ||
    pan.manual ||
    separateBirthReason(chart, pan, s) ||
    !s.luck ||
    s.approximate ||
    !s.from ||
    !s.to ||
    s.monthAsLuck
  )
    return rows;
  const { work, cash, relationship: r } = timing;
  const { platform, yearStem, yearBranch } = s.readings[0];
  const annualName = yearStem.symbol + yearBranch.symbol;
  if (!adultSegment(chart, s)) return rows;
  if (["stem", "branch"].includes(s.half)) {
    const natal = natalOf(chart.pillarNames.map(k => chart.pillars[k].ganzhi));
    const base = observe(natal, "annual", annualName);
    const l = observe(
      natal,
      "luck",
      s.luck.ganzhi,
      [base.external],
      s.luck[s.half]
    );
    const a = observe(natal, "annual", annualName, [l.external]);
    const bridges = stemBridgeReview(natal, l, a);
    if (bridges.hits.length)
      rows.push({
        topic: "五合通关",
        bz: bridges.hits.map(h => h.title).join("、"),
        action: "先看合的作用，再核通关条件。",
        bridges,
      });
    const facts = area =>
      [l, a]
        .flatMap(o => o.hits.filter(h => h.area === area).map(h => h.text))
        .join("、");
    const level = marker("work", [l, a]).level;
    if (level)
      rows.push({
        topic: "工作交付",
        bz:
          facts("work") +
          "。" +
          (level < 0
            ? "先查履约阻力，不能据此断定停工。"
            : "可核对已明确的任务与授权。"),
        action:
          level < 0
            ? "把手上项目按交付、验收、结算分开。先找出停在哪一步，向经办人确认下一次可办理的日期。"
            : "先与对方确认权责和验收条件，再安排执行。",
      });
    if (wealthConstraint(natal, l))
      rows.push({
        topic: "财路受牵制",
        bz:
          facts("money") +
          "。日干制财，同时运庚合住原局乙印。即使财项偏正，也不能据此认定有结余。",
        action:
          "将劳动所得、借款和外部支援分栏记录，单独核对实际收入能否覆盖固定支出。",
      });
  }
  if (work?.comparable) {
    const bzDir = work.paired.length ? -1 : 0;
    const qmDir =
      work.board.state === "pressure"
        ? -1
        : work.board.state === "help"
          ? 1
          : 0;
    const source = agreement(bzDir, qmDir);
    if (source && source !== "分歧") {
      const { bz, qm, observe: check } = workText(work, !!s.earlyEntry);
      const hit = work.paired[0];
      const l = hit && work.luck.find(h => h.key === hit.key);
      const involved = [
        [platform, "岗位"],
        ...[...work.board.luck, ...work.board.annual]
          .filter(p => p.opposite || p.relation === "克我")
          .map(p => [p.n, p.label + p.symbol]),
      ];
      const sources = qmDir > 0 ? fundingSources(pan, s.readings, true) : [];
      const funded = sources.length > 0;
      const ability = pan.cells[s.readings[0].self];
      const uncertainty = funded ? fundingNote(pan.cells[platform]) : "";
      rows.push({
        topic: uncertainty
          ? "资金有支援之象，兑现待核"
          : qmDir > 0
            ? "岗位支持"
            : "岗位压力",
        bz: l ? "运" + l.by + l.verb + l.title + "。" + bz : "",
        qm: qmDir
          ? qm +
            combination(pan.cells[platform]) +
            (funded
              ? (ability.star === "心"
                  ? "日干临天心，按实务求财能力居首，不能代替生门判断实收。"
                  : "") +
                sources.map(x => x.text).join("") +
                "岗位与资金戊同宫，年有生助。可查外部支援，来源待核。" +
                uncertainty
              : "")
          : "",
        action: uncertainty
          ? "先核对实际到账日期和金额。尚在洽谈的款项单独列出，家人支援、借入款与经营到账分开记录。"
          : funded
            ? "将家人支援、借入款和经营到账分开核对，不能把支援算作营业收入。"
            : qmDir > 0
              ? "确认谁能协调人手与权限。岗位有支持不代表项目已有收入。"
              : check + "把新旧职责和交接日期列在一起，请双方确认。",
        site: qmDir < 0 ? siteChecks(chart, pan, involved) : "",
      });
    }
  }
  if (cash) {
    const { capital, sales, financeStar } = capitalAndSales(pan);
    const evidence = cash.rows
      .filter(x => x.status === "counts")
      .map(x => (x.layer === "luck" ? "运" : "年") + x.char + "为" + x.tenGod);
    const bz =
      cash.hasWealth && cash.both
        ? evidence.join("，") +
          "，原局有财星，可查食伤生财。" +
          (cash.repeated ? "运年同字只计一次。" : "")
        : "";
    const cells = [
      [sales.n, "生门"],
      [capital.n, "资金戊"],
    ].filter(
      ([n]) =>
        n === yearStem.n ||
        n === yearBranch.n ||
        s.readings.some(q => q.luck?.n === n)
    );
    const site = siteChecks(chart, pan, cells);
    const qm =
      cash.together && cash.link && !cash.limitation
        ? "资金戊与生门同在" +
          cash.capital +
          "宫，年支" +
          cash.branch.symbol +
          "与资金宫" +
          cash.link +
          "。"
        : "";
    if (bz || qm)
      rows.push({
        topic: "经营线索",
        bz,
        qm,
        action: "把订单、交付和实际到账分开核对。先确认验收人与付款期限。",
      });
    if (site)
      rows.push({
        topic: "经营受限",
        qm:
          "资金戊在" +
          cash.capital +
          "宫，生门在" +
          cash.sale +
          "宫。" +
          cash.limitation +
          financeStar,
        site,
        action:
          "对照已经交付却未结清的项目，逐笔核对验收和回款进度。未到账的部分不计入可用资金。",
      });
  }
  if (r) {
    const b = r.board;
    const linked = [b.self, b.other].filter(p => p.link);
    const bz =
      r.original.length && r.result.length
        ? r.result.join("、") + "。" + (r.repeat ? "运年同字只计一次。" : "")
        : "";
    const site = b.linked
      ? siteChecks(chart, pan, [
          ...linked.map(p => [p.n, p.who]),
          [b.yearBranch.n, "年支" + b.yearBranch.symbol],
        ])
      : "";
    if (bz || b.linked)
      rows.push({
        topic: site ? "感情沟通受限" : "感情沟通",
        bz,
        qm: b.linked
          ? "本人在" +
            b.self.name +
            "宫，合干在" +
            b.other.name +
            "宫。年支" +
            b.yearBranch.symbol +
            "在" +
            b.yearBranch.name +
            "宫，" +
            relationshipLinks(b).join("、") +
            "。"
          : "",
        action:
          "先核实双方是否愿意推进，分别说清时间和期待。不把联系当作承诺。",
        site,
      });
  }
  return rows;
}
// 同盘不等于同题。五合通关只在内部复核，不计入可打印的专题。
export function jointHeading(rows, same, segment) {
  if (!same) return "四柱有别 · 分项核对";
  if (segment.monthAsLuck) return "首运前 · 月柱代运";
  const topics = rows.filter(r => !r.bridges);
  if (!topics.length) return "岁运原盘 · 分项核对";
  const shared = topics.filter(r => r.bz && r.qm);
  if (shared.length) return "岁运合参 · " + shared.map(r => r.topic).join("、");
  if (!topics.some(r => r.qm)) return "岁运分看 · 八字单项";
  if (!topics.some(r => r.bz)) return "岁运分看 · 奇门单项";
  return "岁运分看 · 各项依据不同";
}

export function jointView(rows, escape) {
  if (!rows.length) return '<p class="joint-empty">本段暂不作专题判断。</p>';
  return rows
    .map(r =>
      r.bridges
        ? bridgeView(r.bridges, escape)
        : '<section class="joint-topic"><h4>' +
          escape(r.topic) +
          "</h4>" +
          (r.bz ? "<p><b>八字做功</b>　" + escape(r.bz) + "</p>" : "") +
          (r.qm ? "<p><b>奇门盘面</b>　" + escape(r.qm) + "</p>" : "") +
          "<p><b>应对</b>　" +
          escape(r.action) +
          "</p>" +
          (r.site
            ? "<p><b>化解前核对</b>　一次只核一处，确认实际情况后再选一种处理方式。</p>" +
              r.site
                .split("\n")
                .map(line => '<p class="joint-site">' + escape(line) + "</p>")
                .join("")
            : "") +
          "</section>"
    )
    .join("");
}
