/**
 * 封面象意图按给定取象出图（站长 2026-12-04 指定：2.5 Sunburst、中画质；单项可带 modelVersion／quality，站长 2026-12-06 指定人物封面用 2.6 Sunburst 高画质）：经正式出图入口各出一张，
 * 图片与出图描述写进探针目录，由探针工作流加密带回。不扣任何用户积分。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import { buildBaziCoverImagePrompt, generateBaziCoverImage } from "../../server/services/baziReport/coverImage";
import { generateGptImage2FromRawEnglishPrompt } from "../../server/services/proxyImageService";
// 站长 2026-12-04：这一份要写实摄影风格。只替换风格两行，取象、配色、禁字禁人规则不动。
const toPhoto = (p: string) => p
  .replace(/^A vertical 2:3 portrait painting \(taller than wide\)\.$/m, "A vertical 2:3 portrait photograph (taller than wide).")
  .replace(/^Style: .*$/m, "Style: realistic fine-art landscape photography, shot on a full-frame camera, natural light, true-to-life colors and textures, crisp detail, shallow atmospheric haze, elegant and calm composition.")
  .replace(/^Generous negative space.*$/m, "Generous negative space and open sky, soft early-morning light, calm and serene, refined and understated, not busy. Photorealistic, not a painting, not an illustration.");

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();
const [configPath, launchMode = "run"] = process.argv.slice(2);
if (!configPath) throw Error("缺少配置文件路径");
const probeDir = dirname(resolve(configPath));
type Item = { name: string; jobId: string; style?: "photo"; promptEn?: string; modelVersion?: "2.6"; quality?: "low" | "medium" | "high"; element: string; accentElement?: string; keyLineZh?: string; cards: { nameZh: string; textZh?: string }[] };
const config = JSON.parse(await readFile(configPath, "utf8")) as { userId?: number; items?: Item[] };
const diag = async (name: string, info: Record<string, unknown>) => { const t = JSON.stringify(info).replace(/(https?|gs):\/\/[^\s"]+/g, "[地址]").replace(/(sk|key|token)[-_a-zA-Z0-9]{12,}/gi, "[密]"); await writeFile(join(probeDir, `cover-${name}-diag.json`), t); console.log(`[baziCoverProbe] 失败诊断 ${name}: ${t.slice(0, 280)}`); };
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(probeDir, "live.json"), JSON.stringify({ at: new Date().toISOString(), runId: "bazi-cover", stage, summary }));
try {
  const items = config.items || [];
  const done: Record<string, number> = {};
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const frame: any = { imagery: { leadZh: "", keyLineZh: it.keyLineZh || "", cards: it.cards.map((c) => ({ nameZh: c.nameZh, textZh: c.textZh || "", basisZh: "" })) }, palette: { element: it.element, accentElement: it.accentElement } };
    const prompt = it.promptEn ? it.promptEn : it.style === "photo" ? toPhoto(buildBaziCoverImagePrompt(frame)) : buildBaziCoverImagePrompt(frame);
    await writeFile(join(probeDir, `cover-${it.name}-prompt.txt`), prompt);
    if (launchMode === "prepare") continue;
    await live("running", { index: i, total: items.length });
    const result = await generateBaziCoverImage({ jobId: it.jobId, userId: Number(config.userId), frame }, it.promptEn ? { generate: async (o) => { try { const u = await generateGptImage2FromRawEnglishPrompt({ ...o, englishPrompt: it.promptEn as string, ...(it.modelVersion ? { imageModelVersion: it.modelVersion } : {}), ...(it.quality ? { qualityOverride: it.quality } : {}) }); if (!u) await diag(it.name, { empty: true, captureError: (o as any).captureError, flowTail: ((o as any).flowLog || []).slice(-12) }); return u; } catch (e) { await diag(it.name, { threw: String((e as Error)?.message || e).slice(0, 600), captureError: (o as any).captureError, flowTail: ((o as any).flowLog || []).slice(-12) }); throw e; } } } : it.style === "photo" ? { generate: (o) => generateGptImage2FromRawEnglishPrompt({ ...o, englishPrompt: toPhoto(o.englishPrompt) }) } : {});
    if (!result?.imageUrl) { console.log(`[baziCoverProbe] 第 ${i + 1} 张未返回图片`); continue; }
    const response = await fetch(result.imageUrl);
    if (!response.ok) { console.log(`[baziCoverProbe] 第 ${i + 1} 张取图失败 ${response.status}`); continue; }
    const bytes = Buffer.from(await response.arrayBuffer());
    await writeFile(join(probeDir, `cover-${it.name}.png`), bytes);
    done[it.name] = bytes.length;
    console.log(`[baziCoverProbe] 第 ${i + 1} 张已出图 ${bytes.length} bytes`);
  }
  await live(launchMode === "prepare" ? "prepared" : "diagnosed", { done: Object.keys(done).length, total: items.length });
  if (launchMode !== "prepare" && Object.keys(done).length < items.length) process.exitCode = 1;
} catch (error) {
  const message = String((error as Error)?.message || error).slice(0, 300);
  console.log(`[baziCoverProbe] 失败：${message}`);
  await live("failed", { error: message }).catch(() => {});
  process.exitCode = 1;
}
