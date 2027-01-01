import { describe, expect, it } from "vitest";
import { resolveBaziPalette } from "../../../client/src/components/guoxue/report/palettes";
import { demoBaziV5Extras, demoBaziView } from "./demoFixture";
import { buildBaziReportSections, escapeHtml, markedHtml, renderBaziReportHtml, timingDatesZh, yearZh } from "./reportHtml";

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
      "inside-outside",
      "workings",
      "topic-wealth",
      "months-wealth-2028",
      "months-wealth-2029",
      "topic-career",
      "topic-health",
      "cross",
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
    // 演示盘主色水、辅色金：缺省模板号 + 辅色 → 取「水 × 金」那一套（每个命主各有风格）
    const t = resolveBaziPalette(view.frame!.palette);
    expect(t.templateId).toBe("pair-water-metal");
    expect(html).toContain(`--bz-primary:${t.primary};`);
    expect(html).toContain(`--bz-band-from:${t.bandFrom};`);
    expect(html).toContain('data-bz-palette="pair-water-metal"');
    const unknown = renderBaziReportHtml(demoBaziView({ frame: { ...view.frame!, palette: { ...view.frame!.palette, templateId: "no-such" } } }));
    expect(unknown).toContain('data-bz-palette="pair-water-metal"');
    // 没有辅色：仍是该五行缺省；模板号不认识也退回缺省
    const plain = renderBaziReportHtml(demoBaziView({ frame: { ...view.frame!, palette: { element: "水", templateId: "no-such", reasonZh: "x" } } }));
    expect(plain).toContain('data-bz-palette="water-default"');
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

describe("新版式：亮点 / 警告记号、源头 · 护卫、下一页预告", () => {
  const base = demoBaziView();
  const TOKENS = /〔\s*[/／]?\s*(?:亮|警)\s*〕/;
  const visibleOf = (h: string) => h.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<script>[\s\S]*?<\/script>/, "");

  it("记号渲染：亮点 bz-gd、警告 bz-wn（粗体加底线的样式在内联 CSS 里），文字照常转义", () => {
    expect(markedHtml("今年〔亮〕有进账〔/亮〕，但〔警〕要守 <钱>〔/警〕。")).toBe('今年<b class="bz-mk bz-gd">有进账</b>，但<b class="bz-mk bz-wn">要守 &lt;钱&gt;</b>。');
    expect(markedHtml("没有记号的旧文 & 符号")).toBe("没有记号的旧文 &amp; 符号");
    const html = renderBaziReportHtml(base);
    expect(html).toContain(".bz-mk { font-weight:700; text-decoration:underline;");
    expect(html).toContain("--bz-good:");
    expect(html).toContain("--bz-warn-on:");
  });

  it("不成对、嵌套、残片：都不把记号原样露出来", () => {
    expect(markedHtml("甲〔亮〕乙丙")).toBe("甲乙丙");
    expect(markedHtml("甲〔/警〕乙")).toBe("甲乙");
    expect(markedHtml("甲〔亮〕乙〔警〕丙〔/警〕丁〔/亮〕戊")).toBe('甲<b class="bz-mk bz-gd">乙</b><b class="bz-mk bz-wn">丙</b><b class="bz-mk bz-gd">丁</b>戊');
    expect(markedHtml("甲〔亮〕乙〔警〕丙〔/亮〕丁")).toBe('甲<b class="bz-mk bz-gd">乙丙</b>丁');
    expect(markedHtml("收尾残片〔亮")).toBe("收尾残片");
  });

  it("重点句（keyZh）与记号叠在一起：荧光底照出，记号不露", () => {
    const out = markedHtml("今年〔警〕钱要守〔/警〕，明年有进。", "钱要守，明年");
    expect(out).toContain('<span class="bz-hl"><b class="bz-mk bz-wn">钱要守</b></span>');
    expect(out).not.toMatch(TOKENS);
  });

  it("整份报告：正文各处带记号（含不成对的），成品里没有记号；标题、页脚、title 里的记号被去掉", () => {
    const f = base.frame!;
    const sections = base.sections!.map((s, i) => (i === 0 ? { ...s, verdictZh: `〔亮〕${s.verdictZh}〔/亮〕`, overviewZh: `〔警〕${s.overviewZh}。第二句〔/警〕没有收尾〔亮〕。`, years: s.years.map((y) => ({ ...y, textZh: `〔警〕${y.textZh}〔/警〕` })) } : s));
    const html = renderBaziReportHtml({ ...base, introZh: "总述〔亮〕第一句。第二句〔/亮〕第三句。", sections, frame: { ...f, cover: { ...f.cover, titleZh: "〔亮〕庚金坐库守成财〔/亮〕" }, imagery: { ...f.imagery, keyLineZh: `〔亮〕${f.imagery.keyLineZh}〔/亮〕` } } });
    expect(visibleOf(html)).not.toMatch(TOKENS);
    expect(html).toContain("<title>命理细断-庚金坐库守成财</title>");
    expect(html).toContain('data-bz-label="庚金坐库守成财"');
    // 带记号的长段落按句切开，分页脚本可逐句装页
    expect(html).toMatch(/<p class="bz-p" data-bz-split="sent"><span class="bz-s">总述<b class="bz-mk bz-gd">第一句。<\/b><\/span><span class="bz-s"><b class="bz-mk bz-gd">第二句<\/b>第三句。<\/span><\/p>/);
    expect(html).toContain("split === 'sent'");
    // 深色条幅里的亮点用浅色
    expect(html).toContain(".bz-banner .bz-gd, .bz-what .bz-gd, .bz-table th .bz-gd { color:var(--bz-good-on); }");
  });

  it("旧报告（没有记号、没有新字段）：不出源头护卫一节、不出预告，段落仍按原来的方式拆", () => {
    const html = renderBaziReportHtml(base);
    expect(html).not.toContain('data-bz-kind="source-guard"');
    expect(html).not.toContain('data-bz-kind="next-hint"');
    expect(html).not.toContain('data-bz-split="sent"');
    expect(html).not.toContain('class="bz-mk');
  });

  it("化解指引：正文有警告记号的节，节末（预告之前）出一行、链接到文末联系卡；站长本人的视图不出；没有警告的节不出", () => {
    const user = demoBaziView({ adminOnlyOtherZh: undefined });
    user.sections = (user.sections || []).map((x) => ({ ...x, adminOnlyZh: undefined }));
    const view = { ...user, frame: { ...user.frame!, ...demoBaziV5Extras() } };
    const html = renderBaziReportHtml(view);
    const sg = html.slice(html.indexOf('data-bz-kind="source-guard"'), html.indexOf("</section>", html.indexOf('data-bz-kind="source-guard"')));
    expect(sg).toContain('data-bz-kind="remedy-hint"');
    expect(sg).toContain('<a href="#bz-contact">这一节提到的风险有化解的办法，化解法另详析：联系方式见文末（微信）。</a>');
    if (sg.includes('data-bz-kind="next-hint"')) expect(sg.indexOf('data-bz-kind="remedy-hint"')).toBeLessThan(sg.indexOf('data-bz-kind="next-hint"'));
    expect(html).toContain('data-bz-kind="closing" id="bz-contact"');
    // 没有警告记号的旧报告：一处都不出
    expect(renderBaziReportHtml(user)).not.toContain('data-bz-kind="remedy-hint"');
    // 站长本人的视图（带站长专属内容）：不出
    const admin = { ...base, frame: { ...base.frame!, ...demoBaziV5Extras() } };
    if ((admin.adminOnlyOtherZh || []).length || (admin.sections || []).some((x) => x.adminOnlyZh?.length)) expect(renderBaziReportHtml(admin)).not.toContain('data-bz-kind="remedy-hint"');
  });

  it("源头 · 护卫：旧报告的行没有出处字段时不显示出处，不报错", () => {
    const extras = demoBaziV5Extras();
    const rows = extras.sourceGuard!.rows.map(({ origin: _origin, ...r }) => r);
    const html = renderBaziReportHtml({ ...base, frame: { ...base.frame!, ...extras, sourceGuard: { ...extras.sourceGuard!, rows } } });
    const sec = html.slice(html.indexOf('data-bz-kind="source-guard"'), html.indexOf("</section>", html.indexOf('data-bz-kind="source-guard"')));
    expect(sec).not.toContain("<th>出处</th>");
    expect(sec).not.toContain("出自：");
    expect(sec).not.toContain("data-bz-sg-origin");
    expect(sec).toMatch(/<tr data-bz-sg="wealth"><td class="bz-td-strong">财 · 乙<\/td><td class="bz-td-miss">缺<\/td>/);
  });

  it("源头 · 护卫：紧跟承载旺点贵点；图里有 / 藏 / 缺三种画法，表里缺的写「缺」", () => {
    const view = { ...base, frame: { ...base.frame!, ...demoBaziV5Extras() } };
    const kinds = buildBaziReportSections(view).map((s) => s.kind);
    expect(kinds.indexOf("source-guard")).toBe(kinds.indexOf("points") + 1);
    const html = renderBaziReportHtml(view);
    const sec = html.slice(html.indexOf('data-bz-kind="source-guard"'), html.indexOf("</section>", html.indexOf('data-bz-kind="source-guard"')));
    expect(sec).toContain('data-bz-title="出处 · 源头 · 护卫（庇佑）"');
    expect(sec).toContain('data-bz-sg-rows="4"');
    for (const st of ["有", "藏", "缺"]) expect(sec).toContain(`data-bz-sg-state="${st}"`);
    expect(sec).toContain('stroke-dasharray="6 4"');
    expect(sec).toMatch(/<tr data-bz-sg="wealth"><td class="bz-td-strong">财 · 乙<\/td><td data-bz-sg-origin="虚" class="bz-td-miss">虚（没有出处）<br><span class="bz-td-note">虚透，没有出处，等运岁来填实<\/span><\/td><td class="bz-td-miss">缺<\/td><td class="bz-td-miss">缺<\/td><td><b class="bz-mk bz-wn">都缺<\/b><\/td>/);
    // 出处：表里多一列，图里本字卡下面一行小字，节首用白话说清三样各是什么
    expect(sec).toContain('<td data-bz-sg-origin="有">日支辰（从辰库出）；家里<br><span class="bz-td-note">从自己这边出来的，算自己的</span></td>');
    expect(sec).toContain("出自：日支辰（家里）");
    expect(sec).toContain("出自：虚透，没有出处");
    expect(sec).toContain("出处＝这个字是从哪儿来的");
    expect(sec).toContain("<td>辰中癸水（藏干，力量弱）</td>");
    expect(sec).toContain('<b class="bz-mk bz-gd">自身有源头、有护卫，站得稳</b>');
    for (const h of ["对象", "出处", "源头", "护卫", "是否有效", "对你意味着什么", "哪年受影响"]) expect(sec).toContain(`<th>${h}</th>`);
    expect(visibleOf(html)).not.toMatch(TOKENS);
    // 行为空时不出这一节
    const empty = renderBaziReportHtml({ ...base, frame: { ...base.frame!, sourceGuard: { leadZh: "x", rows: [] } } });
    expect(empty).not.toContain('data-bz-kind="source-guard"');
  });

  it("下一页预告：有对应节的 key 才出，排在该节最后一块", () => {
    const view = { ...base, frame: { ...base.frame!, ...demoBaziV5Extras() } };
    const sections = buildBaziReportSections(view);
    const withHint = sections.filter((s) => s.blocks.some((b) => b.includes('data-bz-kind="next-hint"'))).map((s) => s.kind);
    expect(withHint).toEqual(["imagery", "points", "source-guard", "workings", "topic-wealth"]);
    const points = sections.find((s) => s.kind === "points")!;
    expect(points.blocks[points.blocks.length - 1]).toContain('data-bz-next="points"');
    expect(points.blocks[points.blocks.length - 1]).toContain("<b>出处 · 源头 · 护卫</b>");
    const wealth = sections.find((s) => s.kind === "topic-wealth")!;
    expect(wealth.blocks[wealth.blocks.length - 1]).toContain('<b class="bz-mk bz-gd">有进账</b>');
  });

  it("五行表多一列力量：只算地支本位（月 50、时 48、年 1、日 1），天干藏干才有的写不计分", () => {
    const html = renderBaziReportHtml(base);
    expect(html).toContain("<th>力量（只算地支本位）</th>");
    // 演示盘 丙子 辛卯 庚辰 乙酉：月支卯（木）50、时支酉（金）48、年支子（水）1、日支辰（土）1；火只在天干
    expect(html).toContain("<td>月支卯 50</td>");
    expect(html).toContain("<td>时支酉 48</td>");
    expect(html).toContain("<td>不计分（只在天干、藏干）</td>");
  });
});

describe("出处怎么用三张卡与「特有」标签", () => {
  const base = demoBaziView();
  const view = { ...base, frame: { ...base.frame!, ...demoBaziV5Extras() } };
  const html = renderBaziReportHtml(view);

  it("有出处事实时，图下出「出处怎么用：三件事」三张卡；节标题是出处 · 源头 · 护卫（庇佑）", () => {
    expect(html).toContain('data-bz-kind="origin-use"');
    expect(html).toContain('data-bz-ou="owner"');
    expect(html).toContain('data-bz-ou="size"');
    expect(html).toContain('data-bz-ou="real"');
    expect(html).toContain("出处 · 源头 · 护卫（庇佑）");
    expect(html).toContain("ORIGIN / SOURCE / GUARD");
  });

  it("旧报告的行没有出处字段：不出三张卡，不报错", () => {
    const extras = demoBaziV5Extras();
    const rows = extras.sourceGuard!.rows.map(({ origin: _o, ...r }) => r);
    const old = renderBaziReportHtml({ ...base, frame: { ...base.frame!, ...extras, sourceGuard: { ...extras.sourceGuard!, rows } } });
    expect(old).not.toContain('data-bz-kind="origin-use"');
  });

  it("特有标签：出处源头护卫、承载旺点贵点、家里家外、做功的节标题，地支位置的力气图，可能事件应期，开头有一句说明", () => {
    for (const k of ["source-guard", "points", "inside-outside", "workings", "figure:branch-force", "timing"]) expect(html).toContain(`data-bz-tf="${k}"`);
    expect(html).toContain('data-bz-kind="distinctive-note"');
    expect(html).toContain("是这份报告独有的看法");
  });

  it("不标的地方：先看这个局、原局结构、多线合看的节标题不出标签；只登记不显示的两项不出标签", () => {
    for (const k of ["imagery", "structure", "cross", "intro", "rule:unstable-combine", "rule:palette-cover"]) expect(html).not.toContain(`data-bz-tf="${k}"`);
  });
});

describe("婚姻状况：往后大势页、单身四段、将来的孩子", () => {
  const base = demoBaziView();
  const outlook = {
    span: "step1" as const,
    leadZh: "这一页把甲子这步运分成 2 段。",
    noteZh: "服务期以外的逐年、逐月：续期后详析。",
    halves: [
      { key: "甲子-stem", luckGanzhi: "甲子", half: "stem" as const, labelZh: "前五年 · 看「甲」", yearsZh: "2026–2030 年", relationshipZh: "感情甲段", careerZh: "前途甲段", wealthZh: "钱甲段", childrenZh: "孩子甲段" },
      { key: "甲子-branch", luckGanzhi: "甲子", half: "branch" as const, labelZh: "后五年 · 看「子」", yearsZh: "2031–2035 年", relationshipZh: "感情乙段", careerZh: "前途乙段", wealthZh: "钱乙段", childrenZh: "孩子乙段" },
    ],
  };
  it("有往后大势才出这一页；单身写「将来的孩子」；没有就不出", () => {
    const html = renderBaziReportHtml({ ...base, marital: { status: "single", singleStage: "student" }, frame: { ...base.frame!, outlook } });
    expect(html).toContain('data-bz-kind="outlook"');
    expect(html).toContain("感情乙段");
    expect(html).toContain("将来的孩子");
    expect(html).toContain("续期后详析");
    expect(html).not.toMatch(BANNED);
    expect(renderBaziReportHtml(base)).not.toContain('data-bz-kind="outlook"');
  });
  it("单身四段与将来的孩子标题", () => {
    const sections = (base.sections ?? []).map((s) =>
      s.topic === "relationship"
        ? { ...s, singleGuide: [{ titleZh: "什么样的人合适", textZh: "四段之一。" }] }
        : { ...s, ...(s.topic === "children" ? { futureChildren: true as const, years: [], yearScores: undefined } : {}) });
    const view = { ...base, topics: Array.from(new Set([...base.topics, "children" as const])), sections: sections.some((s) => s.topic === "children") ? sections : [...sections, { topic: "children" as const, overviewZh: "底子。", years: [], warnings: [], futureChildren: true as const }] };
    const out = buildBaziReportSections(view);
    const children = out.find((s) => s.kind === "topic-children")!;
    expect(children.label).toBe("子女学业 · 将来的孩子");
    const withRel = buildBaziReportSections({ ...view, topics: ["relationship", ...view.topics], sections: [{ topic: "relationship", overviewZh: "总论。", years: [], warnings: [], singleGuide: [{ titleZh: "什么样的人合适", textZh: "四段之一。" }] }, ...view.sections!] });
    const rel = withRel.find((s) => s.kind === "topic-relationship")!;
    expect(rel.blocks.join("")).toContain("四段之一。");
  });
});
