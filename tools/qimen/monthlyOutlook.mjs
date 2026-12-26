import { sameBirthPillars } from "./sameBirthPillars.mjs";
import { reviewMonths, monthComparison } from "./monthReview.mjs";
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
    return { ...r, parts };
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
    box.ontoggle = () => {
      if (!box.open || box.querySelector("select")) return;
      const rows = outlookRows(b, pan, y);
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
      function render() {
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
        for (const part of r.parts) {
          const group = put(body, "section");
          group.className = "monthly-part";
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
          const work = ["先稳交付", "确认权责", "书面定约"][
            part.work.level + 1
          ];
          put(
            group,
            "p",
            "事业 · " +
              work +
              "。" +
              (part.work.hits.length
                ? part.work.hits.map(simplify).join("、") + "。"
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
              "，运年与流月综合" +
              ["偏负", "中性", "偏正"][part.level + 1] +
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
          "八字按运年为主、月层补看。奇门核原宫与对宫，同宫不重复计分，不据此断定盈亏。"
        );
      }
      select.onchange = render;
      render();
    };
  });
}
