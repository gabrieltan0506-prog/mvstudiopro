import { chart, palace, qimenLabels, qimenMethods } from "./chart.mjs";
import { hiddenVariants } from "../../shared/bazi/yinHidden.ts";
import { coloredStems } from "../../shared/qimenInk.ts";

// W27 传统转盘两表同为壬戌时，旬首甲寅癸。按原图逐行读，左上暗干、右下地盘主干。
const order = [4, 9, 2, 3, 5, 7, 8, 1, 6];
const original = "辛乙己庚壬丁丙戊癸";

export function hiddenTables() {
  return [
    ["2007-06-13T19:35", "100–166", 9, 4, "壬戊庚辛癸丙乙己丁"],
    ["2007-06-18T19:32", "1432–1498", 6, 1, "丙辛癸丁乙己庚壬戊"],
  ].map(([time, source, ju, gate, ground]) => {
    const methods = qimenMethods.map(method => {
      const c = chart(time, method);
      const matches =
        c.dun === "阳" &&
        c.ju === ju &&
        c.chief === gate &&
        c.gate === gate &&
        order.every(
          (n, i) => (n === 5 ? c.center : c.cells[n].ground[0]) === ground[i]
        );
      return { method, c, matches };
    });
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

export function showHiddenTables(result) {
  const panel = document.createElement("details");
  panel.className = "flight-review hidden-tables";
  const add = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    panel.append(node);
    return node;
  };
  add("summary", "W27 两张传统转盘 · 壬戌时入中用壬还是癸？");
  panel.ontoggle = () => {
    if (!panel.open || !panel.isConnected || panel.children.length > 1) return;
    let tables;
    try {
      tables = hiddenTables();
    } catch {
      add("p", "原表与复排未核合，暂停显示两例。");
      return;
    }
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
          methods
            .map(
              ({ method, c, matches }) =>
                qimenLabels[method] +
                c.dun +
                c.ju +
                "局" +
                (matches ? "相符" : "有别")
            )
            .join("，") +
          "。"
      );
      add("small", "每宫依次为地盘主干、原表暗干、时干入中、旬首入中。");
      const grid = add("div", "");
      for (const { n, ground, original, hour, head } of rows) {
        const cell = document.createElement("span");
        cell.dataset.flight = n;
        cell.append(palace(n), document.createElement("br"));
        const line = document.createElement("span");
        line.innerHTML = [ground, original, hour, head]
          .map(coloredStems)
          .join("·");
        cell.append(line);
        grid.append(cell);
      }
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
  };
  result.append(panel);
}
