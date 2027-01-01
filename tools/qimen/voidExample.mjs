import { appendPractice, voidPlan } from "./voidPractice.mjs";
import { chart } from "./chart.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { compass } from "../../shared/qimenFace.ts";
import { reviewBoard } from "./reviewBoard.mjs";

// W04 505段。手稿附图只到午时，取中点复排。不以课例覆盖当前盘。
function symbols(c, n) {
  const x = c.cells[n];
  return [
    compass[n],
    x.god,
    "天" + x.star,
    x.door + "门",
    x.sky,
    x.ground,
    outerStems(c).find(s => s.n === n)?.text,
  ];
}
export function voidExample(c, n) {
  if (
    c?.method !== "yinpan" ||
    c.manual ||
    !["birth", "question"].includes(c.purpose) ||
    !c.cells[n]?.void
  )
    return null;
  const marks = palaceLabels(n, c.cells[n], c.chief);
  if (marks.length !== 1 || marks[0] !== "空亡") return null;
  const example = chart("2007-10-05T12:00");
  const ref = symbols(example, 3);
  if (
    example.pillars.join("") !== "丁亥己酉壬申丙午" ||
    example.dun !== "阴" ||
    example.ju !== 7 ||
    !example.cells[3].void ||
    ref.join("") !== "正东太阴天蓬景门丁壬戊"
  )
    throw Error("课堂附图与重排有异，暂不比较。");
  // W05 第39集第2图在第405段前，取巳时中点。第408段未明说沿用哪张图。
  const second = chart("2007-12-06T10:00");
  const west = symbols(second, 6);
  const check = voidPlan(second, 6);
  if (
    second.pillars.join("") !== "丁亥辛亥甲戌己巳" ||
    second.dun !== "阴" ||
    second.ju !== 1 ||
    west.join("") !== "西北玄武天辅伤门丁壬辛" ||
    !check ||
    !second.cells[6].horse
  )
    throw Error("十二月附图与重排有异，暂不比较。");
  const current = symbols(c, n);
  const rows = ["方向", "八神", "九星", "八门", "天盘", "地盘", "暗干"].map(
    (field, i) => [field, ref[i], west[i], current[i]]
  );
  return { example, second, check, rows };
}

export function appendVoidExample(parent, c, n) {
  if (!c.cells[n]?.void) return;
  const marks = palaceLabels(n, c.cells[n], c.chief);
  if (marks.length !== 1) return;
  const box = document.createElement("details");
  box.className = "void-example";
  const title = document.createElement("summary");
  title.textContent = "本宫单空 · 核物与两张课例盘";
  box.append(title);
  parent.append(box);
  box.ontoggle = () => {
    if (!box.open || box.childElementCount > 1) return;
    try {
      const data = voidExample(c, n);
      if (!data) return;
      const { example, second, check, rows } = data;
      const note = (tag, s) => {
        const line = document.createElement(tag);
        line.textContent = s;
        box.append(line);
      };
      appendPractice(box, c, n);
      note(
        "p",
        "原课讲婚姻，震宫空亡。王氏以金属莲蓬灯为例，强调取象还要看暗干。"
      );
      box.append(
        reviewBoard(example, "课堂附图复排 · 丁亥年己酉月壬申日丙午时", [
          [3, "震宫空亡"],
        ])
      );
      note(
        "p",
        "十二月课讲到西北补诸葛亮像。下图是这段话之前最近的一张附图，笔记没有明说沿用此盘。"
      );
      box.append(
        reviewBoard(second, "十二月附图复排 · 丁亥年辛亥月甲戌日己巳时", [
          [6, "乾宫空亡"],
          [4, "对宫复核"],
        ])
      );
      note(
        "p",
        "按当前布局规则复查十二月图 · " +
          check.opposite +
          "。" +
          check.blocks.join("。") +
          "。"
      );
      const table = document.createElement("table");
      table.setAttribute("aria-label", "课堂例与所选原宫");
      for (const [i, row] of [
        ["项目", "十月", "十二月", "本次"],
        ...rows,
      ].entries()) {
        const tr = table.insertRow();
        for (const [j, value] of row.entries()) {
          const cell = document.createElement(i && j ? "td" : "th");
          if (!i || !j) cell.scope = i ? "row" : "col";
          cell.textContent = value;
          tr.append(cell);
        }
      }
      box.append(table);
      note(
        "p",
        "两宫同为丁加壬，九星与暗干各异。诸葛亮在讲义中既可取天辅，也可取天心。十二月图乾宫见天辅，对宫见天心，不能凭一尊像反推用神或照搬方位。"
      );
      note(
        "small",
        "W05 第三十九集第 405 段前附图、第 408–409 段。W06 第 87、90 段。两图按时辰中点复排，右缘双暗干按竖排主干在上。"
      );
      note(
        "p",
        "实务取象 · 天蓬可取莲蓬造型或香菇等菌类。丁可取灯。金属材质对应哪个符号，笔记未说清。"
      );
      note(
        "p",
        "这里只对照本宫。单空还须核实其他条件，不能照搬灯具。布局时对宫空亡只作标记，不补空。"
      );
      note(
        "small",
        "W03 第 247、269–275 段。W04 第 505 段录音摘要 06:50、06:53、36:09。丁为灯另见 W09 第 5171、5242 段。"
      );
    } catch (e) {
      box.append(e.message);
    }
  };
}
