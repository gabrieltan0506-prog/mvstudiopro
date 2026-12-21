import { canvasVideoClipCredits } from "@shared/canvasGenerationPricing";
import { resolveClipLocalSegmentIndex } from "@shared/manhuaScriptWorkbench";
import { queuedManhuaClipBlocks } from "./canvasDramaStudio";
import type { CanvasBlock } from "./canvasTypes";

/**
 * 漫剧整集段的应扣积分合计（按各段成片块上已选的画质取段价）。
 *
 * 出片请求带的是成片块的 `videoResolution`，服务端按它取段价；这里用同一来源，
 * 免得按钮写 720p 段价、实扣 1080p 段价。找不到成片块的段按 720p 段价（新块默认档）。
 * 同一段有多个成片块时取最高价，不低报。只有 2.6 / 2.6 Flash 的段价随画质变，其他引擎结果不变。
 */
export function manhuaSegmentClipCredits(input: {
  blocks: readonly CanvasBlock[];
  episodeIndex: number;
  segmentIndexes: readonly number[];
  videoModel?: string | null;
}): number {
  const clips = queuedManhuaClipBlocks(input.blocks as CanvasBlock[], input.episodeIndex, input.videoModel);
  let total = 0;
  for (const index of input.segmentIndexes) {
    const base = canvasVideoClipCredits({ isEpisodeSegment: true, videoModel: input.videoModel });
    let price = base;
    for (const clip of clips) {
      if (resolveClipLocalSegmentIndex(clip.id, clip.prompt, input.episodeIndex) !== index) continue;
      price = Math.max(
        price,
        canvasVideoClipCredits({ isEpisodeSegment: true, videoModel: input.videoModel, resolution: clip.videoResolution }),
      );
    }
    total += price;
  }
  return total;
}
