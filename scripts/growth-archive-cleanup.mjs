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
import { restoreGrowthArchive, parseGrowthArchiveManifest, verifyGrowthArchiveDirectory } from '../shared/growthArchiveRestore.mjs';
import { createGrowthPrivateAssetFetch } from '../shared/growthPrivateAssetFetch.mjs';
import { privateGrowthBackupTarget, runBackupGh } from './growth-backup-target.mjs';
import { retirementScope } from './growth-archive-delete-verified.mjs';
import { growthColdStoreReleaseTag } from '../shared/growthColdStoreRelease.mjs';
const sha = raw => createHash('sha256').update(raw).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const dirPattern = /^\d{4}-\d{2}-\d{2}(?:-\d{2})?$/;
const tagPattern = /^growth-(?:cold-store|archive)-[A-Za-z0-9._-]+$/;
const canonical = files => JSON.stringify([...files].sort((a,b) => a.path.localeCompare(b.path,'en')));
export const cleanupEvidenceSha256 = receipt => sha(JSON.stringify(receipt));
const validator = fileURLToPath(new URL('./validate-growth-archive.py', import.meta.url));
const sameKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());
const inventoryRows = rows => rows.map(({path, bytes, sha256, items}) => ({path, bytes, sha256, items}));
const INVENTORY_KEYS = ['path','bytes','sha256','items'];
// 明细行严格形状：恰好四个键（不多不少），类型严格；只是不再依赖键的书写顺序。
const strictInventoryRow = row => sameKeys(row, INVENTORY_KEYS) && typeof row.path === 'string' && row.path !== ''
  && Number.isSafeInteger(row.bytes) && row.bytes > 0 && hash(row.sha256) && Number.isSafeInteger(row.items) && row.items >= 0;
/** 旧版清单桶：标记档明细与整包推得明细按字段逐条严格比对（路径、字节、SHA-256、条数），与键序无关。 */
export function sameLegacyInventory(actual, expected) {
  if (!Array.isArray(actual) || !Array.isArray(expected) || actual.length !== expected.length
      || !actual.every(strictInventoryRow) || !expected.every(strictInventoryRow)) return false;
  const byPath = rows => rows.slice().sort((a,b) => a.path.localeCompare(b.path,'en'));
  const a = byPath(actual), e = byPath(expected);
  if (new Set(a.map(r => r.path)).size !== a.length) return false;
  return a.every((row, i) => row.path === e[i].path && row.bytes === e[i].bytes
    && row.sha256 === e[i].sha256 && row.items === e[i].items);
}
/**
 * 旧版整包核对的上限与超时（只用于此路径；发布/还原调用验证器时不带上限，行为不变）。
 * 实测（2026-12-03，公开仓 growth-archive-2026-10-05/06 中 6 个旧整包，含待核的 4 个与最大的 2 个）：
 * 压缩包 1.76–13.4 MB，解压后 tar 流 ≤ 13.4 MB，单成员 ≤ 3.59 MB，单成员 JSON ≤ 15.2 MB，
 * 单包 JSON 合计 ≤ 56.6 MB；验证器最长约 1 秒，tar 解包约 0.1 秒。上限留约 8–20 倍余量。
 */
export const LEGACY_ARCHIVE_LIMITS = Object.freeze({
  streamBytes: 256 * 1024 * 1024, memberBytes: 64 * 1024 * 1024, totalMemberBytes: 256 * 1024 * 1024,
  jsonBytes: 128 * 1024 * 1024, totalJsonBytes: 1024 * 1024 * 1024, headerBytes: 64 * 1024,
});
export const LEGACY_ARCHIVE_TIMEOUTS = Object.freeze({ validateMs: 120_000, extractMs: 60_000 });
const validatorLimitArgs = limits => [
  `--max-stream-bytes=${limits.streamBytes}`, `--max-member-bytes=${limits.memberBytes}`,
  `--max-total-member-bytes=${limits.totalMemberBytes}`, `--max-json-bytes=${limits.jsonBytes}`,
  `--max-total-json-bytes=${limits.totalJsonBytes}`, `--max-header-bytes=${limits.headerBytes}`];
// 与还原器同一机制（GNU tar -xzf 解到目录），外加单文件大小上限（RLIMIT_FSIZE，超限由内核以 SIGXFSZ 终止 tar）。
const extractWithFileSizeLimit = [
  'import os, resource, signal, sys',
  'limit = int(sys.argv[1])',
  'resource.setrlimit(resource.RLIMIT_FSIZE, (limit, limit))',
  'signal.signal(signal.SIGXFSZ, signal.SIG_DFL)',
  'os.execvp("tar", ["tar", "-xzf", sys.argv[2], "-C", sys.argv[3]])',
].join('\n');
const timedOut = (error, signal) => !signal?.aborted && error?.killed === true;
async function removeOwned(dir) {
  try { await fs.rm(dir, { recursive: true, force: true }); return; } catch { /* 下面放开权限后重试 */ }
  // 解包出的目录可能没有写/执行权限；只对本函数自建的临时目录逐层放开（不跟随符号链接）再删。
  const open = async current => {
    const st = await fs.lstat(current).catch(() => null);
    if (!st?.isDirectory()) return;
    await fs.chmod(current, 0o700).catch(() => {});
    for (const name of await fs.readdir(current).catch(() => [])) await open(path.join(current, name));
  };
  await open(dir);
  await fs.rm(dir, { recursive: true, force: true });
}

/**
 * 证明整包能被还原器同一机制真实还原：在自有临时目录内用 tar -xzf 解包（单文件字节上限 + 超时），
 * 解出的目录树必须恰好是 dir 一个顶层目录，且逐文件（路径、字节、SHA-256）等于推得明细，不多不少。
 * 防止验证器（Python tarfile）与 GNU tar 对同一 tar 头解读不同而「验证通过、还原却不同」。
 */
export async function proveLegacyArchiveRestorable({ file, dir, inventory, workDir, limits = LEGACY_ARCHIVE_LIMITS,
    timeouts = LEGACY_ARCHIVE_TIMEOUTS, signal }) {
  signal?.throwIfAborted();
  const stage = await fs.mkdtemp(path.join(workDir, 'extract-'));
  try {
    try {
      await promisify(execFile)('python3', ['-I', '-c', extractWithFileSizeLimit, String(limits.memberBytes), file, stage],
        { timeout: timeouts.extractMs, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, signal });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timedOut(error, signal)) throw Error('cleanup_legacy_archive_extract_timeout');
      if (error?.signal === 'SIGXFSZ') throw Error('cleanup_legacy_archive_too_large:extract');
      // tar 的 stderr 会带成员名；公开日志只给错误码。
      throw Error('cleanup_legacy_archive_extract_failed');
    }
    const top = await fs.readdir(stage);
    if (top.length !== 1 || top[0] !== dir) throw Error('cleanup_legacy_archive_restore_mismatch');
    try { await verifyGrowthArchiveDirectory(path.join(stage, dir), inventory); }
    catch { throw Error('cleanup_legacy_archive_restore_mismatch'); }
  } finally { await removeOwned(stage); }
}

/**
 * 旧版清单（发布端开始写 inventory 之前）：恰好 schemaVersion/dir/sourceFingerprint/archive/parts 五个键，
 * 没有 inventory 键；单件整包（唯一分件即 archive 本身）；只发在日期 tag（非修订 tag）。
 * 任何多一个、少一个键、多分件或修订 tag 的清单都不是旧版，缺 inventory 时照原错误失败。
 */
export function isLegacyArchiveManifest(value, dir, releaseTag) {
  if (!sameKeys(value, ['schemaVersion','dir','sourceFingerprint','archive','parts']) || Object.hasOwn(value, 'inventory')
      || !hash(value.sourceFingerprint) || !sameKeys(value.archive, ['assetName','bytes','sha256'])
      || !Array.isArray(value.parts) || value.parts.length !== 1 || !sameKeys(value.parts[0], ['assetName','bytes','sha256','index']))
    return false;
  try {
    const manifest = parseGrowthArchiveManifest(value, dir);
    const [part] = manifest.parts;
    return manifest.inventory === undefined && part.assetName === manifest.archive.assetName
      && part.bytes === manifest.archive.bytes && part.sha256 === manifest.archive.sha256
      && releaseTag === growthColdStoreReleaseTag(`archive-${dir}.manifest.json`);
  } catch { return false; }
}

/**
 * 旧版清单无 inventory：下载冷备整包，先核整包字节数与 SHA-256，再由发布用的同一验证器逐个枚举
 * tar 成员（路径、字节数、每成员摘要、条数），得到「由压缩包推得的明细」。临时文件用后即删。
 */
export async function deriveLegacyArchiveInventory({ dir, releaseTag, manifest, fetchAsset, workRoot = os.tmpdir(), signal,
    limits = LEGACY_ARCHIVE_LIMITS, timeouts = LEGACY_ARCHIVE_TIMEOUTS }) {
  signal?.throwIfAborted();
  if (!isLegacyArchiveManifest(manifest, dir, releaseTag)) throw Error('cleanup_legacy_manifest_shape_invalid');
  const { archive } = manifest;
  const owned = await fs.mkdtemp(path.join(workRoot, 'growth-legacy-verify-'));
  try {
    const response = await fetchAsset(releaseTag, archive.assetName);
    if (!response?.ok || !response.body) throw Error(`cleanup_legacy_archive_download_failed:${response?.status ?? 'none'}`);
    const file = path.join(owned, archive.assetName), digest = createHash('sha256');
    let bytes = 0;
    await pipeline(Readable.fromWeb(response.body), new Transform({transform(chunk, _encoding, done) {
      bytes += chunk.length; digest.update(chunk);
      // 超过清单声明的大小就停，不把异常大的响应写满临时盘；这是字节数错误，不是摘要错误。
      done(bytes > archive.bytes ? Error('cleanup_legacy_archive_size_mismatch') : null, chunk);
    }}), createWriteStream(file, { flags: 'wx', mode: 0o600 }), ...(signal ? [{ signal }] : []));
    const archiveSha256 = digest.digest('hex');
    if (bytes !== archive.bytes) throw Error('cleanup_legacy_archive_size_mismatch');
    if (archiveSha256 !== archive.sha256) throw Error('cleanup_legacy_archive_sha256_mismatch');
    let verified;
    try {
      const { stdout } = await promisify(execFile)('python3', [validator, ...validatorLimitArgs(limits), dir, file],
        { maxBuffer: 32 * 1024 * 1024, timeout: timeouts.validateMs, killSignal: 'SIGKILL', signal });
      verified = JSON.parse(stdout);
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timedOut(error, signal)) throw Error('cleanup_legacy_archive_validate_timeout');
      // 验证器的 stderr 会带成员名；公开日志只给错误码（超限种类是固定枚举，不含成员名）。
      const limit = /archive_limit_exceeded:(stream|member|total_member|json|total_json|header)\b/.exec(String(error?.stderr || ''));
      if (limit) throw Error(`cleanup_legacy_archive_too_large:${limit[1]}`);
      throw Error('cleanup_legacy_archive_members_invalid');
    }
    if (verified?.dir !== dir || !Array.isArray(verified.inventory) || verified.files !== verified.inventory.length)
      throw Error('cleanup_legacy_archive_members_invalid');
    const inventory = inventoryRows(verified.inventory);
    if (!inventory.every(strictInventoryRow)) throw Error('cleanup_legacy_archive_members_invalid');
    // 验证器通过还不够：须用还原器同一机制真实解包，目录树逐文件等于推得明细，才算可还原。
    await proveLegacyArchiveRestorable({ file, dir, inventory, workDir: owned, limits, timeouts, signal });
    return { dir, releaseTag, archiveSha256, bytes, inventory };
  } finally { await removeOwned(owned); }
}

/** 先只读元数据核对；只有遇到旧版清单桶才下载整包推得明细，再走与新格式相同的核对。新格式回执不下载任何字节。 */
export async function verifyCleanupEvidenceWithArchives(receipt, gh, { fetchAsset, workRoot, signal } = {}) {
  // 远端资产缺失/已变等元数据错误在任何下载之前照原错误码报出。
  try { return verifyCleanupEvidence(receipt, gh); }
  catch (error) { if (error.message !== 'cleanup_legacy_archive_unverified') throw error; }
  const legacyArchives = new Map();
  for (const proof of Array.isArray(receipt?.backup?.restores) ? receipt.backup.restores : []) {
    let value;
    try { value = JSON.parse(Buffer.from(proof?.manifestBase64 || '', 'base64')); } catch { continue; }
    if (!isLegacyArchiveManifest(value, proof.dir, proof.releaseTag) || legacyArchives.has(proof.dir)) continue;
    if (typeof fetchAsset !== 'function') throw Error('cleanup_legacy_archive_unverified');
    legacyArchives.set(proof.dir, await deriveLegacyArchiveInventory({ dir: proof.dir, releaseTag: proof.releaseTag,
      manifest: value, fetchAsset, workRoot, signal }));
  }
  return verifyCleanupEvidence(receipt, gh, { legacyArchives });
}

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
export async function verifyCleanupEvidenceOnFly(receipt, dependencies = {}) {
  const gh=await cleanupMetadataTransport(receipt.repository,(receipt.backup?.assets || []).map(a=>a.releaseTag),dependencies);
  // 只有旧版清单桶才会下载整包；凭证只交给私有仓的发布 API，不随重定向外带。
  const env=dependencies.env || process.env, signal=dependencies.signal;
  const fetchAsset=dependencies.fetchAsset || ((tag,name)=>createGrowthPrivateAssetFetch({repository:receipt.repository,
    token:env.GROWTH_BACKUP_GITHUB_TOKEN,fetchImpl:dependencies.fetchImpl || fetch})(
    `https://github.com/${receipt.repository}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`,
    {signal:AbortSignal.any([...(signal ? [signal] : []),AbortSignal.timeout(180_000)])}));
  return verifyCleanupEvidenceWithArchives(receipt,gh,{fetchAsset,workRoot:dependencies.workRoot,signal});
}

// Read API metadata only: no asset bytes, redirects or credentials in reports.
// 旧版清单桶的明细须由 legacyArchives（整包推得，见 verifyCleanupEvidenceWithArchives）提供，否则失败。
export function verifyCleanupEvidence(receipt, rawGh = runBackupGh, { legacyArchives = new Map() } = {}) {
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
  const restored = [], dirs = new Set();
  for (const proof of receipt.backup.restores) {
    if (!dirPattern.test(proof.dir) || dirs.has(proof.dir) || !hash(proof.manifestSha256)
        || !hash(proof.archiveSha256) || !Array.isArray(proof.inventory)) throw Error('cleanup_restore_invalid');
    dirs.add(proof.dir);
    const manifest = parseGrowthArchiveManifest(proof.manifest, proof.dir);
    // Exact bytes of the fetched manifest are retained as base64, not reserialized.
    const raw = Buffer.from(proof.manifestBase64 || '', 'base64');
    let expectedInventory = manifest.inventory || [], legacyVerified = false;
    if (sha(raw) === proof.manifestSha256 && JSON.stringify(JSON.parse(raw)) === JSON.stringify(proof.manifest)
        && manifest.archive.sha256 === proof.archiveSha256 && manifest.inventory === undefined
        && isLegacyArchiveManifest(JSON.parse(raw), proof.dir, proof.releaseTag)) {
      // 旧版清单：以整包推得的明细代替缺失的 inventory，并与标记档记录的明细逐条核对。
      const derived = legacyArchives.get(proof.dir);
      if (!derived || derived.dir !== proof.dir || derived.releaseTag !== proof.releaseTag
          || !Array.isArray(derived.inventory)) throw Error('cleanup_legacy_archive_unverified');
      if (derived.archiveSha256 !== manifest.archive.sha256 || derived.bytes !== manifest.archive.bytes)
        throw Error('cleanup_legacy_archive_sha256_mismatch');
      if (derived.inventory.length !== proof.inventory.length) throw Error('cleanup_legacy_member_count_mismatch');
      if (!sameLegacyInventory(proof.inventory, derived.inventory)) throw Error('cleanup_legacy_member_mismatch');
      expectedInventory = derived.inventory;
      legacyVerified = true;
    }
    // 新格式（有 inventory）仍是原来的严格整串比对，未改动。
    if (sha(raw) !== proof.manifestSha256 || JSON.stringify(JSON.parse(raw)) !== JSON.stringify(proof.manifest)
        || manifest.archive.sha256 !== proof.archiveSha256
        || (legacyVerified ? !sameLegacyInventory(proof.inventory, expectedInventory)
          : canonical(proof.inventory) !== canonical(expectedInventory))) throw Error('cleanup_restore_manifest_mismatch');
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
  const assets = [], restores = [], files = [], legacyArchives = new Map();
  for (const entry of batch.archives) {
    signal?.throwIfAborted();
    const {dir,releaseTag} = entry;
    if (!dirPattern.test(dir) || !tagPattern.test(releaseTag)
        || ![...(publication.uploaded || []), ...(publication.reused || [])].some(p => p.dir === dir && p.releaseTag === releaseTag))
      throw Error('cleanup_revision_not_published');
    const name = `archive-${dir}.manifest.json`;
    const expectedRaw = await fs.readFile(path.join(root,'assets',name));
    const manifest = parseGrowthArchiveManifest(JSON.parse(expectedRaw),dir);
    // 旧版清单无 inventory：明细只能由下面实际还原的整包推得（还原器先核整包摘要再逐成员验证）。
    const legacy = manifest.inventory === undefined && isLegacyArchiveManifest(JSON.parse(expectedRaw),dir,releaseTag);
    if ((!legacy && !manifest.inventory?.length) || manifest.sourceFingerprint !== entry.sourceFingerprint)
      throw Error('cleanup_manifest_inventory_required');
    if (!legacy && !manifest.inventory.some(f => member.test(f.path))) continue;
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
        || (legacy ? !Array.isArray(proof.inventory) || !proof.inventory.length
          : canonical(proof.inventory) !== canonical(manifest.inventory))) throw Error('cleanup_restore_receipt_mismatch');
    if (legacy) {
      legacyArchives.set(dir,{dir,releaseTag,archiveSha256:proof.archiveSha,bytes:manifest.archive.bytes,inventory:inventoryRows(proof.inventory)});
      if (!proof.inventory.some(f => member.test(f.path))) continue;
    }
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
  verifyCleanupEvidence(receipt,gh,{legacyArchives});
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
