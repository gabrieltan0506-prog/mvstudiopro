import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { guaikeiCollectionAnomalies } from './guaikei/collectionStatus';

// 执行真实router的query回调；仅替换I/O。不是正式HTTP/工作流验收。
// 1111 起该入口须登录；监管看完整状态，普通用户只拿轮播（resolvePlatformSupervisorOpsAllowed 由 supervisor 参数决定）
function handler(summary: unknown, supervisor = true, source = readFileSync(new URL('../routers.ts', import.meta.url),'utf8'), paidCollection: any = null) {
  const block = source.slice(source.indexOf('    getGrowthSystemStatus: protectedProcedure'),source.indexOf('    setGrowthRuntimeMode:'));
  const callback = block.slice(block.indexOf('async ({ ctx }) =>'),block.lastIndexOf('}),')+1);
  const readTrendStore = vi.fn(async () => { throw new Error('status must not read full warehouse'); });
  const deps = {
    summarizeTrendWindowCounts: () => ({warehouseTotal:0,windowFiltered:0}),
    readTrendStore, getSmtpStatus:()=>({}), readGrowthStatusSnapshot:async()=>null,
    readTrendRuntimeMeta:async()=>({scheduler:{},mailDigest:{}}), readGrowthRuntimeControl:async()=>null,
    readGrowthDebugSummary:async()=>summary, readDouyinCredentialHealthReport:async()=>null,
    fs:{statfs:async()=>({bsize:4096,blocks:1000000,bavail:500000})},
    activeGrowthPlatformValues:['douyin'], scheduledGrowthPlatformValues:['douyin'],
    getGrowthPlatformMeta:()=>({label:'抖音',description:'平台'}), buildPlatformSupportActivities:()=>['趋势'],
    resolvePlatformSupervisorOpsAllowed:()=>supervisor,
    readGuaikeiCollectionStatus:vi.fn(async()=>paidCollection), guaikeiCollectionAnomalies,
  };
  const js=ts.transpile(`const query = ${callback};`,{target:ts.ScriptTarget.ES2022});
  const query=new Function(...Object.keys(deps),`${js}; return query;`)(...Object.values(deps));
  const run=()=>query({ctx:{user:{id:7,role:supervisor?'supervisor':'user'},supervisorSession:null}});
  return {run,readTrendStore,readGuaikeiCollectionStatus:deps.readGuaikeiCollectionStatus};
}
describe('状态路由不读全库',()=>{
  it('并发轮询只消费摘要，保留真实0和历史摘要未知窗口',async()=>{
    const {run,readTrendStore}=handler({updatedAt:'2026-10-06T00:00:00Z',platforms:{douyin:{currentTotal:0,archivedTotal:10}},totals:{currentItems:0,archivedItems:10}});
    const results=await Promise.all(Array.from({length:30},()=>run()));
    expect(readTrendStore).not.toHaveBeenCalled();
    for(const r of results){expect(r.truthStore.ready).toBe(true);expect(r.truthStore.platforms[0]).toMatchObject({currentItems:0,archivedItems:10});expect(r.truthStore.platforms[0].windowItems15d).toBeUndefined();}
  });
  it('摘要缺失明确未就绪，不触发全库回退',async()=>{
    const {run,readTrendStore}=handler(null);const r=await run();
    expect(r.truthStore.ready).toBe(false);expect(r.anomalies.some((x:any)=>x.title==='状态摘要尚未就绪')).toBe(true);
    expect(readTrendStore).not.toHaveBeenCalled();
  });
  it('1111：普通用户只拿轮播活动，不含报表邮箱 / SMTP / 凭证 / 磁盘',async()=>{
    const {run}=handler(null,false);const r=await run();
    expect(Object.keys(r).sort()).toEqual(['anomalies','currentSupportActivities','success']);
    expect(r.anomalies).toEqual([]);
    expect(r.currentSupportActivities[0]).toMatchObject({platform:'douyin',supportActivities:['趋势']});
  });
  it('外部采集：监管拿到 paidCollection 与失败异常；精简返回不含 paidCollection、不读台账',async()=>{
    const paid={enabled:true,owner:true,ledger:{activeJobs:10,archivedJobs:0,capacity:10000,retentionDays:20,archivedAt:null},
      runs:[{id:'r',platform:'wechat',platformLabel:'视频号',at:'2026-12-01T01:00:00Z',status:'failed',jobs:0,reason:'采集台账已达容量上限'}]};
    const sup=handler(null,true,undefined,paid);const r=await sup.run();
    expect(r.paidCollection).toEqual(paid);
    expect(r.anomalies).toContainEqual({level:'warning',title:'外部采集最近一轮失败',message:'视频号 2026-12-01-09:00:00：采集台账已达容量上限'});
    expect(r.serviceHealth.warningCount).toBe(r.anomalies.length);
    const pub=handler(null,false,undefined,paid);const p=await pub.run();
    expect('paidCollection' in p).toBe(false);expect(p.anomalies).toEqual([]);
    expect(pub.readGuaikeiCollectionStatus).not.toHaveBeenCalled();
  });
});
