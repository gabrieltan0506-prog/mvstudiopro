import A from "node:assert/strict";
import { test } from "node:test";
import { companyCase } from "./companyCase.mjs";
import { chart } from "./chart.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";

test("W09 两次记载同盘，离宫翻乾，冲填不取所翻宫", () => {
  const { board, other, day, next, opposite, marks } = companyCase();
  A.deepEqual(
    [board.time, other.time],
    ["2007-07-04T14:39", "2007-07-04T13:59"]
  );
  A.deepEqual(board.cells, other.cells);
  A.deepEqual(
    [board.center, board.head, day, next, opposite, marks],
    ["壬", "戊", 9, { stem: "戊", n: 6 }, 1, ["空亡"]]
  );
  A.deepEqual(
    [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
      const p = board.cells[n];
      return p.sky + p.ground + p.god + p.star + p.door;
    }),
    "乙癸白虎蓬伤 己戊六合任杜 丁丙壬太阴冲景 辛丁玄武心生 癸庚腾蛇辅死 庚己九地柱休 丙壬乙九天芮开 戊辛值符英惊".split(
      " "
    )
  );
  A.equal(
    outerStems(board)
      .map(e => e.text)
      .join(" "),
    "丁 癸 戊 丙壬 庚 辛 乙 己"
  );
  for (const c of [board, other])
    A.deepEqual(
      ["yinpan", "chaibu", "zhirun"].map(method => chart(c.time, method).ju),
      [9, 3, 2]
    );
});

test("经营节月与人事流年分列，北京时间交节两侧回查四柱", () => {
  const { month, year } = companyCase();
  const around = (ms, i) =>
    [-1, 1].map(
      sign =>
        chart(new Date(ms + 28800000 + sign * 1000).toISOString().slice(0, 19))
          .pillars[i]
    );
  A.deepEqual(around(month.start, 1), ["辛亥", "壬子"]);
  A.deepEqual(around(month.end, 1), ["壬子", "癸丑"]);
  A.deepEqual(around(year.start, 0), ["丁亥", "戊子"]);
  A.deepEqual(around(year.end, 0), ["戊子", "己丑"]);
});
