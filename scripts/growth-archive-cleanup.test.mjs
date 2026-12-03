import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import zlib,{gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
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

// 旧版清单（无 inventory 字段，单件整包，日期 tag）：明细须由冷备整包本身推得并与标记档逐条核对，不得跳过。
// 夹具全部自造：极小 tar 与合成 JSON，不含任何真实数据。
import {verifyCleanupEvidenceWithArchives,isLegacyArchiveManifest,deriveLegacyArchiveInventory,proveLegacyArchiveRestorable,
 sameLegacyInventory,LEGACY_ARCHIVE_LIMITS,LEGACY_ARCHIVE_TIMEOUTS} from './growth-archive-cleanup.mjs';
import {retireLegacyMarkedArchives} from './growth-archive-retire.mjs';
function legacyFixture(t,{members=['bilibili-feed.json.gz','douyin-a.json.gz','xiaohongshu-b.json.gz']}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'growth-cleanup-legacy-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir='2026-10-01-07',releaseTag='growth-archive-2026-10-01',source=path.join(root,'source'),work=path.join(root,'work');
 fs.mkdirSync(path.join(source,dir),{recursive:true});fs.mkdirSync(path.join(root,'assets'));fs.mkdirSync(work);
 const files=members.map((name,i)=>{const b=gzipSync(JSON.stringify({items:Array.from({length:i},(_,n)=>({id:`fixture-${n}`}))}));
  fs.writeFileSync(path.join(source,dir,name),b);return {path:name,bytes:b.length,sha256:sha(b),items:i};});
 const bundle=path.join(root,'bundle.tar.gz');execFileSync('tar',['-czf',bundle,'-C',source,dir],{env:{...process.env,COPYFILE_DISABLE:'1'}});
 const archive=fs.readFileSync(bundle),archiveName=`archive-${dir}.tar.gz`,remote=new Map([[archiveName,archive]]);
 // 与旧公开仓清单同形：恰好五个键，键序与缩进照旧发布端。
 const manifest={schemaVersion:1,dir,sourceFingerprint:sha('legacy-fixture'),archive:{assetName:archiveName,bytes:archive.length,sha256:sha(archive)},
  parts:[{assetName:archiveName,bytes:archive.length,sha256:sha(archive),index:0}]};
 const name=`archive-${dir}.manifest.json`,raw=Buffer.from(JSON.stringify(manifest,null,2));remote.set(name,raw);fs.writeFileSync(path.join(root,'assets',name),raw);
 fs.writeFileSync(path.join(root,'offload-manifest.json'),JSON.stringify({schemaVersion:3,batchId:'78-1',archives:[{dir,releaseTag,sourceFingerprint:manifest.sourceFingerprint}]}));
 fs.writeFileSync(path.join(root,'publication-result.json'),JSON.stringify({batchId:'78-1',reused:[{dir,releaseTag}]}));
 const calls=[],downloads=[];
 // 元数据（私有仓 API）与下载字节分开注入：可模拟「元数据仍对、下载到的字节不对」。
 let metadata=()=>[...remote].map(([n,b])=>({name:n,state:'uploaded',size:b.length,digest:`sha256:${sha(b)}`}));
 const gh=args=>{calls.push(args);if(args[0]==='repo')return JSON.stringify({nameWithOwner:'gabrieltan0506-prog/mvstudiopro-growth-data',isPrivate:true});
  assert.equal(args[0],'api');if(args.at(-1).endsWith('releases?per_page=100'))return JSON.stringify([[{tag_name:releaseTag,id:2}]]);
  return JSON.stringify([metadata()]);};
 const fetchAsset=async(tag,asset)=>{assert.equal(tag,releaseTag);downloads.push(asset);return remote.has(asset)?new Response(remote.get(asset)):new Response(null,{status:404});};
 const markerRestore=()=>({dir,releaseTag,manifestSha256:sha(raw),archiveSha256:sha(archive),manifestBase64:raw.toString('base64'),manifest,
  inventory:[...files].sort((a,b)=>a.path<b.path?-1:1)});
 return {root,source,dir,releaseTag,files,manifest,raw,archive,archiveName,remote,gh,calls,downloads,fetchAsset,work,markerRestore,
  setMetadata:fn=>{metadata=fn;},options:{root,cacheRoot:path.join(root,'cache'),allowRemoteDownload:true,gh,fetchAsset,scope:'verified-archives'}};
}
const editReceipt=(receipt,change)=>{const copy=structuredClone(receipt);change(copy);return copy;};

test('旧版清单形状判定严格：多一键、少一键、多分件、修订 tag、带 inventory 键都不算旧版',t=>{
 const f=legacyFixture(t),m=f.manifest;
 assert.equal(isLegacyArchiveManifest(m,f.dir,f.releaseTag),true);
 assert.equal(isLegacyArchiveManifest({...m,inventory:f.files},f.dir,f.releaseTag),false);
 assert.equal(isLegacyArchiveManifest({...m,inventory:undefined},f.dir,f.releaseTag),false);
 assert.equal(isLegacyArchiveManifest({...m,note:'x'},f.dir,f.releaseTag),false);
 const {sourceFingerprint,...noFingerprint}=m;assert.equal(isLegacyArchiveManifest(noFingerprint,f.dir,f.releaseTag),false);
 assert.equal(isLegacyArchiveManifest(m,f.dir,`growth-archive-revision-${f.dir}-${'a'.repeat(64)}`),false);
 assert.equal(isLegacyArchiveManifest(m,f.dir,'growth-cold-store-latest'),false);
 assert.equal(isLegacyArchiveManifest({...m,archive:{...m.archive,extra:1}},f.dir,f.releaseTag),false);
 const half=Math.floor(f.archive.length/2);
 assert.equal(isLegacyArchiveManifest({...m,parts:[{assetName:`${f.archiveName}.part-0000`,bytes:half,sha256:sha(f.archive.subarray(0,half)),index:0},
  {assetName:`${f.archiveName}.part-0001`,bytes:f.archive.length-half,sha256:sha(f.archive.subarray(half)),index:1}]},f.dir,f.releaseTag),false);
});

test('旧版清单桶：下载整包核摘要、枚举成员推得明细后通过；同步核对缺整包明细时失败而非跳过',async t=>{
 const f=legacyFixture(t),result=await buildCleanupReceipt(f.options);
 assert.deepEqual(result.receipt.files.map(r=>r.path),f.files.map(r=>`archive/${f.dir}/${r.path}`));
 assert.equal(result.receipt.backup.restores[0].inventory.length,3);assert.equal(result.receipt.backup.restores[0].manifest.inventory,undefined);
 assert.throws(()=>verifyCleanupEvidence(result.receipt,f.gh),/cleanup_legacy_archive_unverified/);
 await assert.rejects(verifyCleanupEvidenceWithArchives(result.receipt,f.gh),/cleanup_legacy_archive_unverified/);
 f.downloads.length=0;
 const proof=await verifyCleanupEvidenceWithArchives(result.receipt,f.gh,{fetchAsset:f.fetchAsset,workRoot:f.work});
 assert.equal(proof.verified,true);assert.deepEqual(proof.files,result.receipt.files);
 assert.deepEqual(f.downloads,[f.archiveName]);assert.deepEqual(fs.readdirSync(f.work),[]);
 assert(!f.calls.some(a=>a[0]==='release'));
 // 由标记档（无 inventory 清单 + 当时还原明细）构造的回执同样通过。
 const derived=await deriveLegacyArchiveInventory({dir:f.dir,releaseTag:f.releaseTag,manifest:f.manifest,fetchAsset:f.fetchAsset,workRoot:f.work});
 assert.deepEqual(derived.inventory,f.markerRestore().inventory);assert.equal(derived.archiveSha256,sha(f.archive));
});

test('旧版清单桶：整包摘要不符报 cleanup_legacy_archive_sha256_mismatch、字节数不符报 size_mismatch，不留临时文件',async t=>{
 const f=legacyFixture(t),{receipt}=await buildCleanupReceipt(f.options);
 // 元数据仍是原整包，但实际下载到的字节被替换（同长度、末字节翻转）。
 const original=f.archive,bad=Buffer.from(original);bad[bad.length-1]^=1;
 f.setMetadata(()=>[...f.remote].map(([n,b])=>({name:n,state:'uploaded',size:b.length,digest:`sha256:${sha(b)}`})));
 const fetchBad=async(tag,asset)=>new Response(asset===f.archiveName?bad:f.remote.get(asset));
 await assert.rejects(verifyCleanupEvidenceWithArchives(receipt,f.gh,{fetchAsset:fetchBad,workRoot:f.work}),/cleanup_legacy_archive_sha256_mismatch/);
 const longer=Buffer.concat([original,Buffer.from('x')]);
 // 下载超过清单声明的大小：在写满之前即停，报字节数错误（不是摘要错误）；短了同样报字节数错误。
 await assert.rejects(verifyCleanupEvidenceWithArchives(receipt,f.gh,{fetchAsset:async()=>new Response(longer),workRoot:f.work}),/cleanup_legacy_archive_size_mismatch/);
 await assert.rejects(verifyCleanupEvidenceWithArchives(receipt,f.gh,{fetchAsset:async()=>new Response(original.subarray(1)),workRoot:f.work}),/cleanup_legacy_archive_size_mismatch/);
 await assert.rejects(verifyCleanupEvidenceWithArchives(receipt,f.gh,{fetchAsset:async()=>new Response(null,{status:404}),workRoot:f.work}),/cleanup_legacy_archive_download_failed:404/);
 assert.deepEqual(fs.readdirSync(f.work),[]);
 // 直接注入一份与清单整包摘要不符的推得明细，同步核对同样拒绝。
 const legacyArchives=new Map([[f.dir,{dir:f.dir,releaseTag:f.releaseTag,archiveSha256:'f'.repeat(64),bytes:original.length,inventory:f.markerRestore().inventory}]]);
 assert.throws(()=>verifyCleanupEvidence(receipt,f.gh,{legacyArchives}),/cleanup_legacy_archive_sha256_mismatch/);
});

test('旧版清单桶：成员条数不符报 cleanup_legacy_member_count_mismatch',async t=>{
 const f=legacyFixture(t),{receipt}=await buildCleanupReceipt(f.options),opts={fetchAsset:f.fetchAsset,workRoot:f.work};
 // 标记档少记一条 / 多记一条。
 await assert.rejects(verifyCleanupEvidenceWithArchives(editReceipt(receipt,r=>r.backup.restores[0].inventory.pop()),f.gh,opts),/cleanup_legacy_member_count_mismatch/);
 await assert.rejects(verifyCleanupEvidenceWithArchives(editReceipt(receipt,r=>r.backup.restores[0].inventory.push(
  {path:'douyin-extra.json.gz',bytes:10,sha256:'e'.repeat(64),items:0})),f.gh,opts),/cleanup_legacy_member_count_mismatch/);
 // 整包里多出一个标记档没有的成员（整包摘要、清单与元数据都一致地指向这个多成员整包）。
 const g=legacyFixture(t,{members:['bilibili-feed.json.gz','douyin-a.json.gz','xiaohongshu-b.json.gz','douyin-z.json.gz']});
 const {receipt:wide}=await buildCleanupReceipt(g.options);
 const narrowed=editReceipt(wide,r=>{r.backup.restores[0].inventory=r.backup.restores[0].inventory.filter(x=>x.path!=='douyin-z.json.gz');
  r.files=r.files.filter(x=>!x.path.endsWith('douyin-z.json.gz'));});
 await assert.rejects(verifyCleanupEvidenceWithArchives(narrowed,g.gh,{fetchAsset:g.fetchAsset,workRoot:g.work}),/cleanup_legacy_member_count_mismatch/);
});

test('旧版清单桶：成员摘要、字节数或路径不符报 cleanup_legacy_member_mismatch',async t=>{
 const f=legacyFixture(t),{receipt}=await buildCleanupReceipt(f.options),opts={fetchAsset:f.fetchAsset,workRoot:f.work};
 for(const change of [row=>{row.sha256='f'.repeat(64);},row=>{row.bytes+=1;},row=>{row.path='douyin-renamed.json.gz';},row=>{row.items+=1;}])
  await assert.rejects(verifyCleanupEvidenceWithArchives(editReceipt(receipt,r=>change(r.backup.restores[0].inventory[1])),f.gh,opts),/cleanup_legacy_member_mismatch/);
 assert.deepEqual(fs.readdirSync(f.work),[]);
});

test('新格式清单缺 inventory 仍按原错误失败，且不会去下载整包',async t=>{
 // 构建端：新格式（多分件）清单去掉 inventory → cleanup_manifest_inventory_required。
 const a=fixture(t),name=fs.readdirSync(path.join(a.root,'assets'))[0];
 const stripped=JSON.parse(fs.readFileSync(path.join(a.root,'assets',name)));delete stripped.inventory;
 const strippedRaw=Buffer.from(JSON.stringify(stripped));fs.writeFileSync(path.join(a.root,'assets',name),strippedRaw);a.remote.set(name,strippedRaw);
 await assert.rejects(buildCleanupReceipt(a.options),/cleanup_manifest_inventory_required/);
 // 核对端：已发布回执中的清单换成去掉 inventory 的版本（远端元数据也同步）→ 原错误 cleanup_restore_manifest_mismatch。
 const b=fixture(t),{receipt}=await buildCleanupReceipt(b.options);
 const forged=editReceipt(receipt,r=>{const p=r.backup.restores[0];delete p.manifest.inventory;
  const raw=Buffer.from(JSON.stringify(p.manifest));p.manifestBase64=raw.toString('base64');p.manifestSha256=sha(raw);
  const asset=r.backup.assets.find(x=>x.name.endsWith('.manifest.json'));asset.bytes=raw.length;asset.sha256=sha(raw);
  b.remote.set(asset.name,raw);});
 assert.throws(()=>verifyCleanupEvidence(forged,b.gh),/cleanup_restore_manifest_mismatch/);
 let downloads=0;
 await assert.rejects(verifyCleanupEvidenceWithArchives(forged,b.gh,{fetchAsset:async()=>{downloads++;return new Response('x');}}),/cleanup_restore_manifest_mismatch/);
 assert.equal(downloads,0);
 // 单件、五键但发在修订 tag 的清单不是旧版：同样按原错误失败、不下载。
 const c=legacyFixture(t),{receipt:legacy}=await buildCleanupReceipt(c.options);
 const revision=editReceipt(legacy,r=>{const tag=`growth-archive-revision-${c.dir}-${'a'.repeat(64)}`;r.backup.restores[0].releaseTag=tag;for(const x of r.backup.assets)x.releaseTag=tag;});
 const revisionGh=args=>args.at(-1).endsWith('releases?per_page=100')?JSON.stringify([[{tag_name:revision.backup.assets[0].releaseTag,id:2}]]):c.gh(args);
 await assert.rejects(verifyCleanupEvidenceWithArchives(revision,revisionGh,{fetchAsset:async()=>{downloads++;return new Response('x');}}),/cleanup_restore_manifest_mismatch/);
 assert.equal(downloads,0);
});

test('旧版清单桶：远端资产缺失时先按元数据原错误失败，不下载',async t=>{
 const f=legacyFixture(t),{receipt}=await buildCleanupReceipt(f.options);
 f.setMetadata(()=>[...f.remote].filter(([n])=>n!==f.archiveName).map(([n,b])=>({name:n,state:'uploaded',size:b.length,digest:`sha256:${sha(b)}`})));
 f.downloads.length=0;
 await assert.rejects(verifyCleanupEvidenceWithArchives(receipt,f.gh,{fetchAsset:f.fetchAsset,workRoot:f.work}),/cleanup_remote_asset_changed/);
 assert.deepEqual(f.downloads,[]);
});

test('Fly 核对旧版清单桶：只经私有仓发布 API 下载整包，凭证不外带，成功后无临时文件',async t=>{
 const f=legacyFixture(t),{receipt}=await buildCleanupReceipt(f.options);
 const {verifyCleanupEvidenceOnFly}=await import('./growth-archive-cleanup.mjs');
 const repository=receipt.repository,ids=new Map([...f.remote.keys()].map((n,i)=>[n,100+i])),calls=[];
 const env={FLY_APP_NAME:'fixture',GROWTH_BACKUP_REPOSITORY:repository,GROWTH_BACKUP_GITHUB_TOKEN:'test-token'};
 const fetchImpl=async(url,options)=>{
  const u=new URL(url);calls.push(u.origin+u.pathname);
  if(u.origin==='https://storage.example'){assert.equal(new Headers(options.headers).get('authorization'),null);return new Response(f.archive);}
  assert.equal(u.origin,'https://api.github.com');assert.equal(new Headers(options.headers).get('authorization'),'Bearer test-token');
  if(u.pathname===`/repos/${repository}`)return Response.json({private:true,full_name:repository});
  if(u.pathname.endsWith(`/releases/tags/${f.releaseTag}`))return Response.json({id:2,tag_name:f.releaseTag,assets:[...ids].map(([name,id])=>({name,id,state:'uploaded'}))});
  if(u.pathname.endsWith('/releases/2/assets'))return Response.json([...f.remote].map(([name,b])=>({name,state:'uploaded',size:b.length,digest:`sha256:${sha(b)}`})));
  if(u.pathname.endsWith(`/releases/assets/${ids.get(f.archiveName)}`)){assert.equal(new Headers(options.headers).get('accept'),'application/octet-stream');
   return new Response(null,{status:302,headers:{location:'https://storage.example/blob'}});}
  throw Error('unexpected '+url);
 };
 const proof=await verifyCleanupEvidenceOnFly(receipt,{env,fetchImpl,workRoot:f.work});
 assert.equal(proof.verified,true);assert.deepEqual(fs.readdirSync(f.work),[]);
 assert(calls.includes('https://storage.example/blob'));
 assert(!calls.some(c=>c.includes(`/assets/${ids.get(`archive-${f.dir}.manifest.json`)}`)),'清单只用回执里的原字节，不重新下载');
});

test('旧标记档（旧版清单）桶：经整包核对后逐文件退役剩余来源；仅同步元数据核对时失败且来源全留',async t=>{
 const f=legacyFixture(t),store=path.join(f.root,'store'),receipts=path.join(f.root,'receipts');
 for(const d of [f.dir,'2026-10-02-00','2026-10-03-00'])fs.mkdirSync(path.join(store,'archive',d),{recursive:true});
 // 旧B站退役已删B站成员；剩余为其他平台来源。
 for(const row of f.files.slice(1))fs.copyFileSync(path.join(f.source,f.dir,row.path),path.join(store,'archive',f.dir,row.path));
 fs.mkdirSync(path.join(store,'.growth-archive-retired'));
 const marker={schemaVersion:1,dir:f.dir,platform:'bilibili',receiptSha256:'b'.repeat(64),restore:f.markerRestore(),createdAt:'2026-10-07T00:00:00.000Z'};
 fs.writeFileSync(path.join(store,'.growth-archive-retired',`${f.dir}.json`),JSON.stringify(marker));
 const request={schemaVersion:1,mode:'legacy-retired-markers',batchId:'91-1'},repository='gabrieltan0506-prog/mvstudiopro-growth-data';
 const kept=()=>f.files.slice(1).every(row=>fs.existsSync(path.join(store,'archive',f.dir,row.path)));
 const failed=await retireLegacyMarkedArchives(request,{root:store,receiptsRoot:receipts,repository,verifyEvidence:receipt=>verifyCleanupEvidence(receipt,f.gh)});
 assert.equal(failed.completed,false);assert.equal(failed.buckets[0].state,'failed');assert.match(failed.buckets[0].error,/cleanup_legacy_archive_unverified/);assert(kept());
 const done=await retireLegacyMarkedArchives(request,{root:store,receiptsRoot:receipts,repository,
  verifyEvidence:receipt=>verifyCleanupEvidenceWithArchives(receipt,f.gh,{fetchAsset:f.fetchAsset,workRoot:f.work})});
 assert.equal(done.completed,true,JSON.stringify(done));assert.equal(done.buckets[0].state,'retired');assert.equal(done.buckets[0].removedFiles,2);
 assert(!f.files.slice(1).some(row=>fs.existsSync(path.join(store,'archive',f.dir,row.path))));
 const upgraded=JSON.parse(fs.readFileSync(path.join(store,'.growth-archive-retired',`${f.dir}.json`),'utf8'));
 assert.equal(upgraded.platform,'verified-archives');assert.deepEqual(upgraded.restore,marker.restore);
 assert.deepEqual(fs.readdirSync(f.work),[]);
});

// ── 加固：验证器与还原器（GNU tar）解读不一致、解压炸弹、超时、键序 ──
// 夹具为自造 tar 头与合成 JSON；不访问网络、不含真实数据。
const craftTar=`
import gzip, io, json, sys, tarfile
kind, D, out = sys.argv[1], sys.argv[2], sys.argv[3]
def payload(n): return gzip.compress(json.dumps({"items": list(range(n))}).encode(), mtime=0)
def pad(b): return b + b"\\0" * ((512 - len(b) % 512) % 512)
def rec(k, v):
    body = " %s=%s\\n" % (k, v); n = len(body)
    while True:
        s = "%d%s" % (n, body)
        if len(s) == n: return s.encode()
        n = len(s)
def ti(name, size, kind=tarfile.REGTYPE):
    t = tarfile.TarInfo(name); t.size = size; t.mtime = 0; t.type = kind; return t
o = io.BytesIO(); d = payload(2)
if kind == "longname-pax":
    # GNU L 长名记录之后紧跟同一成员的 pax path：Python tarfile 取 L 名，GNU tar 取 pax 名。
    ln = (D + "/douyin-fromL.json.gz").encode() + b"\\0"
    o.write(ti("././@LongLink", len(ln), tarfile.GNUTYPE_LONGNAME).tobuf(tarfile.GNU_FORMAT)); o.write(pad(ln))
    px = rec("path", D + "/douyin-fromPax.json.gz")
    o.write(ti("PaxHeader", len(px), tarfile.XHDTYPE).tobuf(tarfile.USTAR_FORMAT)); o.write(pad(px))
    o.write(ti(D + "/douyin-fromName.json.gz", len(d)).tobuf(tarfile.USTAR_FORMAT)); o.write(pad(d))
elif kind == "regular-slash":
    # 普通文件（类型 0）原始名以 / 结尾：旧验证器去斜杠当文件列出，GNU tar 不产生该文件。
    o.write(ti(D + "/douyin-a.json.gz/", len(d)).tobuf(tarfile.GNU_FORMAT)); o.write(pad(d))
elif kind == "bomb":
    big = gzip.compress(b'{"items":[' + b" " * 300000 + b"]}", mtime=0)
    o.write(ti(D + "/douyin-bomb.json.gz", len(big)).tobuf(tarfile.GNU_FORMAT)); o.write(pad(big))
o.write(b"\\0" * 1024)
open(out, "wb").write(gzip.compress(o.getvalue(), mtime=0))
`;
function craftedLegacy(t,kind){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'growth-cleanup-crafted-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir='2026-10-01-07',releaseTag='growth-archive-2026-10-01',work=path.join(root,'work'),bundle=path.join(root,'bundle.tar.gz');
 fs.mkdirSync(work);execFileSync('python3',['-I','-c',craftTar,kind,dir,bundle]);
 const archive=fs.readFileSync(bundle),archiveName=`archive-${dir}.tar.gz`;
 const manifest={schemaVersion:1,dir,sourceFingerprint:sha('crafted'),archive:{assetName:archiveName,bytes:archive.length,sha256:sha(archive)},
  parts:[{assetName:archiveName,bytes:archive.length,sha256:sha(archive),index:0}]};
 return {dir,releaseTag,manifest,archive,work,bundle,root,fetchAsset:async()=>new Response(archive)};
}
const derive=(f,extra={})=>deriveLegacyArchiveInventory({dir:f.dir,releaseTag:f.releaseTag,manifest:f.manifest,fetchAsset:f.fetchAsset,workRoot:f.work,...extra});

test('加固：GNU 长名 + pax path 同一成员——验证器与 GNU tar 解读不同，真实解包核对失败（不再假通过）',async t=>{
 const f=craftedLegacy(t,'longname-pax');
 // 验证器本身仍按 L 名列出，正是旧版的假通过来源；现在必须由真实解包拒绝。
 const listed=JSON.parse(execFileSync('python3',[fileURLToPath(new URL('./validate-growth-archive.py',import.meta.url)),f.dir,f.bundle],{encoding:'utf8'}));
 assert.deepEqual(listed.inventory.map(r=>r.path),['douyin-fromL.json.gz']);
 await assert.rejects(derive(f),/cleanup_legacy_archive_restore_mismatch/);
 assert.deepEqual(fs.readdirSync(f.work),[]);
});

test('加固：普通文件名以 / 结尾——验证器拒绝；即便验证器漏判，真实解包核对同样失败',async t=>{
 const f=craftedLegacy(t,'regular-slash');
 await assert.rejects(derive(f),/cleanup_legacy_archive_members_invalid/);
 assert.deepEqual(fs.readdirSync(f.work),[]);
 // 直接用旧验证器会给出的明细做解包核对：GNU tar 不产生该文件 → restore_mismatch。
 const tarBytes=zlib.gunzipSync(f.archive),body=tarBytes.subarray(512,512+Number.parseInt(tarBytes.subarray(124,136).toString().replace(/\0.*$/,'').trim(),8));
 assert(body.length>0);
 const staleInventory=[{path:'douyin-a.json.gz',bytes:body.length,sha256:sha(body),items:2}];
 await assert.rejects(proveLegacyArchiveRestorable({file:f.bundle,dir:f.dir,inventory:staleInventory,workDir:f.work}),/cleanup_legacy_archive_restore_mismatch/);
 assert.deepEqual(fs.readdirSync(f.work),[]);
});

test('加固：解压后超过上限的成员在上限处失败并报 too_large，临时目录清空',async t=>{
 const f=craftedLegacy(t,'bomb');
 await assert.rejects(derive(f,{limits:{...LEGACY_ARCHIVE_LIMITS,jsonBytes:64*1024}}),/cleanup_legacy_archive_too_large:json/);
 await assert.rejects(derive(f,{limits:{...LEGACY_ARCHIVE_LIMITS,memberBytes:256}}),/cleanup_legacy_archive_too_large:member/);
 await assert.rejects(derive(f,{limits:{...LEGACY_ARCHIVE_LIMITS,streamBytes:1024}}),/cleanup_legacy_archive_too_large:stream/);
 assert.deepEqual(fs.readdirSync(f.work),[]);
 // 默认上限下同一夹具（解压约 300 KB）正常通过，说明上限不误伤小包。
 assert.equal((await derive(f)).inventory.length,1);
 // 解包一步也受单文件字节上限约束（内核 RLIMIT_FSIZE）：超限即失败而非写满磁盘。
 const g=legacyFixture(t),bundle=path.join(g.root,'bundle.tar.gz');
 await assert.rejects(proveLegacyArchiveRestorable({file:bundle,dir:g.dir,inventory:g.files,workDir:g.work,limits:{...LEGACY_ARCHIVE_LIMITS,memberBytes:8}}),
  /cleanup_legacy_archive_too_large:extract/);
 await proveLegacyArchiveRestorable({file:bundle,dir:g.dir,inventory:g.files,workDir:g.work});
 assert.deepEqual(fs.readdirSync(g.work),[]);
});

test('加固：验证器与解包各有超时，超时报独立错误码且不留临时文件',async t=>{
 const f=legacyFixture(t);
 await assert.rejects(derive(f,{timeouts:{...LEGACY_ARCHIVE_TIMEOUTS,validateMs:1}}),/cleanup_legacy_archive_validate_timeout/);
 assert.deepEqual(fs.readdirSync(f.work),[]);
 await assert.rejects(derive(f,{timeouts:{...LEGACY_ARCHIVE_TIMEOUTS,extractMs:1}}),/cleanup_legacy_archive_extract_timeout/);
 assert.deepEqual(fs.readdirSync(f.work),[]);
 // 调用方取消仍按取消处理，不被误报为超时。
 const controller=new AbortController();controller.abort(Error('cancelled-by-caller'));
 await assert.rejects(derive(f,{signal:controller.signal}),/cancelled-by-caller/);
 assert.equal((await derive(f)).inventory.length,3);
 assert.deepEqual(fs.readdirSync(f.work),[]);
});

test('加固：标记档明细键序不同仍通过；多键、少键、类型不对照旧失败',async t=>{
 const f=legacyFixture(t),{receipt}=await buildCleanupReceipt(f.options),opts={fetchAsset:f.fetchAsset,workRoot:f.work};
 const reorder=row=>({items:row.items,sha256:row.sha256,bytes:row.bytes,path:row.path});
 const reordered=editReceipt(receipt,r=>{r.backup.restores[0].inventory=r.backup.restores[0].inventory.map(reorder).reverse();});
 assert.equal((await verifyCleanupEvidenceWithArchives(reordered,f.gh,opts)).verified,true);
 for(const change of [row=>{row.extra=1;},row=>{delete row.items;},row=>{row.bytes=String(row.bytes);},row=>{row.items=String(row.items);},
   row=>{row.sha256=row.sha256.toUpperCase();},row=>{row.items=null;}])
  await assert.rejects(verifyCleanupEvidenceWithArchives(editReceipt(reordered,r=>change(r.backup.restores[0].inventory[0])),f.gh,opts),/cleanup_legacy_member_mismatch/);
 // 逐字段比较函数本身：重复路径、空表与非数组都不算一致。
 const rows=f.markerRestore().inventory;
 assert.equal(sameLegacyInventory(rows.map(reorder),rows),true);
 assert.equal(sameLegacyInventory([rows[0],rows[0],rows[2]],[rows[0],rows[0],rows[2]]),false);
 assert.equal(sameLegacyInventory({},rows),false);
 assert.equal(sameLegacyInventory(rows,rows.slice(1)),false);
 assert.deepEqual(fs.readdirSync(f.work),[]);
});
