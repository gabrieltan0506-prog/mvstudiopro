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

describe("主色 × 辅色 组合模板", () => {
  const ELS = ["木", "火", "土", "金", "水"] as const;
  const all = ELS.flatMap((m) => ELS.map((a) => ({ m, a, t: resolveBaziPalette({ element: m, ...(a === m ? {} : { accentElement: a }), templateId: `${{ 木: "wood", 火: "fire", 土: "earth", 金: "metal", 水: "water" }[m]}-default`, reasonZh: "" }) })));
  it("25 种组合各有模板，模板号互不相同", () => {
    expect(all.length).toBe(25);
    expect(new Set(all.map((x) => x.t.templateId)).size).toBe(25);
    for (const x of all) {
      expect(x.t.element).toBe(x.m);
      if (x.a !== x.m) expect(x.t.accentElement).toBe(x.a);
    }
  });
  it("25 种组合看上去两两不同（页底、色带、主色、辅色、点缀至少一处一眼可辨）", () => {
    const keys = (t: (typeof all)[number]["t"]) => [t.pageTo, t.bandFrom, t.bandTo, t.primary, t.secondary, t.accent];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const a = keys(all[i]!.t);
        const b = keys(all[j]!.t);
        const far = Math.max(...a.map((c, k) => deltaEOk(c, b[k]!)));
        expect(far, `${all[i]!.t.templateId} vs ${all[j]!.t.templateId}`).toBeGreaterThanOrEqual(7);
      }
  });
  it("样稿那一套：土 × 金＝藕色底、金色条、绛紫标题", () => {
    const t = resolveBaziPalette({ element: "土", accentElement: "金", templateId: "earth-default", reasonZh: "" });
    expect(t.templateId).toBe("pair-earth-metal");
    expect(t.primary).toBe("#5b2a30");
    expect(t.bandTo).toBe("#c9a45e");
  });
  it("向后兼容：旧的 *-default 仍可直接取；没有辅色、辅色同主色时仍是缺省；指名的专用模板不被组合模板顶掉", () => {
    for (const id of Object.values(BAZI_ELEMENT_DEFAULT_TEMPLATE)) expect(BAZI_PALETTES[id]!.templateId).toBe(id);
    expect(resolveBaziPalette({ element: "水", templateId: "water-default", reasonZh: "" }).templateId).toBe("water-default");
    expect(resolveBaziPalette({ element: "水", accentElement: "水", templateId: "water-default", reasonZh: "" }).templateId).toBe("water-default");
    expect(resolveBaziPalette({ element: "金", accentElement: "水", templateId: "metal-water-lotus", reasonZh: "" }).templateId).toBe("metal-water-lotus");
    expect(resolveBaziPalette({ element: "金", accentElement: "风" as never, templateId: "metal-default", reasonZh: "" }).templateId).toBe("metal-default");
  });
  it("亮点 / 警告字色：在各底色上达 AA，深色条幅上的浅色也达 AA，橙红两色分得开", () => {
    for (const id of BAZI_PALETTE_ORDER) {
      const t = BAZI_PALETTES[id]!;
      for (const bg of [t.pageFrom, t.pageTo, t.card, t.primarySoft, t.calloutBg, t.highlight]) {
        expect(contrastRatio(t.markGood, bg), `${id} good on ${bg}`).toBeGreaterThanOrEqual(AA);
        expect(contrastRatio(t.markWarn, bg), `${id} warn on ${bg}`).toBeGreaterThanOrEqual(AA);
      }
      expect(contrastRatio(t.markGoodOnPrimary, t.primary), `${id} good on primary`).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(t.markWarnOnPrimary, t.primary), `${id} warn on primary`).toBeGreaterThanOrEqual(AA);
      expect(deltaEOk(t.markGood, t.markWarn), `${id} good vs warn`).toBeGreaterThanOrEqual(6);
      const v = paletteCssVars(t);
      expect(v["--bz-good"]).toBe(t.markGood);
      expect(v["--bz-warn-on"]).toBe(t.markWarnOnPrimary);
    }
  });
});
