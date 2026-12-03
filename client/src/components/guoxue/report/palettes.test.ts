import { describe, expect, it } from "vitest";
import {
  BAZI_ELEMENT_DEFAULT_TEMPLATE,
  BAZI_LEVELS,
  BAZI_NEUTRAL_TEMPLATE_ID,
  BAZI_PALETTE_ORDER,
  BAZI_PALETTES,
  contrastRatio,
  deltaEOk,
  ensureContrast,
  hexToRgb,
  mixHex,
  paletteCssVars,
  resolveBaziPalette,
} from "./palettes";

const AA = 4.5;

describe("颜色工具", () => {
  it("对比度：黑白 21，同色 1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777", "#777777")).toBeCloseTo(1, 5);
    // WCAG 常用参照：#767676 对白约 4.54
    expect(contrastRatio("#767676", "#ffffff")).toBeGreaterThan(4.5);
    expect(contrastRatio("#777777", "#ffffff")).toBeLessThan(4.5);
  });
  it("混色与解析", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(hexToRgb("#abc")).toEqual([0xaa, 0xbb, 0xcc]);
    expect(() => hexToRgb("#12")).toThrow();
  });
  it("ensureContrast 会把浅色推到达标", () => {
    const out = ensureContrast("#c4dacb", ["#ffffff"], AA, "#1e2a24");
    expect(contrastRatio(out, "#ffffff")).toBeGreaterThanOrEqual(AA);
  });
});

describe("全部配色模板", () => {
  it("不少于 10 套，五行缺省都在，顺序表覆盖全部", () => {
    expect(BAZI_PALETTE_ORDER.length).toBeGreaterThanOrEqual(10);
    expect(new Set(BAZI_PALETTE_ORDER).size).toBe(BAZI_PALETTE_ORDER.length);
    expect([...BAZI_PALETTE_ORDER].sort()).toEqual(Object.keys(BAZI_PALETTES).sort());
    for (const id of Object.values(BAZI_ELEMENT_DEFAULT_TEMPLATE)) expect(BAZI_PALETTES[id]).toBeDefined();
    expect(BAZI_PALETTES["metal-water-lotus"]).toBeDefined();
  });

  for (const id of BAZI_PALETTE_ORDER) {
    const t = BAZI_PALETTES[id]!;
    describe(id, () => {
      it("正文 / 弱化文字 / 主色标题对各底色达 AA", () => {
        const bgs = [t.pageFrom, t.pageTo, t.card, t.primarySoft, t.calloutBg, t.highlight];
        for (const bg of bgs) expect(contrastRatio(t.text, bg), `text on ${bg}`).toBeGreaterThanOrEqual(AA);
        for (const bg of [t.pageFrom, t.pageTo, t.card, t.primarySoft, t.calloutBg])
          expect(contrastRatio(t.muted, bg), `muted on ${bg}`).toBeGreaterThanOrEqual(AA);
        for (const bg of [t.pageFrom, t.pageTo, t.card, t.primarySoft])
          expect(contrastRatio(t.primary, bg), `primary on ${bg}`).toBeGreaterThanOrEqual(AA);
        for (const bg of [t.pageFrom, t.pageTo, t.card, t.calloutBg])
          expect(contrastRatio(t.accentInk, bg), `accentInk on ${bg}`).toBeGreaterThanOrEqual(AA);
      });
      it("白字对深色表头 / 总纲条达 AA", () => {
        expect(contrastRatio(t.onPrimary, t.primary)).toBeGreaterThanOrEqual(AA);
      });
      it("四档：实色上的字达 AA，着色文字在浅底与卡片上达 AA，弱化文字在浅底上达 AA", () => {
        for (const lv of BAZI_LEVELS) {
          const c = t.levels[lv];
          expect(contrastRatio(c.ink, c.solid), `${lv} ink`).toBeGreaterThanOrEqual(AA);
          expect(contrastRatio(c.fg, c.soft), `${lv} fg/soft`).toBeGreaterThanOrEqual(AA);
          expect(contrastRatio(c.fg, t.card), `${lv} fg/card`).toBeGreaterThanOrEqual(AA);
          expect(contrastRatio(t.text, c.soft), `text on ${lv} soft`).toBeGreaterThanOrEqual(AA);
        }
      });
      it("四档实色两两可辨（OKLab ΔE ≥ 10）", () => {
        for (let i = 0; i < BAZI_LEVELS.length; i++)
          for (let j = i + 1; j < BAZI_LEVELS.length; j++) {
            const a = t.levels[BAZI_LEVELS[i]!].solid;
            const b = t.levels[BAZI_LEVELS[j]!].solid;
            expect(deltaEOk(a, b), `${BAZI_LEVELS[i]} vs ${BAZI_LEVELS[j]}`).toBeGreaterThanOrEqual(10);
          }
      });
      it("实色与页底拉得开（色带格不糊进纸色，ΔE ≥ 8）", () => {
        for (const lv of BAZI_LEVELS) expect(deltaEOk(t.levels[lv].solid, t.pageTo), lv).toBeGreaterThanOrEqual(8);
      });
      it("CSS 变量齐全", () => {
        const v = paletteCssVars(t);
        expect(v["--bz-primary"]).toBe(t.primary);
        for (const lv of BAZI_LEVELS) expect(v[`--bz-${lv}-ink`]).toBeTruthy();
      });
    });
  }
});

describe("resolveBaziPalette 回退", () => {
  it("认识的模板号直接取", () => {
    expect(resolveBaziPalette({ element: "水", templateId: "metal-water-lotus", reasonZh: "" }).templateId).toBe("metal-water-lotus");
  });
  it("模板号不认识 → 该五行缺省", () => {
    expect(resolveBaziPalette({ element: "木", templateId: "no-such", reasonZh: "" }).templateId).toBe("wood-default");
    expect(resolveBaziPalette({ element: "火", templateId: "", reasonZh: "" }).templateId).toBe("fire-default");
  });
  it("五行也不认识 / 缺省 → 中性模板", () => {
    expect(resolveBaziPalette(undefined).templateId).toBe(BAZI_NEUTRAL_TEMPLATE_ID);
    // 服务端给了契约外的值时也不崩
    expect(resolveBaziPalette({ element: "风" as never, templateId: "x", reasonZh: "" }).templateId).toBe(BAZI_NEUTRAL_TEMPLATE_ID);
  });
});
