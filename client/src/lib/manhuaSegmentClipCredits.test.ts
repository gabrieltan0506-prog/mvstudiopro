import { describe, expect, it, vi } from "vitest";

const clips = vi.hoisted(() => ({ list: [] as Array<{ id: string; prompt: string; videoResolution?: string }> }));
vi.mock("./canvasDramaStudio", () => ({ queuedManhuaClipBlocks: () => clips.list }));
vi.mock("@shared/manhuaScriptWorkbench", () => ({
  resolveClipLocalSegmentIndex: (id: string) => Number(id.replace(/\D+/g, "")),
}));

import { manhuaSegmentClipCredits } from "./manhuaSegmentClipCredits";

const run = (videoModel: string, segmentIndexes: number[]) =>
  manhuaSegmentClipCredits({ blocks: [], episodeIndex: 1, segmentIndexes, videoModel });

describe("漫剧整集段应扣合计：按成片块已选画质取段价", () => {
  it("2.6：1080p 段 866、720p 段 346、无成片块按 720p", () => {
    clips.list = [
      { id: "clip-1", prompt: "", videoResolution: "1080p" },
      { id: "clip-2", prompt: "", videoResolution: "720p" },
    ];
    expect(run("seedance-2.6", [1, 2, 3])).toBe(866 + 346 + 346);
    expect(run("seedance-2.6-flash", [1, 2])).toBe(337 + 168);
  });
  it("同一段多个成片块取最高价；其他引擎不随画质变", () => {
    clips.list = [
      { id: "clip-1", prompt: "", videoResolution: "720p" },
      { id: "clip-1b", prompt: "", videoResolution: "1080p" },
    ];
    expect(run("seedance-2.6", [1])).toBe(866);
    expect(run("seedance-2.5", [1])).toBe(172);
    expect(run("seedance-2.0", [1])).toBe(172);
  });
});
