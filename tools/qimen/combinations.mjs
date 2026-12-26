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
