import { describe, expect, it, vi } from "vitest";
import { askMusicMvAdvisor, assertReferenceMvAudioReceipt } from "./musicMvAdvisor";
import { hearSongIndependently, songHearingSucceeded } from "./musicMvSongHearing";
import { parseAskJson } from "./platformSkillQa";
import { CreativeProposalError, creativeProposalFailureMessage } from "./creativeProposalFailure";
import { CREATIVE_LLM_HOPS, CreativeHopTransportError, type CreativeLlmHop } from "./creativeLlmHops";
import {
  parseMusicMvAdvisorProposal,
  type MusicMvAdvisorTarget,
} from "../../shared/canvasMusicMv";

const emotion = {fromZh:"克制",toZh:"释然",triggerZh:"归还旧物",musicZh:"减少鼓点后人声展开",visualZh:"建议：把车票递回"};
const target: MusicMvAdvisorTarget = {
  sourceKey: "test-song-version",
  audio: { id: "song", url: "https://example.test/song.wav", durationSec: 12 },
  lyrics: "归来",
  creativePrompt: "故乡重逢",
  referenceSummaries: ["主唱肖像"],
  referenceKeys: ["gs://test-bucket/portrait.png"],
  footage: [
    {
      assetId: "street",
      url: "gs://test-bucket/street.mp4",
      durationSec: 30,
      sourceStartSec: 0,
      name: "街道",
    },
  ],
};
function proposal() {
  return {
    kind: "music_mv_v1",
    sourceKey: target.sourceKey,
    summaryZh: "由独唱转向归途",
    sections: [
      { startSec: 0, endSec: 12, labelZh: "副歌", heardZh: "持续人声与弦乐", emotion },
    ],
    uncertaintiesZh: ["唱段边界须试听"],
    concepts: Array.from({ length: 4 }, (_, i) => ({
      id: `idea-${i}`,
      titleZh: `归途${i}`,
      rationaleZh: "呼应副歌归来",
      emotionalArc: [{sectionZh:"副歌",emotion}],
      openingZh: "主唱凝视",
      peakZh: "街道出现",
      endingZh: "回到主唱",
      plan: {
        version: 1,
        audioId: "song",
        audioDurationSec: 12,
        analysisBasis: "native_audio",
        shots: [
          {
            id: "sing",
            startSec: 0,
            endSec: 6,
            kind: "singing",
            visualPrompt: "主唱轻唱",
            cameraPrompt: "缓慢推进",
            lyricQuote: "归来",
            referenceIndices: [0],
          },
          {
            id: "street",
            startSec: 6,
            endSec: 12,
            kind: "footage",
            visualPrompt: "街道空镜",
            cameraPrompt: "保留素材运镜",
            lyricQuote: "",
            referenceIndices: [],
            sourceClip: {
              ...target.footage[0],
              name: undefined,
              sourceStartSec: 7,
            },
          },
        ],
      },
    })),
  };
}
const review = { verdict: "approved" as const, summaryZh: "离线联合审阅", findings: [], mediaReview: [], inspirationZh: ["用动作推进关系"], limitationsZh: ["离线替身"] };
const envelope = (candidate: unknown) => ({ proposal: candidate, review, changesZh: ["保留初稿"] });
/** 用模型回包文本替换一次 compose（走真实 JSON 解析 → 修复 → 校验链）。 */
const composeText = (mocks: ReturnType<typeof fixture>["mocks"], value: unknown, times = 1) => {
  const impl = async (_i: string, _in: unknown, save: (n: string, v: unknown) => Promise<unknown>, hop: CreativeLlmHop) => {
    await save("raw", { model: hop.modelName });
    return { text: typeof value === "string" ? value : JSON.stringify(value), model: hop.modelName };
  };
  for (let i = 0; i < times; i += 1) mocks.compose.mockImplementationOnce(impl as any);
};
const HOP1 = "compose-hop-1-z-ai_glm-5.3-flashx";
const HOP2 = "compose-hop-2-glm-5.3-flashx";
const HOP3 = "compose-hop-3-deepseek_deepseek-v4.1-flash-1017";
function fixture() {
  const records = new Map<string, unknown>();
  const d = {
    resolveAudio: vi.fn(async () => "gs://test-bucket/song.wav"),
    resolveVideo: vi.fn(async () => "gs://test-bucket/street.mp4"),
    read: vi.fn(async () => ({
      buffer: Buffer.from("test-audio"),
      mimeType: "audio/wav",
      durationSec: 12,
    })),
    generate: vi.fn(async () => ({
      text: JSON.stringify({kind: "native_music_evidence_v1", sourceKey: target.sourceKey, summaryZh: "持续人声", sections: proposal().sections, uncertaintiesZh: []}),
      candidates: [{finishReason: "STOP"}],
      modelVersion: "gemini-4-hydrogen",
      usageMetadata: {
        promptTokensDetails: [{ modality: "AUDIO", tokenCount: 30 }],
      },
    })),
    upload: vi.fn(
      async ({
        objectName,
        buffer,
      }: {
        objectName: string;
        buffer: Buffer;
      }) => {
        records.set(objectName, JSON.parse(buffer.toString()));
        return { created: true };
      }
    ),
    compose: vi.fn(async (_instructions: string, _input: unknown, save: (n: string, v: unknown) => Promise<unknown>, hop: CreativeLlmHop) => {
      await save("raw", { model: hop.modelName });
      return { text: JSON.stringify(proposal()), model: hop.modelName };
    }),
    readKnowledge: vi.fn(async () => ({entries: [], selectedIds: []})),
    bucket: () => "test-bucket",
    refine: vi.fn(async (input: any, _draftModel: string, save: (n: string, v: unknown) => Promise<unknown>, hop: CreativeLlmHop) => {
      await save("raw", { model: hop.modelName });
      return { text: JSON.stringify(envelope(input.candidate)), model: hop.modelName, inputSha256: "sha" as string | undefined };
    }),
    hops: CREATIVE_LLM_HOPS,
    uuid: () => "11111111-1111-4111-8111-111111111111",
  };
  /** 两跳函数替身（单跳 Vertex）：generate 只吐 Gemini 原始回包；checkPayload/validate/save 走真实听歌模块。 */
  const listen = vi.fn(async (input: any) => {
    await input.save("hop-1-vertex-request", { media: input.media.vertexFileUri, model: input.model, prompt: input.prompt });
    const payload: any = await (d.generate as any)(input);
    await input.save("hop-1-vertex-raw", payload);
    const reject = input.checkPayload?.(payload);
    if (reject) throw new Error(`听音识别全部通道失败：Vertex（${reject}）`);
    const decoded = { ...JSON.parse(payload.text), sourceKey: JSON.parse(input.prompt).sourceKey };
    const value = input.validate(decoded);
    await input.save("hop-1-vertex-parsed", value);
    return { value, channel: "Vertex", model: input.model, failuresZh: [], payload };
  });
  (d as any).listen = listen;
  (d as any).hear = vi.fn((input: any) => hearSongIndependently(input, {
    listen: listen as any, sign: (u: string) => `https://signed.example/${u.slice(5)}`, upload: d.upload as any,
    readJson: async (name: string) => records.get(name), bucket: () => "test-bucket", uuid: () => "22222222-2222-4222-8222-222222222222",
  }));
  return {
    d: d as unknown as NonNullable<Parameters<typeof askMusicMvAdvisor>[3]>,
    records,
    mocks: d,
  };
}
describe("MV真实听音消费合同（离线替身，不证明上游可用）", () => {
  it("发送真实音频字段并持久化原文，解析后保留四份完整计划", async () => {
    const { d, records, mocks } = fixture();
    const answer = parseAskJson(
      await askMusicMvAdvisor(7, target, "设计MV", d),
      true
    );
    const accepted = parseMusicMvAdvisorProposal(answer.answer, target);
    expect(accepted.evidenceId).toBe("11111111-1111-4111-8111-111111111111");
    expect(accepted.concepts).toHaveLength(4);
    expect(mocks.compose).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mocks.compose.mock.calls)).toContain("native_music_evidence_v1");
    expect(JSON.stringify(mocks.generate.mock.calls)).not.toContain("music_mv_v1");
    // 1109：听歌以 gs:// 引用送达，不内嵌 base64；只送歌曲，不带剧情/创作要求。
    expect(JSON.stringify(mocks.generate.mock.calls)).not.toContain(Buffer.from("test-audio").toString("base64"));
    expect(JSON.stringify(mocks.generate.mock.calls)).toContain("gs://test-bucket/song.wav");
    expect(JSON.stringify(mocks.generate.mock.calls)).not.toContain(target.creativePrompt);
    expect(Array.from(records.keys()).filter(k => k.startsWith("canvas-music-mv/advisor/")).map(k => k.split("/").at(-1))).toEqual([
      "request.json",
      "hearing.json",
      `${HOP1}-raw.json`,
      `${HOP1}-decoded.json`,
      "compose-hop-used.json",
      "glm-draft-validated.json",
      "refine-hop-1-z-ai_glm-5.3-flashx-raw.json",
      "refine-hop-1-z-ai_glm-5.3-flashx-decoded.json",
      "refine-hop-used.json",
      "accepted.json",
    ]);
    const used = records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/compose-hop-used.json`) as any;
    expect([used.hop, used.model, used.gateway, used.attempt, used.failuresZh]).toEqual([1, "z-ai/glm-5.3-flashx", "auto", 1, []]);
    expect((records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/accepted.json`) as any).hopsUsed.refine.hop).toBe(1);
    expect(mocks.refine).toHaveBeenCalledTimes(1);
    expect((mocks.refine.mock.calls[0] as unknown as [any])[0].requirements).toContain("【硬约束");
  });
  it("无音频用量回执不能冒充听音，也不自动重试（非豁免模型；Hydrogen 豁免见下一例）", async () => {
    // 听歌模型取回执必列 AUDIO 的一类（显式 env 样本），才覆盖这道门
    vi.stubEnv("MV_SONG_HEARING_MODEL", "gemini-3.9-flash");
    try {
      const { d, mocks, records } = fixture();
      mocks.generate.mockResolvedValueOnce({
        text: JSON.stringify(proposal()),
        candidates: [{finishReason: "STOP"}],
        modelVersion: "gemini-3.9-flash",
        usageMetadata: { promptTokensDetails: [] },
      } as any);
      await expect(askMusicMvAdvisor(7, target, "设计MV", d)).rejects.toThrow(
        "音频处理回执"
      );
      expect(mocks.generate).toHaveBeenCalledTimes(1);
      expect(Array.from(records.keys()).some(k => k.endsWith("accepted.json"))).toBe(
        false
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("站长 2026-12-17 Q3：Hydrogen 听歌回执不列 AUDIO 不据此拒收（证据门禁照跑），听歌存档与回执记 audioTokensReported:false", async () => {
    vi.stubEnv("MV_SONG_HEARING_MODEL", "");
    vi.stubEnv("GEMINI_DEFAULT_MODEL", "");
    try {
      const { d, mocks, records } = fixture();
      mocks.generate.mockResolvedValueOnce({
        text: JSON.stringify({kind: "native_music_evidence_v1", sourceKey: target.sourceKey, summaryZh: "持续人声", sections: proposal().sections, uncertaintiesZh: []}),
        candidates: [{finishReason: "STOP"}],
        modelVersion: "gemini-4-hydrogen",
        usageMetadata: { promptTokensDetails: [{ modality: "VIDEO", tokenCount: 10 }, { modality: "TEXT", tokenCount: 20 }] },
      } as any);
      const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
      expect(accepted.concepts).toHaveLength(4);
      const song = Array.from(records.entries()).find(([k]) => /song-hearing\/[0-9a-f]{64}\/gemini-4-hydrogen-[0-9a-f]{12}\.json$/.test(k))![1] as any;
      expect([song.model, song.audioTokens, song.audioTokensReported]).toEqual(["gemini-4-hydrogen", 0, false]);
      const hearing = records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/hearing.json") as any;
      expect([hearing.audioTokens, hearing.audioTokensReported]).toEqual([0, false]);
      expect((records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/accepted.json") as any).audioTokensReported).toBe(false);

      // 内容门禁不豁免：Hydrogen 回的不是听歌证据照样拒收
      const bad = fixture();
      bad.mocks.generate.mockResolvedValueOnce({
        text: JSON.stringify(proposal()),
        candidates: [{finishReason: "STOP"}],
        modelVersion: "gemini-4-hydrogen",
        usageMetadata: { promptTokensDetails: [] },
      } as any);
      await expect(askMusicMvAdvisor(7, target, "设计MV", bad.d)).rejects.toThrow();
      expect(Array.from(bad.records.keys()).some(k => k.endsWith("accepted.json"))).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("复用的旧听歌存档：无 AUDIO 用量又没记 audioTokensReported:false（或模型非豁免）不算听歌成功", () => {
    expect(songHearingSucceeded({ evidence: {}, audioTokens: 30, model: "gemini-3.8-flash" })).toBe(true);
    expect(songHearingSucceeded({ evidence: {}, audioTokens: 0, model: "gemini-4-hydrogen" })).toBe(false);
    expect(songHearingSucceeded({ evidence: {}, audioTokens: 0, audioTokensReported: false, model: "gemini-4-hydrogen" })).toBe(true);
    expect(songHearingSucceeded({ evidence: {}, audioTokens: 0, audioTokensReported: false, model: "gemini-3.9-flash" })).toBe(false);
    expect(songHearingSucceeded({ evidence: undefined, audioTokens: 30, model: "gemini-4-hydrogen" })).toBe(false);
  });
  it("站长 2026-12-17 Q3：参考MV读片音频回执门——Hydrogen 不列 AUDIO 放行，非豁免模型与缺原生证据仍拒", () => {
    const report = (audioTokens: number | null, withEvidence = true) => ({
      kind: "film_review_v1" as const, summary: "参考MV", findings: [], limitations: "离线",
      ...(withEvidence ? { nativeEvidence: { analysis: {}, sourceGeneration: "1", audioTokens } } : {}),
    });
    expect(() => assertReferenceMvAudioReceipt(report(0), "gemini-4-hydrogen")).not.toThrow();
    expect(() => assertReferenceMvAudioReceipt(report(null), "gemini-4-hydrogen")).not.toThrow();
    expect(() => assertReferenceMvAudioReceipt(report(0), "gemini-3.9-flash")).toThrow("参考MV缺少音频处理回执");
    expect(() => assertReferenceMvAudioReceipt(report(null), "gemini-3.9-flash")).toThrow("参考MV缺少音频处理回执");
    expect(() => assertReferenceMvAudioReceipt(report(12), "gemini-3.9-flash")).not.toThrow();
    expect(() => assertReferenceMvAudioReceipt(report(12, false), "gemini-4-hydrogen")).toThrow("参考MV缺少音频处理回执");
  });
  it("素材不属于本人或歌曲时长漂移时不调用模型", async () => {
    const { d, mocks } = fixture();
    mocks.resolveVideo.mockRejectedValueOnce(new Error("素材无权限"));
    await expect(askMusicMvAdvisor(7, target, "设计MV", d)).rejects.toThrow(
      "无权限"
    );
    expect(mocks.generate).not.toHaveBeenCalled();
    mocks.read.mockResolvedValueOnce({
      buffer: Buffer.from("test"),
      mimeType: "audio/wav",
      durationSec: 13,
    });
    await expect(askMusicMvAdvisor(7, target, "设计MV", d)).rejects.toThrow(
      "时长"
    );
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("线上案例①：GLM 在 sections 末尾追加 {0,0,占位避免空段} → 确定性丢弃并落证据，不重 compose", async () => {
    const { d, mocks, records } = fixture();
    const bad = JSON.parse(JSON.stringify(proposal()));
    bad.sections.push({ startSec: 0, endSec: 0, labelZh: "占位避免空段", heardZh: "无（此条为校验占位）", emotion: { fromZh: "无", toZh: "无", triggerZh: "无", musicZh: "无", visualZh: "无" } });
    composeText(mocks, bad);
    const answer = parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true);
    const accepted = parseMusicMvAdvisorProposal(answer.answer, target);
    expect(accepted.sections.map(s => [s.startSec, s.endSec])).toEqual([[0, 12]]);
    expect(mocks.compose).toHaveBeenCalledTimes(1);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    const normalized = records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/${HOP1}-repaired.json`) as any;
    expect(normalized.before.sections).toHaveLength(2);
    expect(normalized.after.sections).toHaveLength(1);
    expect(normalized.fixes.sections).toEqual([{ index: 1, field: "section", before: { startSec: 0, endSec: 0, labelZh: "占位避免空段" }, after: undefined, reasonZh: "零长或倒序段落，已并入相邻段落" }]);
    expect(Array.from(records.keys()).map(k => k.split("/").at(-1)).filter(n => n?.startsWith("compose"))).toEqual([
      `${HOP1}-raw.json`, `${HOP1}-decoded.json`, `${HOP1}-repaired.json`, "compose-hop-used.json",
    ]);
  });
  it("线上案例②：uncertainties 别名/字符串 + 末尾零长闭合段 → 形状修复后通过", async () => {
    const { d, mocks, records } = fixture();
    const bad = JSON.parse(JSON.stringify(proposal()));
    delete bad.uncertaintiesZh;
    bad.uncertainties = "实听速度约115–125BPM，与brief标注有出入";
    bad.sections.push({ startSec: 12, endSec: 12, labelZh: "（占位闭合段）", heardZh: "无", emotion: { fromZh: "无", toZh: "无", triggerZh: "无", musicZh: "无", visualZh: "无" } });
    composeText(mocks, bad);
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
    expect(accepted.uncertaintiesZh).toEqual(["实听速度约115–125BPM，与brief标注有出入"]);
    expect(accepted.sections.map(s => [s.startSec, s.endSec])).toEqual([[0, 12]]);
    expect(mocks.compose).toHaveBeenCalledTimes(1);
    const normalized = records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/${HOP1}-repaired.json`) as any;
    expect(normalized.fixes.shape.map((f: any) => [f.path, f.reasonZh])).toEqual([
      ["uncertainties", "未知字段改名为 uncertaintiesZh"],
      ["uncertaintiesZh", "字符串包成单元素数组"],
    ]);
    expect(normalized.fixes.sections.map((f: any) => [f.index, f.field])).toEqual([[1, "section"]]);
  });
  it("听音证据本身的零长段与字符串 uncertaintiesZh 在校验前修复，落 evidence-normalized", async () => {
    const { d, mocks, records } = fixture();
    mocks.generate.mockResolvedValueOnce({
      text: JSON.stringify({ kind: "native_music_evidence_v1", sourceKey: target.sourceKey, summaryZh: "持续人声", sections: [{ ...proposal().sections[0], startSec: 0.5, endSec: 11.8 }, { startSec: 0, endSec: 0, labelZh: "占位", heardZh: "无", emotion }], uncertaintiesZh: "尾音边界需复听" }),
      candidates: [{ finishReason: "STOP" }],
      modelVersion: "gemini-4-hydrogen",
      usageMetadata: { promptTokensDetails: [{ modality: "AUDIO", tokenCount: 30 }] },
    });
    await askMusicMvAdvisor(7, target, "设计MV", d);
    const normalized = Array.from(records.entries()).find(([k]) => /song-hearing\/[0-9a-f]{64}\/gemini-4-hydrogen-[0-9a-f]{12}\.json$/.test(k))![1] as any;
    expect(normalized.evidence.sections).toEqual([{ ...proposal().sections[0], startSec: 0, endSec: 12 }]);
    expect(normalized.evidence.uncertaintiesZh).toEqual(["尾音边界需复听"]);
    expect(normalized.fixes.sections.map((f: any) => [f.index, f.field, f.after])).toEqual([[0, "startSec", 0], [1, "section", undefined], [0, "endSec", 12]]);
    expect(JSON.stringify((mocks.compose.mock.calls as unknown as [string, unknown][])[0][1])).toContain('"uncertaintiesZh":["尾音边界需复听"]');
  });
  it("形状修复后仍不过（concepts 只有 3 个）→ 同一跳带校验原因重写一次，不重新听歌", async () => {
    const { d, mocks, records } = fixture();
    const bad = JSON.parse(JSON.stringify(proposal()));
    bad.concepts.pop();
    composeText(mocks, bad);
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
    expect(accepted.concepts).toHaveLength(4);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.compose).toHaveBeenCalledTimes(2);
    const [instructions, input, , hop] = mocks.compose.mock.calls[1] as unknown as [string, any, unknown, CreativeLlmHop];
    expect(hop.modelName).toBe("z-ai/glm-5.3-flashx");
    expect(instructions).toContain("上一版方案未通过服务端校验：方案数量不足：至少 4 项");
    expect(instructions).toContain("非 footage 镜头不得出现 sourceClip");
    expect(input.repair).toEqual({ attempt: 2, reasonZh: "方案数量不足：至少 4 项" });
    expect(input.sourceEvidence).toEqual((mocks.compose.mock.calls[0] as unknown as [string, any])[1].sourceEvidence);
    const names = Array.from(records.keys()).map(k => k.split("/").at(-1));
    expect(names).toContain(`${HOP1}-rejected.json`);
    expect((records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/${HOP1}-rejected.json`) as any).reasonZh).toBe("方案数量不足：至少 4 项");
    expect(names).toContain(`${HOP1}-rewrite-decoded.json`);
    const used = records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/compose-hop-used.json") as any;
    expect([used.hop, used.attempt, used.rewritten]).toEqual([1, 2, true]);
    expect(names).toContain("accepted.json");
  });
  it("三跳链①：第一跳写坏两次 → 切第二跳（GLM@EvoLink）成功，记录 hop-used 与每跳原因", async () => {
    const { d, mocks, records } = fixture();
    const bad = JSON.parse(JSON.stringify(proposal()));
    bad.concepts[3].id = bad.concepts[0].id;
    composeText(mocks, bad, 2);
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
    expect(accepted.concepts).toHaveLength(4);
    expect(mocks.compose).toHaveBeenCalledTimes(3);
    expect((mocks.compose.mock.calls as unknown as [string, unknown, unknown, CreativeLlmHop][]).map(c => c[3].modelName)).toEqual(["z-ai/glm-5.3-flashx", "z-ai/glm-5.3-flashx", "glm-5.3-flashx"]);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    const used = records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/compose-hop-used.json") as any;
    expect([used.hop, used.model, used.gateway, used.attempt]).toEqual([2, "glm-5.3-flashx", "evolink_flash_only", 1]);
    expect(used.failuresZh).toEqual([
      "第1跳 GLM 5.3 FlashX · OpenRouter：MV方案来源或编号不一致",
      "第1跳 GLM 5.3 FlashX · OpenRouter（重写）：MV方案来源或编号不一致",
    ]);
    const names = Array.from(records.keys()).map(k => k.split("/").at(-1));
    expect(names).toContain(`${HOP1}-rejected.json`);
    expect(names).toContain(`${HOP1}-rewrite-rejected.json`);
    expect(names).toContain(`${HOP2}-decoded.json`);
  });
  it("三跳链②：前两跳通道异常（超时/429）→ 不重写直接切第三跳 DeepSeek 成功", async () => {
    const { d, mocks, records } = fixture();
    mocks.compose.mockImplementationOnce(async () => { throw new CreativeHopTransportError("GLM 5.3 FlashX · OpenRouter 通道失败（超时）：timeout", undefined); });
    mocks.compose.mockImplementationOnce(async () => { throw new CreativeHopTransportError("GLM 5.3 FlashX · EvoLink 通道失败（HTTP 429）：rate limited", 429); });
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
    expect(accepted.concepts).toHaveLength(4);
    expect(mocks.compose).toHaveBeenCalledTimes(3);
    expect((mocks.compose.mock.calls[2] as unknown as [string, unknown, unknown, CreativeLlmHop])[3]).toEqual(CREATIVE_LLM_HOPS[2]);
    const used = records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/compose-hop-used.json") as any;
    expect([used.hop, used.model, used.gateway]).toEqual([3, "deepseek/deepseek-v4.1-flash-1017", "auto"]);
    expect(used.failuresZh).toEqual([
      "第1跳 GLM 5.3 FlashX · OpenRouter：GLM 5.3 FlashX · OpenRouter 通道失败（超时）：timeout",
      "第2跳 GLM 5.3 FlashX · EvoLink：GLM 5.3 FlashX · EvoLink 通道失败（HTTP 429）：rate limited",
    ]);
    expect(Array.from(records.keys()).map(k => k.split("/").at(-1))).toContain(`${HOP3}-decoded.json`);
  });
  it("三跳链③：三跳全败（各写坏两次）→ CreativeProposalError 含三段原因，不进 refine", async () => {
    const { d, mocks, records } = fixture();
    const bad = JSON.parse(JSON.stringify(proposal()));
    bad.concepts[3].id = bad.concepts[0].id;
    composeText(mocks, bad, 6);
    const error = await askMusicMvAdvisor(7, target, "设计MV", d).catch(e => e);
    expect(error).toBeInstanceOf(CreativeProposalError);
    expect(error.stage).toBe("compose");
    expect(error.hopFailuresZh).toHaveLength(6);
    expect(error.message).toContain("创作方案三条通道均未通过校验：第1跳 GLM 5.3 FlashX · OpenRouter：MV方案来源或编号不一致");
    expect(error.message).toContain("第2跳 GLM 5.3 FlashX · EvoLink（重写）：MV方案来源或编号不一致");
    expect(error.message).toContain("第3跳 DeepSeek V4.1 Flash 1017 · OpenRouter（重写）：MV方案来源或编号不一致");
    expect(creativeProposalFailureMessage(error)).toBe(error.message);
    expect(mocks.compose).toHaveBeenCalledTimes(6);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.refine).not.toHaveBeenCalled();
    const names = Array.from(records.keys()).map(k => k.split("/").at(-1));
    expect(names).toContain(`${HOP3}-rewrite-rejected.json`);
    expect(names).toContain("compose-hop-exhausted.json");
    expect(names).not.toContain("accepted.json");
  });
  it("线上 DeepSeek 案例①：concepts 数组里混写 \"c2\":{…} 的非法 JSON → 带原因重写一次后通过", async () => {
    const { d, mocks, records } = fixture();
    const good = JSON.stringify(proposal());
    const broken = good.replace('"concepts":[', '"concepts":["c2":');
    expect(() => JSON.parse(broken)).toThrow();
    composeText(mocks, broken);
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
    expect(accepted.concepts).toHaveLength(4);
    expect(mocks.compose).toHaveBeenCalledTimes(2);
    const [instructions, input] = mocks.compose.mock.calls[1] as unknown as [string, any];
    expect(instructions).toContain("上一版方案未通过服务端校验：模型输出不是合法 JSON");
    expect(input.repair.reasonZh).toContain("模型输出不是合法 JSON");
    const rejected = records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/${HOP1}-rejected.json`) as any;
    expect(rejected.phase).toBe("json_parse");
    expect(Array.from(records.keys()).map(k => k.split("/").at(-1))).not.toContain(`${HOP1}-decoded.json`);
  });
  it("线上 DeepSeek 案例②：每个非素材镜头塞 sourceClip:{} → 确定性删除，不重写；footage 镜头的空 sourceClip 不可删", async () => {
    const { d, mocks, records } = fixture();
    const bad = JSON.parse(JSON.stringify(proposal()));
    for (const c of bad.concepts) c.plan.shots[0].sourceClip = {};
    composeText(mocks, bad);
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
    expect(mocks.compose).toHaveBeenCalledTimes(1);
    expect(accepted.concepts.every(c => c.plan.shots[0].sourceClip === undefined && c.plan.shots[1].sourceClip)).toBe(true);
    const repaired = records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/${HOP1}-repaired.json`) as any;
    expect(repaired.fixes.shape.map((f: any) => [f.path, f.code])).toEqual([0, 1, 2, 3].map(i => [`concepts.[${i}].plan.shots.[0].sourceClip`, "empty_object"]));
    const second = fixture();
    const worse = JSON.parse(JSON.stringify(proposal()));
    worse.concepts[0].plan.shots[1].sourceClip = {};
    composeText(second.mocks, worse);
    await askMusicMvAdvisor(7, target, "设计MV", second.d);
    expect(second.mocks.compose).toHaveBeenCalledTimes(2);
    expect((second.records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/${HOP1}-rejected.json`) as any).reasonZh).toContain("素材切片");
  });
  it("refine 修订结果追加占位段时同样修复；改写区间则回填初稿 sections 落 sections-restored（不重写、不烧第二次）；通道异常切下一跳", async () => {
    const { d, mocks } = fixture();
    mocks.refine.mockImplementationOnce(async (input: any, _m: string, _s: unknown, hop: CreativeLlmHop) => ({ text: JSON.stringify(envelope({ ...input.candidate, sections: [...input.candidate.sections, { startSec: 0, endSec: 0, labelZh: "占位", heardZh: "无", emotion }], uncertaintiesZh: "一条" })), model: hop.modelName, inputSha256: "sha" }));
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
    expect(accepted.sections).toHaveLength(1);
    expect(accepted.uncertaintiesZh).toEqual(["一条"]);
    expect(accepted.review?.model).toBe("z-ai/glm-5.3-flashx");
    expect(mocks.refine).toHaveBeenCalledTimes(1);
    const second = fixture();
    second.mocks.refine.mockImplementationOnce(async (input: any, _m: string, _s: unknown, hop: CreativeLlmHop) => ({ text: JSON.stringify(envelope({ ...input.candidate, sections: [{ ...input.candidate.sections[0], startSec: 0, endSec: 6 }, { ...input.candidate.sections[0], startSec: 6, endSec: 12 }] })), model: hop.modelName, inputSha256: "sha" }));
    const result = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", second.d), true).answer, target);
    expect(result.sections.map(s => [s.startSec, s.endSec])).toEqual([[0, 12]]);
    expect(second.mocks.refine).toHaveBeenCalledTimes(1);
    expect(second.mocks.compose).toHaveBeenCalledTimes(1);
    const names = Array.from(second.records.keys()).map(k => k.split("/").at(-1));
    expect(names).toContain("refine-hop-1-z-ai_glm-5.3-flashx-sections-restored.json");
    expect(names).not.toContain("refine-hop-1-z-ai_glm-5.3-flashx-rejected.json");
    const restored = second.records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/refine-hop-1-z-ai_glm-5.3-flashx-sections-restored.json") as any;
    expect(restored.after).toEqual(proposal().sections);
    expect(restored.fixes.length).toBeGreaterThan(0);
    // refine 的硬约束照抄 candidate.sections 而非 sourceEvidence.sections，并带回包骨架
    const refineReq = (second.mocks.refine.mock.calls as unknown as [any][])[0][0].requirements as string;
    expect(refineReq).toContain("照抄输入 candidate.sections");
    expect(refineReq).not.toContain("照抄所给 sourceEvidence.sections");
    expect(refineReq).toContain("【回包骨架");
    const third = fixture();
    third.mocks.refine.mockImplementationOnce(async () => { throw new CreativeHopTransportError("GLM 5.3 FlashX · OpenRouter 通道失败（HTTP 503）：down", 503); });
    const out = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", third.d), true).answer, target);
    expect(out.review?.model).toBe("glm-5.3-flashx");
    expect((third.records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/refine-hop-used.json") as any).hop).toBe(2);
  });
  it("1109 探针四类 refine 写坏：review-only 根对象 / 漏 limitationsZh / 坏证据路径 / visualZh 改回证据原文 → 同一跳一次通过，落 envelope-repaired", async () => {
    const { d, mocks, records } = fixture();
    const draftSections = proposal().sections;
    mocks.refine.mockImplementationOnce(async (input: any, _m: string, _s: unknown, hop: CreativeLlmHop) => ({
      text: JSON.stringify({
        proposal: { ...input.candidate, sections: [{ ...draftSections[0], emotion: { ...emotion, visualZh: "仅音频，未观察画面" } }] },
        review: { verdict: "revise", summaryZh: "一处文案", findings: [{ id: "f1", severity: "note", evidencePaths: ["/candidate/sections/0/visualZh", "/candidate/unsections"], observationZh: "o", suggestionZh: "s" }], mediaReview: [], inspirationZh: ["灵感"] },
        changesZh: "补了画面建议",
      }),
      model: hop.modelName, inputSha256: "sha",
    }));
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true).answer, target);
    expect(mocks.refine).toHaveBeenCalledTimes(1);
    expect(accepted.sections).toEqual(draftSections);
    expect(accepted.review?.limitationsZh).toEqual(["本次为创作结果审阅，依据已保存的音画分析；尚未人工验收"]);
    expect(accepted.review?.findings[0].evidencePaths).toEqual(["/candidate/sections/0/emotion/visualZh", "/candidate"]);
    expect(accepted.review?.revisionsZh).toEqual(["补了画面建议"]);
    const repaired = records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/refine-hop-1-z-ai_glm-5.3-flashx-envelope-repaired.json") as any;
    expect(repaired.fixes.envelope.map((f: any) => f.code)).toEqual(["changes_string"]);
    expect(repaired.fixes.review.map((f: any) => f.code)).toEqual(["limitations_missing", "evidence_path_normalized", "evidence_path_normalized"]);
    expect(records.has("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/refine-hop-1-z-ai_glm-5.3-flashx-sections-restored.json")).toBe(true);
    // review-only 根对象（第 1 跳重写的原样写坏）：以初稿为 proposal 包起来，审阅照常入账
    const second = fixture();
    second.mocks.refine.mockImplementationOnce(async (_input: any, _m: string, _s: unknown, hop: CreativeLlmHop) => ({
      text: JSON.stringify({ verdict: "approved", summaryZh: "无问题", findings: [], mediaReview: [], inspirationZh: ["灵感"], limitationsZh: ["离线"] }),
      model: hop.modelName, inputSha256: "sha",
    }));
    const kept = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", second.d), true).answer, target);
    expect(second.mocks.refine).toHaveBeenCalledTimes(1);
    expect(kept.review?.verdict).toBe("approved");
    expect(kept.review?.revisionsZh?.[0]).toContain("原稿保留");
    const shell = second.records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/refine-hop-1-z-ai_glm-5.3-flashx-envelope-repaired.json") as any;
    expect(shell.fixes.envelope.map((f: any) => f.code)).toEqual(["review_only_root", "changes_missing"]);
  });
  it("线上第四次重跑：镜头 15.5s 超限 → 确定性等分，不重 compose，落 glm-draft-shots-split", async () => {
    const { d, mocks, records } = fixture();
    const bad = JSON.parse(JSON.stringify({ ...proposal(), sections: [{ ...proposal().sections[0], endSec: 20 }] }));
    for (const c of bad.concepts) {
      c.plan.audioDurationSec = 20;
      // 0–15.5 生成镜（超 15s，GLM 两次都不切）+ 15.5–20 对口型镜（4.5s 合法）
      c.plan.shots = [
        { id: "long", startSec: 0, endSec: 15.5, kind: "generated", visualPrompt: "长镜", cameraPrompt: "推", lyricQuote: "", referenceIndices: [] },
        { ...c.plan.shots[0], startSec: 15.5, endSec: 20 },
      ];
    }
    const wide = { ...target, audio: { ...target.audio, durationSec: 20 } };
    mocks.read.mockResolvedValue({ buffer: Buffer.from("test-audio"), mimeType: "audio/wav", durationSec: 20 });
    mocks.generate.mockResolvedValue({ text: JSON.stringify({ kind: "native_music_evidence_v1", sourceKey: target.sourceKey, summaryZh: "持续人声", sections: bad.sections, uncertaintiesZh: [] }), candidates: [{ finishReason: "STOP" }], modelVersion: "gemini-4-hydrogen", usageMetadata: { promptTokensDetails: [{ modality: "AUDIO", tokenCount: 30 }] } });
    composeText(mocks, bad);
    const accepted = parseMusicMvAdvisorProposal(parseAskJson(await askMusicMvAdvisor(7, wide, "设计MV", d), true).answer, wide);
    expect(mocks.compose).toHaveBeenCalledTimes(1);
    expect(accepted.concepts[0].plan.shots.map(s => [s.id, s.startSec, s.endSec])).toEqual([["long", 0, 7.75], ["long-2", 7.75, 15.5], ["sing", 15.5, 20]]);
    expect(accepted.concepts[0].plan.shots[1].visualPrompt).toBe("长镜（续）");
    const split = records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/${HOP1}-repaired.json`) as any;
    expect(split.fixes.shots).toHaveLength(4);
    expect(split.fixes.shots.map((f: any) => [f.concept, f.id, f.action])).toEqual([[0, "long", "split"], [1, "long", "split"], [2, "long", "split"], [3, "long", "split"]]);
  });
  it("四份完整方案超过旧12000字限制仍原样消费", () => {
    const p = proposal();
    for (const c of p.concepts)
      c.plan.shots[0].visualPrompt = "主唱望向窗外。".repeat(450);
    const raw = JSON.parse(JSON.stringify(p));
    expect(JSON.stringify(raw).length).toBeGreaterThan(12000);
    expect(
      JSON.parse(parseAskJson(JSON.stringify({ answer: raw }), true).answer)
    ).toEqual(raw);
  });
  it("拒绝越界切片、未提供素材和缺人物的演唱", () => {
    const p = JSON.parse(JSON.stringify(proposal()));
    p.concepts[0].plan.shots[1].sourceClip.sourceStartSec = 29;
    expect(() => parseMusicMvAdvisorProposal(p, target)).toThrow();
    p.concepts[0].plan.shots[1].sourceClip.sourceStartSec = 7;
    p.concepts[0].plan.shots[1].sourceClip.assetId = "invented";
    expect(() => parseMusicMvAdvisorProposal(p, target)).toThrow("未提供");
    p.concepts[0].plan.shots[1].sourceClip.assetId = "street";
    p.concepts[0].plan.shots[0].referenceIndices = [];
    expect(() => parseMusicMvAdvisorProposal(p, target)).toThrow();
  });
});

describe("1109 逐窗节拍阶段（audiomap + 三跳链）", () => {
  it("有拍点网格时：主推荐方案的生成/演唱镜带逐窗节拍、复杂度与 audiomap；素材段不出窗；证据落盘", async () => {
    const { d, records, mocks } = fixture();
    const grid = { bpm: 120, beatSec: 0.5, phaseSec: 0, source: "creative_prompt" as const, beatConfidence: 0.7, segments: [{ startSec: 0, endSec: 12, energy: 1, beatConfidence: 0.7, pacing: "beat" as const }], strongBeatsSec: [0, 2, 4] };
    (d as any).beatGrid = vi.fn(async () => grid);
    mocks.compose.mockImplementationOnce(async (_i: string, _input: unknown, save: (n: string, v: unknown) => Promise<unknown>, hop: CreativeLlmHop) => {
      await save("raw", { model: hop.modelName });
      return { text: JSON.stringify(proposal()), model: hop.modelName };
    });
    mocks.compose.mockImplementationOnce(async (instructions: string, input: any, save: (n: string, v: unknown) => Promise<unknown>, hop: CreativeLlmHop) => {
      expect(instructions).toContain("逐窗节拍");
      expect(input.shots.map((s: any) => s.id)).toEqual(["sing"]);
      expect(input.beatGrid.segments[0].pacing).toBe("beat");
      await save("raw", { model: hop.modelName });
      return { text: JSON.stringify({ shots: [{ id: "sing", continuesFromPrevious: false, complexity: { people: 1, action: "light", contact: false, cameraSetups: 1, scenes: 1 },
        beats: [
          { startSec: 0, endSec: 3, actionZh: "主唱抬眼开口", cameraZh: "近景缓推", lightingZh: "暖侧光", moodZh: "克制", sfxZh: "室内底噪", lipSync: true, lyricZh: "归来" },
          { startSec: 3, endSec: 6, actionZh: "主唱闭眼换气", cameraZh: "停稳", lightingZh: "暖光收", moodZh: "释然", sfxZh: "衣料轻响", lipSync: false },
        ] }] }), model: hop.modelName };
    });
    const answer = parseAskJson(await askMusicMvAdvisor(7, target, "设计MV", d), true);
    const accepted = parseMusicMvAdvisorProposal(answer.answer, target);
    const main = accepted.concepts[0]!.plan;
    expect(main.beatGrid).toMatchObject({ bpm: 120, beatConfidence: 0.7 });
    expect((main.beatGrid as any).strongBeatsSec).toBeUndefined();
    expect(main.shots[0]!.beats?.map(b => [b.startSec, b.endSec, b.lipSync])).toEqual([[0, 3, true], [3, 6, false]]);
    expect(main.shots[0]!.complexity?.people).toBe(1);
    expect(main.shots[1]!.beats).toBeUndefined();
    expect(accepted.concepts[1]!.plan.shots[0]!.beats).toBeUndefined();
    const names = Array.from(records.keys()).map(k => k.split("/").at(-1));
    expect(names).toContain("beat-grid.json");
    expect(names).toContain("beats-1-hop-used.json");
    expect(names).toContain("beats-summary.json");
    expect((records.get(`canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/accepted.json`) as any).beatsReport.failedShotIds).toEqual([]);
  });
});


describe("1111 MV 整片编排引擎：标准（缺省不变）/ 深度（Carbon 三通道，失败回落原三跳并标注）", () => {
  const carbonHops: CreativeLlmHop[] = (["evolink", "gemini_api", "vertex"] as const).map((channel) => ({
    modelName: "gemini-4-carbon", gateway: "gemini_carbon" as const, carbonChannel: channel, label: `gemini-4-carbon · ${channel}`,
  }));
  const hopsOf = (mocks: ReturnType<typeof fixture>["mocks"]) =>
    (mocks.compose.mock.calls as unknown as [string, unknown, unknown, CreativeLlmHop][]).map((c) => `${c[3].gateway}:${c[3].carbonChannel ?? c[3].modelName}`);
  const answerOf = async (raw: Promise<string>) => { const a = parseAskJson(await raw, true).answer as unknown; return (typeof a === "string" ? JSON.parse(a) : a) as any; };
  const ACCEPTED = "canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/accepted.json";

  it("缺省标准编排：只走原三跳、不取 Carbon 跳，结果标注 standard", async () => {
    const { d, mocks, records } = fixture();
    const deepComposeHops = vi.fn(async () => carbonHops);
    (d as any).deepComposeHops = deepComposeHops;
    const answer = await answerOf(askMusicMvAdvisor(7, target, "设计MV", d));
    expect(deepComposeHops).not.toHaveBeenCalled();
    expect(hopsOf(mocks)).toEqual(["auto:z-ai/glm-5.3-flashx"]);
    expect(answer.composeLine).toEqual({ requested: "standard", compose: "standard" });
    expect(parseMusicMvAdvisorProposal(answer, target).composeLine?.compose).toBe("standard");
    expect((records.get(ACCEPTED) as any).composeEngine).toBe("standard");
  });

  it("深度编排：Carbon 首通道出稿即用，同一合同与校验；refine 仍走原三跳", async () => {
    const { d, mocks, records } = fixture();
    (d as any).deepComposeHops = vi.fn(async () => carbonHops);
    const answer = await answerOf(askMusicMvAdvisor(7, target, "设计MV", d, "mv", { composeEngine: "deep" }));
    expect(hopsOf(mocks)).toEqual(["gemini_carbon:evolink"]);
    expect(answer.composeLine).toEqual({ requested: "deep", compose: "deep" });
    const used = records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/compose-hop-used.json") as any;
    expect([used.hop, used.gateway]).toEqual([1, "gemini_carbon"]);
    expect((mocks.refine.mock.calls as unknown as [unknown, string, unknown, CreativeLlmHop][])[0]![3].gateway).toBe("auto");
    expect(Array.from(records.keys()).map((k) => k.split("/").at(-1))).toContain("compose-hop-1-gemini-4-carbon@evolink-decoded.json");
  });

  it("深度编排 Carbon 三通道全失败 → 回落原三跳第一跳出稿，结果标注实际为标准编排", async () => {
    const { d, mocks, records } = fixture();
    (d as any).deepComposeHops = vi.fn(async () => carbonHops);
    for (let i = 0; i < 3; i += 1) mocks.compose.mockImplementationOnce(async () => { throw new CreativeHopTransportError("gemini-4-carbon 通道失败（请求超时）"); });
    const answer = await answerOf(askMusicMvAdvisor(7, target, "设计MV", d, "mv", { composeEngine: "deep" }));
    expect(hopsOf(mocks)).toEqual(["gemini_carbon:evolink", "gemini_carbon:gemini_api", "gemini_carbon:vertex", "auto:z-ai/glm-5.3-flashx"]);
    expect(answer.composeLine).toEqual({ requested: "deep", compose: "standard" });
    const used = records.get("canvas-music-mv/advisor/7/11111111-1111-4111-8111-111111111111/compose-hop-used.json") as any;
    expect([used.hop, used.gateway]).toEqual([4, "auto"]);
    expect(used.failuresZh).toHaveLength(3);
    // 前台文案只出中性叫法：标注里没有模型名 / 通道名
    expect(JSON.stringify(answer.composeLine)).not.toMatch(/gemini|carbon|evolink|vertex|glm/i);
  });

  it("歌曲 / 学习用途忽略编排引擎（只作用于 MV 整片编排）", async () => {
    const { d } = fixture();
    const deepComposeHops = vi.fn(async () => carbonHops);
    (d as any).deepComposeHops = deepComposeHops;
    await askMusicMvAdvisor(7, target, "设计MV", d, "mv", { composeEngine: "standard" });
    expect(deepComposeHops).not.toHaveBeenCalled();
  });
});
