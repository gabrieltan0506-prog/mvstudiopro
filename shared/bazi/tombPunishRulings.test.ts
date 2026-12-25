/**
 * 岁运刑冲库（站长 2026-12-04）：已开之库再被刑只算动；体库（印、比劫）开用库（财官食伤）是得、反过来是耗；
 * 合不解刑（站长 2026-12-05，按课程）：原局两字相刑，字被合住也照刑。夹具为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import type { PositionedPillar } from "./relations";
import { bodyUseOf, detectTombOpenings } from "./timingSignals";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));

describe("岁运刑冲库的新口径", () => {
  it("库平时已开（未有乙透干），流年戌来刑只算动、不算开", () => {
    const os = detectTombOpenings([...natal("乙未", "戊寅", "戊子", "戊午"), P("annual", "庚戌")], { dayMaster: "戊" });
    const o = os.find((x) => x.tomb.branch === "未" && x.via === "punish")!;
    expect(o.stirOnly).toBe(true);
    expect(o.counted).toBe(false);
    expect(o.evidenceZh).toContain("平时已开，再被刑只算动，不算开");
  });

  it("合不解刑（站长 2026-12-05）：原局未戌刑，未与午相邻六合也照刑，不等岁运来冲开合", () => {
    const base = natal("庚戌", "癸未", "戊午", "庚申");
    const os = detectTombOpenings([...base, P("annual", "辛亥")], { dayMaster: "戊" });
    expect(os.every((o) => !o.evidenceZh.includes("恢复起作用"))).toBe(true);
  });

  it("体库 = 印、比劫、食伤之库；用库 = 财、官杀之库（站长 2026-12-04 裁定）", () => {
    expect(bodyUseOf("丙", "木")).toBe("体库"); // 印
    expect(bodyUseOf("丙", "火")).toBe("体库"); // 比劫
    expect(bodyUseOf("丙", "土")).toBe("体库"); // 食伤
    expect(bodyUseOf("丙", "金")).toBe("用库"); // 财
    expect(bodyUseOf("丙", "水")).toBe("用库"); // 官杀
  });

});

it("两戌见丙、未见乙，岁运再刑只取牵动，不增加所得", () => {
  for (const year of ["丁未", "庚戌"]) {
    const hits = detectTombOpenings([...natal("丙戌","乙未","戊戌","壬子"), P("annual", year)],{dayMaster:"戊"})
      .filter(o=>o.via==="punish");
    expect(hits.map(o=>o.tomb.position).sort()).toEqual(year==="丁未"?["day","year"]:["month"]);
    expect(hits.every(o=>o.stirOnly&&!o.counted)).toBe(true);
  }
});
