/**
 * 封面改图（站长 2026-12-04）：取已出好的封面图作底图，另一张作人物参考，经正式改图入口出一张。
 * 已有图只现签地址，不重复出图；不扣任何用户积分。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import { generateBaziCoverImage, BAZI_COVER_IMAGE_VARIANT, BAZI_COVER_IMAGE_QUALITY, BAZI_COVER_OPENAI_SIZE } from "../../server/services/baziReport/coverImage";
import { postOpenAiGptImage2AndUpload } from "../../server/services/openaiGptImage2";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();
const [configPath] = process.argv.slice(2);
const probeDir = dirname(resolve(configPath));
const cfg = JSON.parse(await readFile(configPath, "utf8")) as { userId: number; baseJobId?: string; baseFile?: string; refJobId?: string; name: string; promptEn: string };
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(probeDir, "live.json"), JSON.stringify({ at: new Date().toISOString(), runId: "bazi-cover-edit", stage, summary }));
try {
  const frame: any = { imagery: { leadZh: "", keyLineZh: "", cards: [] }, palette: { element: "水" } };
  const base = cfg.baseFile
    ? { imageUrl: `data:image/png;base64,${(await readFile(join(probeDir, "..", "bazi-cover", cfg.baseFile))).toString("base64")}` }
    : await generateBaziCoverImage({ jobId: String(cfg.baseJobId), userId: cfg.userId, frame }, { generate: async () => null });
  const ref = cfg.refJobId ? await generateBaziCoverImage({ jobId: cfg.refJobId, userId: cfg.userId, frame }, { generate: async () => null }) : null;
  if (!base?.imageUrl) throw Error("底图不存在");
  await live("running", { refs: ref?.imageUrl ? 2 : 1 });
  const flowLog: string[] = []; const captureError: { message?: string } = {};
  const url = await postOpenAiGptImage2AndUpload(cfg.promptEn, "bazi-diagnosis-cover-edit", {
    imageUrls: [base.imageUrl, ...(ref?.imageUrl ? [ref.imageUrl] : [])], aspectRatio: "9:16", size: BAZI_COVER_OPENAI_SIZE,
    variant: BAZI_COVER_IMAGE_VARIANT as any, quality: BAZI_COVER_IMAGE_QUALITY as any, flowLog, captureError, strictRequest: true,
  });
  if (!url) { console.log(`[baziCoverEdit] 未返回图片 ${String(captureError.message || "").slice(0, 200)}`); await live("diagnosed", { done: 0 }); process.exitCode = 1; }
  else {
    const res = await fetch(url); const bytes = Buffer.from(await res.arrayBuffer());
    await writeFile(join(probeDir, `cover-${cfg.name}.png`), bytes);
    console.log(`[baziCoverEdit] 已出图 ${bytes.length} bytes`);
    await live("diagnosed", { done: 1 });
  }
} catch (error) {
  const message = String((error as Error)?.message || error).slice(0, 300);
  console.log(`[baziCoverEdit] 失败：${message}`);
  await live("failed", { error: message }).catch(() => {});
  process.exitCode = 1;
}
