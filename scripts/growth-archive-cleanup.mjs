// Build a deletion proposal only after an isolated restore of the exact published
// revision. This does not delete source data or authorize deletion.
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { restoreGrowthArchive, parseGrowthArchiveManifest } from '../shared/growthArchiveRestore.mjs';
import { createGrowthPrivateAssetFetch } from '../shared/growthPrivateAssetFetch.mjs';
import { privateGrowthBackupTarget, runBackupGh } from './growth-backup-target.mjs';
import { retirementScope } from './growth-archive-delete-verified.mjs';
const sha = raw => createHash('sha256').update(raw).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const dirPattern = /^\d{4}-\d{2}-\d{2}(?:-\d{2})?$/;
const tagPattern = /^growth-(?:cold-store|archive)-[A-Za-z0-9._-]+$/;
const canonical = files => JSON.stringify([...files].sort((a,b) => a.path.localeCompare(b.path,'en')));
export const cleanupEvidenceSha256 = receipt => sha(JSON.stringify(receipt));

/** Fly 内原生 metadata 读取；不依赖未安装的 gh，不输出或传回凭证。 */
export async function cleanupMetadataTransport(repository, tags, {env=process.env,fetchImpl=fetch,signal}={}) {
  const configured=env.GROWTH_BACKUP_REPOSITORY || 'gabrieltan0506-prog/mvstudiopro-growth-data';
  if (!env.FLY_APP_NAME || repository !== configured
      || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw Error('cleanup_fly_repository_required');
  const token=env.GROWTH_BACKUP_GITHUB_TOKEN;
  if (typeof token !== 'string' || !token.trim() || /[\r\n]/.test(token)) throw Error('cleanup_fly_token_required');
  const read=async suffix=>{
    const response=await fetchImpl(`https://api.github.com/repos/${repository}${suffix}`,{
      method:'GET',redirect:'error',signal:AbortSignal.any([...(signal ? [signal] : []),AbortSignal.timeout(30_000)]),
      headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
    });
    if(!response.ok)throw Error(`cleanup_metadata_http_${response.status}`);
    return response.json();
  };
  const info=await read('');
  if(info.private!==true || info.full_name?.toLowerCase()!==repository.toLowerCase())throw Error('cleanup_private_repository_required');
  const releases=[],inventories=new Map();
  for(const tag of new Set(tags)) {
    if(!tagPattern.test(tag))throw Error('cleanup_release_tag_invalid');
    const release=await read(`/releases/tags/${encodeURIComponent(tag)}`);
    if(release.tag_name!==tag || !Number.isSafeInteger(release.id) || release.id<=0)throw Error('cleanup_release_identity_invalid');
    releases.push({tag_name:tag,id:release.id});
    const rows=[];
    for(let page=1;page<=100;page++) {
      const part=await read(`/releases/${release.id}/assets?per_page=100&page=${page}`);
      if(!Array.isArray(part))throw Error('cleanup_asset_metadata_invalid');
      rows.push(...part);
      if(part.length<100)break;
      if(page===100)throw Error('cleanup_asset_metadata_limit');
    }
    inventories.set(`repos/${repository}/releases/${release.id}/assets?per_page=100`,JSON.stringify([rows]));
  }
  return args=>{
    if(args[0]==='repo' && args[1]==='view' && args[2]===repository)
      return JSON.stringify({nameWithOwner:info.full_name,isPrivate:true});
    if(args[0]!=='api' || args.includes('-X') || args.includes('--method'))throw Error('cleanup_metadata_read_only');
    const endpoint=args.at(-1);
    if(endpoint===`repos/${repository}/releases?per_page=100`)return JSON.stringify([releases]);
    if(!inventories.has(endpoint))throw Error('cleanup_metadata_scope_invalid');
    return inventories.get(endpoint);
  };
}
export async function verifyCleanupEvidenceOnFly(receipt, dependencies={}) {
  const gh=await cleanupMetadataTransport(receipt.repository,(receipt.backup?.assets || []).map(a=>a.releaseTag),dependencies);
  const env=dependencies.env || process.env;
  const fetchAsset=dependencies.fetchAsset || (()=>{
    const privateFetch=createGrowthPrivateAssetFetch({repository:receipt.repository,token:env.GROWTH_BACKUP_GITHUB_TOKEN,
      ...(dependencies.fetchImpl ? {fetchImpl:dependencies.fetchImpl} : {})});
    return (tag,name)=>privateFetch(`https://github.com/${receipt.repository}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`,
      {signal:AbortSignal.any([...(dependencies.signal ? [dependencies.signal] : []),AbortSignal.timeout(180_000)])});
  })();
  return verifyCleanupEvidenceWithArchives(receipt,gh,{fetchAsset,temporaryRoot:dependencies.temporaryRoot,signal:dependencies.signal});
}

// 旧格式清单（2026-10 早期发布，只有 schemaVersion/dir/sourceFingerprint/archive/parts，没有 inventory）。
// 新发布器（growth-archive-publish.mjs）总是写 inventory；缺 inventory 的清单只有在「键集合恰为旧格式」
// 且回执来自旧B站标记（legacy-marker-restore）时才走归档实证，其余一律按缺清单拒绝。
const LEGACY_MANIFEST_KEYS='archive,dir,parts,schemaVersion,sourceFingerprint';
const LEGACY_EVIDENCE_SOURCE='legacy-marker-restore';
const validator=fileURLToPath(new URL('./validate-growth-archive.py',import.meta.url));
const execFileAsync=promisify(execFile);
// 归档实证只能由本模块真实下载并逐片核验后产生；外部构造的对象不被接受。
const archiveAttestations=new WeakSet();
const isLegacyManifestValue=value=>!!value && typeof value==='object' && !Array.isArray(value)
  && Object.keys(value).sort().join(',')===LEGACY_MANIFEST_KEYS;
function legacyRestoreManifest(receipt, proof) {
  const raw=Buffer.from(proof?.manifestBase64 || '','base64');
  let value;try{value=JSON.parse(raw.toString('utf8'));}catch{return null;}
  if(Object.hasOwn(value || {},'inventory'))return null;
  if(receipt?.evidenceSource!==LEGACY_EVIDENCE_SOURCE || !isLegacyManifestValue(value))throw Error('cleanup_manifest_inventory_required');
  return {raw,value};
}
const inventoryKey=rows=>JSON.stringify(rows.map(row=>[row.path,row.bytes,row.sha256]).sort((a,b)=>a[0].localeCompare(b[0],'en')));
function sameArchiveInventory(recorded, archive) {
  if(!Array.isArray(recorded) || recorded.length!==archive.length)return false;
  const byPath=new Map(archive.map(row=>[row.path,row]));
  if(byPath.size!==archive.length || new Set(recorded.map(row=>row?.path)).size!==recorded.length)return false;
  for(const row of recorded) {
    const actual=byPath.get(row?.path);
    if(!actual || row.bytes!==actual.bytes || row.sha256!==actual.sha256)return false;
    // items 由内容决定、已被 sha256 约束；标记里若记录了 items 也必须一致。
    if(row.items!==undefined && row.items!==actual.items)return false;
  }
  return inventoryKey(recorded)===inventoryKey(archive);
}

/** 旧格式清单：从私有冷备仓库下载归档分片，逐片核对清单 bytes/sha256，再用发布同款校验器读出真实条目。 */
export async function proveLegacyArchiveInventories(receipt, {fetchAsset,temporaryRoot=os.tmpdir(),signal}={}) {
  const attested=new Map();
  for (const proof of receipt?.backup?.restores || []) {
    const legacy=legacyRestoreManifest(receipt,proof);
    if(!legacy)continue;
    if(typeof fetchAsset!=='function')throw Error('cleanup_legacy_archive_fetch_required');
    if(!dirPattern.test(proof.dir) || !tagPattern.test(proof.releaseTag) || attested.has(proof.dir)
        || sha(legacy.raw)!==proof.manifestSha256)throw Error('cleanup_restore_invalid');
    const manifest=parseGrowthArchiveManifest(legacy.value,proof.dir);
    if(manifest.archive.sha256!==proof.archiveSha256)throw Error('cleanup_restore_manifest_mismatch');
    signal?.throwIfAborted();
    const scratch=await fs.mkdtemp(path.join(temporaryRoot,'cleanup-legacy-archive-'));
    try {
      const whole=createHash('sha256'),files=[];
      for (const part of manifest.parts) {
        signal?.throwIfAborted();
        const response=await fetchAsset(proof.releaseTag,part.assetName);
        if(!response?.ok || !response.body)throw Error(`cleanup_legacy_archive_part_missing:${part.assetName}`);
        const file=path.join(scratch,`part-${part.index}`),digest=createHash('sha256');let bytes=0;
        await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,_enc,done){
          bytes+=chunk.length;
          if(bytes>part.bytes)return done(Error(`cleanup_legacy_archive_part_mismatch:${part.assetName}`));
          digest.update(chunk);whole.update(chunk);done(null,chunk);
        }}),createWriteStream(file,{flags:'wx',mode:0o600}));
        if(bytes!==part.bytes || digest.digest('hex')!==part.sha256)throw Error(`cleanup_legacy_archive_part_mismatch:${part.assetName}`);
        files.push(file);
      }
      if(whole.digest('hex')!==manifest.archive.sha256)throw Error(`cleanup_legacy_archive_mismatch:${proof.dir}`);
      let verified;
      try {
        const {stdout}=await execFileAsync('python3',[validator,proof.dir,...files],{maxBuffer:32*1024*1024,signal});
        verified=JSON.parse(stdout);
      } catch(error) { if(signal?.aborted)throw error; throw Error(`cleanup_legacy_archive_invalid:${proof.dir}`); }
      if(verified?.dir!==proof.dir || !Array.isArray(verified.inventory) || !verified.inventory.length)
        throw Error(`cleanup_legacy_archive_invalid:${proof.dir}`);
      const attestation=Object.freeze({dir:proof.dir,releaseTag:proof.releaseTag,manifestSha256:proof.manifestSha256,
        archiveSha256:manifest.archive.sha256,inventory:Object.freeze(verified.inventory.map(row=>Object.freeze({...row})))});
      archiveAttestations.add(attestation);
      attested.set(proof.dir,attestation);
    } finally { await fs.rm(scratch,{recursive:true,force:true}); }
  }
  return attested;
}
export async function verifyCleanupEvidenceWithArchives(receipt, rawGh, options={}) {
  // 先核远端元数据（资产缺失/被改直接报原错误），再为旧格式清单下载实证，最后完整复核。
  verifyRemoteBackupAssets(receipt, rawGh);
  const archiveInventories=await proveLegacyArchiveInventories(receipt,options);
  return verifyCleanupEvidence(receipt,rawGh,{archiveInventories});
}

// 远端冷备资产元数据仍与回执一致（仅读 API 元数据）。
function verifyRemoteBackupAssets(receipt, rawGh) {
  if (receipt?.schemaVersion !== 1 || receipt.evidenceKind !== 'remote-restore'
      || !Array.isArray(receipt.files) || !receipt.files.length
      || !Array.isArray(receipt.backup?.assets) || !receipt.backup.assets.length
      || !Array.isArray(receipt.backup?.restores) || !receipt.backup.restores.length)
    throw Error('cleanup_evidence_incomplete');
  const { member } = retirementScope(receipt.scope);
  const target = privateGrowthBackupTarget(rawGh, { repository: receipt.repository });
  const releases = JSON.parse(target.gh(['api','--paginate','--slurp',`repos/${target.repository}/releases?per_page=100`])).flat();
  const byTag = new Map();
  const seen = new Set();
  for (const asset of receipt.backup.assets) {
    if (!tagPattern.test(asset.releaseTag) || !/^[A-Za-z0-9._-]+$/.test(asset.name)
        || !hash(asset.sha256) || !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0)
      throw Error('cleanup_asset_invalid');
    const key = `${asset.releaseTag}/${asset.name}`;
    if (seen.has(key)) throw Error('cleanup_asset_duplicate');
    seen.add(key);
    if (!byTag.has(asset.releaseTag)) {
      const rows = releases.filter(r => r.tag_name === asset.releaseTag);
      if (rows.length !== 1 || !Number.isSafeInteger(rows[0].id)) throw Error('cleanup_release_missing');
      byTag.set(asset.releaseTag, JSON.parse(target.gh(['api','--paginate','--slurp',`repos/${target.repository}/releases/${rows[0].id}/assets?per_page=100`])).flat());
    }
    const rows = byTag.get(asset.releaseTag).filter(r => r.name === asset.name);
    if (rows.length !== 1 || rows[0].state !== 'uploaded' || rows[0].size !== asset.bytes
        || rows[0].digest !== `sha256:${asset.sha256}`) throw Error(`cleanup_remote_asset_changed:${asset.name}`);
  }
  return { member };
}

// Read API metadata only: no asset bytes, redirects or credentials in reports.
// Legacy manifests without inventory additionally need an archive attestation from proveLegacyArchiveInventories.
export function verifyCleanupEvidence(receipt, rawGh = runBackupGh, {archiveInventories}={}) {
  const { member } = verifyRemoteBackupAssets(receipt, rawGh);
  const restored = [], dirs = new Set();
  for (const proof of receipt.backup.restores) {
    if (!dirPattern.test(proof.dir) || dirs.has(proof.dir) || !hash(proof.manifestSha256)
        || !hash(proof.archiveSha256) || !Array.isArray(proof.inventory)) throw Error('cleanup_restore_invalid');
    dirs.add(proof.dir);
    // Exact bytes of the fetched manifest are retained as base64, not reserialized.
    const raw = Buffer.from(proof.manifestBase64 || '', 'base64');
    const legacy = legacyRestoreManifest(receipt, proof);
    // 旧标记可能未存 restore.manifest；此时以已绑定 sha256 的原字节为准（远端资产摘要下方再核）。
    const recorded = legacy && proof.manifest === undefined ? legacy.value : proof.manifest;
    const manifest = parseGrowthArchiveManifest(recorded, proof.dir);
    if (sha(raw) !== proof.manifestSha256 || JSON.stringify(JSON.parse(raw)) !== JSON.stringify(recorded)
        || manifest.archive.sha256 !== proof.archiveSha256) throw Error('cleanup_restore_manifest_mismatch');
    if (!legacy) {
      if (!manifest.inventory || canonical(proof.inventory) !== canonical(manifest.inventory))
        throw Error('cleanup_restore_manifest_mismatch');
    } else {
      // 清单无 inventory：标记记录的逐文件清单必须与（字节已按清单核对的）归档真实内容完全一致。
      const attestation = archiveInventories?.get?.(proof.dir);
      if (!attestation || !archiveAttestations.has(attestation) || attestation.releaseTag !== proof.releaseTag
          || attestation.manifestSha256 !== proof.manifestSha256 || attestation.archiveSha256 !== proof.archiveSha256)
        throw Error('cleanup_legacy_archive_proof_required');
      if (!sameArchiveInventory(proof.inventory, attestation.inventory)) throw Error('cleanup_legacy_archive_inventory_mismatch');
    }
    const expectedAssets = [{ name:`archive-${proof.dir}.manifest.json`, bytes:raw.length, sha256:proof.manifestSha256 },
      ...manifest.parts.map(p => ({name:p.assetName,bytes:p.bytes,sha256:p.sha256}))];
    for (const asset of expectedAssets) {
      if (!receipt.backup.assets.some(a => a.releaseTag === proof.releaseTag && a.name === asset.name
          && a.bytes === asset.bytes && a.sha256 === asset.sha256)) throw Error('cleanup_restore_assets_incomplete');
    }
    for (const f of proof.inventory) if (member.test(f.path))
      restored.push({path:`archive/${proof.dir}/${f.path}`,bytes:f.bytes,sha256:f.sha256});
  }
  const wanted = new Map(restored.map(f => [f.path, f]));
  if (new Set(receipt.files.map(f => f.path)).size !== receipt.files.length
      || receipt.files.some(f => JSON.stringify(wanted.get(f.path)) !== JSON.stringify(f)))
    throw Error('cleanup_files_not_restored');
  return {verified:true,receiptSha256:cleanupEvidenceSha256(receipt),files:receipt.files};
}

export async function buildCleanupReceipt({ root, cacheRoot, allowRemoteDownload = false,
    gh, fetchAsset, signal, now = Date.now(), scope }) {
  signal?.throwIfAborted();
  // scope 缺省即旧B站策略；回执仅在新范围时写入 scope，旧回执字节不变。
  const { member, name: scopeName } = retirementScope(scope);
  if (!allowRemoteDownload) throw Error('cleanup_remote_restore_requires_download_authorization');
  const batch = JSON.parse(await fs.readFile(path.join(root,'offload-manifest.json'),'utf8'));
  const publication = JSON.parse(await fs.readFile(path.join(root,'publication-result.json'),'utf8'));
  if (batch.schemaVersion !== 3 || publication.batchId !== batch.batchId || !batch.archives?.length)
    throw Error('cleanup_publication_incomplete');
  if (!gh) gh=await cleanupMetadataTransport(
    process.env.GROWTH_BACKUP_REPOSITORY || 'gabrieltan0506-prog/mvstudiopro-growth-data',
    batch.archives.map(entry=>entry.releaseTag),{signal});
  const target = privateGrowthBackupTarget(gh);
  const privateFetch = createGrowthPrivateAssetFetch({repository:target.repository,token:process.env.GROWTH_BACKUP_GITHUB_TOKEN || process.env.GH_TOKEN});
  const readAsset = fetchAsset || ((tag,name) => privateFetch(`https://github.com/${target.repository}/releases/download/${tag}/${name}`,
    {signal:AbortSignal.any([...(signal ? [signal] : []),AbortSignal.timeout(180_000)])}));
  // New child, never reuse another verifier's cache or a preexisting success marker.
  await fs.mkdir(cacheRoot,{recursive:true});
  const owned = await fs.mkdtemp(path.join(cacheRoot,'cleanup-proof-'));
  const assets = [], restores = [], files = [];
  for (const entry of batch.archives) {
    signal?.throwIfAborted();
    const {dir,releaseTag} = entry;
    if (!dirPattern.test(dir) || !tagPattern.test(releaseTag)
        || ![...(publication.uploaded || []), ...(publication.reused || [])].some(p => p.dir === dir && p.releaseTag === releaseTag))
      throw Error('cleanup_revision_not_published');
    const name = `archive-${dir}.manifest.json`;
    const expectedRaw = await fs.readFile(path.join(root,'assets',name));
    const manifest = parseGrowthArchiveManifest(JSON.parse(expectedRaw),dir);
    if (!manifest.inventory?.length || manifest.sourceFingerprint !== entry.sourceFingerprint)
      throw Error('cleanup_manifest_inventory_required');
    if (!manifest.inventory.some(f => member.test(f.path))) continue;
    let fetchedManifest;
    const restoredDir = await restoreGrowthArchive({dir,cacheRoot:owned,fetchAsset:async(assetName) => {
      // Pin to the batch's immutable revision, never resolve a mutable latest pointer.
      if (assetName.endsWith('.latest.json')) return new Response(null,{status:404});
      const response = await readAsset(releaseTag,assetName);
      if (assetName === name && response?.ok) {
        fetchedManifest = Buffer.from(await response.arrayBuffer());
        if (!fetchedManifest.equals(expectedRaw)) throw Error('cleanup_remote_manifest_mismatch');
        return new Response(fetchedManifest);
      }
      return response;
    }});
    if (!restoredDir || !fetchedManifest) throw Error('cleanup_restore_incomplete');
    const proof = JSON.parse(await fs.readFile(path.join(path.dirname(restoredDir),'restore-receipt.json'),'utf8'));
    if (proof.manifestHash !== sha(expectedRaw) || proof.archiveSha !== manifest.archive.sha256
        || canonical(proof.inventory) !== canonical(manifest.inventory)) throw Error('cleanup_restore_receipt_mismatch');
    assets.push({releaseTag,name,bytes:expectedRaw.length,sha256:sha(expectedRaw)},
      ...manifest.parts.map(p=>({releaseTag,name:p.assetName,bytes:p.bytes,sha256:p.sha256})));
    restores.push({dir,releaseTag,manifestSha256:sha(expectedRaw),archiveSha256:manifest.archive.sha256,
      manifestBase64:expectedRaw.toString('base64'),manifest,inventory:proof.inventory});
    for (const f of proof.inventory) if (member.test(f.path))
      files.push({path:`archive/${dir}/${f.path}`,bytes:f.bytes,sha256:f.sha256});
  }
  const receipt = {schemaVersion:1,evidenceKind:'remote-restore',repository:target.repository,
    createdAt:new Date(now).toISOString(),...(scopeName==='bilibili-archives' ? {} : {scope:scopeName}),
    files:files.sort((a,b)=>a.path.localeCompare(b.path,'en')),
    backup:{batchId:batch.batchId,assets,restores}};
  verifyCleanupEvidence(receipt,gh);
  signal?.throwIfAborted();
  await fs.writeFile(path.join(owned,'cleanup-receipt.json'),JSON.stringify(receipt,null,2),{flag:'wx',mode:0o600});
  return {receipt,receiptSha256:cleanupEvidenceSha256(receipt),evidenceDirectory:owned,
    sourceDeletionAuthorized:false,logicalBytes:files.reduce((n,f)=>n+f.bytes,0)};
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const [root,cacheRoot,authorization,...extra] = process.argv.slice(2);
    if (!root || !cacheRoot || authorization !== '--allow-remote-download' || extra.length)
      throw Error('Usage: node scripts/growth-archive-cleanup.mjs BATCH_ROOT EMPTY_CACHE_PARENT --allow-remote-download');
    console.log(JSON.stringify(await buildCleanupReceipt({root,cacheRoot,allowRemoteDownload:true}),null,2));
  } catch(error) { console.error(error.message); process.exitCode=1; }
}
