import { chart, palace, qimenLabels, qimenMethods } from "./chart.mjs";
import { hiddenVariants } from "../../shared/bazi/yinHidden.ts";
import { coloredStems } from "../../shared/qimenInk.ts";

// W27 传统转盘两表同为壬戌时，旬首甲寅癸。按原图逐行读，左上暗干、右下地盘主干。
const order = [4, 9, 2, 3, 5, 7, 8, 1, 6];
const original = "辛乙己庚壬丁丙戊癸";

function compareMethods({ time, dun, ju, gate, ground, pillars }) {
  return qimenMethods.map(method => {
    const c = chart(time, method);
    const matches =
      (!pillars || c.pillars.join("") === pillars) &&
      c.dun === dun &&
      c.ju === ju &&
      c.chief === gate &&
      c.gate === gate &&
      order.every(
        (n, i) => (n === 5 ? c.center : c.cells[n].ground[0]) === ground[i]
      );
    return { method, c, matches };
  });
}

export function hiddenTables() {
  return [
    ["2007-06-13T19:35", "100–166", 9, 4, "壬戊庚辛癸丙乙己丁"],
    ["2007-06-18T19:32", "1432–1498", 6, 1, "丙辛癸丁乙己庚壬戊"],
  ].map(([time, source, ju, gate, ground]) => {
    const methods = compareMethods({ time, dun: "阳", ju, gate, ground });
    // 必须先与原表核合，不能用当前问事盘的遁局计算两版。
    const board = methods.find(x => x.matches)?.c;
    if (!board || board.pillars[3] !== "壬戌" || board.head !== "癸")
      throw Error("原表与复排不符");
    const rows = order.map((n, i) => {
      const { a, b } = hiddenVariants(board, n, board.head);
      return { n, ground: ground[i], original: original[i], hour: a, head: b };
    });
    return { time, source, ju, gate, methods, rows };
  });
}

// 东方循道原图按九宫抄录。中格所印之字不代替地盘中干，空白也不补字。
export function classroomTables() {
  return [
    {
      time: "2007-12-06T19:04",
      source: "W29 第 429–447 段",
      pillars: "丁亥辛亥甲戌甲戌",
      head: "己",
      ju: 6,
      gate: 2,
      ground: "庚丁壬辛己乙丙癸戊",
      printed: [..."癸戊丙丁壬庚己乙辛"],
      note: "甲戌时，天禽、死门寄坤，地盘中干己。甲遁己，两法均以己入中。原图中格写壬，外圈与复排八宫均有别。",
    },
    {
      time: "2007-12-15T21:00",
      source: "W20 第 384–404、788–806 段及 W29 第 816–836 段，同一课例",
      pillars: "丁亥壬子癸未癸亥",
      head: "癸",
      ju: 5,
      gate: 9,
      ground: "己癸辛庚戊丙丁壬乙",
      printed: ["丁", "己", "乙癸", "丙", "", "辛", "庚", "戊", "壬"],
      note: "癸亥时，天英、景门在离九，地盘中干戊。两法均以癸入中。原图中格留白，坤外写乙癸，复排只见乙，其余七宫相同。",
    },
  ].map(entry => {
    const methods = compareMethods({ ...entry, dun: "阴" });
    const board = methods.find(x => x.method === "yinpan" && x.matches)?.c;
    if (!board || board.head !== entry.head)
      throw Error("课堂图与阴盘复排不符");
    const rows = order.map((n, i) => {
      const { a, b } = hiddenVariants(board, n, board.head);
      if (a !== b) throw Error("入中两法不再同排");
      return {
        n,
        ground: entry.ground[i],
        original: entry.printed[i],
        same: a,
      };
    });
    return { ...entry, methods, rows };
  });
}

function addPanel(result, className, title, render) {
  const panel = document.createElement("details");
  panel.className = "flight-review " + className;
  const add = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    panel.append(node);
    return node;
  };
  add("summary", title);
  panel.ontoggle = () => {
    if (!panel.open || !panel.isConnected || panel.children.length > 1) return;
    try {
      render(add);
    } catch {
      panel.replaceChildren(panel.firstChild);
      add("p", "原表与复排未核合，暂停显示两例。");
    }
  };
  result.append(panel);
}

function methodText(methods) {
  return (
    methods
      .map(
        ({ method, c, matches }) =>
          qimenLabels[method] +
          c.dun +
          c.ju +
          "局" +
          (matches ? "相符" : "有别")
      )
      .join("，") + "。"
  );
}

function showRows(add, rows, keys) {
  const grid = add("div", "");
  for (const row of rows) {
    const cell = document.createElement("span");
    cell.dataset.flight = row.n;
    cell.append(palace(row.n), document.createElement("br"));
    const line = document.createElement("span");
    line.innerHTML = keys
      .map(k => (row[k] ? coloredStems(row[k]) : "—"))
      .join("·");
    cell.append(line);
    grid.append(cell);
  }
}

export function showHiddenTables(result) {
  addPanel(
    result,
    "hidden-tables",
    "W27 两张传统转盘 · 壬戌时入中用壬还是癸？",
    add => {
      const tables = hiddenTables();
      add(
        "p",
        "W27 第 634–635 段取时干壬入中，W26 第 387 段取旬首甲寅所遁的癸入中。以下只核两张原表，不改当前阴盘。"
      );
      for (const { time, source, ju, gate, methods, rows } of tables) {
        add("h4", time.replace("T", " ") + " · 阳" + ju + "局");
        add(
          "p",
          "W27 第 " +
            source +
            " 段，符使同在" +
            palace(gate) +
            "宫。" +
            methodText(methods)
        );
        add("small", "每宫依次为地盘主干、原表暗干、时干入中、旬首入中。");
        showRows(add, rows, ["ground", "original", "hour", "head"]);
        const count = key => rows.filter(r => r.original === r[key]).length;
        add(
          "p",
          "九宫暗干与原表相符的宫数，时干入中 " +
            count("hour") +
            " 宫，旬首入中 " +
            count("head") +
            " 宫。"
        );
      }
      add(
        "small",
        "三法只比遁局、符使落宫和九宫地盘主干。首例第 103 段题天芮，第 167 段称天禽，原图禽芮同在巽四。两说保留。"
      );
    }
  );
  addPanel(
    result,
    "hidden-class",
    "东方循道课堂图 · 中格与坤外怎么读？",
    add => {
      add(
        "p",
        "两例按原问时复排，三法只核四柱、遁局、符使落宫和地盘主干。W21 第 20 段时干入中与 W26 第 387 段旬首入中在这两例结果相同，合列对照。原图单列，不改当前盘。"
      );
      for (const { time, source, note, methods, rows } of classroomTables()) {
        add("h4", time.replace("T", " "));
        add("p", source + "。" + methodText(methods));
        add(
          "small",
          "每宫依次为地盘主干、原图所记、两法同排的暗干。— 表示原图留白。"
        );
        showRows(add, rows, ["ground", "original", "same"]);
        add("p", note);
      }
    }
  );
}
