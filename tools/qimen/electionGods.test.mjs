import A from "node:assert/strict";
import { test } from "node:test";
import { chart, manualChart, ring } from "./chart.mjs";
import { electionGods, withEarthGods } from "./electionGods.mjs";

test("地盘取原旬首，阳顺阴逆，值符星、天地干和宫位仍与原盘相同", () => {
  // 两盘旬首都在巽四，八神从坎一开始沿外圈读。
  for (const [time, head, chief, expected] of [
    ["2026-12-28T12:55", "辛", 9, "玄武 九地 九天 值符 腾蛇 太阴 六合 白虎"],
    ["2026-12-02T16:55", "庚", 7, "六合 太阴 腾蛇 值符 九天 九地 玄武 白虎"],
  ]) {
    const c = chart(time),
      view = electionGods(c);
    A.deepEqual(
      [view.head, view.skyStart, view.earthStart, view.center],
      [head, chief, 4, false]
    );
    const old = structuredClone(c.cells);
    const other = withEarthGods(c);
    A.deepEqual(
      ring.map(n => view.cells[n].earth),
      expected.split(" ")
    );
    A.deepEqual(c.cells, old);
    A.notEqual(other.cells, c.cells);
    A.equal(other.chief, chief);
    A.equal(other.locate("甲"), chief);
    for (const n of ring) {
      A.equal(view.cells[n].sky, old[n].god);
      A.notEqual(other.cells[n], c.cells[n]);
      A.deepEqual(other.cells[n], { ...old[n], god: view.cells[n].earth });
    }
  }
});

test("旬首在坤二本宫及中五寄坤分列，地盘八神均从坤二起", () => {
  const kun = chart("2027-01-28T20:55");
  A.equal(kun.cells[2].ground, "壬丙");
  A.equal(electionGods(kun).earthStart, 2);
  A.equal(withEarthGods(kun).cells[2].god, "值符");
  const c = chart("2027-01-02T08:11:19");
  A.equal(c.cells[2].ground, "乙庚");
  const view = electionGods(c);
  A.deepEqual([view.head, view.center, view.earthStart], ["庚", true, 2]);
  A.equal(view.cells[2].earth, "值符");
  A.equal(view.cells[7].earth, "腾蛇");
  A.equal(withEarthGods(c).cells[7].god, "腾蛇");
});

test("两遁六旬按局数独立核起宫，换局时重新定位旬首", () => {
  for (const [month, dir] of [
    ["01", 1],
    ["07", -1],
  ]) {
    const seen = new Set();
    for (let d = 11; d <= 15; d++)
      for (let h = 0; h < 24; h += 2) {
        const c = chart(
          "2028-" + month + "-" + d + "T" + String(h).padStart(2, "0") + ":36"
        );
        const [stem, branch] = c.pillars[3];
        const first =
          ("子丑寅卯辰巳午未申酉戌亥".indexOf(branch) -
            "甲乙丙丁戊己庚辛壬癸".indexOf(stem) +
            12) %
          12;
        const xun = [0, 10, 8, 6, 4, 2].indexOf(first);
        const palace = ((c.ju - 1 + dir * xun + 9) % 9) + 1;
        const start = palace === 5 ? 2 : palace;
        const view = electionGods(c);
        seen.add(view.head);
        A.equal(view.head, "戊己庚辛壬癸"[xun]);
        A.equal(view.earthStart, start);
        A.equal(view.center, palace === 5);
        A.equal(view.cells[start].earth, "值符");
        A.equal(
          view.cells[ring[(ring.indexOf(start) + dir + 8) % 8]].earth,
          "腾蛇"
        );
        A.equal(new Set(Object.values(view.cells).map(v => v.earth)).size, 8);
      }
    A.equal(seen.size, 6);
  }
});

test("生时、其他排法、自选与异盘不能借用", () => {
  const t = "2027-01-28T20:55",
    c = chart(t);
  for (const wrong of [
    null,
    { ...c, purpose: "birth" },
    chart(t, "chaibu"),
    chart(t, "zhirun"),
    manualChart(t, c.ju),
    { ...c, center: c.head },
    { ...c, chief: 6 },
    withEarthGods(c),
  ]) {
    A.throws(() => electionGods(wrong), /八神|地盘旬首/);
    A.throws(() => withEarthGods(wrong), /八神|地盘旬首/);
  }
});
