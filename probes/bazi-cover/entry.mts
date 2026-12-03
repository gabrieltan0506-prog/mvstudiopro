/**
 * 封面象意图按给定取象出图（站长 2026-12-04 指定：2.5 Sunburst、中画质）：经正式出图入口各出一张，
 * 图片与出图描述写进探针目录，由探针工作流加密带回。不扣任何用户积分。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import { buildBaziCoverImagePrompt, generateBaziCoverImage } from "../../server/services/baziReport/coverImage";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();
const [configPath, launchMode = "run"] = process.argv.slice(2);
if (!configPath) throw Error("缺少配置文件路径");
const probeDir = dirname(resolve(configPath));
type Item = { name: string; jobId: string; element: string; accentElement?: string; keyLineZh?: string; cards: { nameZh: string; textZh?: string }[] };
const config = JSON.parse(await readFile(configPath, "utf8")) as { userId?: number; items?: Item[] };
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(probeDir, "live.json"), JSON.stringify({ at: new Date().toISOString(), runId: "bazi-cover", stage, summary }));
try {
  const items = config.items || [];
  const done: Record<string, number> = {};
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const frame: any = { imagery: { leadZh: "", keyLineZh: it.keyLineZh || "", cards: it.cards.map((c) => ({ nameZh: c.nameZh, textZh: c.textZh || "", basisZh: "" })) }, palette: { element: it.element, accentElement: it.accentElement } };
    const prompt = buildBaziCoverImagePrompt(frame);
    await writeFile(join(probeDir, `cover-${it.name}-prompt.txt`), prompt);
    if (launchMode === "prepare") continue;
    await live("running", { index: i, total: items.length });
    const result = await generateBaziCoverImage({ jobId: it.jobId, userId: Number(config.userId), frame });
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
