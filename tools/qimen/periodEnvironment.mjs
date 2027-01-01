import { appendVoidExample } from "./voidExample.mjs";
import { compass } from "../../shared/qimenFace.ts";
import { punishmentPractice } from "../../shared/qimenPractice.ts";
import { beforeVoidClash, staticObjects } from "./voidPractice.mjs";
import { pressureNotes } from "./pressureReview.mjs";
import { tombReview } from "./tombReview.mjs";
import { palaceLabels, punishedStems } from "../../shared/bazi/yinMarks.ts";
import { firstEntryTrial } from "./sameBirthPillars.mjs";

// 百日不动限王氏移星换斗。自选局的九天期限另由 layoutExecution 核对。
export const transferSchedule =
  "王氏移星换斗 · 九天内办妥。若两宫相克难以兼顾，另约九天后复看。布置完成后，七月课要求一百天内不动，未规定期满必撤。不能据此排定一个月撤局，也不据此承诺见效。";
export const transferRefs = "W01 ¶206、W05 ¶414、W02 ¶297、W03 ¶256";

export function environmentPlan(pan, segment, same, result) {
  if (
    !same ||
    pan?.purpose !== "birth" ||
    pan.manual ||
    pan.method !== "yinpan" ||
    firstEntryTrial(segment) ||
    segment.approximate
  )
    return null;
  const rows = segment.readings,
    first = rows[0];
  const places = new Map();
  const add = (p, label) => {
    if (!places.has(p.n))
      places.set(p.n, {
        n: p.n,
        roles: [],
        limits: palaceLabels(p.n, pan.cells[p.n], pan.chief),
      });
    const role = label + p.symbol;
    if (!places.get(p.n).roles.includes(role)) places.get(p.n).roles.push(role);
  };
  for (const r of rows)
    if (r.luck)
      add(
        r.luck,
        segment.monthAsLuck ? "月柱代运" : segment.earlyEntry ? "进气" : "当令"
      );
  add(first.yearStem, "年干");
  add(first.yearBranch, "年支");
  const site = result.site;
  const place = site && places.get(site.n);
  if (site && !place) throw Error("核物位置与岁运原宫不符");
  const hit = place?.limits.includes(site.symbol + "击刑");
  const empty = place?.limits.length === 1 && place.limits[0] === "空亡";
  const kind = hit
    ? "刑"
    : place?.limits.includes("门迫")
      ? "迫"
      : empty
        ? "空"
        : "核对";
  const checks = [];
  if (hit) {
    checks.push(site);
    for (const { n } of places.values()) {
      for (const symbol of punishedStems(n, pan.cells[n])) {
        if (n !== site.n || symbol !== site.symbol) checks.push({ n, symbol });
      }
    }
  }
  return { places: [...places.values()], kind, site, checks };
}

// W09 ¶4786、4812、4834、4860、4886、4912 仅供识别，现场是否碍事须另核。
function fieldCheck(pan, { n, symbol }) {
  const item = punishmentPractice(n, symbol);
  const source = { 戊: 4786, 己: 4812, 庚: 4834, 辛: 4860, 壬: 4886, 癸: 4912 }[
    symbol
  ];
  return {
    prompt:
      compass[n] +
      " · " +
      symbol +
      "击刑。可辨认的物件有" +
      staticObjects(symbol).join("、") +
      "（W09 第 " +
      source +
      " 段）。仅凭物象不拆改。" +
      beforeVoidClash(pan.cells[n]) +
      item.check,
    options: [
      ["未核实", "先确定方向与物件。"],
      ["没有对应物", item.absent],
      ["固定设施", "保留设施，先调整使用方式，不拆改。"],
      ["已核实可移且碍事", item.remove],
      ["已拆净", item.clear],
      ["拆后复核仍有残留", item.add],
    ],
  };
}

// 马氏给出岁运背景和核实环境的方向。以下核对表为工具设计，未创设择日或置物规则。
export function environmentView(pan, segment, same, result, text) {
  const plan = environmentPlan(pan, segment, same, result);
  if (!plan) return "";
  const { places, kind, site, checks } = plan;
  const item = checks.length ? fieldCheck(pan, site) : null;
  const options = item?.options ?? [];
  const switcher =
    checks.length > 1
      ? '<div class="choices" role="group" aria-label="核对受刑干">' +
        checks
          .map(
            ({ n, symbol }, i) =>
              '<button type="button" data-check-n="' +
              n +
              '" data-check-stem="' +
              text(symbol) +
              '" aria-pressed="' +
              (i === 0) +
              '">' +
              text(compass[n] + " · " + symbol + "击刑") +
              "</button>"
          )
          .join("") +
        "</div><small>每次只核一项。换项后重新确认物件，不沿用上次结果。</small>"
      : "";
  const lines = places
    .map(
      p =>
        "<li>" +
        text(
          p.roles.join("、") +
            " · " +
            compass[p.n] +
            " · " +
            (p.limits.join("、") || "无四害")
        ) +
        "</li>"
    )
    .join("");
  const instruction = item
    ? item.prompt
    : kind === "迫"
      ? "门迫先查通行和实际使用限制。若考虑移，按下方现场程序另起问事局。"
      : kind === "空"
        ? "只在原方确实仅空时讨论补。"
        : places.some(p => p.limits.some(m => m.includes("入墓")))
          ? "查搁置的资料或设备能否取用，谁能启用，何时可用。未核实前预留替代方案。"
          : "先核房间与日常使用情况，没有明确对象就保留原状。";
  const where = site ? "本段先核" + compass[site.n] + "。" : "";
  return (
    '<details class="period-environment"><summary>本段环境调整 · ' +
    text(where || "原宫核对") +
    "</summary>" +
    "<p>马氏 · 大运流年看天时，调整常用空间与行为。先分室内、室外，核实谁常用、每天用多久，是否影响工作或学习。</p>" +
    "<small>M-V17 03:18–03:38、05:49–06:51，M-V21 15:53–19:13，M-V24 39:22–39:39，M-V27 01:38–01:48</small>" +
    "<p>本段对照 · 从常用空间中心实测方向。同宫只核一次，年支只定位，刑墓看所标的干。</p><ul>" +
    lines +
    "</ul>" +
    switcher +
    '<p class="check-instruction">' +
    text(item ? instruction : where + instruction) +
    "</p>" +
    (kind === "空" ? '<div data-void-example="' + site.n + '"></div>' : "") +
    (options.length
      ? "<label>现场核对<select>" +
        options
          .map(
            ([label, action]) =>
              '<option value="' +
              text(action) +
              '">' +
              text(label) +
              "</option>"
          )
          .join("") +
        '</select></label><p aria-live="polite">' +
        text(options[0][1]) +
        "</p>"
      : "") +
    places
      .map(({ n, limits }) => {
        const notes = pressureNotes(pan.cells[n]);
        if (limits.some(m => m.endsWith("入墓")))
          notes.push(tombReview(pan, n));
        return notes.length
          ? "<details><summary>" +
              text(compass[n] + " · " + limits.join("、")) +
              "</summary><p>" +
              text(notes.join("")) +
              "</p></details>"
          : "";
      })
      .join("") +
    "<p>王氏 · 拆、补、移一次择一。远程只讨论拆或补。移须到现场另起问事局，日时同转，两宫都核，原物保留，新方另放相应物。生时盘不转宫、不自选局。</p>" +
    "<small>W02 ¶319、W03 ¶251–254、282–283</small><p>" +
    transferSchedule +
    "</p><small>" +
    transferRefs +
    "</small>" +
    "<p>复查 · 记下调整前后的使用情况，例如同一工作是否减少返工。未改善时先核对原因，不追加摆件。</p></details>"
  );
}
export function bindEnvironment(root, pan) {
  for (const holder of root.querySelectorAll(
    ".period-environment [data-void-example]"
  ))
    appendVoidExample(holder, pan, Number(holder.dataset.voidExample));
  for (const select of root.querySelectorAll(".period-environment select")) {
    const report = select.parentElement.nextElementSibling;
    const panel = select.closest(".period-environment");
    const buttons = panel.querySelectorAll("button[data-check-stem]");
    for (const button of buttons) {
      button.onclick = () => {
        if (button.getAttribute("aria-pressed") === "true") return;
        const n = Number(button.dataset.checkN),
          symbol = button.dataset.checkStem;
        if (!punishedStems(n, pan.cells[n]).includes(symbol)) return;
        const { prompt, options } = fieldCheck(pan, { n, symbol });
        for (const other of buttons)
          other.setAttribute("aria-pressed", String(other === button));
        panel.querySelector("summary").textContent =
          "本段环境调整 · 当前核对" + compass[n] + symbol + "击刑";
        panel.querySelector(".check-instruction").textContent = prompt;
        select.replaceChildren(
          ...options.map(([label, action]) => new Option(label, action))
        );
        report.textContent = select.value;
      };
    }
    select.onchange = () => {
      report.textContent = select.value;
    };
  }
}
