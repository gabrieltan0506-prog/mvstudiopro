import { ring } from "./chart.mjs";

// W09 ¶1180、1967，W24 ¶905、1761。天盘随值符星，地盘随地盘旬首。
// 第五期 W22 ¶661 论择吉，W27 ¶636–639 另有记述。这里只分列，不改问事原盘。
const gods = "值符 腾蛇 太阴 六合 白虎 玄武 九地 九天".split(" ");

// 用户实务，仅普通择吉查取用方。问事、现场和自选局仍按各自规则。
export function excludedElectionGod(god) {
  if (["腾蛇", "螣蛇", "騰蛇"].includes(god)) return "腾蛇";
  return god === "白虎" || god === "朱雀" ? god : "";
}

// 地盘只改取舍与展示，原始值仍供判格及重排校验。
export function excludedEarthGod(god) {
  const blocked = excludedElectionGod(god);
  return blocked === "腾蛇" ? "" : blocked;
}

export function earthGodLabel(god) {
  return excludedElectionGod(god) === "腾蛇" ? "修造慎用" : "";
}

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
    throw Error("八神对照只用奇门催运纳吉的按时阴盘。");

  const head = c.head,
    skyStart = c.chief,
    center = c.center === head;
  // W09 ¶1211、1967 合读推得：中五奇仪寄坤，地盘八神随旬首从所寄宫起。
  // 六旬寄干见 W09 ¶3006、3123、3316、3637、3864 及 W24 ¶3510，图上八神为天盘。
  const base = ring.filter(n => c.cells?.[n]?.ground?.[0] === head);
  if (
    base.length !== (center ? 0 : 1) ||
    c.cells?.[2]?.ground?.[1] !== c.center
  )
    throw Error("请核对地盘旬首和中宫寄干。");
  const earthStart = center ? 2 : base[0],
    direction = c.dun === "阳" ? 1 : -1;
  const at = (n, start) =>
    gods[(8 + direction * (ring.indexOf(n) - ring.indexOf(start))) % 8];
  const cells = {};
  for (const n of ring) {
    const x = c.cells[n];
    if (x?.n !== n || x.god !== at(n, skyStart))
      throw Error("请用原时盘核对值符和八神。");
    cells[n] = { sky: x.god, earth: at(n, earthStart) };
  }
  return { head, skyStart, earthStart, center, cells };
}

// 供普通择吉判格与分源复核，保留天禽、值符星、星门、暗干和四害原位。
export function withEarthGods(c) {
  const view = electionGods(c);
  const cells = {};
  for (const n of ring) cells[n] = { ...c.cells[n], god: view.cells[n].earth };
  return { ...c, cells };
}
