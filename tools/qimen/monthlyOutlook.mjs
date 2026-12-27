import { monthPlatform } from "./workTiming.mjs";
import { agreement } from "./periodJoint.mjs";
import { sameBirthPillars } from "./sameBirthPillars.mjs";
import { reviewMonths, monthComparison, phaseReading } from "./monthReview.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";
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
  return reviewMonths(b, pan, [y]).map(r => {
    const parts = (r.phases ?? []).filter(p => !p.layers[0].firstTrial);
    const platform = monthPlatform(pan, r);
    return {
      ...r,
      platform,
      parts: parts.map(part => ({
        ...part,
        work: {
          ...part.work,
          source: agreement(part.work.month, platform.direction),
        },
      })),
    };
  });
}
function put(node, tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  node.append(el);
  return el;
}
export function bindOutlook(root, b, pan, years, simplify) {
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
    if (!y?.segments.some(s => s.luck && !s.monthAsLuck && !s.approximate))
      return;
    const box = put(section, "details");
    box.className = "monthly-outlook";
    put(box, "summary", "逐月合参 · 事业与收支");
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
      function render(activePart) {
        body.replaceChildren();
        const r = rows[select.selectedIndex];
        if (!r?.parts.length) {
          put(body, "p", "本月没有可合参的正式运段。首运前试算与代运分开看。");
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
        body.append(reviewBoard(pan, r.pillar + "月 · 生时原盘", marks));
        put(body, "p", "月支" + branch + "落" + describe(r.n));
        const roles = new Map();
        for (const [n, label] of marks.slice(1)) {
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
            put(group, "strong", "应期所指运段 · 只核对本段收支");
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
          const { background, month, source, hits } = part.work;
          const statement =
            source === "分歧"
              ? "当月工作线索相反，暂不合断。"
              : !source
                ? "当月工作未见明确方向。"
                : (source === "同向" ? "两边同向" : "仅" + source + "有方向") +
                  ((month || r.platform.direction) < 0
                    ? "，先核对交付阻力。"
                    : "，核对能否取得实际支持。");
          const line = put(group, "p", "事业 · " + statement);
          line.dataset.workSource = source || "未定";
          put(
            group,
            "small",
            "八字运年背景 · " +
              ["偏负", "中性", "偏正"][background + 1] +
              "。" +
              (hits.length
                ? hits.map(simplify).join("、") + "。"
                : "本段未见直接的工作关系。")
          );
          const cash = monthComparison({ phases: [part] }).monthly;
          const money = [
            ...new Set(
              [luck, annual, m].flatMap(l => l.hits.map(h => simplify(h.text)))
            ),
          ];
          put(
            group,
            "p",
            "收支 · 月层" +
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
    for (const anchor of section.querySelectorAll("[data-cash-month]")) {
      rows ??= outlookRows(b, pan, y);
      const { cashMonth, cashStart, cashEnd } = anchor.dataset;
      const index = Number(cashMonth) - 1;
      const month = rows[index];
      const part = month?.parts.find(
        p => p.from === cashStart && p.to === cashEnd
      );
      if (!part) continue;
      const jump = put(
        anchor,
        "button",
        "查看" + month.pillar + "月九宫与收支"
      );
      jump.type = "button";
      jump.onclick = () => {
        const { select, render } = open();
        select.selectedIndex = index;
        render(part);
        select.focus();
        box.scrollIntoView({ block: "start" });
      };
    }
  });
}
