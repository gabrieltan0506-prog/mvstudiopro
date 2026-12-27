import { hiddenVariants, normalHidden } from "../../shared/bazi/yinHidden.ts";
import { chart, ring } from "./chart.mjs";
import { findPerson, tracePalace } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

// W14 ¶163–190。只取第一步，地盘双干各留一路，不把后续路径重复计入。
export function studyStep(c, child, client) {
  if (
    c?.method !== "yinpan" ||
    c.manual ||
    c.purpose !== "question" ||
    !c.time ||
    !child?.stem ||
    child.n !== c.locate(child.stem)
  )
    return null;
  const moves = new Map();
  for (const [move] of tracePalace(c, child.stem).paths.future)
    moves.set(move.stem, move.n);
  const marks = [[child.n, "考生" + child.stem]],
    lines = [];
  for (const [stem, n] of moves) {
    marks.push([n, "天盘" + stem]);
    lines.push(
      c.cells[child.n].name +
        "宫地盘" +
        stem +
        " → 天盘" +
        stem +
        (n === child.n ? "仍在原宫" : "到" + c.cells[n].name + "宫") +
        "。"
    );
  }
  for (const n of new Set(marks.map(([n]) => n))) {
    const cell = c.cells[n],
      limits = palaceLabels(n, cell, c.chief);
    if (limits.length)
      lines.push(cell.name + "宫见" + limits.join("、") + "，不以吉论。");
  }
  // 来问者取实际面测或遥测角色，不借用表示学习环境的日干。
  if (client) {
    if (!client.stem || c.locate(client.stem) !== client.n) return null;
    marks.push([client.n, "来问者" + client.stem]);
    if (client.n === child.n)
      lines.unshift("来问者与考生同宫，保留两个身份。翻宫只追考生这一路。");
  }
  return { marks, lines };
}

// 两张教材原图的外圈从坎起顺看都对应戊入中。W14 为旬首所遁，W18 为时干。
// 只在各自的盘例内逐字核对，不按值符与值使是否同宫推定其他盘的版本。
function textbookEdges(c, key) {
  const center = hiddenVariants(c, 5, c.head)[key];
  if (center !== "戊") return null;
  const edges = ring.map(n => ({
    n,
    text:
      hiddenVariants(c, n, c.head)[key] +
      (key === "a" && n === 2 ? center : ""),
  }));
  const original =
    key === "a" ? "癸 辛 丙 乙 壬 丁戊 庚 己" : "癸 辛 丙 乙 壬 丁 庚 己";
  return edges.map(e => e.text).join(" ") === original ? edges : null;
}

export function schoolExample() {
  const c = chart("2006-06-09T18:20");
  const son = findPerson(c, {
    target: "son",
    clientSex: "female",
    present: true,
    relation: "ordinary",
  });
  const step = studyStep(c, son);
  if (
    c.pillars.join("") !== "丙戌甲午己巳癸酉" ||
    c.ju !== 4 ||
    c.dun !== "阳" ||
    son.base !== "癸" ||
    son.stem !== "壬" ||
    son.n !== 3 ||
    c.cells[3].ground !== "乙" ||
    step?.marks[1]?.[0] !== 4 ||
    c.cells[3].god !== "九地" ||
    c.cells[4].god !== "九天"
  )
    return null;
  const edges = textbookEdges(c, "b");
  return edges ? { c, step, edges } : null;
}

// W18 ¶1267–1285、1315–1318。母女同宫，前后两条路径第一步都到兑。
export function daughterExample() {
  const c = chart("2011-04-13T11:09");
  const opts = { clientSex: "female", present: true, relation: "ordinary" };
  const mother = findPerson(c, { ...opts, target: "self" });
  const child = findPerson(c, { ...opts, target: "daughter" });
  const step = studyStep(c, child, mother);
  const past = tracePalace(c, child.stem).paths.past;
  const west = c.cells[7];
  if (
    c.pillars.join("") !== "辛卯壬辰戊戌戊午" ||
    c.dun !== "阳" ||
    c.ju !== 7 ||
    c.chief !== 7 ||
    c.gate !== 7 ||
    c.head !== "癸" ||
    mother.n !== 3 ||
    child.n !== 3 ||
    child.stem !== "戊" ||
    c.cells[3].ground !== "癸" ||
    step?.marks[1]?.[0] !== 7 ||
    past.some(([m]) => m.n !== 7 || m.stem !== "戊") ||
    west.god !== "值符" ||
    west.star !== "冲" ||
    west.door !== "伤"
  )
    return null;
  const edges = textbookEdges(c, "a");
  return edges ? { c, step, edges } : null;
}

// 《凤麟易理·阴盘遁甲移星换斗实战案例精解》纸页335–337。
// 电话问子，原例明确取时庚。只在这张纸本对照里标出原图留白和坤宫外干的次序。
export function schoolPhoneExample() {
  const c = chart("2007-05-14T15:03");
  const son = findPerson(c, {
    target: "son",
    present: false,
    readerSex: "male",
    clientSex: "female",
  });
  const day = c.locate(c.pillars[2][0]);
  if (
    c.pillars.join("") !== "丁亥乙巳戊申庚申" ||
    c.dun !== "阳" ||
    c.ju !== 7 ||
    son.stem !== "庚" ||
    son.n !== 7 ||
    day !== 1 ||
    c.cells[7].door !== "景" ||
    c.cells[7].god !== "太阴" ||
    c.cells[7].star !== "英"
  )
    return null;
  // 原图只供展示。只取九宫图需要的字段，不携带问时或排法。
  const paper = {
    chief: c.chief,
    center: "",
    originalBlankCenter: true,
    cells: Object.fromEntries(
      ring.map((n, i) => [
        n,
        {
          ...c.cells[n],
          shiftedOuter: ["辛", "己", "癸", "丁", "庚", "丙壬", "戊", "乙"][i],
        },
      ])
    ),
  };
  return {
    c,
    paper,
    marks: [
      [son.n, "考生庚"],
      [day, "日干戊"],
    ],
  };
}

export function schoolReview(c, child, client, target) {
  const section = document.createElement("details");
  section.id = "studyChoice";
  function add(tag, text, parent = section) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
  }
  add("summary", "填报志愿 · 从孩子原宫看下一步");
  const current = studyStep(c, child, client);
  if (current) {
    section.append(
      reviewBoard(c, "本次问事 · 考生原宫与第一步", current.marks)
    );
    add("p", current.lines.join(""));
    add(
      "small",
      "只核对同干在两盘的位置。翻宫步数不代表年数，不用落宫推算录取日期或择校方位。"
    );
  }
  const exampleBox = document.createElement("div");
  exampleBox.className = "school-examples";
  exampleBox.innerHTML =
    '<div class="when-pick"><label>教材对照<select><option value="son">母问儿子 · 志愿方向</option><option value="daughter">母问女儿 · 母女同宫</option><option value="phone">电话问子 · 高考与录取反馈</option></select></label></div><div aria-live="polite"></div>';
  const select = exampleBox.querySelector("select"),
    body = exampleBox.lastElementChild;
  const render = () => {
    body.replaceChildren();
    const daughter = select.value === "daughter";
    const phone = select.value === "phone";
    const example = phone
      ? schoolPhoneExample()
      : daughter
        ? daughterExample()
        : schoolExample();
    if (!example) {
      add("p", "原例盘面待复核。", body);
      return;
    }
    const title =
      "教材原例 · " +
      (phone
        ? "2007 年 5 月 14 日 15:03"
        : daughter
          ? "2011 年 4 月 13 日 11:09"
          : "2006 年 6 月 9 日 18:20");
    const toggle = document.createElement("button");
    toggle.type = "button";
    body.append(toggle);
    const view = document.createElement("div");
    body.append(view);
    const showEdges = original => {
      const figure = reviewBoard(
        phone && original ? example.paper : example.c,
        title,
        phone ? example.marks : example.step.marks
      );
      if (!phone || !original) {
        // 教材切换只对照原图与常排，不能让同宫的 W26 主判替换 W09 对照。
        const edges = original
          ? example.edges
          : ring.map(n => ({ n, text: normalHidden(example.c, n, true) }));
        for (const { n, text } of edges) {
          const el = figure.querySelector('[data-outer="' + n + '"]');
          el.textContent = text;
          el.setAttribute("aria-label", "暗干" + text);
        }
      }
      const note = document.createElement("small");
      note.textContent = phone
        ? original
          ? "纸页335 · 中格留白，西南宫外为丙壬。"
          : "W09 常排对照 · 中格丙，西南宫外为壬丙。同宫按 W26 主判为庚。"
        : original
          ? (daughter
              ? "原图暗干 · 时干戊入中，西南另寄戊。"
              : "原图暗干 · 旬首所遁的戊入中。") +
            "中格仍标地盘干" +
            example.c.center +
            "。"
          : "W09 常排暗干 · 按值使门起排，教材原图另列。";
      view.replaceChildren(note, figure);
      toggle.textContent = original ? "对照常排暗干" : "回看原图暗干";
      toggle.onclick = () => showEdges(!original);
    };
    showEdges(true);
    if (phone) {
      add(
        "p",
        "母亲来电问儿子高考。原例取时干庚，落兑七宫，临太阴、天英、景门。书中讨论的西方取自时干宫，北方取自日干戊所在的坎一宫。仅核此例，不代选学校。",
        body
      );
      add(
        "p",
        "考前问事时距高考不足一月。书中下午五点以后说的是调整环境的时间。后文记载考生已被录取，未给出考试、出成绩或收到通知的具体日期。",
        body
      );
      add(
        "small",
        "《凤麟易理·阴盘遁甲移星换斗实战案例精解》第335–337页。按男预测师遥测复排。教材时间不写入本次考试记录。",
        body
      );
      return;
    }
    if (daughter) {
      add(
        "p",
        "母亲日干戊，女儿时干戊。" +
          example.step.lines.join("") +
          "正西临值符、天冲、伤门。倒查天盘戊到地盘戊也到正西，两条路径只算一个落点。",
        body
      );
      add(
        "small",
        "W18 第 1267–1285、1315–1318 段。正东暗干原图为丙，常排为癸，同宫按 W26 主判为辛。只切换教材外圈。原文没写翻宫方向，也未记最终录取结果。",
        body
      );
      return;
    }
    add(
      "p",
      "母亲面问儿子，时干癸换壬，考生在正东，临九地。" +
        example.step.lines.join("") +
        "东南临九天。原例据此讨论东南沿海的学校，未记最终录取结果。",
      body
    );
    add(
      "small",
      "W14 第 163–190 段。原图正东地盘为乙，宫外为丙，正文写壬加丙。此处按图中地盘乙翻宫。正东暗干常排为戊。原图外圈与旬首入中排法相符，但值符、值使分宫，不能据此断暗干伏吟。",
      body
    );
  };
  select.value = target;
  select.oninput = render;
  render();
  section.append(exampleBox);
  return section;
}
