// 天、地盘主干与寄干交叉核查。暗干、同宫的两个天盘干不相加。
export function stemPairs({ sky, ground }) {
  return Array.from(sky).flatMap(top =>
    Array.from(ground, bottom => top + bottom)
  );
}

// W22 ¶1170、W15 ¶2002。四柱取明干；地盘值符按时旬首所遁的六仪定位。
// 按本次取用口径逐宫剔除，不并入四害或整局伏反吟。
export function combinationBlocks(cell, { pillars, head, chief }) {
  const blocks = [];
  const pairs = stemPairs(cell);
  if (pairs.includes("己乙")) blocks.push("己加乙");
  if (pairs.includes("丙" + head)) blocks.push("悖格（丙加地盘值符）");
  if (cell.n === chief && cell.ground.includes("丙"))
    blocks.push("悖格（天盘值符加丙）");
  pillars.forEach((p, i) => {
    if (pairs.includes("丙" + p[0]))
      blocks.push("悖格（丙加" + "年月日时"[i] + "干" + p[0] + "）");
  });
  return blocks;
}

// W22 ¶1130–1147、W15 ¶1962–1979 同列凶格。纳吉在取用宫交叉核主干和寄干。
// 乙辛兼有云遁条件时仍保留两说，待审期间不自动取用。现场布局另按原规则。
const adverse = {
  乙辛: "青龙逃走",
  辛乙: "白虎猖狂",
  丁癸: "朱雀投江",
  癸丁: "螣蛇夭矫",
  丙庚: "荧入太白",
  戊庚: "飞宫格",
  // 实务另排除青龙折足。W35 ¶489、W36 ¶474 对吉门有异说。
  戊辛: "青龙折足",
};
// W22 ¶1155–1156、W15 ¶1987–1988。按天盘主奇、落宫与地盘主干，
// 不把三奇受制算作六仪击刑。保留原宫兼格，普通择吉不自动取用。
export function wonderControl({ sky, ground, n, name }) {
  const top = sky[0],
    bottom = ground[0];
  const fire = "丙丁".includes(top);
  if (!fire && top !== "乙") return null;
  const place = fire ? n === 1 : n === 6 || n === 7;
  const stem = (fire ? "壬癸" : "庚辛").includes(bottom);
  if (!place && !stem) return null;
  const cause = [place && (fire ? "坎" : name) + "宫", stem && "地盘" + bottom]
    .filter(Boolean)
    .join("、");
  return {
    name: fire ? "火入水乡" : "木入金乡",
    why: "天盘" + top + "临" + cause + "。",
  };
}

export function adversePair(cell) {
  return adverse[cell.sky[0] + cell.ground[0]];
}

// 用户普通择吉禁项。按本宫天、地盘交叉查寄干，不改原课格名或现场布局。
const excludedPairs = new Map([
  ["庚丙", "太白入荧"], // W22 ¶1136、W15 ¶1968。纳吉查同宫主、寄干，保留问事专用取象。
  ["己辛", "游魂入墓"],
  ["庚丁", "亭亭之格"],
  ["丁庚", "文书阻隔"], // W36 ¶503，W35 ¶529 另名星奇受阻。
  ["丁辛", "朱雀入狱"],
  ["丁癸", "朱雀投江"],
  ["乙己", "日奇入墓"],
  ["丙己", "火悖入刑"],
  ["戊己", "贵人入狱"],
  ["丁己", "火入勾陈"],
]);

export function electionPatternIssue(cell, pillars) {
  const upper = cell?.sky?.[0],
    lower = cell?.ground?.[0];
  const day = pillars?.[2]?.[0];
  if (!upper || !lower || !day) return "主干或日柱缺失";
  const pairs = stemPairs(cell);
  for (const pair of pairs) {
    const blocked = excludedPairs.get(pair);
    if (blocked) return pair[0] + "加" + pair[1] + "，" + blocked + "不取";
  }
  if (upper === "庚") return "目标宫天盘主干为庚，暂不推荐";
  // 跨盘逐对检查，不将同一盘的两个干相加。问事和自选布局仍保留各自取法。
  for (const [sky, ground] of pairs) {
    const name =
      adverse[sky + ground] || (sky === day && ground === "庚" && "飞干格");
    if (name) return sky + "加" + ground + "，" + name + "不取";
  }
  for (const [sky, ground] of pairs) {
    const conflict = wonderControl({ sky, ground, n: cell.n, name: cell.name });
    if (conflict) return "三奇受制，" + conflict.name + "不取";
  }
  return "";
}
