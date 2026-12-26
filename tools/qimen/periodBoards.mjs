import { reviewBoard } from "./reviewBoard.mjs";
import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";
import { partnerStem } from "./relatives.mjs";

// 与分段解读共用同一张出生盘。现场案例有自己的问时，不能移到出生盘上。
export function bindPeriodBoards(root, pan, years) {
  if (pan.method !== "yinpan" || pan.manual) return;
  const { capital, sales } = capitalAndSales(pan);
  const day = pan.pillars[2][0],
    hour = pan.pillars[3][0];
  const partner = partnerStem(day);
  const segments = years.flatMap(y => y.segments.map(z => ({ y, z })));
  const nodes = root.querySelectorAll(".period .segment");
  if (nodes.length !== segments.length) throw Error("请核对岁运分段");
  nodes.forEach((node, i) => {
    const { y, z } = segments[i],
      r = z.readings[0];
    const year = [r.yearBranch.n, "年支" + r.yearBranch.symbol, 5];
    const self = [r.self, "本人" + day, 1];
    const luck = z.readings
      .filter(p => p.luck)
      .map(p => [p.luck.n, (z.monthAsLuck ? "代运" : "运") + p.luck.symbol, 3]);
    const stems = [
      ...luck,
      [r.yearStem.n, "年干" + r.yearStem.symbol, 4],
      year,
    ];
    const insert = (selector, topic, marks) => {
      const anchor = node.querySelector(selector);
      if (anchor)
        anchor.after(
          reviewBoard(
            pan,
            y.year + " " + y.annual + " · " + topic + " · 生时原盘",
            marks
          )
        );
    };
    insert(".year-guidance strong", "岁运", [
      self,
      [r.platform, "事情" + hour, 2],
      ...stems,
    ]);
    insert(".work-check>b", "工作", [
      self,
      [r.platform, "岗位" + hour, 2],
      ...stems,
    ]);
    insert(".cash-check>summary", "经营", [
      [capital.n, "资金戊", 2],
      [sales.n, "生门", 3],
      year,
    ]);
    insert(".relationship-check>summary", "感情", [
      self,
      [pan.locate(partner), "合干" + partner, 2],
      year,
    ]);
  });
}
