/**
 * 封面象意图试出一张（站长 2026-12-03 同意）：用虚构的演示命例取象，经正式出图入口出一张图，
 * 把图片与出图描述写进探针目录，由探针工作流加密带回。只出一张；不扣任何用户积分。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import { buildBaziCoverImagePrompt, generateBaziCoverImage } from "../../server/services/baziReport/coverImage";
import { demoBaziView } from "../../server/services/baziReport/demoFixture";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();
const [configPath, launchMode = "run"] = process.argv.slice(2);
if (!configPath) throw Error("缺少配置文件路径");
const probeDir = dirname(resolve(configPath));
const config = JSON.parse(await readFile(configPath, "utf8")) as { jobId?: string; userId?: number };
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(probeDir, "live.json"), JSON.stringify({ at: new Date().toISOString(), runId: "bazi-cover", stage, summary }));
try {
  const frame = demoBaziView().frame!;
  const prompt = buildBaziCoverImagePrompt(frame);
  await writeFile(join(probeDir, "cover-prompt.txt"), prompt);
  if (launchMode === "prepare") { await live("prepared", { promptChars: prompt.length }); process.exit(0); }
  await live("running", { promptChars: prompt.length });
  const started = Date.now();
  const result = await generateBaziCoverImage({ jobId: String(config.jobId), userId: Number(config.userId), frame });
  if (!result?.imageUrl) throw Error("出图未返回图片");
  const response = await fetch(result.imageUrl);
  if (!response.ok) throw Error(`取图失败 ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(join(probeDir, "cover.png"), bytes);
  console.log(`[baziCoverProbe] 已出图 ${bytes.length} bytes，用时 ${Math.round((Date.now() - started) / 1000)} 秒`);
  await live("diagnosed", { bytes: bytes.length, elapsedSec: Math.round((Date.now() - started) / 1000) });
} catch (error) {
  const message = String((error as Error)?.message || error).slice(0, 300);
  console.log(`[baziCoverProbe] 失败：${message}`);
  await live("failed", { error: message }).catch(() => {});
  process.exitCode = 1;
}
