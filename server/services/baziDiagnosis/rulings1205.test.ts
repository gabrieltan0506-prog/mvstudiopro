/**
 * 成文层对 2026-12-05 定案的承接：成文口径写进撰稿指令、亮点 / 警告记号、统一用词、
 * 「源头 · 护卫」一节的合成、「下一页」预告、结构表的新状态。夹具为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { sourceGuardOf } from "../../../shared/bazi";
import { BAZI_MARK, type BaziReportFrame, type BaziTopicSection } from "../../../shared/baziDiagnosis";
import { chartOf } from "../../../shared/baziRules/testChart";
import { BAZI_WRITING_RULINGS_ZH } from "./constants";
import { buildFrameInstructions, prepareFrameText, settleMarks } from "./frame";
import { BAZI_MARK_TOKENS, marksWellFormed, normalizeWording, prepareText, sanitizeMarks, settleText, stripMarks } from "./marks";
import { buildMonthGridInstructions } from "./monthGrid";
import { buildNextHints, firstConclusion, withNextHints } from "./nextHints";
import { buildIntroInstructions, buildMonthInstructions, buildTopicInstructions } from "./prompts";
import { acceptSourceGuard, defaultSourceGuardLeadZh, sourceGuardPayload, sourceGuardRowsOf, type SourceGuardRow } from "./sourceGuard";
import { buildNatalStructure } from "./structure";

const G = (s: string) => `${BAZI_MARK.goodOpen}${s}${BAZI_MARK.goodClose}`;
const W = (s: string) => `${BAZI_MARK.warnOpen}${s}${BAZI_MARK.warnClose}`;

describe("成文口径写进撰稿指令", () => {
  const all = [buildFrameInstructions(), buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false }), buildIntroInstructions(), buildMonthInstructions(), buildMonthGridInstructions()];
  it("每一类指令都带上成文口径", () => {
    for (const text of all) expect(text).toContain(BAZI_WRITING_RULINGS_ZH);
  });
  it("天干做功只看相连；隔柱相合算得、相克相生只论象；不写跳柱的一路相生", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("年与月、月与日、日与时");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("相合算得");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("只当作象来说");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不写跳着柱的「一路相生」");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("隔柱只论象");
  });
  it("看到财不等于得财：先写工具，没有工具只写有财象；两条财路好坏都写", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("看到财不等于得财");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("只写「有财象」");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("两条财路");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("好的坏的都写");
  });
  it("岁运的字先看它对原局的合、穿、冲，再论它生什么；三合看大运流年，流月只当小波动", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("先看它对原局做了什么");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("重的写「受伤重」");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("只在流月里凑齐的，力量小");
  });
  it("合不解刑冲穿；不稳定的合写成时合时散", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("合不解刑、不解冲、不解穿");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不稳定的合，时合时散");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不写成没有，也不写成稳的");
  });
  it("子未穿岁运引动写重，分五层；酉戌照引擎结果写", () => {
    for (const k of ["事业", "钱", "感情", "父母", "健康"]) expect(BAZI_WRITING_RULINGS_ZH.split("5. 子未相穿")[1]!.split("6. ")[0]).toContain(k);
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不得自己改判、改轻或改重");
  });
  it("用词与范围：相处需要磨合、异性缘好、不写有问题就去看、范围外只写续期后详析", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("相处需要磨合");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("异性缘好");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不写「有问题就去看」");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("续期后详析");
  });
  it("记号用法只下发给报告框架与各项正文", () => {
    expect(buildFrameInstructions()).toContain(BAZI_MARK.goodOpen);
    expect(buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false })).toContain(BAZI_MARK.warnOpen);
    expect(buildMonthInstructions()).not.toContain(BAZI_MARK.goodOpen);
    expect(buildIntroInstructions()).not.toContain(BAZI_MARK.goodOpen);
  });
  it("报告框架指令里有源头 · 护卫的写法：事实不许改，缺的写缺", () => {
    const text = buildFrameInstructions();
    expect(text).toContain("sourceGuard「出处 · 源头 · 护卫」");
    expect(text).toContain("不许把「缺」「虚」写成有");
    expect(text).toContain("四干、四支本气和各支藏干均要查");
    expect(text).toContain("是自己的还是有别人的份");
    expect(text).toContain('"sourceGuard"?:');
  });
});

describe("亮点 / 警告记号", () => {
  it("记号常量与版式层约定一致", () => {
    expect(BAZI_MARK_TOKENS).toEqual({ goodOpen: "〔亮〕", goodClose: "〔/亮〕", warnOpen: "〔警〕", warnClose: "〔/警〕" });
  });
  it("成对、不嵌套、不超量的原样留着", () => {
    const text = `${G("财在家里、有根")}，但${W("同辈一到就被分")}。`;
    expect(marksWellFormed(text)).toBe(true);
    expect(sanitizeMarks(text)).toBe(text);
  });
  it("不成对、嵌套、空包、超量、半截记号：整段剥掉记号，字不动", () => {
    expect(sanitizeMarks(`${BAZI_MARK.goodOpen}财在家里，没有收尾`)).toBe("财在家里，没有收尾");
    expect(sanitizeMarks(`${BAZI_MARK.goodOpen}财${BAZI_MARK.warnOpen}被分${BAZI_MARK.warnClose}${BAZI_MARK.goodClose}`)).toBe("财被分");
    expect(sanitizeMarks(`${BAZI_MARK.goodOpen}${BAZI_MARK.goodClose}空的`)).toBe("空的");
    expect(sanitizeMarks(`${BAZI_MARK.goodOpen}财${BAZI_MARK.warnClose}`)).toBe("财");
    const many = [1, 2, 3, 4].map((i) => G(`亮${i}`)).join("，");
    expect(sanitizeMarks(many)).toBe("亮1，亮2，亮3，亮4");
    expect(sanitizeMarks("钱〔亮有根，留得住")).toBe("钱有根，留得住");
  });
  it("没有记号的文字原样返回；stripMarks 只去记号", () => {
    expect(sanitizeMarks("这两年钱进得慢。")).toBe("这两年钱进得慢。");
    expect(stripMarks(`${G("甲")}乙${W("丙")}`)).toBe("甲乙丙");
  });
  it("报告框架预处理：记号只留在正文字段，封面、名目、依据、小卡里的剥掉", () => {
    const o = prepareFrameText({
      cover: { titleZh: G("甲木坐寅禄当家") },
      imagery: { leadZh: G("一棵树"), cards: [{ nameZh: G("一棵树"), basisZh: W("月柱甲寅"), textZh: `本事在手，${G("靠它吃饭")}。`, hitIds: [BAZI_MARK.goodOpen] }] },
      pointCards: { carrier: { titleZh: "本钱", textZh: `${G("饭碗在月支")}。`, keyZh: "饭碗在月支" } },
      workings: { insights: [{ titleZh: "钱怎么来", textZh: W("要自己出力") }], summaryZh: W("钱靠自己守") },
      insideOutside: { leadZh: G("钱在家里"), summaryZh: G("靠自己") },
    });
    expect(o.cover.titleZh).toBe("甲木坐寅禄当家");
    expect(o.imagery.leadZh).toBe(G("一棵树"));
    expect(o.imagery.cards[0]).toMatchObject({ nameZh: "一棵树", basisZh: "月柱甲寅", textZh: `本事在手，${G("靠它吃饭")}。`, hitIds: [BAZI_MARK.goodOpen] });
    expect(o.pointCards.carrier.textZh).toBe("饭碗在月支。");
    expect(o.workings.insights[0]!.textZh).toBe("要自己出力");
    expect(o.workings.summaryZh).toBe(W("钱靠自己守"));
    expect(o.insideOutside.leadZh).toBe("钱在家里");
    expect(o.insideOutside.summaryZh).toBe(G("靠自己"));
  });
  it("收尾：被剔句拆散的记号整段剥掉，不让整份失败", () => {
    expect(settleMarks({ a: { textZh: `${BAZI_MARK.goodOpen}前半句被剔了` }, b: [G("好的")] })).toEqual({ a: { textZh: "前半句被剔了" }, b: [G("好的")] });
    expect(settleText({ textZh: `${BAZI_MARK.warnClose}尾巴` })).toEqual({ textZh: "尾巴" });
  });
  it("各项正文预处理：只留总论、逐年、提醒里的记号", () => {
    const o = prepareText({ verdictZh: G("钱有来路"), overviewZh: G("钱有来路"), years: [{ textZh: W("防破费"), hitIds: ["x"] }] }, ["overviewZh", "textZh"]);
    expect(o).toEqual({ verdictZh: "钱有来路", overviewZh: G("钱有来路"), years: [{ textZh: W("防破费"), hitIds: ["x"] }] });
  });
});

describe("统一用词", () => {
  it("和上司、领导相关的不合 / 起冲突 → 想法与相处需要磨合", () => {
    expect(normalizeWording("这两年和领导的想法容易不合，换岗的事缓一缓。")).toBe("这两年和上司的想法与相处需要磨合，换岗的事缓一缓。");
    expect(normalizeWording("做事太刚，容易跟上司起冲突。")).toBe("做事太刚，和上司的想法与相处需要磨合。");
    // 按整个分句改写：冲突说法后面的评价性尾巴一并去掉，不留病句
    expect(normalizeWording("与上级对着干没有好处。")).toBe("和上司的想法与相处需要磨合。");
    expect(normalizeWording("这一年别跟领导硬碰，要吃亏。")).toBe("这一年和上司的想法与相处需要磨合。");
    expect(normalizeWording("2027 年容易顶撞上司，吃亏的是自己；钱上要守。")).toBe("2027 年和上司的想法与相处需要磨合；钱上要守。");
    expect(normalizeWording("魁罡性刚，被管着不舒服，容易和上司顶牛，事情留三分。")).toBe("魁罡性刚，被管着不舒服，和上司的想法与相处需要磨合，事情留三分。");
    // 记号留在分句两头
    expect(normalizeWording(`${W("和领导意见不合")}，先办事、后讲理。`)).toBe(`${W("和上司的想法与相处需要磨合")}，先办事、后讲理。`);
    // 不是冲突的说法不动
    expect(normalizeWording("上司提的不合理要求，可以沟通。")).toBe("上司提的不合理要求，可以沟通。");
    expect(normalizeWording("领导赏识，有提升的机会。")).toBe("领导赏识，有提升的机会。");
  });
  it("健康不写有问题就去看；别的句子不动", () => {
    expect(normalizeWording("留意肺和呼吸道，有问题就去看。")).toBe("留意肺和呼吸道。");
    expect(normalizeWording("合同多看一遍再签，别替人作保。")).toBe("合同多看一遍再签，别替人作保。");
    expect(normalizeWording("这一年和同事意见不合。")).toBe("这一年和同事意见不合。");
  });
});

// 自编盘：戊申 丁巳 庚申 甲寅 —— 财（甲）申藏壬：源头藏干，力量弱；所生之火透在月干：护卫有（生出来的字在八个字里就算）
// 另一张：壬辰 丙午 戊午 丙午 —— 财（壬）无金，辰藏乙为护卫；壬在地支里有出处（辰是水库）
const chart = chartOf(["戊申", "丁巳", "庚申", "甲寅"], "male");
const rows = sourceGuardRowsOf(chart);
const rowsB = sourceGuardRowsOf(chartOf(["壬辰", "丙午", "戊午", "丙午"], "male"));

describe("源头 · 护卫", () => {
  it("四行取引擎结果，顺序固定；测试可注入，引擎抛错或给坏行时这一节不出", () => {
    expect(rows.map((r) => r.key)).toEqual(["self", "wealth", "officer", "seal"]);
    expect(rows).toEqual(sourceGuardOf(chart));
    expect(sourceGuardRowsOf(chart, () => { throw new Error("x"); })).toEqual([]);
    expect(sourceGuardRowsOf(chart, () => [{ key: "self" }])).toEqual([]);
    expect(acceptSourceGuard([], undefined)).toBeUndefined();
  });
  it("给模型的四行分清缺与藏", () => {
    const wealth = rowsB.find((r) => r.key === "wealth")!;
    expect([wealth.source.state, wealth.guard.state]).toEqual(["缺", "藏"]);
    const p = sourceGuardPayload(rowsB).find((r) => r.key === "wealth")!;
    expect(p.sourceZh).toBe("缺");
    expect(p.guardZh).toContain("年支辰藏乙");
    expect(p.effectiveZh).toBe("藏而不显");
    // 出处照引擎给：从哪一支出、归哪一边、白话的意思
    expect(p.originZh).toBe("年支辰（从辰库出）；外面：从外面出来的，有别人的份");
    // 生出来的字只要在八个字里就算护卫（隔柱也算）
    const w2 = sourceGuardPayload(rows).find((r) => r.key === "wealth")!;
    expect(rows.find((r) => r.key === "wealth")!.guard.state).toBe("有");
    expect(w2.guardZh).toContain("丁（月干");
  });
  const model = (over: Partial<Record<SourceGuardRow["key"], { meaningZh?: string; yearsZh?: string }>> = {}) => ({
    leadZh: `${G("印有源头有护卫，是稳的")}；财要自己守。`,
    rows: rows.map((r) => ({ key: r.key, meaningZh: `${r.labelZh}这一行照事实说。`, yearsZh: "这几年安稳", ...over[r.key] })),
    closingZh: "有的放心用，缺的自己补。",
  });
  it("模型只补意义与年份：事实行不变，意义里的记号留着，年份栏的记号剥掉", () => {
    const out = acceptSourceGuard(rows, model({ wealth: { meaningZh: `${W("源头不足")}，同辈一到就被分。`, yearsZh: G("2028 申到") } }))!;
    expect(out.rows.map((r) => r.key)).toEqual(rows.map((r) => r.key));
    const w = out.rows.find((r) => r.key === "wealth")!;
    expect(w.source).toEqual(rows.find((r) => r.key === "wealth")!.source);
    expect(w.meaningZh).toBe(`${W("源头不足")}，同辈一到就被分。`);
    expect(w.yearsZh).toBe("2028 申到");
    expect(out.leadZh).toContain(BAZI_MARK.goodOpen);
    expect(out.closingZh).toBe("有的放心用，缺的自己补。");
  });
  it("行数或 key 对不上：整节只用引擎事实与缺省引子，模型的话都不用", () => {
    const short = model(); short.rows.pop();
    const a = acceptSourceGuard(rows, short)!;
    expect(a.leadZh).toBe(defaultSourceGuardLeadZh(rows));
    expect(a.rows.every((r) => r.meaningZh === undefined && r.yearsZh === undefined)).toBe(true);
    const dup = model(); dup.rows[1] = { ...dup.rows[0]! };
    expect(acceptSourceGuard(rows, dup)!.leadZh).toBe(defaultSourceGuardLeadZh(rows));
    const extra = model(); extra.rows.push({ key: "food", meaningZh: "多出来的一行", yearsZh: "" } as never);
    expect(acceptSourceGuard(rows, extra)!.rows.length).toBe(4);
    expect(acceptSourceGuard(rows, undefined)!.rows.length).toBe(4);
  });
  it("把缺的说成有：丢掉这一行的话，只留事实", () => {
    const out = acceptSourceGuard(rowsB, model({ wealth: { meaningZh: "财有源头，放心去用。" } }))!;
    expect(out.rows.find((r) => r.key === "wealth")!.meaningZh).toBeUndefined();
    const hidden = acceptSourceGuard(rowsB, model({wealth:{meaningZh:"没有护卫。"}}))!;
    expect(hidden.rows.find(r => r.key === "wealth")!.meaningZh).toBeUndefined();
    const ok = acceptSourceGuard(rowsB, model({ wealth: { meaningZh: "财没有源头，护卫另看。" } }))!;
    expect(ok.rows.find((r) => r.key === "wealth")!.meaningZh).toBe("财没有源头，护卫另看。");
  });
  it("过不了出处与文风检查的句子丢掉，不让整节失败；用词照统一口径", () => {
    const out = acceptSourceGuard(rows, model({ officer: { meaningZh: "和上司容易起冲突。" }, seal: { meaningZh: "坏句" } }), (_l, t) => (t === "坏句" ? undefined : t))!;
    expect(out.rows.find((r) => r.key === "officer")!.meaningZh).toBe("和上司的想法与相处需要磨合。");
    expect(out.rows.find((r) => r.key === "seal")!.meaningZh).toBeUndefined();
  });
  it("缺省引子分开说明护卫与力量", () => {
    const lead = defaultSourceGuardLeadZh(rowsB);
    expect(lead).toContain("的护卫在藏干，力量弱");
    expect(defaultSourceGuardLeadZh(rows)).toContain("有源头、有护卫");
    expect(lead.endsWith("。")).toBe(true);
  });
});

describe("下一页预告", () => {
  const frame = {
    imagery: { leadZh: "一幅画。", cards: [], keyLineZh: "厚土、太阳、小树、一江水。" },
    strongPoints: [{ nameZh: "土", basisZh: "两个戌", textZh: "土厚。" }], noblePoints: [], pointsSummaryZh: `层次由${G("丙戌自合")}定；卡在财没有源头。`,
    sourceGuard: { leadZh: "印有源头有护卫，是稳的；财要自己守。", rows: [] },
    insideOutside: { insideZh: { basisZh: "", textZh: "" }, outsideZh: { basisZh: "", textZh: "" }, flows: [], summaryZh: "家里有财，外面有官。" },
    workings: { rows: [], summaryZh: "名分靠做事和资历，钱靠自己制、自己守；克来的财辛苦，申到的年份才是大财，丙戌自合那一份轻松、稳定，不是大财，这一句故意写得很长很长很长很长很长很长很长。" },
    cross: { years: [2027], rows: [], highlights: [], closingZh: "先稳住人和钱，再谈往前走。" },
  } as unknown as BaziReportFrame;
  const sections = [
    { topic: "career", verdictZh: "读书是正路，体制、大机构合适。", overviewZh: "总论", years: [], warnings: [] },
    { topic: "wealth", overviewZh: "财在家里、有根；要防比劫分财。后面还有话。", years: [], warnings: [] },
  ] as unknown as BaziTopicSection[];
  it("按章节顺序取下一节的标题和第一句结论，键与版式层约定一致", () => {
    const h = buildNextHints(frame, sections);
    expect(Object.keys(h)).toEqual(["imagery", "structure", "points", "source-guard", "inside-outside", "workings", "topic-career", "topic-wealth"]);
    expect(h.imagery).toEqual({ titleZh: "原局结构", textZh: "把盘里的合、刑、冲、穿、库一条条列出来，各自对你意味着什么。" });
    expect(h.structure!.titleZh).toBe("承载 · 旺点 · 贵点");
    expect(h.structure!.textZh).toBe("层次由丙戌自合定；"); // 记号去掉，取到第一个分号
    expect(h.points!.titleZh).toBe("出处 · 源头 · 护卫");
    expect(h["source-guard"]!.titleZh).toBe("家里 · 家外");
    expect(h.workings).toEqual({ titleZh: "事业", textZh: "读书是正路，体制、大机构合适。" });
    expect(h["topic-career"]!.textZh).toBe("财在家里、有根；");
    expect(h["topic-wealth"]).toEqual({ titleZh: "多线合看", textZh: "先稳住人和钱，再谈往前走。" });
    expect(h.cross).toBeUndefined(); // 最后一节没有预告
  });
  it("第一句结论截到 60 字内", () => {
    const h = buildNextHints(frame, sections);
    expect(Array.from(h["inside-outside"]!.textZh).length).toBeLessThanOrEqual(60);
    expect(h["inside-outside"]!.textZh.endsWith("；") || h["inside-outside"]!.textZh.endsWith("…")).toBe(true);
    expect(Array.from(firstConclusion("长".repeat(200))).length).toBe(60);
    expect(firstConclusion("")).toBe("");
  });
  it("没有的章节跳过；回填进 frame，原 frame 不改", () => {
    const { sourceGuard: _s, cross: _c, ...bare } = frame as unknown as Record<string, unknown>;
    const f = withNextHints(bare as unknown as BaziReportFrame, []);
    expect(Object.keys(f.nextHints!)).toEqual(["imagery", "structure", "points", "inside-outside"]);
    expect(f.nextHints!.points!.titleZh).toBe("家里 · 家外");
    expect((bare as { nextHints?: unknown }).nextHints).toBeUndefined();
  });
});

describe("结构表的新状态", () => {
  const statuses = (gz: [string, string, string, string]) => buildNatalStructure(chartOf(gz, "male")).groups.flatMap((g) => g.rows.map((r) => `${r.labelZh}|${r.statusZh}`));
  it("隔柱的天干相克 / 相冲照列，标「隔柱只论象」", () => {
    // 丙戌 戊戌 壬子 己酉：年干丙与日干壬隔着月柱
    expect(statuses(["丙戌", "戊戌", "壬子", "己酉"]).some((s) => /丙.*壬|壬.*丙/.test(s) && s.endsWith("|隔柱只论象"))).toBe(true);
  });
  it("被相邻之合抢先、其中一字在月令的合，标「隔一柱，不稳定的合」", () => {
    // 甲寅 己巳 癸酉 庚申：巳先与相邻的酉半合，巳申合隔一柱、巳在月令
    const s = statuses(["甲寅", "己巳", "癸酉", "庚申"]);
    expect(s.some((x) => x.startsWith("巳申合") && x.endsWith("|隔一柱，不稳定的合"))).toBe(true);
    expect(s.some((x) => x.startsWith("巳酉半合") && x.endsWith("|生效"))).toBe(true);
  });
});
