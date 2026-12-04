import { describe, expect, it } from "vitest";
import { resolveBaziPalette } from "../../../client/src/components/guoxue/report/palettes";
import { demoBaziView } from "./demoFixture";
import { buildBaziReportSections, escapeHtml, renderBaziReportHtml, timingDatesZh, yearZh } from "./reportHtml";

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
    expect(html).toContain("<title>命理细断-庚金坐库守成财</title>");
  });

  it("封面一页：题名、对联、象意图、命造行", () => {
    const cover = html.slice(html.indexOf('data-bz-kind="cover"'), html.indexOf("</section>", html.indexOf('data-bz-kind="cover"')));
    expect(cover).toContain("庚金坐库守成财");
    expect(cover).toContain("辰中藏水，乙庚相合守成财");
    expect(cover).toContain('class="bz-cover-img" src="https://img.example.test/cover.png?sig=1"');
    expect(cover).toContain("命 造");
    expect(cover).toContain('data-bz-label="庚金坐库守成财"');
  });

  it("没有象意图时封面照常成立", () => {
    const noImg = renderBaziReportHtml(demoBaziView({ frame: { ...view.frame!, cover: { ...view.frame!.cover, imageUrl: undefined } } }));
    expect(noImg).toContain("庚金坐库守成财");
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
      "admin-other",
    ]);
    expect(kinds.find((k) => k[0] === "months-wealth-2028")![1]).toBe("财运 · 二〇二八 · 逐月");
    expect(kinds.find((k) => k[0] === "cross")![1]).toBe("三线合看 · 结语");
    // 每节换页（脚本未跑时的兜底）、页框带页脚节名与页码槽
    expect(html).toContain(".bz-source > section { break-before:page;");
    expect(html).toContain('<span class="bz-foot-label"></span><span class="bz-foot-num"></span>');
    // 表格可按行拆、长段可按句拆
    expect(html).toContain('data-bz-split="rows"');
    expect(html).toContain('data-bz-split="text"');
  });

  it("承载 · 旺点 · 贵点：不出「喜用」；划重点底纹只铺字脚；水印在正文之下", () => {
    expect(html).toContain("承载 · 旺点 · 贵点");
    expect(html).toMatch(/承\s*载\s*色/);
    expect(html).not.toContain("喜用");
    expect(html).toContain(".bz-hl { background:linear-gradient(transparent 76%,");
    expect(html).toMatch(/\.bz-wm \{[^}]*z-index:0;/);
    expect(html).toMatch(/\.bz-body \{[^}]*z-index:1;/);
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

  it("封面色调手选：配色卡改称「封面色调」、写命主自选，整页配色用手选五行的模板", () => {
    const chosen = renderBaziReportHtml(demoBaziView({ frame: { ...view.frame!, palette: { element: "火", templateId: "fire-default", reasonZh: "命主自选的封面色调", chosenBy: "user" } } }));
    expect(chosen).toContain('data-bz-palette="fire-default"');
    expect(chosen).toContain("封 面 色 调");
    expect(chosen).toContain("命主自选的封面色调");
    expect(chosen).not.toContain("承 载 色");
    const t = resolveBaziPalette({ element: "火", templateId: "fire-default", reasonZh: "x" });
    expect(chosen).toContain(`--bz-primary:${t.primary};`);
    expect(html).toContain("承 载 色");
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

describe("可能事件应期（时间线）", () => {
  const view = demoBaziView();
  const html = renderBaziReportHtml(view);
  const wealth = html.slice(html.indexOf('data-bz-kind="topic-wealth"'), html.indexOf("</section>", html.indexOf('data-bz-kind="topic-wealth"')));

  it("在年度强度条与逐年之后、窗口卡之前；每个时间点一块（不跨页拆开），标题与第一个点同块", () => {
    const bars = wealth.indexOf('data-bz-kind="year-bars"');
    const lastYear = wealth.lastIndexOf("bz-year");
    const firstTl = wealth.indexOf('data-bz-kind="timing-point"');
    const windows = wealth.indexOf("可 收 的 口");
    expect(bars).toBeGreaterThan(-1);
    expect(firstTl).toBeGreaterThan(lastYear);
    expect(firstTl).toBeGreaterThan(bars);
    expect(windows).toBeGreaterThan(firstTl);
    expect(wealth.match(/data-bz-kind="timing-point"/g)!.length).toBe(4);
    expect(wealth.match(/可 能 事 件 应 期/g)!.length).toBe(1);
    // 时间点块不带拆分标记（整块换页）
    expect(wealth).not.toMatch(/data-bz-kind="timing-point"[^>]*data-bz-split/);
  });

  it("左：年份与干支、公历月份范围与日期（最多 6 个，其余写「等」）；右：事、因；实心 / 空心节点与图例", () => {
    expect(wealth).toContain("<b>2028 · 丙辰月庚日</b>");
    expect(wealth).toContain("4/4–5/4　4/9、4/19、4/29");
    expect(wealth).toContain("5/8、5/14、5/20、5/26、6/1、6/3 等");
    expect(wealth).toContain('<span class="bz-tl-k">事</span>收回一笔旧账');
    expect(wealth).toContain('<span class="bz-tl-k">因</span>辰月开库');
    expect(wealth.match(/bz-tl-item bz-tl-most/g)!.length).toBe(2);
    expect(wealth.match(/bz-tl-item bz-tl-possible/g)!.length).toBe(2);
    // 站长定名「可能事件应期」：不再出「最可能 / 也有可能」图例与文案
    expect(wealth).not.toContain("最可能");
    expect(wealth).not.toContain("也有可能");
    expect(timingDatesZh(["1/1"])).toBe("1/1");
    expect(timingDatesZh([])).toBe("");
  });

  it("字段缺省或为空不出这一块", () => {
    const career = html.slice(html.indexOf('data-bz-kind="topic-career"'), html.indexOf("</section>", html.indexOf('data-bz-kind="topic-career"')));
    expect(career).not.toContain("timing-point");
    const v = demoBaziView();
    v.sections![0]!.timingPoints = [];
    expect(renderBaziReportHtml(v)).not.toContain('data-bz-kind="timing-point"');
  });
});

describe("订制化解析与化解联系卡", () => {
  const QR = "data:image/png;base64,iVBORw0KGgo=";

  it("在全文最后一节末尾、免责声明之上；二维码内嵌、约 28mm、下注「微信扫码」", () => {
    const html = renderBaziReportHtml(demoBaziView(), { wechatQrDataUri: QR });
    const lastSection = html.lastIndexOf("<section ");
    const closing = html.indexOf('data-bz-kind="closing"');
    expect(html.match(/data-bz-kind="closing"/g)!.length).toBe(1);
    expect(closing).toBeGreaterThan(lastSection);
    expect(html.indexOf("订制化解析与化解", closing)).toBeGreaterThan(closing);
    expect(html).toContain("benjamintan0506@163.com");
    expect(html).toContain(`src="${QR}"`);
    expect(html).toContain("微信扫码");
    expect(html).toContain("width:28mm !important; height:28mm !important");
    const disclaimer = html.indexOf('bz-disclaimer bz-sans">');
    expect(disclaimer).toBeGreaterThan(html.indexOf("微信扫码"));
    expect(html.slice(disclaimer)).toContain("内容为传统文化参考");
  });

  it("没有二维码 / 非内嵌地址：只显示邮箱", () => {
    for (const q of [undefined, null, "/guoxue/wechat-qr.png", "https://x.example/qr.png"]) {
      const html = renderBaziReportHtml(demoBaziView(), { wechatQrDataUri: q });
      expect(html).toContain("benjamintan0506@163.com");
      expect(html).not.toContain("微信扫码");
    }
  });

  it("站长专属 · 其他：有字段就单独一页，排在最后（联系卡仍在全文末尾）", () => {
    const html = renderBaziReportHtml(demoBaziView());
    const admin = html.indexOf('data-bz-kind="admin-other"');
    expect(admin).toBeGreaterThan(html.indexOf('data-bz-kind="inside-outside"'));
    expect(html.indexOf('data-bz-kind="closing"')).toBeGreaterThan(admin);
    expect(renderBaziReportHtml(demoBaziView({ adminOnlyOtherZh: undefined }))).not.toContain('data-bz-kind="admin-other"');
  });
});

describe("字体与文字", () => {
  it("全文宋体：样式里没有写死黑体", () => {
    const style = renderBaziReportHtml(demoBaziView()).match(/<style>([\s\S]*?)<\/style>/)![1]!;
    expect(style).toContain("--bz-sans:var(--bz-serif);");
    expect(style).not.toMatch(/Sans|sans-serif|YaHei|PingFang|Hei\b/);
  });

  it("模板自带的文字全是简体", () => {
    const html = renderBaziReportHtml(demoBaziView(), { wechatQrDataUri: "data:image/png;base64,iVBORw0KGgo=" });
    expect(html).not.toMatch(/[續頁專屬時間點訂製與聯繫掃碼說內僅參構醫療資體設]/);
  });
});

describe("节序与节号", () => {
  it("逐月页沿用所属勾选项的节号；无 frame 也能出（只有总述与勾选项）", () => {
    const secs = buildBaziReportSections(demoBaziView());
    const wealth = secs.find((s) => s.kind === "topic-wealth")!;
    const months = secs.filter((s) => s.kind.startsWith("months-wealth"));
    expect(months.every((m) => m.num === wealth.num)).toBe(true);
    const bare = buildBaziReportSections(demoBaziView({ frame: undefined }));
    expect(bare.map((s) => s.kind)).toEqual(["intro", "topic-wealth", "months-wealth-2028", "months-wealth-2029", "topic-career", "topic-health", "admin-other"]);
  });

  it("年份写法", () => {
    expect(yearZh(2027)).toBe("二〇二七");
    expect(yearZh(2030)).toBe("二〇三〇");
  });
});
