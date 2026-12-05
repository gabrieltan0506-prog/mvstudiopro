import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BAZI_MATCH_DEEP_CREDITS, BAZI_MATCH_FREE_QUOTA, BAZI_MATCH_GRADE_LABEL_ZH, BAZI_MATCH_TEXT_ZH } from "@shared/baziMatch";
import { readGuoxueSection, guoxueSectionSearch, GUOXUE_SECTION_ORDER } from "../guoxueSections";
import { MatchDeepReport } from "./MatchDeepReport";
import { MatchFreeResult } from "./MatchFreeResult";
import { isMatchDeepUnavailable, parseMatchSseFrame, reduceMatchEvent } from "./matchApi";
import { fakeDeepReport, fakeFreeResult, fakeMatchForm, fakePerson } from "./matchFixtures";
import {
  MATCH_FREE_ACK_PROBLEM_ZH,
  MATCH_RELATIONSHIP_PROBLEM_ZH,
  buildMatchDeepInput,
  buildMatchFreeInput,
  buildMatchPerson,
  deepConfirmZh,
  deepPriceZh,
  freeQuotaView,
  gradeLabelZh,
  hasForbiddenMatchWord,
  initialMatchForm,
  matchPersonMainland,
  planMatchTiming,
  readMatchJobId,
  upgradeToDeep,
} from "./matchForm";

// 测试环境按经典 JSX 转换，组件里的 JSX 需要全局 React
(globalThis as { React?: typeof React }).React = React;

const YEAR = 2026;
const noop = () => undefined;

describe("两人资料校验", () => {
  it("空表单两人各报缺项，带「第一位 / 第二位」前缀", () => {
    const v = buildMatchFreeInput(initialMatchForm(), YEAR);
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.problemsZh).toContain("第一位：请选择性别");
    expect(v.problemsZh).toContain("第二位：请选择出生年月日");
    expect(v.problemsZh).toContain(MATCH_FREE_ACK_PROBLEM_ZH);
  });
  it("只填一个人也不过", () => {
    const v = buildMatchFreeInput({ ...fakeMatchForm({ freeAcknowledged: true }), b: { ...fakePerson(), gender: "" } }, YEAR);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.problemsZh).toEqual(["第二位：请选择性别"]);
  });
  it("日期不存在、称呼超长", () => {
    const r = buildMatchPerson(fakePerson({ year: 1995, month: 2, day: 30, name: "长".repeat(21) }), "a", YEAR);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problemsZh).toContain("第一位：出生日期不存在，请重新选择");
      expect(r.problemsZh).toContain("第一位：称呼最多 20 个字");
    }
  });
  it("免费档：确认说明后通过，输出契约格式", () => {
    const v = buildMatchFreeInput(fakeMatchForm({ freeAcknowledged: true }), YEAR);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.input.a).toEqual({ gender: "male", birth: { year: 1993, month: 3, day: 14, hour: 8, minute: 20 }, bornInMainlandChina: true, name: "阿明" });
    expect(v.input.b.gender).toBe("female");
    expect("relationship" in v.input).toBe(false);
  });
  it("深度档：关系没选不过；选了带上关系，不要求免费说明确认", () => {
    const missing = buildMatchDeepInput(fakeMatchForm({ tier: "deep" }), YEAR);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.problemsZh).toEqual([MATCH_RELATIONSHIP_PROBLEM_ZH]);
    const ok = buildMatchDeepInput(fakeMatchForm({ tier: "deep", relationship: "married" }), YEAR);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.input.relationship).toBe("married");
  });
  it("是否大陆出生：不填出生地看开关；填了按出生地", () => {
    expect(matchPersonMainland({ place: { kind: "none" }, bornInMainland: false })).toBe(false);
    expect(matchPersonMainland({ place: { kind: "other", longitude: "139.69", offsetMinutes: "540" }, bornInMainland: true })).toBe(false);
    const v = buildMatchPerson(fakePerson({ year: 1988, bornInMainland: false }), "b", YEAR);
    expect(v.ok && v.person.bornInMainlandChina).toBe(false);
  });
});

describe("档位与次数", () => {
  const q = (remaining: number, over: Partial<{ used: number; limit: number; unlimited: boolean }> = {}) => ({ used: BAZI_MATCH_FREE_QUOTA - remaining, remaining, limit: BAZI_MATCH_FREE_QUOTA, unlimited: false, ...over });
  it("次数显示照服务端 freeQuota（used / remaining / limit / unlimited）；用完后 exhausted", () => {
    expect(freeQuotaView(q(3)).labelZh).toBe(`剩余免费次数 3 / ${BAZI_MATCH_FREE_QUOTA}`);
    expect(freeQuotaView(q(2, { limit: 5 })).labelZh).toBe("剩余免费次数 2 / 5");
    expect(freeQuotaView(undefined).exhausted).toBe(false);
    const done = freeQuotaView(q(0));
    expect(done.exhausted).toBe(true);
    expect(done.labelZh).toBe(BAZI_MATCH_TEXT_ZH.freeQuotaExhausted);
    expect(freeQuotaView(q(-2)).exhausted).toBe(true);
    const admin = freeQuotaView(q(3, { unlimited: true }));
    expect(admin.unlimited && !admin.exhausted).toBe(true);
  });
  it("深度价格：有服务端报价用报价，否则读契约常数；特权账号确认框写明不扣", () => {
    expect(deepPriceZh()).toBe(`${BAZI_MATCH_DEEP_CREDITS} 积分`);
    expect(deepPriceZh({ credits: 1500 })).toBe("1500 积分");
    expect(deepConfirmZh({ credits: BAZI_MATCH_DEEP_CREDITS, privileged: false })).toContain("全额退回");
    expect(deepConfirmZh({ credits: BAZI_MATCH_DEEP_CREDITS, privileged: true })).toContain("不扣积分");
  });
  it("深度档暂不可用的识别（服务端 SERVICE_UNAVAILABLE / 契约那句）", () => {
    expect(isMatchDeepUnavailable(new Error(BAZI_MATCH_TEXT_ZH.deepUnavailable))).toBe(true);
    expect(isMatchDeepUnavailable({ message: "x", data: { code: "SERVICE_UNAVAILABLE" } })).toBe(true);
    expect(isMatchDeepUnavailable(new Error("积分不足"))).toBe(false);
  });
  it("升级入口带着两人资料进深度档，不必重填", () => {
    const before = fakeMatchForm({ freeAcknowledged: true });
    const after = upgradeToDeep(before);
    expect(after.tier).toBe("deep");
    expect(after.a).toEqual(before.a);
    expect(after.b).toEqual(before.b);
    expect(after.a).not.toBe(before.a);
    // 关系仍要用户自己选
    const v = buildMatchDeepInput(after, YEAR);
    expect(!v.ok && v.problemsZh).toEqual([MATCH_RELATIONSHIP_PROBLEM_ZH]);
    const picked = buildMatchDeepInput({ ...after, relationship: "dating" }, YEAR);
    const free = buildMatchFreeInput(before, YEAR);
    expect(picked.ok && free.ok && picked.input.a).toEqual(free.ok ? free.input.a : null);
  });
});

describe("免费结果页", () => {
  const html = renderToStaticMarkup(createElement(MatchFreeResult, { result: fakeFreeResult(), onUpgrade: noop, onRestart: noop }));
  it("四张卡按契约顺序，每张有合 / 平 / 不和与理由", () => {
    const order = Array.from(html.matchAll(/data-match-folk="(\w+)"/g)).map((m) => m[1]);
    expect(order).toEqual(["yearBranch", "dayStem", "dayBranch", "sameXun"]);
    expect(Array.from(html.matchAll(/data-match-verdict[^>]*>([^<]+)</g)).map((m) => m[1])).toEqual(["合", "平", "不和", "平"]);
    expect(html).toContain("夫妻宫子午相冲");
  });
  it("不出现总评、总分；页首有声明、页末有升级入口", () => {
    expect(html).not.toMatch(/总评|总分|综合|得分|评分|上等婚|需要努力经营/);
    expect(html.indexOf(BAZI_MATCH_TEXT_ZH.freeDisclaimer)).toBeLessThan(html.indexOf("data-match-folk="));
    expect(html.indexOf("data-match-upgrade")).toBeGreaterThan(html.lastIndexOf("data-match-folk="));
    expect(html).toContain(`${BAZI_MATCH_DEEP_CREDITS} 积分`);
  });
});

describe("深度结果页", () => {
  const dating = renderToStaticMarkup(createElement(MatchDeepReport, { report: fakeDeepReport("dating") }));
  const married = renderToStaticMarkup(createElement(MatchDeepReport, { report: fakeDeepReport("married") }));
  it("按关系切换「婚期是否同步」/「要留心的年份」", () => {
    expect(dating).toContain('data-match-timing="dating"');
    expect(dating).toContain("婚期是否同步");
    expect(dating).toContain("阿明 2028 年 · 小禾 2029 年");
    expect(dating).not.toContain('data-match-timing="married"');
    expect(married).toContain('data-match-timing="married"');
    expect(married).toContain("要留心的年份");
    expect(married).not.toContain("婚期是否同步");
    expect(married).toContain("2028 年（阿明、小禾）；2030 年（小禾）");
  });
  it("planMatchTiming 以 relationship 为准", () => {
    const names = { a: "甲方", b: "乙方" };
    expect(planMatchTiming(fakeDeepReport("dating"), names).titleZh).toBe("婚期是否同步");
    expect(planMatchTiming(fakeDeepReport("married"), names).titleZh).toBe("要留心的年份");
  });
  it("等级标签只渲染两种；硬配不评等级（gradeZh=null）时不显示", () => {
    const labels = Array.from(dating.matchAll(/data-match-grade="(\w+)"[^>]*>([^<]+)</g)).map((m) => [m[1], m[2]]);
    expect(labels).toEqual([["top", "上等婚"], ["effort", "需要努力经营"]]);
    expect(gradeLabelZh("top")).toBe(BAZI_MATCH_GRADE_LABEL_ZH.top);
    expect(gradeLabelZh("middle")).toBeNull();
    const bad = fakeDeepReport("dating");
    bad.aura.items[0] = { ...bad.aura.items[0]!, gradeZh: "别的等级" };
    const html = renderToStaticMarkup(createElement(MatchDeepReport, { report: bad }));
    expect(Array.from(html.matchAll(/data-match-grade="(\w+)"/g)).map((m) => m[1])).toEqual(["effort"]);
  });
  it("章节标题与称呼取报告；空栏不显示", () => {
    expect(dating).toContain("三观与个性");
    expect(dating).toContain("用神合婚");
    expect(dating).toContain('data-match-persona-row="性格"');
    expect(dating).not.toContain('data-match-persona-row="花钱"');
    expect(dating).toContain("互补的点");
    expect(dating).not.toContain("会起摩擦的点");
    expect(dating).toContain("大笔开销两人一起定。");
  });
  it("报告里不出现地支方位合局与禁用词", () => {
    expect(hasForbiddenMatchWord(dating + married)).toBe(false);
  });
  it("末尾民间四法注明不计入结论，并有联系区块", () => {
    expect(dating).toContain(BAZI_MATCH_TEXT_ZH.folkAppendixNote);
    expect(dating.indexOf("data-match-folk-appendix")).toBeGreaterThan(dating.indexOf("data-match-adjust"));
    expect(dating).toContain('data-guoxue-custom-service="report"');
  });
});

describe("流式事件", () => {
  it("解析服务端 SSE 帧（charts / stage / done / error）与进度", () => {
    const charts = parseMatchSseFrame(`event: charts\ndata: ${JSON.stringify({ ...fakeFreeResult().charts, namesZh: { a: "阿明", b: "小禾" } })}`);
    expect(charts?.event).toBe("charts");
    let s = reduceMatchEvent({ percent: 0 }, charts!);
    expect(s.charts?.namesZh.b).toBe("小禾");
    const ev = parseMatchSseFrame('event: stage\ndata: {"stage":"writing","labelZh":"正在撰写合婚报告"}');
    expect(ev?.event).toBe("stage");
    s = reduceMatchEvent(s, ev!);
    expect(s.percent).toBe(40);
    expect(s.stageZh).toBe("正在撰写合婚报告");
    const err = parseMatchSseFrame('event: error\ndata: {"messageZh":"合婚报告生成暂不可用，请稍后重新发起（积分已全额退回）","refunded":true}');
    expect(reduceMatchEvent(s, err!).failure?.refunded).toBe(true);
    expect(parseMatchSseFrame("event: ping\ndata: {}")).toBeNull();
  });
});

describe("分页与地址", () => {
  it("国学页分页顺序固定，地址可切换", () => {
    expect(GUOXUE_SECTION_ORDER).toEqual(["diagnosis", "match"]);
    expect(readGuoxueSection("")).toBe("diagnosis");
    expect(readGuoxueSection("?tab=match")).toBe("match");
    expect(readGuoxueSection("?match=abc123")).toBe("match");
    expect(readGuoxueSection("?job=abc123")).toBe("diagnosis");
    expect(guoxueSectionSearch("?job=abc123", "match")).toBe("?tab=match");
    expect(guoxueSectionSearch("?tab=match&match=abc123", "diagnosis")).toBe("");
    expect(readMatchJobId("?match=bad id")).toBeNull();
  });
});

describe("用户可见文字", () => {
  /** 去掉注释后的源码；用户可见字面量都在里面 */
  const dir = path.dirname(new URL(import.meta.url).pathname);
  const files = readdirSync(dir).filter((f) => /\.(tsx|ts)$/.test(f) && !/\.test\.ts$|Fixtures\.ts$/.test(f));
  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  it("不出现「中等婚」「较」「必」「一定」与技术字样", () => {
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const f of files) {
      const src = strip(readFileSync(path.join(dir, f), "utf8"));
      const zh = (src.match(/[一-鿿][^"'`<>{}]*/g) ?? []).join("\n");
      expect(hasForbiddenMatchWord(zh), f).toBe(false);
      expect(zh, f).not.toMatch(/模型|课程|供应商|GPT|Claude|Gemini/i);
    }
  });
  it("契约文字本身也不含禁用词", () => {
    for (const t of Object.values(BAZI_MATCH_TEXT_ZH)) expect(hasForbiddenMatchWord(t)).toBe(false);
  });
});
