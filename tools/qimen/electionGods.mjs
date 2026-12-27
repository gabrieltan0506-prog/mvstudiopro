import { ring } from "./chart.mjs";

// W09 ¶1180、1967，W24 ¶905、1761。天盘随值符星，地盘随地盘旬首。
// 第五期 W22 ¶661 论择吉，W27 ¶636–639 另有记述。这里只分列，不改问事原盘。
const gods = "值符 腾蛇 太阴 六合 白虎 玄武 九地 九天".split(" ");

export function electionGods(c) {
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual ||
    !c.time ||
    !["阴", "阳"].includes(c.dun) ||
    !/^[戊己庚辛壬癸]$/.test(c.head) ||
    !ring.includes(c.chief)
  )
    throw Error("八神对照只用普通择吉的按时阴盘。");

  const head = c.head,
    skyStart = c.chief,
    center = c.center === head;
  // W15 ¶545、584–585 的寄坤写在排天盘一节。地盘旬首在中五时不借坤二起八神。
  const base = ring.filter(n => c.cells?.[n]?.ground?.[0] === head);
  if (
    base.length !== (center ? 0 : 1) ||
    c.cells?.[2]?.ground?.[1] !== c.center
  )
    throw Error("请核对地盘旬首和中宫寄干。");
  const earthStart = center ? null : base[0],
    direction = c.dun === "阳" ? 1 : -1;
  const at = (n, start) =>
    gods[(8 + direction * (ring.indexOf(n) - ring.indexOf(start))) % 8];
  const cells = {};
  for (const n of ring) {
    const x = c.cells[n];
    if (x?.n !== n || x.god !== at(n, skyStart))
      throw Error("请用原时盘核对值符和八神。");
    cells[n] = { sky: x.god, earth: center ? null : at(n, earthStart) };
  }
  return { head, skyStart, earthStart, center, cells };
}

// 仅供同一原盘分源复核，保留天禽、值符星、星门、暗干和四害原位。
export function withEarthGods(c) {
  const view = electionGods(c);
  if (view.center) return null;
  const cells = {};
  for (const n of ring) cells[n] = { ...c.cells[n], god: view.cells[n].earth };
  return { ...c, cells };
}
