import { describe, expect, it } from "vitest";
import { resolveBaziPalette } from "../../../client/src/components/guoxue/report/palettes";
import { demoBaziView } from "./demoFixture";
import { buildBaziReportSections, escapeHtml, renderBaziReportHtml, yearZh } from "./reportHtml";

/** 用户可见文本里不得出现的技术词（模型名、供应商名、引擎代号） */
const BANNED = /GPT|OpenAI|EvoLink|Gemini|Claude|Anthropic|Vertex|Sunburst|Flare|DeepSeek|GLM|Qwen|Kimi|OpenRouter|WaveSpeed|Fly\.io|Vercel|模型|大模型/i;

describe("renderBaziReportHtml 关键结构", () => {
  const view = demoBaziView();
  const html = renderBaziReportHtml(view, { coverImageUrl: "https://img.example.test/cover.png?sig=1" });

  it("自包含：内联样式、A4 @page、保留背景色、分页脚本挂在排版服务钩子上", () => {
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("@page { size: A4; margin: 0; }");
    expect(html).toContain("print-color-adjust:exact");
    expect(html).toContain("data-booklet-root");
    expect(html).toContain("__layoutBooklet");
    expect(html).not.toMatch(/<link\b/);
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).toContain("<title>命理细断-灯下守井</title>");
  });

  it("封面一页：题名、对联、象意图、命造行", () => {
    const cover = html.slice(html.indexOf('data-bz-kind="cover"'), html.indexOf("</section>", html.indexOf('data-bz-kind="cover"')));
    expect(cover).toContain("灯下守井");
    expect(cover).toContain("辰中藏水，井深自有源");
    expect(cover).toContain('class="bz-cover-img" src="https://img.example.test/cover.png?sig=1"');
    expect(cover).toContain("命 造");
    expect(cover).toContain('data-bz-label="灯下守井"');
  });

  it("没有象意图时封面照常成立", () => {
    const noImg = renderBaziReportHtml(demoBaziView({ frame: { ...view.frame!, cover: { ...view.frame!.cover, imageUrl: undefined } } }));
    expect(noImg).toContain("灯下守井");
    expect(noImg).not.toContain(`class="bz-cover-img"`);
  });

  it("各节按序、带节名（页脚）与分页标记", () => {
    const kinds = Array.from(html.matchAll(/<section class="bz-section[^"]*" data-bz-kind="([^"]+)" data-bz-label="([^"]+)"/g)).map((m) => [m[1], m[2]]);
    expect(kinds.map((k) => k[0])).toEqual([
      "cover",
      "intro",
      "imagery",
      "points",
      "topic-wealth",
      "months-wealth-2028",
      "months-wealth-2029",
      "topic-career",
      "topic-health",
      "cross",
      "workings",
      "inside-outside",
    ]);
    expect(kinds.find((k) => k[0] === "months-wealth-2028")![1]).toBe("财运 · 二〇二八逐月");
    expect(kinds.find((k) => k[0] === "cross")![1]).toBe("三线合看 · 结语");
    // 每节换页（脚本未跑时的兜底）、页框带页脚节名与页码槽
    expect(html).toContain(".bz-source > section { break-before:page;");
    expect(html).toContain('<span class="bz-foot-label"></span><span class="bz-foot-num"></span>');
    // 表格可按行拆、长段可按句拆
    expect(html).toContain('data-bz-split="rows"');
    expect(html).toContain('data-bz-split="text"');
  });

  it("勾选项节：先说结论、年度强度条、逐月色带与逐月表、提醒", () => {
    expect(html).toContain("先说结论：<span class=\"bz-hl\">财不难得，难在留得住。</span>");
    expect(html).toContain('data-bz-kind="year-bars"');
    expect(html).toContain('data-bz-kind="month-strip"');
    expect(html).toContain("二〇二八 · 逐月");
    expect(html).toContain("合伙与借贷");
    expect(html).toContain("怎么防：");
    expect(html).toContain('data-bz-kind="cross-matrix"');
  });

  it("配色与结果页同一真源：组件库模板的变量；不认识的模板号退回该五行缺省", () => {
    const t = resolveBaziPalette(view.frame!.palette);
    expect(t.templateId).toBe("water-default");
    expect(html).toContain(`--bz-primary:${t.primary};`);
    expect(html).toContain(`--bz-band-from:${t.bandFrom};`);
    expect(html).toContain('data-bz-palette="water-default"');
    const unknown = renderBaziReportHtml(demoBaziView({ frame: { ...view.frame!, palette: { ...view.frame!.palette, templateId: "no-such" } } }));
    expect(unknown).toContain('data-bz-palette="water-default"');
  });

  it("可见文本不含模型名与供应商名", () => {
    const visible = html.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<script>[\s\S]*?<\/script>/, "").replace(/<[^>]+>/g, " ");
    expect(visible).not.toMatch(BANNED);
  });

  it("文本一律转义；非 https 图片地址不放进页面", () => {
    const evil = renderBaziReportHtml(
      demoBaziView({ introZh: "<script>alert(1)</script>", frame: { ...view.frame!, cover: { ...view.frame!.cover, imageUrl: "javascript:alert(1)" } } }),
    );
    expect(evil).not.toContain("<script>alert(1)</script>");
    expect(evil).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(evil).not.toContain("javascript:alert");
    expect(escapeHtml(`"'<>&`)).toBe("&quot;&#39;&lt;&gt;&amp;");
  });
});

describe("节序与节号", () => {
  it("逐月页沿用所属勾选项的节号；无 frame 也能出（只有总述与勾选项）", () => {
    const secs = buildBaziReportSections(demoBaziView());
    const wealth = secs.find((s) => s.kind === "topic-wealth")!;
    const months = secs.filter((s) => s.kind.startsWith("months-wealth"));
    expect(months.every((m) => m.num === wealth.num)).toBe(true);
    const bare = buildBaziReportSections(demoBaziView({ frame: undefined }));
    expect(bare.map((s) => s.kind)).toEqual(["intro", "topic-wealth", "months-wealth-2028", "months-wealth-2029", "topic-career", "topic-health"]);
  });

  it("年份写法", () => {
    expect(yearZh(2027)).toBe("二〇二七");
    expect(yearZh(2030)).toBe("二〇三〇");
  });
});
