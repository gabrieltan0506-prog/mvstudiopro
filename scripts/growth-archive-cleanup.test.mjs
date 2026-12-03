import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {deleteVerifiedArchive} from './growth-archive-delete-verified.mjs';
import {buildCleanupReceipt,verifyCleanupEvidence} from './growth-archive-cleanup.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'growth-cleanup-proof-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir='2026-10-01-00',releaseTag='growth-cold-store-2026-10-01',source=path.join(root,'source');
 fs.mkdirSync(path.join(source,dir),{recursive:true});fs.mkdirSync(path.join(root,'assets'));
 const files=['bilibili-feed+bilibili_popular+bilibili_ranking.json.gz','douyin-good.json.gz'].map((name,i)=>{
  const b=gzipSync(JSON.stringify({items:i?[{id:'one'}]:[]}));fs.writeFileSync(path.join(source,dir,name),b);return {path:name,bytes:b.length,sha256:sha(b),items:i};
 });
 const bundle=path.join(root,'bundle.tar.gz');execFileSync('tar',['-czf',bundle,'-C',source,dir],{env:{...process.env,COPYFILE_DISABLE:'1'}});
 const b=fs.readFileSync(bundle),archiveName=`archive-${dir}.tar.gz`,remote=new Map();
 const parts=[b.subarray(0,Math.floor(b.length/2)),b.subarray(Math.floor(b.length/2))].map((raw,index)=>{
  const assetName=`${archiveName}.part-${String(index).padStart(4,'0')}`;remote.set(assetName,raw);return{assetName,index,bytes:raw.length,sha256:sha(raw)};
 });
 const manifest={schemaVersion:1,dir,sourceFingerprint:sha(JSON.stringify(files)),inventory:files,archive:{assetName:archiveName,bytes:b.length,sha256:sha(b)},parts};
 const name=`archive-${dir}.manifest.json`,raw=Buffer.from(JSON.stringify(manifest));remote.set(name,raw);fs.writeFileSync(path.join(root,'assets',name),raw);
 fs.writeFileSync(path.join(root,'offload-manifest.json'),JSON.stringify({schemaVersion:3,batchId:'77-1',archives:[{dir,releaseTag,sourceFingerprint:manifest.sourceFingerprint}]}));
 fs.writeFileSync(path.join(root,'publication-result.json'),JSON.stringify({batchId:'77-1',uploaded:[{dir,releaseTag}]}));
 const calls=[];
 const gh=args=>{calls.push(args);if(args[0]==='repo')return JSON.stringify({nameWithOwner:'gabrieltan0506-prog/mvstudiopro-growth-data',isPrivate:true});
  assert.equal(args[0],'api');assert(!args.includes('download'));
  if(args.at(-1).endsWith('releases?per_page=100'))return JSON.stringify([[{tag_name:releaseTag,id:1}]]);
  return JSON.stringify([[...remote].map(([name,b])=>({name,state:'uploaded',size:b.length,digest:`sha256:${sha(b)}`}))]);};
 return{root,source,dir,remote,gh,calls,options:{root,cacheRoot:path.join(root,'cache'),allowRemoteDownload:true,gh,fetchAsset:async(tag,name)=>{
   assert.equal(tag,releaseTag);return remote.has(name)?new Response(remote.get(name)):new Response(null,{status:404});}}};
}
test('requires separate authorization before any download',async t=>{const f=fixture(t);await assert.rejects(buildCleanupReceipt({...f.options,allowRemoteDownload:false}),/authorization/);assert.equal(f.calls.length,0);});
test('real multipart restore yields exact Bilibili files, legal empty items, source unchanged',async t=>{
 const f=fixture(t),before=fs.readFileSync(path.join(f.source,f.dir,'bilibili-feed+bilibili_popular+bilibili_ranking.json.gz'));
 const result=await buildCleanupReceipt(f.options);assert.equal(result.receipt.files.length,1);assert.match(result.receipt.files[0].path,/bilibili-feed\+bilibili_popular\+bilibili_ranking/);
 assert.equal(result.sourceDeletionAuthorized,false);assert.equal(result.receipt.backup.restores[0].inventory.length,2);
 assert.deepEqual(fs.readFileSync(path.join(f.source,f.dir,'bilibili-feed+bilibili_popular+bilibili_ranking.json.gz')),before);
 assert.equal(verifyCleanupEvidence(result.receipt,f.gh).verified,true);
 assert(!f.calls.some(a=>a[0]==='release'));
});
test('interrupted or missing remote part cannot produce a cleanup receipt',async t=>{
 const f=fixture(t);f.remote.delete([...f.remote.keys()].find(k=>k.endsWith('part-0001')));
 await assert.rejects(buildCleanupReceipt(f.options),/part_missing/);
});
test('changed remote part cannot pass local restore',async t=>{
 const f=fixture(t);f.remote.set([...f.remote.keys()].find(k=>k.endsWith('part-0000')),Buffer.from('broken'));
 await assert.rejects(buildCleanupReceipt(f.options),/part_mismatch/);
});
test('metadata must still match at cleanup time; hashes alone do not claim a new restore',async t=>{
 const f=fixture(t),{receipt}=await buildCleanupReceipt(f.options);f.remote.set([...f.remote.keys()][0],Buffer.from('replaced'));
 assert.throws(()=>verifyCleanupEvidence(receipt,f.gh),/remote_asset_changed/);
});
test('forged file scope, incomplete restores and unbound inventory fail closed',async t=>{
 const f=fixture(t),{receipt}=await buildCleanupReceipt(f.options);
 const edit=change=>{const copy=structuredClone(receipt);change(copy);return copy;};
 assert.throws(()=>verifyCleanupEvidence(edit(r=>r.files[0].path=r.files[0].path.replace('bilibili','douyin')),f.gh),/not_restored/);
 assert.throws(()=>verifyCleanupEvidence(edit(r=>r.backup.restores=[]),f.gh),/incomplete/);
 assert.throws(()=>verifyCleanupEvidence(edit(r=>r.backup.restores[0].inventory[0].sha256='f'.repeat(64)),f.gh),/manifest_mismatch/);
});

test('真实多片还原回执接入逐文件清理，原备份和混合平台不动',async t=>{
 const f=fixture(t), result=await buildCleanupReceipt(f.options);
 const store=path.join(f.root,'store');fs.mkdirSync(path.join(store,'archive'),{recursive:true});
 fs.cpSync(path.join(f.source,f.dir),path.join(store,'archive',f.dir),{recursive:true});
 for(const d of ['2026-10-02-00','2026-10-03-00'])fs.mkdirSync(path.join(store,'archive',d));
 const before=new Map([...f.remote].map(([k,v])=>[k,sha(v)]));
 const run=await deleteVerifiedArchive({root:store,receipt:result.receipt,
  apply:true,approveSha256:result.receiptSha256,journalPath:path.join(f.root,'cleanup-journal.jsonl'),
  verifyEvidence:receipt=>verifyCleanupEvidence(receipt,f.gh)});
 assert.equal(run.removed.length,1);assert.equal(run.completed,true);
 assert(fs.existsSync(path.join(store,'archive',f.dir,'douyin-good.json.gz')));
 assert(fs.existsSync(path.join(f.source,f.dir,'bilibili-feed+bilibili_popular+bilibili_ranking.json.gz')));
 assert.deepEqual(new Map([...f.remote].map(([k,v])=>[k,sha(v)])),before);
});

test('Fly 清理元数据读取不需要 gh，不下载备份内容或转发凭证',async t=>{
 const f=fixture(t),{receipt}=await buildCleanupReceipt(f.options);
 const {verifyCleanupEvidenceOnFly}=await import('./growth-archive-cleanup.mjs');
 const calls=[];const env={FLY_APP_NAME:'fixture',GROWTH_BACKUP_REPOSITORY:receipt.repository,GROWTH_BACKUP_GITHUB_TOKEN:'test-token'};
 const deps={env,fetchImpl:async(url,options)=>{
  calls.push(url);assert.equal(options.redirect,'error');assert.equal(options.method,'GET');
  assert.equal(options.headers.Accept,'application/vnd.github+json');assert.equal(options.headers.Authorization,'Bearer test-token');
  const pathname=new URL(url).pathname;
  if(pathname.endsWith('/'+receipt.repository))return Response.json({private:true,full_name:receipt.repository});
  if(pathname.includes('/tags/'))return Response.json({id:1,tag_name:receipt.backup.assets[0].releaseTag});
  assert(url.endsWith('/releases/1/assets?per_page=100&page=1'));
  return Response.json([...f.remote].map(([name,raw])=>({name,state:'uploaded',size:raw.length,digest:`sha256:${sha(raw)}`})));
 }};
 assert.equal((await verifyCleanupEvidenceOnFly(receipt,deps)).verified,true);
 assert.equal(calls.length,3);
 await assert.rejects(verifyCleanupEvidenceOnFly(receipt,{...deps,env:{...env,FLY_APP_NAME:''}}),/fly_repository_required/);
 await assert.rejects(verifyCleanupEvidenceOnFly(receipt,{...deps,env:{...env,GROWTH_BACKUP_GITHUB_TOKEN:''}}),/fly_token_required/);
 assert.equal(calls.length,3);
});

 test('取消的还原不读远端也不产生成功回执',async t=>{
  const f=fixture(t), controller=new AbortController();
  controller.abort(Error('cancelled-before-restore'));
  await assert.rejects(buildCleanupReceipt({...f.options,signal:controller.signal}),/cancelled-before-restore/);
  assert.equal(f.calls.length,0);assert.equal(fs.existsSync(path.join(f.root,'cache')),false);
 });

// 旧格式清单（无 inventory，2026-10 早期发布）：只能以私有冷备中的归档真实内容证明标记清单。
import {verifyCleanupEvidenceWithArchives,proveLegacyArchiveInventories,verifyCleanupEvidenceOnFly} from './growth-archive-cleanup.mjs';
function legacyFixture(t,{archiveFiles,markerEdit,split=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'growth-cleanup-legacy-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir='2026-10-05-18',releaseTag='growth-archive-2026-10-05',source=path.join(root,'source'),tmp=path.join(root,'tmp');
 fs.mkdirSync(path.join(source,dir),{recursive:true});fs.mkdirSync(tmp);
 const names=archiveFiles||['bilibili-feed.json.gz','douyin-a.json.gz','xiaohongshu-b.json.gz'];
 const inventory=names.map((name,i)=>{const b=gzipSync(JSON.stringify({items:Array.from({length:i},(_,n)=>({n}))}));
  fs.writeFileSync(path.join(source,dir,name),b);return {path:name,bytes:b.length,sha256:sha(b),items:i};})
  .sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const bundle=path.join(root,'bundle.tar.gz');execFileSync('tar',['-czf',bundle,'-C',source,dir],{env:{...process.env,COPYFILE_DISABLE:'1'}});
 const b=fs.readFileSync(bundle),archiveName=`archive-${dir}.tar.gz`,remote=new Map();
 const chunks=split?[b.subarray(0,Math.floor(b.length/2)),b.subarray(Math.floor(b.length/2))]:[b];
 const parts=chunks.map((raw,index)=>{const assetName=split?`${archiveName}.part-${String(index).padStart(4,'0')}`:archiveName;
  remote.set(assetName,raw);return {index,assetName,bytes:raw.length,sha256:sha(raw)};});
 // 与线上旧清单相同的键集合与顺序：schemaVersion, dir, sourceFingerprint, archive, parts。
 const manifest={schemaVersion:1,dir,sourceFingerprint:sha('legacy'),archive:{assetName:archiveName,bytes:b.length,sha256:sha(b)},parts};
 const raw=Buffer.from(JSON.stringify(manifest,null,2)),manifestName=`archive-${dir}.manifest.json`;remote.set(manifestName,raw);
 const recorded=structuredClone(inventory);markerEdit?.(recorded);
 const restore={dir,releaseTag,manifestSha256:sha(raw),archiveSha256:manifest.archive.sha256,manifestBase64:raw.toString('base64'),manifest,inventory:recorded};
 const files=recorded.filter(r=>/^(douyin|xiaohongshu)-/.test(r.path)).map(r=>({path:`archive/${dir}/${r.path}`,bytes:r.bytes,sha256:r.sha256}));
 const receipt={schemaVersion:1,evidenceKind:'remote-restore',repository:'gabrieltan0506-prog/mvstudiopro-growth-data',createdAt:new Date().toISOString(),
  scope:'verified-archives',evidenceSource:'legacy-marker-restore',legacyMarkerReceiptSha256:'a'.repeat(64),files,
  backup:{batchId:'90-1',assets:[{releaseTag,name:manifestName,bytes:raw.length,sha256:sha(raw)},...parts.map(p=>({releaseTag,name:p.assetName,bytes:p.bytes,sha256:p.sha256}))],restores:[restore]}};
 const gh=args=>{if(args[0]==='repo')return JSON.stringify({nameWithOwner:receipt.repository,isPrivate:true});
  if(args.at(-1).endsWith('releases?per_page=100'))return JSON.stringify([[{tag_name:releaseTag,id:7}]]);
  return JSON.stringify([[...remote].map(([name,v])=>({name,state:'uploaded',size:v.length,digest:`sha256:${sha(v)}`}))]);};
 const downloads=[];
 const fetchAsset=async(tag,name)=>{assert.equal(tag,releaseTag);downloads.push(name);return remote.has(name)?new Response(remote.get(name)):new Response(null,{status:404});};
 return {root,tmp,dir,releaseTag,inventory,receipt,remote,gh,downloads,options:{fetchAsset,temporaryRoot:tmp}};
}
test('旧格式清单：归档真实内容与标记清单一致才通过，下载副本用后即清',async t=>{
 for(const split of [false,true]){
  const f=legacyFixture(t,{split});
  const proof=await verifyCleanupEvidenceWithArchives(f.receipt,f.gh,f.options);
  assert.equal(proof.verified,true);assert.deepEqual(proof.files,f.receipt.files);
  assert.equal(f.downloads.length,split?2:1);assert(f.downloads.every(n=>n.includes('.tar.gz')));
  assert.deepEqual(fs.readdirSync(f.tmp),[]);
 }
});
test('旧格式清单：标记清单少文件、多文件、大小或哈希不同，均以独立错误拒绝',async t=>{
 const cases={
  missing:r=>r.splice(r.findIndex(x=>x.path.startsWith('xiaohongshu')),1),
  extra:r=>r.push({path:'douyin-ghost.json.gz',bytes:10,sha256:'e'.repeat(64),items:0}),
  size:r=>{r.find(x=>x.path.startsWith('douyin')).bytes+=1;},
  sha:r=>{r.find(x=>x.path.startsWith('douyin')).sha256='f'.repeat(64);},
  items:r=>{r.find(x=>x.path.startsWith('douyin')).items+=1;},
 };
 for(const [name,markerEdit] of Object.entries(cases)){
  const f=legacyFixture(t,{markerEdit});
  await assert.rejects(verifyCleanupEvidenceWithArchives(f.receipt,f.gh,f.options),/cleanup_legacy_archive_inventory_mismatch/,name);
  assert.deepEqual(fs.readdirSync(f.tmp),[]);
 }
 // 归档里多出标记未记录的文件（反向差异）同样拒绝。
 const g=legacyFixture(t,{archiveFiles:['bilibili-feed.json.gz','douyin-a.json.gz','xiaohongshu-b.json.gz','douyin-late.json.gz'],
  markerEdit:r=>r.splice(r.findIndex(x=>x.path==='douyin-late.json.gz'),1)});
 await assert.rejects(verifyCleanupEvidenceWithArchives(g.receipt,g.gh,g.options),/cleanup_legacy_archive_inventory_mismatch/);
});
test('旧格式清单：没有真实归档实证、伪造实证、远端分片缺失或被改，一律拒绝',async t=>{
 const f=legacyFixture(t);
 assert.throws(()=>verifyCleanupEvidence(f.receipt,f.gh),/cleanup_legacy_archive_proof_required/);
 const forged=new Map([[f.dir,{dir:f.dir,releaseTag:f.releaseTag,manifestSha256:f.receipt.backup.restores[0].manifestSha256,
  archiveSha256:f.receipt.backup.restores[0].archiveSha256,inventory:f.inventory}]]);
 assert.throws(()=>verifyCleanupEvidence(f.receipt,f.gh,{archiveInventories:forged}),/cleanup_legacy_archive_proof_required/);
 // 别的桶的真实实证不能挪用。
 const other=legacyFixture(t,{archiveFiles:['douyin-z.json.gz']});
 const attest=await proveLegacyArchiveInventories(other.receipt,other.options);
 assert.throws(()=>verifyCleanupEvidence(f.receipt,f.gh,{archiveInventories:attest}),/cleanup_legacy_archive_proof_required/);
 const tar=`archive-${f.dir}.tar.gz`;
 // 元数据仍一致，但下载到的字节被截长或改动：按清单逐片核对拒绝。
 const served=(x,bytes)=>({...x.options,fetchAsset:async()=>new Response(bytes)});
 const broken=legacyFixture(t);
 await assert.rejects(verifyCleanupEvidenceWithArchives(broken.receipt,broken.gh,served(broken,Buffer.concat([broken.remote.get(tar),Buffer.from('x')]))),/cleanup_legacy_archive_part_mismatch/);
 const flipped=legacyFixture(t);const bytes=Buffer.from(flipped.remote.get(tar));bytes[bytes.length>>1]^=1;
 await assert.rejects(verifyCleanupEvidenceWithArchives(flipped.receipt,flipped.gh,served(flipped,bytes)),/cleanup_legacy_archive_part_mismatch/);
 // 远端资产被替换（元数据变了）：沿用原错误。
 const swapped=legacyFixture(t);swapped.remote.set(tar,Buffer.concat([swapped.remote.get(tar),Buffer.from('x')]));
 await assert.rejects(verifyCleanupEvidenceWithArchives(swapped.receipt,swapped.gh,swapped.options),/cleanup_remote_asset_changed/);
 // 私有仓库缺资产（迁移前的现状）：先按元数据报原错误，不下载。
 const gone=legacyFixture(t);gone.remote.delete(tar);
 await assert.rejects(verifyCleanupEvidenceWithArchives(gone.receipt,gone.gh,gone.options),/cleanup_remote_asset_changed:archive-2026-10-05-18\.tar\.gz/);
 assert.equal(gone.downloads.length,0);
 // 元数据在但下载取不到：同样拒绝。
 const absent=legacyFixture(t);
 await assert.rejects(verifyCleanupEvidenceWithArchives(absent.receipt,absent.gh,{...absent.options,fetchAsset:async()=>new Response(null,{status:404})}),/cleanup_legacy_archive_part_missing/);
 for(const x of [broken,flipped,gone,absent])assert.deepEqual(fs.readdirSync(x.tmp),[]);
});
test('新格式清单缺 inventory 仍拒绝：非旧标记回执、或键集合不是旧格式，都不进入归档实证',async t=>{
 const f=fixture(t),{receipt}=await buildCleanupReceipt(f.options);
 const strip=r=>{const p=r.backup.restores[0];const m=JSON.parse(Buffer.from(p.manifestBase64,'base64'));delete m.inventory;
  const raw=Buffer.from(JSON.stringify(m));p.manifest=m;p.manifestBase64=raw.toString('base64');p.manifestSha256=sha(raw);};
 const stripped=structuredClone(receipt);strip(stripped);
 assert.throws(()=>verifyCleanupEvidence(stripped,f.gh),/cleanup_manifest_inventory_required/);
 await assert.rejects(verifyCleanupEvidenceWithArchives(stripped,f.gh,{fetchAsset:async()=>assert.fail('must not download')}),/cleanup_manifest_inventory_required/);
 const l=legacyFixture(t);const odd=structuredClone(l.receipt);const p=odd.backup.restores[0];
 const m={...p.manifest,createdAt:'2026-10-05'};const raw=Buffer.from(JSON.stringify(m));p.manifest=m;p.manifestBase64=raw.toString('base64');p.manifestSha256=sha(raw);
 await assert.rejects(verifyCleanupEvidenceWithArchives(odd,l.gh,l.options),/cleanup_manifest_inventory_required/);
 const resumed=structuredClone(l.receipt);resumed.evidenceSource='resume-pending-marker';
 await assert.rejects(verifyCleanupEvidenceWithArchives(resumed,l.gh,l.options),/cleanup_manifest_inventory_required/);
 assert.equal(l.downloads.length,0);
 // 有 inventory 的清单仍走严格相等，不受旧格式分支影响。
 assert.throws(()=>verifyCleanupEvidence((()=>{const c=structuredClone(receipt);c.backup.restores[0].inventory.pop();return c;})(),f.gh),/manifest_mismatch/);
});
test('旧格式清单：标记未存 restore.manifest 时以已绑定哈希的原字节为准；Fly 入口用私有下载核验',async t=>{
 const f=legacyFixture(t);delete f.receipt.backup.restores[0].manifest;
 const calls=[];
 const env={FLY_APP_NAME:'fixture',GROWTH_BACKUP_REPOSITORY:f.receipt.repository,GROWTH_BACKUP_GITHUB_TOKEN:'test-token'};
 const fetchImpl=async url=>{calls.push(url);const pathname=new URL(url).pathname;
  if(pathname.endsWith('/'+f.receipt.repository))return Response.json({private:true,full_name:f.receipt.repository});
  if(pathname.includes('/tags/'))return Response.json({id:7,tag_name:f.releaseTag,assets:[]});
  if(/\/releases\/7\/assets$/.test(pathname))return Response.json([...f.remote].map(([name,raw],i)=>({id:100+i,name,state:'uploaded',size:raw.length,digest:`sha256:${sha(raw)}`})));
  const asset=/\/releases\/assets\/(\d+)$/.exec(pathname);
  if(asset)return new Response([...f.remote.values()][Number(asset[1])-100]);
  throw Error('unexpected '+url);};
 const proof=await verifyCleanupEvidenceOnFly(f.receipt,{env,fetchImpl,temporaryRoot:f.tmp});
 assert.equal(proof.verified,true);assert(calls.some(u=>/\/releases\/assets\/\d+$/.test(new URL(u).pathname)));
 assert.deepEqual(fs.readdirSync(f.tmp),[]);
});
