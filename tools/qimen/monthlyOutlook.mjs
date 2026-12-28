import { birthSegmentAt } from "./birthPeriods.mjs";
import { termSpans } from "./cashContext.mjs";
import { monthResponse, monthlyCare } from "./monthResponse.mjs";
import { monthPlatform } from "./workTiming.mjs";
import { agreement } from "./periodJoint.mjs";
import { adultSegment, sameBirthPillars } from "./sameBirthPillars.mjs";
import { reviewMonths, monthComparison, phaseReading } from "./monthReview.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import {
  capitalAndSales,
  fundingSources,
  fundingNote,
} from "../../shared/bazi/yinBusiness.ts";
import { branchPalace } from "./chart.mjs";
import { tombBranch } from "./tombReview.mjs";

// 只投回出生原盘，不读取复盘区填的盈亏、借款和房租。月份从立春开始。
export function outlookRows(b, pan, y) {
  if (
    pan.purpose !== "birth" ||
    pan.method !== "yinpan" ||
    pan.manual ||
    !sameBirthPillars(b, pan)
  )
    return [];
  const { capital } = capitalAndSales(pan);
  return reviewMonths(b, pan, [y]).map((r, index) => {
    const parts = (r.phases ?? []).filter(p => !p.layers[0].firstTrial);
    const platform = monthPlatform(pan, r);
    return {
      ...r,
      no: index + 1,
      platform,
      parts: parts.map(part => {
        // 年度支援只在原运段回查，不按节月位置重新推支援来源。
        const segment = birthSegmentAt(
          b,
          y,
          Date.parse(part.from.replace(" ", "T") + "+08:00")
        );
        if (
          !segment?.monthNos.includes(index + 1) ||
          segment.luck?.[segment.half] !== part.active
        )
          throw Error("请核对当月运段及当令字");
        const adult = adultSegment(b, segment);
        const support =
          r.capital && adult ? fundingSources(pan, segment.readings) : [];
        return {
          ...part,
          adult,
          terms: termSpans(part.from, part.to),
          support,
          funding: support.length
            ? support.map(v => v.text).join("") + fundingNote(capital)
            : "",
          work: {
            ...part.work,
            source: agreement(part.work.month, platform.direction),
          },
        };
      }),
    };
  });
}
function put(node, tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  node.append(el);
  return el;
}
export function bindOutlook(root, b, pan, years, simplify, signals) {
  if (
    pan.purpose !== "birth" ||
    pan.method !== "yinpan" ||
    pan.manual ||
    !sameBirthPillars(b, pan)
  )
    return;
  const { capital, sales } = capitalAndSales(pan);
  const platform = pan.locate(pan.pillars[3][0]);
  const describe = n => {
    const c = pan.cells[n],
      marks = palaceLabels(n, c, pan.chief);
    return (
      c.name +
      "宫 · " +
      c.god +
      "、天" +
      c.star +
      "、" +
      c.door +
      "门，" +
      c.sky +
      "加" +
      c.ground +
      (marks.length ? "，见" + marks.join("、") + "，不以吉论" : "") +
      "。"
    );
  };
  root.querySelectorAll(".period").forEach((section, i) => {
    const y = years[i];
    const yearSignals = signals.get(y) ?? [];
    if (!y?.segments.some(s => s.luck && !s.monthAsLuck && !s.approximate))
      return;
    const box = put(section, "details");
    box.className = "monthly-outlook";
    put(box, "summary", "逐月核对 · 事业与收支");
    let rows;
    function prepare() {
      if (!box.open || box.querySelector("select")) return;
      rows ??= outlookRows(b, pan, y);
      const label = put(box, "label", "选择节月");
      const select = put(label, "select");
      for (const r of rows)
        select.add(
          new Option(
            r.start.slice(0, 10) + "　" + r.startJie + " · " + r.pillar,
            String(select.length)
          )
        );
      const body = put(box, "div");
      body.setAttribute("aria-live", "polite");
      function render(activePart, topic) {
        body.replaceChildren();
        const r = rows[select.selectedIndex];
        if (!r?.parts.length) {
          put(body, "p", "本月没有可核对的正式运段。首运前试算与代运分开看。");
          return;
        }
        put(body, "small", r.start + " 至 " + r.end + "（北京时间，不含终点）");
        if (r.partial || r.firstTrial || r.subsecond)
          put(body, "p", "仅列可核实的正式运段，未覆盖的时间不沿用此判断。");
        const branch = r.pillar[1];
        const marks = [
          [r.n, "月支" + branch],
          [platform, "岗位"],
          [capital.n, "资金戊"],
          [sales.n, "生门"],
        ];
        // 换运月只在各段显示支援方，不能把后段的支援标到整月。
        if (
          r.parts.length === 1 &&
          !r.partial &&
          !r.firstTrial &&
          !r.subsecond
        ) {
          for (const source of r.parts[0].support)
            marks.push([source.n, "岁运支援"]);
        }
        body.append(reviewBoard(pan, r.pillar + "月 · 生时原盘", marks));
        put(body, "p", "月支" + branch + "落" + describe(r.n));
        const roles = new Map();
        for (const [n, label] of marks.slice(1, 4)) {
          if (!roles.has(n)) roles.set(n, []);
          roles.get(n).push(label);
        }
        for (const [n, labels] of roles) {
          if (n !== r.n && n + r.n !== 10) continue;
          const note = tombBranch(pan, n, branch);
          put(
            body,
            "p",
            labels.join("与") +
              (n === r.n ? "与月支同宫。" : "在月支对宫。" + describe(n)) +
              (note ? note + "。" : "")
          );
        }
        put(
          body,
          "p",
          "岗位对照 · " +
            r.platform.text +
            (r.platform.shared ? "人岗同宫，不另判岗位方向。" : "")
        );
        for (const part of r.parts) {
          const group = put(body, "section");
          group.className = "monthly-part";
          if (part === activePart) {
            group.setAttribute("aria-current", "true");
            put(
              group,
              "strong",
              topic === "work"
                ? "应期所指运段 · 只核对本段岗位"
                : "应期所指运段 · 只核对本段收支"
            );
          }
          const [luck, annual, m] = part.layers;
          const n = "甲乙丙丁戊己庚辛壬癸".includes(part.active)
            ? pan.locate(part.active)
            : branchPalace(part.active);
          put(
            group,
            "b",
            part.from + " 至 " + part.to + " · " + luck.label + " " + luck.value
          );
          put(group, "p", "当令" + part.active + "落" + describe(n));
          if (part.terms.length) {
            const comparison = put(group, "details");
            comparison.className = "term-spans";
            put(
              comparison,
              "summary",
              "节气前后核对 · " + part.terms.map(t => t.name).join("、")
            );
            put(
              comparison,
              "small",
              "按北京公历日取当天及前后各三天，只列本段内的部分，含起点、不含终点。中气不换月。第44课 26:21，仅供比对记录，不增列应期。"
            );
            for (const t of part.terms) {
              const line = put(comparison, "p");
              put(
                line,
                "b",
                t.date + "　" + t.name + (t.isJie ? " · 交节" : " · 中气")
              );
              put(line, "small", t.start + " 至 " + t.end);
            }
          }
          const { background, month, source, backgroundHits, monthHits } =
            part.work;
          const statement = part.work.monthOpposed
            ? "八字流月正负并见，暂不合断。" +
              (r.platform.direction
                ? "奇门单看岗位有" +
                  (r.platform.direction < 0 ? "阻力。" : "助力。")
                : "奇门未见明确的岗位方向。")
            : source === "分歧"
              ? "当月工作线索相反，暂不合断。"
              : !source
                ? "当月工作未见明确方向。"
                : (source === "同向" ? "两边同向" : "仅" + source + "有方向") +
                  ((month || r.platform.direction) < 0
                    ? "，先核对交付阻力。"
                    : "，核对能否取得实际支持。");
          const line = put(
            group,
            "p",
            (source === "同向" ? "本月事业合参 · " : "本月事业 · ") + statement
          );
          line.dataset.workSource = source || "未定";
          for (const [label, direction, hits] of [
            ["八字流月", month, monthHits],
            ["八字运年背景", background, backgroundHits],
          ]) {
            put(
              group,
              "small",
              label +
                " · " +
                (hits.length
                  ? (hits === monthHits && part.work.monthOpposed
                      ? "正负并见"
                      : ["偏负", "中性", "偏正"][direction + 1]) +
                    "。" +
                    hits.map(simplify).join("、") +
                    "。"
                  : "未见直接的工作关系。")
            );
          }
          const cash = monthComparison({ phases: [part] }).monthly;
          const money = [
            ...new Set(
              [luck, annual, m].flatMap(l => l.hits.map(h => simplify(h.text)))
            ),
          ];
          put(
            group,
            "p",
            "八字收支 · 月层" +
              cash +
              "；" +
              phaseReading(part, "运年与流月综合") +
              "。" +
              (money.length ? money.join("、") + "。" : "")
          );
          if (luck.constraint) put(group, "p", luck.constraint);
          if (m.level > 0 && !m.opposed && part.level < 0)
            put(
              group,
              "p",
              "月层见财路，整段仍有压力。核对当月实收扣除成本后能留下多少。"
            );
          if (m.level < 0 && !m.opposed && part.level > 0)
            put(group, "p", "月层有阻，不能沿用整段正项判断本月到账。");
          if (part.funding) {
            const extra = put(group, "details");
            extra.className = "month-funding";
            put(extra, "summary", "岁运支援 · 来源与到账分开核实");
            put(extra, "p", part.funding);
            put(
              extra,
              "small",
              "这里只核对支援线索，不能由月支推定由谁出钱、何时到账或是否有经营收入。"
            );
          }
          const signal = monthResponse(b, pan, r, part, yearSignals);
          const care = monthlyCare(b, pan, r, part, signal);
          for (const plan of [signal, care]) {
            if (!plan) continue;
            const timed = plan === signal;
            const card = put(group, "div");
            card.className = timed ? "month-response" : "monthly-care";
            put(
              card,
              "b",
              timed ? "八字应期 · 本段核对" : "本月应对 · 不另定应期"
            );
            for (const item of plan.topics) {
              const line = put(
                card,
                "p",
                (item.topic === "work" ? "岗位" : "收支") +
                  " · " +
                  item.basis +
                  item.action
              );
              if (timed) line.dataset.response = item.topic;
              else line.dataset.care = item.topic;
            }
            for (const note of plan.shared ?? []) put(card, "small", note);
            if (plan.sites.length) {
              const site = put(card, "details");
              site.open = timed && part === activePart;
              put(
                site,
                "summary",
                "化解前核对 · " + plan.sites.map(s => s.direction).join("、")
              );
              for (const item of plan.sites) {
                const heading = put(site, "b", item.title);
                heading.dataset.site = String(item.n);
                put(site, "p", item.review);
              }
              put(
                site,
                "small",
                "先核实现有物件与实际影响，固定设施保留。拆、补、移一次择一。生时原盘不转宫、不自选局，移须另核现场问事盘。"
              );
            } else if (timed)
              put(
                card,
                "small",
                "该应期事项没有需要按月支同宫或对宫另核的受限事项宫，不追加摆件。"
              );
          }
        }
        put(
          body,
          "small",
          "事业只对照当月工作线索，运年另列。收支以八字运年为主、月层补看。奇门同宫与对宫只作位置核对，不据此断定盈亏。"
        );
      }
      select.onchange = () => render();
      render();
      return { select, render };
    }
    let controls;
    const open = () => {
      box.open = true;
      controls ??= prepare();
      return controls;
    };
    box.ontoggle = () => {
      if (box.open) open();
    };
    // 逐段核对精确交集。试算、缺段或同月另一运段不借用本次应期。
    for (const anchor of section.querySelectorAll(
      "[data-cash-month],[data-work-month]"
    )) {
      rows ??= outlookRows(b, pan, y);
      const topic = anchor.hasAttribute("data-work-month") ? "work" : "cash";
      const index = Number(anchor.dataset[topic + "Month"]) - 1;
      const start = anchor.dataset[topic + "Start"],
        end = anchor.dataset[topic + "End"];
      const month = rows[index];
      const part = month?.parts.find(p => p.from === start && p.to === end);
      if (
        !part ||
        !yearSignals.some(
          v =>
            v.topic === topic &&
            v.start === start &&
            v.end === end &&
            v.no === month.no &&
            v.pillar === month.pillar
        )
      )
        continue;
      const jump = put(
        anchor,
        "button",
        "查看" +
          month.pillar +
          (topic === "work" ? "月九宫与岗位" : "月九宫与收支")
      );
      jump.type = "button";
      jump.onclick = () => {
        const { select, render } = open();
        select.selectedIndex = index;
        render(part, topic);
        select.focus();
        box.scrollIntoView({ block: "start" });
      };
    }
  });
}
