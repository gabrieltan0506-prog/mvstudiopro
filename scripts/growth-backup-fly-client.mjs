// runner 只转发数据；GitHub 凭证在指定 Fly 进程内使用，不进入 runner。
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const source=()=>fs.readFileSync(new URL('./growth-backup-fly-gateway.mjs',import.meta.url),'utf8');
export function decodeBackupCommand(args,repository) {
 const request={repository},scoped=[...args];
 const flag=k=>{const i=scoped.indexOf(k);return i<0?undefined:scoped[i+1];};
 if(scoped[0]==='repo'&&scoped[1]==='view'&&scoped[2]===repository)return {...request,operation:'repo'};
 if(scoped[0]==='api'&&!scoped.includes('-X')&&!scoped.includes('--method'))return {...request,operation:'api',endpoint:scoped.at(-1),paginate:scoped.includes('--paginate')};
 if(scoped[0]!=='release'||flag('--repo')!==repository)throw Error('backup_fly_command_scope');
 request.tag=scoped[2];
 if(scoped[1]==='create')return {...request,operation:'create',title:flag('--title')||request.tag,notes:flag('--notes')||''};
 if(scoped[1]==='download'&&flag('--pattern')==='archive-*.manifest.json')return {...request,operation:'manifests',directory:flag('--dir')};
 if(scoped[1]==='upload') {
  const [file,label]=scoped[3].split('#');const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink())throw Error('backup_fly_upload_file');
  const hash=createHash('sha256'),fd=fs.openSync(file,'r'),buffer=Buffer.alloc(1024*1024);try{let n;while((n=fs.readSync(fd,buffer,0,buffer.length,null)))hash.update(buffer.subarray(0,n));}finally{fs.closeSync(fd);}
  return {...request,operation:'upload',file,name:path.basename(file),label:label||'',bytes:st.size,sha256:hash.digest('hex'),replace:scoped.includes('--clobber')};
 }throw Error('backup_fly_command_invalid');
}
// 1110：Fly 接口偶发断线（如 `Error: get app: ... stream error ... INTERNAL_ERROR`）发生在 flyctl 连上机器之前，
// 远端命令根本没执行，重试安全；连上之后的失败一律不重试（避免重复写入），照旧整次判失败。
export const FLY_PRE_CONNECT_ERROR=/Error: (get app|get machine|failed to connect|could not (find|resolve|connect))|dial tcp|TLS handshake timeout|api\.machines\.dev/i;
// 1203：Fly API 返回 5xx 错误页（Rails 默认页「This file lives in public/500.html」），flyctl 把整页 HTML 打到 stderr。
// flyctl（v0.5.25 与 master 源码 internal/command/ssh：get app → 选机 → 签发一次性 SSH 证书，全部在打印
// 「Connecting to …」与建立 SSH 连接之前）只在这些 API 调用里会拿到这种页面；未出现「Connecting to」即远端命令未执行。
export const FLY_API_SERVER_ERROR=/This file lives in public\/5\d\d\.html|We're sorry, but something went wrong|\b50[0234] (Internal Server Error|Bad Gateway|Service Unavailable|Gateway Time-?out)\b/i;
// 远端网关（Fly 内）自己打印并以退出码 1 结束的 GitHub 暂时性错误：进程已自行结束，不会残留写入。
export const GATEWAY_TRANSIENT_ERROR=/(^|\n)(backup_gateway_(upload_)?http_(5\d\d|429)|fetch failed|The operation was aborted due to timeout|TimeoutError[^\n]*)\r?(\n|$)/;
const READ_ONLY_OPERATIONS=new Set(['repo','api','manifests']);
/**
 * 失败分类（只看 flyctl 的退出方式与输出，不看凭证）：
 * - fly_preconnect_network / fly_api_5xx：未打印「Connecting to」，远端命令未执行 → 任何操作都可重试。
 * - github_transient：已连上，远端网关自行打印 GitHub 5xx/429/网络/超时错误后退出 → 只读操作可直接重试；
 *   写操作（建 Release、上传）结果不明，不在此重试，由调用方先重新列出远端状态再对账（见 growth-backup-generation）。
 * - 其余（连上后被我方超时杀掉、连上后无网关错误的会话中断、业务错误、鉴权等）→ 不重试，照旧失败。
 */
export function classifyFlyFailure(error) {
 if(error?.status===undefined)return {kind:'local',retry:'none'};
 const stderr=String(error.stderr||''),connected=/Connecting to /.test(String(error.stdout||'')+stderr);
 // 被我方超时或信号终止：连上之后远端可能仍在执行，结果不明 → 不重试；连上之前与普通退出同样按内容判。
 if(connected&&(error.status===null||error.signal))return {kind:'killed_after_connect',retry:'none'};
 if(!connected) {
  if(FLY_PRE_CONNECT_ERROR.test(stderr))return {kind:'fly_preconnect_network',retry:'any'};
  if(FLY_API_SERVER_ERROR.test(stderr))return {kind:'fly_api_5xx',retry:'any'};
  return {kind:'fly_preconnect_other',retry:'none'};
 }
 if(GATEWAY_TRANSIENT_ERROR.test(stderr))return {kind:'github_transient',retry:'read'};
 return {kind:'remote_failed',retry:'none'};
}
export function isFlyPreConnectFailure(error){return classifyFlyFailure(error).retry==='any';}
// 日志只给分类与最后几行短文本；HTML 错误页不整页转储。
export function summarizeFlyFailure(error) {
 const stderr=String(error?.stderr||'');
 if(/<html|<!DOCTYPE html|This file lives in public\//i.test(stderr)) {
  const status=/public\/(\d{3})\.html/.exec(stderr)?.[1]||/\((\d{3})\)<\/title>/.exec(stderr)?.[1]||'5xx';
  const before=stderr.slice(0,stderr.search(/<!DOCTYPE html|<html/i)).split('\n').map(l=>l.trim()).filter(Boolean).pop()||'';
  return `${before.slice(0,160)}${before?' ':''}[fly_api_html_error_page:${status}]`;
 }
 const lines=stderr.split('\n').map(l=>l.trim()).filter(Boolean);
 return lines.slice(-3).join(' | ').slice(-400);
}
const sleepSync=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
export function runBackupViaFly(args,{env=process.env,execute=execFileSync,attempts=3,backoffMs=20000,sleep=sleepSync}={}) {
 const repo=env.GROWTH_BACKUP_REPOSITORY||'gabrieltan0506-prog/mvstudiopro-growth-data';
 if(!/^[a-f0-9]+$/.test(env.FLY_MACHINE_ID||'')||!env.FLY_API_TOKEN)throw Error('backup_fly_target_required');
 const request=decodeBackupCommand(args,repo),{file,directory,...wire}=request;
 const moduleUrl='data:text/javascript;base64,'+Buffer.from(source()).toString('base64');
 const js=`import(${JSON.stringify(moduleUrl)}).then(m=>m.main(${JSON.stringify(wire)}))`;
 const encoded=Buffer.from(js).toString('base64');
 const command=`node --input-type=module -e 'eval(Buffer.from("${encoded}","base64").toString())'`;
 let fd;try {
  let raw;
  for(let attempt=1;;attempt++){
   if(file)fd=fs.openSync(file,'r');
   try{raw=execute('flyctl',['ssh','console','-a','mvstudiopro','--machine',env.FLY_MACHINE_ID,'-C',command],{env,encoding:'utf8',stdio:[fd??'ignore','pipe','pipe'],maxBuffer:32*1024*1024,timeout:600000});break;}
   catch(error){
    const failure=classifyFlyFailure(error);
    const retryable=failure.retry==='any'||(failure.retry==='read'&&READ_ONLY_OPERATIONS.has(request.operation));
    if(attempt>=attempts||!retryable)throw error;
    process.stderr.write(`backup_fly_retry:${attempt}/${attempts}:${request.operation}:${failure.kind}:${summarizeFlyFailure(error).slice(0,200)}\n`);
    sleep(backoffMs*attempt);
   }finally{if(fd!==undefined){fs.closeSync(fd);fd=undefined;}}
  }
  const result=JSON.parse(raw);
  if(request.operation==='manifests') {
   for(const item of result){if(!/^archive-\d{4}-\d{2}-\d{2}(?:-\d{2})?\.manifest\.json$/.test(item.name))throw Error('backup_fly_manifest_name');fs.writeFileSync(path.join(directory,item.name),Buffer.from(item.base64,'base64'),{flag:'wx'});}return '';
  }return JSON.stringify(result);
 }catch(error){
  if(error.status===undefined)throw error;
  const failure=classifyFlyFailure(error);
  throw Object.assign(Error(`backup_fly_command_failed:${failure.kind}:${request.operation}:${summarizeFlyFailure(error)}`),
   {flyFailureKind:failure.kind,flyOperation:request.operation});
 }
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
