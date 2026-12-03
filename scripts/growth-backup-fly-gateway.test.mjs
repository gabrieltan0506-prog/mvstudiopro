import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {executeBackupRequest} from './growth-backup-fly-gateway.mjs';
import {decodeBackupCommand,runBackupViaFly} from './growth-backup-fly-client.mjs';
const repository='test-owner/private-backup',env={FLY_APP_NAME:'test',GROWTH_BACKUP_REPOSITORY:repository,GROWTH_BACKUP_GITHUB_TOKEN:'test-key'};
const hash=b=>createHash('sha256').update(b).digest('hex');
function fixture({isPrivate=true,existing=[]}={}) {
 const calls=[];
 const fetchImpl=async(url,init)=>{calls.push({url,init});assert.equal(init.headers.Authorization,'Bearer test-key');
  if(url===`https://api.github.com/repos/${repository}`)return Response.json({full_name:repository,private:isPrivate});
  if(url.includes('/releases/tags/'))return Response.json({id:1,tag_name:'growth-archive-test'});
  if(url.includes('/assets?per_page'))return Response.json(existing);
  if(init.method==='DELETE')return new Response(null,{status:204});
  if(url.startsWith('https://uploads.github.com/')){const b=[];for await(const c of init.body)b.push(c);const raw=Buffer.concat(b);return Response.json({name:new URL(url).searchParams.get('name'),size:raw.length,digest:`sha256:${hash(raw)}`,state:'uploaded'});}
  if(init.method==='POST')return Response.json({id:1});
  if(url.includes('/releases?'))return Response.json([{id:1}]);
  throw Error('unexpected test url '+url);
 };return {calls,fetchImpl};
}
test('没有Fly服务端令牌时零网络失败',async()=>{let n=0;await assert.rejects(executeBackupRequest({repository,operation:'repo'},{env:{},fetchImpl:()=>n++}),/credentials/);assert.equal(n,0);});
test('公开仓拒绝写入；跨仓请求零网络拒绝',async()=>{const f=fixture({isPrivate:false});await assert.rejects(executeBackupRequest({repository,operation:'create',tag:'growth-archive-test',title:'t',notes:''},{env,...f}),/private_repository/);assert.equal(f.calls.length,1);await assert.rejects(executeBackupRequest({repository:'other/repo',operation:'repo'},{env,...f}),/credentials/);assert.equal(f.calls.length,1);});
test('metadata分页返回gh兼容结构',async()=>{const f=fixture();assert.deepEqual(await executeBackupRequest({repository,operation:'api',endpoint:`repos/${repository}/releases?per_page=100`,paginate:true},{env,...f}),[[{id:1}]]);});
test('任意API或删除普通附件被拒绝',async()=>{const f=fixture();await assert.rejects(executeBackupRequest({repository,operation:'api',endpoint:`repos/${repository}/issues`},{env,...f}),/scope/);await assert.rejects(executeBackupRequest({repository,operation:'upload',name:'archive.tar.gz',bytes:1,sha256:hash('x'),replace:true},{env,...f}),/upload_invalid/);assert(f.calls.every(c=>!c.init.method));});
test('真实流上传先校验内容，坏流零写入',async()=>{const f=fixture(),raw=Buffer.from('synthetic archive content'),r={repository,operation:'upload',tag:'growth-archive-test',name:'archive.tar.gz',bytes:raw.length,sha256:hash(raw)};const result=await executeBackupRequest(r,{env,...f,input:Readable.from([raw])});assert.equal(result.digest,`sha256:${hash(raw)}`);const g=fixture();await assert.rejects(executeBackupRequest(r,{env,...g,input:Readable.from([Buffer.alloc(raw.length)])}),/digest/);assert(g.calls.every(c=>!c.init.method));});
test('同名普通附件不覆盖，指针校验后才替换',async()=>{const raw=Buffer.from('{}'),f=fixture({existing:[{id:9,name:'growth-backup-latest.json'}]});await executeBackupRequest({repository,operation:'upload',tag:'growth-archive-test',name:'growth-backup-latest.json',label:'generation:1-1',bytes:2,sha256:hash(raw),replace:true},{env,...f,input:Readable.from([raw])});assert.equal(f.calls.filter(c=>c.init.method==='DELETE').length,1);const g=fixture({existing:[{id:8,name:'archive.tar.gz'}]});await assert.rejects(executeBackupRequest({repository,operation:'upload',tag:'growth-archive-test',name:'archive.tar.gz',bytes:2,sha256:hash(raw)},{env,...g,input:Readable.from([raw])}),/immutable_conflict/);});
test('客户端以文件fd传输；label不会被误当成资产名；不传GitHub令牌',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fly-client-test-'));try{const file=path.join(dir,'growth-backup-latest.json');fs.writeFileSync(file,'{}');const args=['release','upload','growth-archive-test',file+'#generation:1-1','--clobber','--repo',repository];assert.equal(decodeBackupCommand(args,repository).name,'growth-backup-latest.json');const result=runBackupViaFly(args,{env:{GROWTH_BACKUP_REPOSITORY:repository,FLY_MACHINE_ID:'abc123',FLY_API_TOKEN:'test-fly'},execute:(bin,argv,options)=>{assert.equal(bin,'flyctl');assert.equal(argv[argv.indexOf('--machine')+1],'abc123');assert.equal(typeof options.stdio[0],'number');assert(!JSON.stringify(argv).includes('test-key'));return '{}';}});assert.equal(result,'{}');}finally{fs.rmSync(dir,{recursive:true});}});
test('两workflow不再要求GitHub备份令牌复制到Actions',()=>{for(const name of ['growth-backup','growth-archive-offload']){const text=fs.readFileSync(new URL(`../.github/workflows/${name}.yml`,import.meta.url),'utf8');assert(!text.includes('secrets.GROWTH_BACKUP_GITHUB_TOKEN'));assert(text.includes('GROWTH_BACKUP_TRANSPORT: fly'));assert(text.indexOf('Resolve production app machine')<text.indexOf('Require authorized private backup target'));}});
test('直接本机GitHub令牌不能替代Fly转发',async()=>{const old=process.env.GH_TOKEN,route=process.env.GROWTH_BACKUP_TRANSPORT;try{process.env.GH_TOKEN='test-key';delete process.env.GROWTH_BACKUP_TRANSPORT;const {runBackupGh}=await import('./growth-backup-target.mjs');assert.throws(()=>runBackupGh(['repo','view',repository]),/server_transport_required/);}finally{if(old===undefined)delete process.env.GH_TOKEN;else process.env.GH_TOKEN=old;if(route===undefined)delete process.env.GROWTH_BACKUP_TRANSPORT;else process.env.GROWTH_BACKUP_TRANSPORT=route;}});

test('最小实跑限定已筛选单桶，不能带入最新桶或路径穿越',async()=>{
 const {selectProbeSnapshot}=await import('./growth-archive-plan.mjs');
 const snapshot='2026-10-01-00\tabc\t12\n2026-10-02-00\tdef\t34\n';
 assert.equal(selectProbeSnapshot(snapshot,'2026-10-01-00'),'2026-10-01-00\tabc\t12\n');
 assert.equal(selectProbeSnapshot(snapshot,''),snapshot);
 assert.throws(()=>selectProbeSnapshot(snapshot,'2026-11-05-12'),/not_eligible/);
 assert.throws(()=>selectProbeSnapshot(snapshot,'../data'),/invalid/);
});
test('工作流env映射没有重复键',()=>{for(const name of ['growth-backup','growth-archive-offload']){const lines=fs.readFileSync(new URL(`../.github/workflows/${name}.yml`,import.meta.url),'utf8').split('\n');for(let i=0;i<lines.length;i++){const match=/^(\s*)env:\s*$/.exec(lines[i]);if(!match)continue;const keys=new Set();for(let j=i+1;j<lines.length;j++){if(!lines[j].trim())continue;const indentation=lines[j].match(/^\s*/)[0].length;if(indentation<=match[1].length)break;const key=/^\s*([A-Z_][A-Z_0-9]*):/.exec(lines[j])?.[1];if(key){assert(!keys.has(key),`${name}: duplicate ${key}`);keys.add(key);}}}}});
test('manifest跨域下载不携带GitHub凭证且校验原始字节',async()=>{
 const raw=Buffer.from('{"probe":"synthetic"}'),calls=[];
 const fetchImpl=async(url,init)=>{calls.push(url);
  if(url===`https://api.github.com/repos/${repository}`)return Response.json({full_name:repository,private:true});
  if(url.includes('/releases/tags/'))return Response.json({id:1,tag_name:'growth-archive-test'});
  if(url.includes('/assets?'))return Response.json([{id:2,name:'archive-2026-10-01-00.manifest.json',size:raw.length,digest:`sha256:${hash(raw)}`}]);
  if(url.endsWith('/assets/2'))return new Response(null,{status:302,headers:{location:'https://storage.example/probe'}});
  assert.equal(url,'https://storage.example/probe');assert.equal(init.headers.Authorization,undefined);return new Response(raw);
 };
 const result=await executeBackupRequest({repository,operation:'manifests',tag:'growth-archive-test'},{env,fetchImpl});
 assert.equal(Buffer.from(result[0].base64,'base64').toString(),raw.toString());assert.equal(calls.length,5);
});
test('release标签metadata读取保持协议兼容',async()=>{const f=fixture();const result=await executeBackupRequest({repository,operation:'api',endpoint:`repos/${repository}/releases/tags/growth-archive-test`},{env,...f});assert.equal(result.id,1);});
test('1110 Fly 接口连前断线可重试：重开文件fd、最多3次；连上后失败不重试',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fly-client-retry-'));
 try{
  const file=path.join(dir,'growth-backup-latest.json');fs.writeFileSync(file,'{}');
  const args=['release','upload','growth-archive-test',file,'--clobber','--repo',repository];
  const envX={GROWTH_BACKUP_REPOSITORY:repository,FLY_MACHINE_ID:'abc123',FLY_API_TOKEN:'test-fly'};
  const pre=()=>Object.assign(new Error('flyctl'),{status:1,stdout:'',stderr:'Error: get app: Get "https://api.machines.dev/v1/apps/mvstudiopro": stream error: stream ID 1; INTERNAL_ERROR; received from peer\n'});
  const post=()=>Object.assign(new Error('flyctl'),{status:1,stdout:'',stderr:'Connecting to fdaa:50::2...\nError: ssh shell: Process exited with status 1\n'});
  // 连前断线两次后成功
  let n=0,slept=[];const fds=[];
  const ok=runBackupViaFly(args,{env:envX,backoffMs:5,sleep:ms=>slept.push(ms),execute:(bin,argv,options)=>{fds.push(options.stdio[0]);assert.equal(typeof options.stdio[0],'number');if(++n<3)throw pre();return '{}';}});
  assert.equal(ok,'{}');assert.equal(n,3);assert.deepEqual(slept,[5,10]);
  // 连上之后失败：不重试
  let m=0;assert.throws(()=>runBackupViaFly(args,{env:envX,backoffMs:5,sleep:()=>{},execute:()=>{m++;throw post();}}),/backup_fly_command_failed/);assert.equal(m,1);
  // 连前断线三次：用尽后失败
  let k=0;assert.throws(()=>runBackupViaFly(args,{env:envX,backoffMs:5,sleep:()=>{},execute:()=>{k++;throw pre();}}),/backup_fly_command_failed:.*get app/s);assert.equal(k,3);
 }finally{fs.rmSync(dir,{recursive:true});}
});
test('1203 失败分类：Fly API 500 错误页（连前）可重试且日志不转储 HTML；连上后的 GitHub 暂时性错误只重试只读操作',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fly-client-classify-'));
 try{
  const file=path.join(dir,'archive.tar.gz');fs.writeFileSync(file,'x');
  const upload=['release','upload','growth-archive-test',file,'--repo',repository],read=['api',`repos/${repository}/releases?per_page=100`];
  const envX={GROWTH_BACKUP_REPOSITORY:repository,FLY_MACHINE_ID:'abc123',FLY_API_TOKEN:'test-fly'};
  const html='Error: create ssh certificate: <!DOCTYPE html>\n<html>\n<head>\n  <title>We\'re sorry, but something went wrong (500)</title>\n  <style>\n  .rails-default-error-page { border-left-color: #999; }\n  </style>\n</head>\n<body>\n  <!-- This file lives in public/500.html -->\n  <div class="dialog"><h1>We\'re sorry, but something went wrong.</h1></div>\n</body>\n</html>\n';
  const flyApi500=()=>Object.assign(new Error('flyctl'),{status:1,stdout:'',stderr:html});
  const github503=()=>Object.assign(new Error('flyctl'),{status:1,stdout:'',stderr:'Connecting to fdaa:50::2...\nbackup_gateway_http_503\nError: ssh shell: Process exited with status 1\n'});
  const fetchFailed=()=>Object.assign(new Error('flyctl'),{status:1,stdout:'',stderr:'Connecting to fdaa:50::2...\nfetch failed\n'});
  const killed=()=>Object.assign(new Error('flyctl'),{status:null,signal:'SIGTERM',stdout:'',stderr:'Connecting to fdaa:50::2...\n'});
  const notTransient=()=>Object.assign(new Error('flyctl'),{status:1,stdout:'',stderr:'Connecting to fdaa:50::2...\nbackup_gateway_immutable_conflict\n'});
  const run=(args,failures)=>{let n=0;const errors=[];const lines=[];const write=process.stderr.write;
   process.stderr.write=(chunk,...rest)=>{lines.push(String(chunk));return true;};
   try{return {result:runBackupViaFly(args,{env:envX,backoffMs:1,sleep:()=>{},execute:()=>{const f=failures[n++];if(f)throw f();return '{}';}}),n,lines};}
   catch(error){errors.push(error);return {error,n,lines};}finally{process.stderr.write=write;}};
  // 2026-12-03 run 47107307416：Fly API 500 页出现在连上之前 → 远端未执行，重试；重试日志不含 HTML。
  let r=run(upload,[flyApi500]);assert.equal(r.result,'{}');assert.equal(r.n,2);
  assert.match(r.lines.join(''),/backup_fly_retry:1\/3:upload:fly_api_5xx:.*\[fly_api_html_error_page:500\]/);assert(!/<html|border-left|DOCTYPE/i.test(r.lines.join('')));
  // 三次都失败：报错只有分类与短摘要，不整页转储 HTML。
  r=run(upload,[flyApi500,flyApi500,flyApi500]);assert.equal(r.n,3);
  assert.match(r.error.message,/^backup_fly_command_failed:fly_api_5xx:upload:Error: create ssh certificate: \[fly_api_html_error_page:500\]$/);
  assert.equal(r.error.flyFailureKind,'fly_api_5xx');assert(!/<|border|style/.test(r.error.message));
  // 2026-11-25 / 11-29：连上后网关报 GitHub 503 / fetch failed —— 只读操作重试，写操作不在此重试（交给发布端对账）。
  for(const failure of [github503,fetchFailed]) {
   r=run(read,[failure]);assert.equal(r.result,'{}');assert.equal(r.n,2);
   r=run(upload,[failure]);assert.equal(r.n,1);assert.equal(r.error.flyFailureKind,'github_transient');assert.equal(r.error.flyOperation,'upload');
  }
  // 连上之后被超时杀掉（远端可能仍在写）、网关业务错误：任何操作都不重试。
  for(const failure of [killed,notTransient]) for(const args of [read,upload]) {r=run(args,[failure]);assert.equal(r.n,1);assert(r.error);}
  assert.equal(run(read,[killed]).error.flyFailureKind,'killed_after_connect');
  assert.equal(run(read,[notTransient]).error.flyFailureKind,'remote_failed');
  // 连前但非暂时性（如凭证错误）不重试。
  r=run(upload,[()=>Object.assign(new Error('flyctl'),{status:1,stdout:'',stderr:'Error: You must be authenticated to view this.\n'})]);assert.equal(r.n,1);assert.equal(r.error.flyFailureKind,'fly_preconnect_other');
 }finally{fs.rmSync(dir,{recursive:true});}
});
test('1203 网关拒绝覆盖已存在的不可变附件（重试安全的前提）：同名即 immutable_conflict，零写入',async()=>{
 const raw=Buffer.from('synthetic'),g=fixture({existing:[{id:8,name:'archive.tar.gz',state:'uploaded',size:raw.length,digest:`sha256:${hash(raw)}`}]});
 await assert.rejects(executeBackupRequest({repository,operation:'upload',tag:'growth-archive-test',name:'archive.tar.gz',bytes:raw.length,sha256:hash(raw)},{env,...g,input:Readable.from([raw])}),/immutable_conflict/);
 assert(g.calls.every(c=>!c.init.method),'不发 DELETE/POST');
});
