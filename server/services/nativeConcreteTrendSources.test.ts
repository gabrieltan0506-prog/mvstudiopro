import { describe, expect, it } from "vitest";
import { buildBilibiliConcreteSources, buildNativeConcreteSources } from "./nativeConcreteTrendSources";
const start=Date.parse("2026-10-21T00:00:00+08:00"),end=Date.parse("2026-11-05T00:00:00+08:00");
const row={id:"BV-real",title:"真实标题",author:"真实UP主",publishedAt:"2026-11-01T00:00:00+08:00",views:10000,likes:300};
it("真实B站原库保留作者ID时间与缺失指标，不捏造互动率",()=>{
 expect(buildBilibiliConcreteSources([row],start,end)[0]).toMatchObject({id:row.id,author:row.author,platform:"bilibili",views:10000,comments:null,shares:null});
});
it("过滤缺作者缺发布时间和窗外作品，不能用观测时间伪装新作品",()=>{
 expect(buildBilibiliConcreteSources([{...row,author:""},{...row,publishedAt:undefined,observedAt:row.publishedAt},{...row,publishedAt:"2026-01-01"}],start,end)).toHaveLength(0);
});
it("来源按ID去重，限量按真实指标排序",()=>{
 const result=buildBilibiliConcreteSources([row,{...row,views:20000},{...row,id:"BV-two",views:30000}],start,end,2);
 expect(result.map(x=>x.id)).toEqual(["BV-two","BV-real"]);expect(result[1].views).toBe(20000);
});

import { buildNativeConcreteSources, mergeConcreteSources } from "./nativeConcreteTrendSources";
it("抖音原库进入具体报告；外部同ID正文保留但不混不同记录的互动指标",()=>{
 const native=buildNativeConcreteSources("douyin",[row],start,end);
 const external={...native[0],description:"真实外部完整文案",views:null,comments:5};
 const merged=mergeConcreteSources(native,[external]);expect(merged).toHaveLength(1);expect(merged[0]).toMatchObject({description:external.description,views:null,comments:5,platform:"douyin"});
});

import { shouldUseConcreteTrendReport } from "./nativeConcreteTrendSources";
import { filterVisualReportEvidenceItems } from "./visualReportTrackGrowth";
import { getShanghaiVisualReportWindows } from "../growth/time";
describe("可核对作品不足时改出一般趋势报告（2026-11-29 小红书近 7 天报告每次失败）", () => {
  const anchor = Date.parse("2026-11-28T16:13:00.000Z");
  const bounds = getShanghaiVisualReportWindows(7, anchor);
  // 线上小红书池的形态：有标题、有作者、有互动数，但卡片没有逐条发布时间。
  const pool = Array.from({ length: 500 }, (_, i) => ({ id: `n${i}`, title: `笔记 ${i}`, author: `作者 ${i}`, bucket: "xiaohongshu_feed", likes: 1000 - i, contentType: "note" }));
  it("没有发布时间的作品一篇都进不了案例报告，于是不出案例报告", () => {
    const sources = buildNativeConcreteSources("xiaohongshu", pool as never, bounds.currentStart, Math.min(bounds.currentEndExclusive, anchor + 1));
    expect(sources).toHaveLength(0);
    expect(shouldUseConcreteTrendReport(sources.length)).toBe(false);
    expect(shouldUseConcreteTrendReport(1)).toBe(false);
    expect(shouldUseConcreteTrendReport(2)).toBe(true);
  });
  it("同一批作品在一般趋势报告里仍有证据（当前窗口内采集的池有界取样），所以回退后不是空报告", () => {
    const evidence = filterVisualReportEvidenceItems(pool, "2026-11-28T16:03:55.952Z", bounds);
    expect(evidence.length).toBeGreaterThan(0);
    expect(evidence.length).toBeLessThanOrEqual(200);
  });
  it("采集时间不在窗口内的旧池不会被当成本期样本（原门禁保留）", () => {
    expect(filterVisualReportEvidenceItems(pool, "2026-08-17T01:52:02.644Z", bounds)).toHaveLength(0);
  });
});
