import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";
import { branchPalace, ring } from "./chart.mjs";
import { consult, isTimingPoint, rankGroupOf } from "./read.mjs";
import { rankSchedule } from "./timing.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// 一段只画一盘。同宫角色合注，刑墓等归原宫，不能拿转入宫替代。
export function rankPalaces(c, slot) {
  const group = rankGroupOf(slot.roles[0]?.point);
  if (!group || c.method !== "yinpan" || c.manual || c.purpose !== "question")
    throw Error("请重新选择本次升迁问盘");
  const active = branchPalace(slot.pillar[1]);
  const hits = new Map();
  for (const { point, action } of slot.roles) {
    const n = point.n;
    if (
      !group.includes(point) ||
      !isTimingPoint(c.time, point) ||
      c.locate(point.stem) !== n ||
      (n === active
        ? "填实"
        : n + active !== 10
          ? null
          : c.cells[n].void
            ? "冲实"
            : "冲动") !== action
    )
      throw Error("时段与升迁原宫不符");
    if (!hits.has(n))
      hits.set(n, {
        n,
        action,
        names: [],
        limits: palaceLabels(n, c.cells[n], c.chief),
      });
    hits.get(n).names.push(point.role.split("（")[0] + point.stem);
  }
  return [...hits.values()];
}
function line(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
export function rankSlotView(c, slot, label) {
  const box = document.createElement("details");
  box.className = "rank-slot";
  line(box, "summary", "在九宫盘合看本段");
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.children.length > 1) return;
    let groups;
    try {
      groups = rankPalaces(c, slot);
    } catch (e) {
      line(box, "p", e.message);
      return;
    }
    const at = branchPalace(slot.pillar[1]);
    const marks = [[at, slot.pillar[1] + "临", 5]];
    for (const g of groups)
      marks.push([
        g.n,
        g.names.join("、") + " · " + g.action,
        g.n === at ? 5 : 2,
      ]);
    box.append(reviewBoard(c, label + " · 问事原盘", marks));
    for (const { n, names, limits } of groups) {
      const cell = c.cells[n];
      line(
        box,
        "p",
        names.join("、") +
          "　" +
          cell.name +
          "宫 · " +
          cell.god +
          "、天" +
          cell.star +
          "、" +
          cell.door +
          "门。" +
          (limits.length
            ? "原宫见" + limits.join("、") + "，不能据冲填断定有利。"
            : "") +
          (names.length > 1 ? "同宫只记一次。" : "")
      );
    }
  };
  return box;
}

// W14 ¶400–424 题头的甲午月与14:33有异。仅做独立课例回查。
// 取交节前最后一个整分钟对照表头月干，绝不把这个分钟写回真实问时。
export function rankTermCase() {
  const term = getSolarTermsOfYear(2006).find(v => v.name === "小暑");
  const previous = new Date(
    (Math.ceil(term.utcMs / 60000) - 1) * 60000 + 28800000
  )
    .toISOString()
    .slice(0, 16);
  function read(time) {
    const { c, data } = consult(time, "rank", { present: true });
    const periods = rankSchedule(time, data.timing[0], {
      unit: "year",
      direction: "past",
      count: 2,
    })
      .filter(s => s.start < "2002-01-01" && s.endExclusive > "2001-01-01")
      .reverse();
    return { c, periods, points: data.timing };
  }
  const earlier = read(previous),
    asked = read("2006-07-07T14:33");
  const signature = c => {
    const outer = new Map(outerStems(c).map(v => [v.n, v.text]));
    return ring
      .map(n => {
        const x = c.cells[n];
        return [x.god, x.star, x.sky, x.door, x.ground, outer.get(n)].join("");
      })
      .join("/");
  };
  const printed =
    "六合英己死戊庚/太阴芮乙癸惊庚丙/腾蛇柱辛开丙丁/值符心壬休丁己/九天蓬戊生己乙癸/九地任庚伤乙癸辛/玄武冲丙杜辛壬/白虎辅丁景壬戊";
  for (const row of [earlier, asked]) {
    const c = row.c;
    if (
      c.dun !== "阴" ||
      c.ju !== 1 ||
      c.chief !== 4 ||
      c.gate !== 3 ||
      signature(c) !== printed ||
      c.pillars.join("") !==
        (row === asked ? "丙戌乙未丁酉丁未" : "丙戌甲午丁酉丁未") ||
      row.periods.map(s => s.pillar).join("") !== "庚辰辛巳" ||
      row.periods.some(
        s =>
          rankPalaces(c, s)
            .map(g => g.n + g.action)
            .join("") !== (row === asked ? "6冲动" : "6冲动4填实")
      )
    )
      throw Error("教材盘与复排记录有变，请重新核对。");
  }
  return { earlier, asked, jie: term.beijingTime };
}
export function rankTermView() {
  const box = document.createElement("details");
  box.className = "rank-term";
  line(box, "summary", "教材复核 · 提拔未成与小暑换月");
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.children.length > 1) return;
    let result;
    try {
      result = rankTermCase();
    } catch (e) {
      line(box, "p", e.message);
      return;
    }
    const { earlier, asked, jie } = result;
    const self = asked.points.find(p => p.kind === "self");
    const before = earlier.points.find(p => p.kind === "peer"),
      after = asked.points.find(p => p.kind === "peer");
    line(
      box,
      "p",
      "原书记录 14:33，月柱写甲午。按北京时间，" +
        jie +
        " 交小暑，问时已是乙未月。交节前后同属丁未时，八宫的星、门、神、天地盘干和暗干相同。"
    );
    box.append(
      reviewBoard(asked.c, "2006 年 7 月 7 日 · 阴遁一局", [
        [self.n, "日时同干丁", 1],
        [before.n, "原书月干甲随值符", 2],
        [after.n, "复排月干乙", 3],
      ])
    );
    line(
      box,
      "p",
      "本人日干丁与岗位时干丁同在乾宫，白虎、天辅、景门迫。按日干取本人时，月干可看直属主管或同级，原书甲在巽，复排乙在艮，不能混用。"
    );
    line(
      box,
      "p",
      "当事人只说 2001 年曾有提拔意向，最终未成。立春前庚辰、立春后辛巳，辰、巳都落巽，均冲动本人乾宫。只有沿用原书甲午月，才另见主管宫填实。两段对应同一件往事。"
    );
    line(
      box,
      "small",
      "W14 第 400–424 段，角色取法见 W09 第 3477–3479 段。冲填为事后复核，原文未给任命日期。"
    );
  };
  return box;
}
