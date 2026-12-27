import { healthHour } from "./read.mjs";
import { checkStudyMonth, checkStudyYear } from "./studyYear.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { compass } from "../../shared/qimenFace.ts";

// W09 ¶2687、2691、2693、5249。只核对已有年月，不从宫位反推日期。
// 借用查历函数，不读取学业判断、流月四害或转入宫。
export function pastCalendar(r, unit, value) {
  const c = r?.c;
  const focus = r?.roles?.focus;
  if (
    !r?.data?.pastCalendar ||
    c?.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.manual ||
    c.cells[1].shiftedOuter !== undefined ||
    !focus?.n ||
    focus.n !== r.positions?.[0]?.n ||
    focus.stem !== r.positions[0].stem ||
    focus.n !== c.locate(focus.stem) ||
    !c.time
  )
    throw Error("请核对问事原盘和所问的人");
  const cutoff = Math.min(Date.now(), Date.parse(c.time + "+08:00"));
  if (!Number.isFinite(cutoff)) throw Error("请核对问事时间");
  let records;
  if (unit === "year" && typeof value === "string" && /^\d{4}$/.test(value)) {
    records = [checkStudyYear(c, { lichunYear: Number(value) })];
  } else if (unit === "month") {
    records = checkStudyMonth(c, value);
  } else throw Error("请填写四位立春年份");
  if (records.some(v => v.end === null || v.end > cutoff))
    throw Error("只核对在问事前、且已经结束的完整年份或月份。");
  return records.map(({ start, end, n, pillar, month }) => {
    const groups = new Map();
    for (const [at, label] of [
      [n, "年支" + pillar[1]],
      ...(month ? [[month.n, "月支" + month.pillar[1]]] : []),
    ]) {
      if (!groups.has(at)) groups.set(at, []);
      groups.get(at).push(label);
    }
    return {
      start,
      end,
      pillar,
      month: month?.pillar,
      places: Array.from(groups, ([at, labels]) => ({
        n: at,
        labels,
        relation:
          at === focus.n
            ? "本宫填实"
            : at + focus.n === 10
              ? "对宫相冲"
              : "在别宫",
      })),
    };
  });
}

const stamp = ms =>
  new Date(Math.ceil(ms / 1000) * 1000 + 28800000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");

export function bindPastCalendar(root, r) {
  if (!r.data.pastCalendar) return;
  const {
    c,
    roles: { focus },
  } = r;
  const box = document.createElement("details");
  box.id = "pastCalendar";
  box.innerHTML =
    "<summary>既往年月 · 回看原宫</summary><p>只查已有记录的年支、月支位置。无需填写个人病情，不推断疾病、病程或就医日期。</p>" +
    '<div class="when-pick"><label>记录精度<select id="pastUnit"><option value="year">已知立春年</option><option value="month">只知公历月份</option></select></label>' +
    '<label>立春年<input type="text" autocomplete="off" inputmode="numeric" id="pastYear" placeholder="四位年份"></label>' +
    '<label hidden>公历月份<input type="month" autocomplete="off" id="pastMonth" min="1901-01" max="2099-12" placeholder="年-月"></label></div>' +
    '<div id="pastResult" aria-live="polite"></div>' +
    "<small>北京时间，按立春换年、交节换月。起点计入，终点不计。W09 ¶2395–2399、2687、2691、2693、5249。</small>";
  root.querySelector("article .lead").after(box);
  const field = box.querySelector("#pastUnit"),
    output = box.querySelector("#pastResult");
  const inputs = {
    year: box.querySelector("#pastYear"),
    month: box.querySelector("#pastMonth"),
  };
  const clear = () => {
    output.replaceChildren();
    for (const [unit, input] of Object.entries(inputs)) {
      input.value = "";
      input.parentElement.hidden = unit !== field.value;
    }
  };
  field.oninput = clear;
  box.ontoggle = () => {
    if (!box.open) clear();
  };
  const line = (tag, str) => {
    const el = document.createElement(tag);
    el.textContent = str;
    output.append(el);
  };
  for (const input of Object.values(inputs))
    input.oninput = () => {
      output.replaceChildren();
      if (
        input !== inputs[field.value] ||
        !input.value ||
        input.validity.badInput
      )
        return;
      if (field.value === "year" && /^\d{1,3}$/.test(input.value)) return;
      try {
        const parts = pastCalendar(r, field.value, input.value);
        const hour = healthHour(c, focus);
        line(
          "p",
          focus.label +
            "取" +
            focus.stem +
            (focus.stem === "甲" ? "随值符" : "") +
            "，原宫在" +
            compass[focus.n] +
            "。" +
            hour.text +
            (parts.length === 2 ? "本月跨节，以下两段沿用同一问事原盘。" : "")
        );
        for (const part of parts) {
          const title =
            part.pillar + "年" + (part.month ? " · " + part.month + "月" : "");
          line("small", stamp(part.start) + " 至 " + stamp(part.end));
          output.append(
            reviewBoard(c, title, [
              [focus.n, focus.label + "原宫"],
              [hour.n, hour.label],
              ...part.places.map(({ n, labels }) => [n, labels.join("、")]),
            ])
          );
          for (const { n, labels, relation } of part.places)
            line(
              "p",
              labels.join("、") +
                "落" +
                compass[n] +
                "，" +
                relation +
                "。" +
                (labels.length > 1 ? "年月同宫，只计一处。" : "")
            );
        }
      } catch (e) {
        output.textContent = e.message;
      }
    };
}
