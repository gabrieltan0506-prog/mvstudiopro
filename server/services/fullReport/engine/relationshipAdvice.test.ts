import { expect, it } from "vitest";
import {
  questionBasis,
  relationshipAdvice as explain,
} from "./relationshipAdvice";
const month = (pillar: string, ...basis: string[]) =>
  explain({ pillar, basis, phases: [{ start: "2030-01-01", active: "壬" }] });
it("同见酉戌时保留实际生克方向和分柱差别", () => {
  expect(
    explain({ pillar: "己酉", basis: ["日戌生流年酉", "年戌克流年酉"] })
  ).toContain("有助也有阻");
  expect(explain({ pillar: "己酉", basis: ["日戌生流年酉"] })).not.toMatch(
    /穿|優先處理/
  );
  expect(month("庚戌", "運戌克日酉", "流月戌克日酉", "流月戌刑流年未")).toMatch(
    /優先處理.*酉戌穿.*買斷.*戌未刑/
  );
});
it("子未按方向和位置提醒，不把运年直接相刑", () => {
  expect(month("丁未", "流年未穿（害）時子", "流月未穿（害）時子")).toMatch(
    /優先處理.*墊錢/
  );
  expect(month("壬子", "流月子穿（害）流年未")).toContain("舊約");
  expect(month("丁未", "流月未穿（害）年子")).toContain("簽字");
  expect(month("丁未", "運戌刑流年未")).toBe("");
  expect(month("甲辰", "運戌克日酉")).toBe("");
  expect(month("庚戌", "流月戌刑月未")).toContain("出勤");
  expect(month("乙丑", "流月丑三刑月未")).toContain("交通");
});

it("分段前后各读当时有效的运支，不跨段合算，也不向当天带出下一段", () => {
  const phases = [
    { start: "2030-02-04", endExclusive: "2030-06-10", active: "庚" },
    { start: "2030-06-10", endExclusive: "2031-02-04", active: "戌" },
  ];
  const y = { pillar: "丁未", basis: ["流年未穿（害）年子", "運戌克日酉"] };
  expect(explain(y, phases)).toMatch(
    /02\/04–06\/09.*子未穿.*06\/10–02\/03.*酉戌穿/
  );
  expect(explain(y, phases, "2030-06-09")).not.toContain("酉戌");
  expect(explain(y, phases, "2030-06-10")).toContain("酉戌穿");
  expect(explain(y, phases, "2031-02-04")).toBe("");
  expect(explain({ ...y, basis: [y.basis[0]] }, phases)).not.toContain("06/10");
});

it("点名某组地支时两段日期优先，问句不改原判或其他问题的依据", () => {
  const basis = [
    "當令戌",
    "當令己",
    "運戌克日酉",
    "運戌克時酉",
    "2018-04-30 至 2018-04-30 · 流年戌克日酉",
    "2018-05-01 至 2019-02-03 · 流年戌生日酉",
  ];
  expect(questionBasis(basis, "为什么戌生酉？")).toEqual([
    basis[4],
    basis[5],
    basis[2],
  ]);
  expect(questionBasis(basis, "辰戌冲的依据呢？")).toEqual(basis.slice(0, 3));
  expect(questionBasis(basis, "为什么？")).toEqual(basis.slice(0, 3));
  expect(
    questionBasis([...basis, "流月子穿（害）年未"], "未子穿的依据呢？")[0]
  ).toBe("流月子穿（害）年未");
});

it("原文追问保留两侧柱位，换运前后按实际依据，不采信问句中的生克", () => {
  const basis = [
    "當令戌",
    "運戌克日酉",
    "流年戌克時酉",
    "2018-04-30 至 2018-04-30 · 流年戌克日酉",
    "2018-05-01 至 2019-02-03 · 流年戌生日酉",
  ];
  expect(questionBasis(basis, "为什么是流年戌生日酉？")).toEqual([
    basis[3],
    basis[4],
    basis[0],
  ]);
  expect(
    questionBasis(
      [...basis, "流月子穿（害）年未"],
      "為何流月子 穿(害) 年未？"
    )[0]
  ).toBe("流月子穿（害）年未");
  const current = basis.filter(v => v !== basis[3]);
  expect(questionBasis(current, "為何流年戌克日酉？")[0]).toBe(basis[4]);
  expect(questionBasis(current, "為何年戌克流月酉？")).toEqual(
    current.slice(0, 3)
  );
  expect(
    questionBasis([...basis, "流月子沖時午"], "为何流月子冲时午？")[0]
  ).toBe("流月子沖時午");
});

it("同问多组时给每组留一条，空余才列同组的其他柱位", () => {
  const basis = [
    "當令戌",
    "運戌克日酉",
    "流年戌克時酉",
    "2018-04-05 至 2018-04-30 · 流年戌克日酉",
    "2018-05-01 至 2018-05-04 · 流年戌生日酉",
    "流月辰沖流年戌",
    "流年戌刑年未",
  ];
  expect(questionBasis(basis, "酉戌穿和辰戌冲的依据呢？")).toEqual([
    basis[3],
    basis[4],
    basis[5],
  ]);
  expect(
    questionBasis(basis, "为什么有酉戌、流月辰冲流年戌和未戌刑？")
  ).toEqual([basis[3], basis[5], basis[6]]);
  expect(questionBasis(basis, "酉戌、酉戌和戌酉的依据呢？")).toEqual([
    basis[3],
    basis[4],
    basis[1],
  ]);
  expect(questionBasis(basis, "酉戌和子午的依据呢？")).toEqual([
    basis[3],
    basis[4],
    basis[1],
  ]);
});
