import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BAZI_COVER_OPENAI_SIZE,
  BAZI_DAWN_ONLY_LINE,
  buildBaziCoverImagePrompt,
  composeImageryRelations,
  generateBaziCoverImage,
  imageryCardToScene,
  parseImageryCount,
  resetBaziCoverRuntimeForTest,
  signBaziCoverImageUrl,
  type BaziCoverImageDeps, BAZI_HIGH_SUN_LINE } from "./coverImage";
import { DEMO_BAZI_JOB_ID, demoBaziView } from "./demoFixture";

const frame = demoBaziView().frame!;
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
  Buffer.from("IHDR"),
  Buffer.from([0, 0, 4, 0, 0, 0, 6, 0]),
  Buffer.alloc(64),
]);

function memoryDeps(overrides: Partial<BaziCoverImageDeps> = {}) {
  const store = new Map<string, Buffer>();
  const logs: string[] = [];
  const deps: BaziCoverImageDeps = {
    generate: vi.fn(async () => "https://storage.example.test/generated/bazi-diagnosis-cover/x.png?X-Goog-Signature=secret"),
    download: vi.fn(async () => PNG),
    read: async (name) => store.get(name) ?? null,
    put: async (name, buf) => {
      store.set(name, buf);
    },
    createIfAbsent: async (name, buf) => {
      if (store.has(name)) return { created: false };
      store.set(name, buf);
      return { created: true };
    },
    sign: async (name) => `https://signed.example.test/${name}?sig=1`,
    sleep: async () => {},
    now: () => Date.parse("2026-12-03T10:00:00Z"),
    log: (line) => logs.push(line),
    ...overrides,
  };
  return { deps, store, logs };
}

beforeEach(() => resetBaziCoverRuntimeForTest());

describe("象名 → 景物映射", () => {
  it("数量词与映射", () => {
    expect(parseImageryCount("两座山")).toBe(2);
    expect(parseImageryCount("一棵树")).toBe(1);
    expect(parseImageryCount("库房")).toBe(1);
    expect(imageryCardToScene({ nameZh: "两座山" })).toMatchObject({ key: "mountain", count: 2 });
    expect(imageryCardToScene({ nameZh: "两座山" }).sceneEn).toContain("two soft rounded mountains");
    expect(imageryCardToScene({ nameZh: "一间库房" }).key).toBe("storehouse");
    expect(imageryCardToScene({ nameZh: "一间屋" }).key).toBe("house");
    expect(imageryCardToScene({ nameZh: "一把刀" }).key).toBe("metalware");
    expect(imageryCardToScene({ nameZh: "一团火" }).key).toBe("fire");
    expect(imageryCardToScene({ nameZh: "玉台" }).key).toBe("jade");
    expect(imageryCardToScene({ nameZh: "一座桥" }).key).toBe("bridge");
    expect(imageryCardToScene({ nameZh: "一盏灯" }).key).toBe("lamp");
    expect(imageryCardToScene({ nameZh: "一片田" }).key).toBe("field");
  });

  it("没有映射的象名原样写进描述", () => {
    const s = imageryCardToScene({ nameZh: "一面镜子" });
    expect(s.key).toBeUndefined();
    expect(s.sceneEn).toContain("「一面镜子」");
  });

  it("构图关系：树在两山之间、屋在树下", () => {
    const rel = composeImageryRelations(new Set(["mountain", "tree", "house", "stream"])).join("; ");
    expect(rel).toContain("between the mountains");
    expect(rel).toContain("cottage sits beneath the tree");
    expect(rel).toContain("stream lies in the foreground");
  });
});

describe("buildBaziCoverImagePrompt", () => {
  it("竖幅、写意水彩、留白、色调随五行、景物齐全、禁字禁章禁人脸", () => {
    const prompt = buildBaziCoverImagePrompt(frame);
    expect(prompt).toContain("vertical 2:3");
    expect(prompt).toMatch(/watercolor/);
    expect(prompt).toMatch(/gongbi/);
    expect(prompt).toMatch(/negative space/);
    // 演示盘主色水（黛蓝）、辅色金（月白藕粉）
    expect(prompt).toContain("indigo");
    expect(prompt).toContain("moon-white");
    // 每张取象卡都进描述（象名保留中文）
    for (const c of frame.imagery.cards) expect(prompt).toContain(`「${c.nameZh}」`);
    expect(prompt).toContain("old tree");
    expect(prompt).toContain("lantern");
    expect(prompt).toMatch(/no text of any kind/);
    expect(prompt).toMatch(/no seals or red stamps/);
    expect(prompt).toMatch(/no human faces/);
  });

  it("纯函数：同输入同输出；没有卡片也给出可用描述", () => {
    expect(buildBaziCoverImagePrompt(frame)).toBe(buildBaziCoverImagePrompt(frame));
    const empty = buildBaziCoverImagePrompt({ ...frame, imagery: { leadZh: "", cards: [], keyLineZh: "" } });
    expect(empty).toContain("two soft mountains");
  });

  it("木局取青绿、火局取朱砂暖光", () => {
    expect(buildBaziCoverImagePrompt({ ...frame, palette: { ...frame.palette, element: "木", accentElement: undefined } })).toContain("jade greens");
    expect(buildBaziCoverImagePrompt({ ...frame, palette: { ...frame.palette, element: "火", accentElement: undefined } })).toContain("cinnabar");
  });
});

describe("年轻命主只画清晨景", () => {
  const dusk = {
    ...frame,
    palette: { ...frame.palette, element: "火" as const, accentElement: "金" as const },
    imagery: { leadZh: "", cards: [{ nameZh: "一轮夕阳", basisZh: "时干丙", textZh: "黄昏时分的余晖" }, { nameZh: "一座山", basisZh: "年支戌", textZh: "靠山" }, { nameZh: "一片暮色", basisZh: "日支酉", textZh: "落日" }], keyLineZh: "晚霞满天" },
  };
  it("dawnOnly：加清晨时辰句，太阳画朝阳，色调与中文说明里不留黄昏字眼", () => {
    const p = buildBaziCoverImagePrompt({ ...dusk, cover: { ...dusk.cover, dawnOnly: true } });
    expect(p).toContain(BAZI_DAWN_ONLY_LINE);
    expect(p).toContain("rising morning sun");
    expect(p).toContain("sunrise warmth");
    expect(p).toContain("mauve dawn");
    expect(p).not.toMatch(/sunset warmth|mauve dusk|low sun with warm haze/);
    expect(p).not.toMatch(/夕阳|落日|黄昏|暮色|晚霞/);
  });
  it("没有 dawnOnly（35 岁以上或旧单）：描述不变", () => {
    const p = buildBaziCoverImagePrompt(dusk);
    expect(p).not.toContain(BAZI_DAWN_ONLY_LINE);
    expect(p).toContain("soft sunset warmth");
    expect(p).toContain("一轮夕阳");
  });
});

describe("generateBaziCoverImage", () => {
  it("走统一入口、固定授权档与高质量、竖幅尺寸；镜像到用户前缀；请求与回执存证", async () => {
    const { deps, store } = memoryDeps();
    const r = await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps);
    expect(r?.imageUrl).toBe(`https://signed.example.test/bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/cover.png?sig=1`);
    const opts = (deps.generate as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(opts).toMatchObject({
      openaiImageVariant: "sunburst",
      requireImageVariant: true,
      qualityOverride: "medium",
      openaiSize: BAZI_COVER_OPENAI_SIZE,
      onImageText: "forbid",
      imageLane: "asset",
    });
    expect(store.get(`bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/cover.png`)).toEqual(PNG);
    const record = JSON.parse(store.get(`bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/cover.json`)!.toString());
    expect(record).toMatchObject({ objectName: `bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/cover.png`, mimeType: "image/png", width: 1024, height: 1536 });
    const request = JSON.parse(store.get(`bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/evidence/cover/attempt-1/request.json`)!.toString());
    expect(request.options.englishPrompt).toContain("vertical 2:3");
    const receipt = JSON.parse(store.get(`bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/evidence/cover/attempt-1/receipt.json`)!.toString());
    expect(receipt.ok).toBe(true);
    // 签名参数不落盘
    expect(JSON.stringify(receipt)).not.toContain("secret");
  });

  it("同一 jobId 已有图：直接返回，不重复出图；同机并发只出一次", async () => {
    const { deps } = memoryDeps();
    const [a, b] = await Promise.all([
      generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps),
      generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps),
    ]);
    expect(a).toEqual(b);
    const again = await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps);
    expect(again?.imageUrl).toBe(a?.imageUrl);
    expect(deps.generate).toHaveBeenCalledTimes(1);
    expect(await signBaziCoverImageUrl(7, DEMO_BAZI_JOB_ID, deps)).toBe(a?.imageUrl);
  });

  it("出图失败返回 null、不抛；明确失败后下次可再试一次，之后不再试", async () => {
    const { deps, logs } = memoryDeps({ generate: vi.fn(async () => null) });
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    expect(deps.generate).toHaveBeenCalledTimes(2);
    expect(logs.some((l) => l.includes("attempts_exhausted"))).toBe(true);
  });

  it("入口抛异常（含结果不明）返回 null；结果不明不再重买", async () => {
    const unknown = Object.assign(new Error("maybe created"), { kind: "unknown" });
    const { deps } = memoryDeps({ generate: vi.fn(async () => { throw unknown; }) });
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    expect(deps.generate).toHaveBeenCalledTimes(1);
  });

  it("已出图但落库失败：重试下载，仍失败记为结果不明、不重买", async () => {
    const download = vi.fn(async () => { throw new Error("net"); });
    const { deps } = memoryDeps({ download });
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    expect(download).toHaveBeenCalledTimes(3);
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    expect(deps.generate).toHaveBeenCalledTimes(1);
  });

  it("别处已占号且仍在跑：不重复出图", async () => {
    const { deps, store } = memoryDeps();
    store.set(`bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/evidence/cover/attempt-1/request.json`, Buffer.from(JSON.stringify({ attempt: 1, at: "2026-12-03T09:55:00Z" })));
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    expect(deps.generate).not.toHaveBeenCalled();
  });

  it("非图片字节不收；非法 jobId 直接 null", async () => {
    const { deps } = memoryDeps({ download: vi.fn(async () => Buffer.from("<html>error</html>")) });
    expect(await generateBaziCoverImage({ jobId: DEMO_BAZI_JOB_ID, userId: 7, frame }, deps)).toBeNull();
    const { deps: d2 } = memoryDeps();
    expect(await generateBaziCoverImage({ jobId: "../evil", userId: 7, frame }, d2)).toBeNull();
    expect(d2.generate).not.toHaveBeenCalled();
  });
});

describe("封面画风（命主自选）", () => {
  const base = { imagery: { leadZh: "", keyLineZh: "", cards: [{ nameZh: "一轮太阳", basisZh: "", textZh: "" }] }, palette: { element: "土" } } as any;
  it("缺省水墨：风格句不变，不画人", () => {
    const p = buildBaziCoverImagePrompt({ ...base, cover: {} });
    expect(p).toContain("ink-wash");
    expect(p).toContain("No people");
  });
  it("现代都市：写实都市风格句；年轻命主画高悬的太阳，不贴地平线", () => {
    const p = buildBaziCoverImagePrompt({ ...base, cover: { style: "city", dawnOnly: true } });
    expect(p).toContain("contemporary urban photograph");
    expect(p).toContain(BAZI_HIGH_SUN_LINE);
    expect(p).not.toContain("just above the horizon");
    expect(p).toContain("No people");
  });
  it("动画人物：只画一位自创的风格化人物，按命主性别，不照真人", () => {
    const p = buildBaziCoverImagePrompt({ ...base, cover: { style: "figure", figureGender: "female" } });
    expect(p).toContain("3D animated film still");
    expect(p).toContain("young woman");
    expect(p).toContain("do not resemble any real person");
    expect(p).not.toContain("No people");
  });
});
