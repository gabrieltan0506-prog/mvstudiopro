import { describe, expect, it } from "vitest";
import { nativeDeepReadModelMayOmitAudioTokens } from "./manhuaNativeAudioAnalysis";
import { resolveManhuaNativeDeepReadEscalationModelFor } from "./manhuaNativeDeepReadJob";

describe("读片回执 AUDIO 用量口径", () => {
  it("4 代模型（含 Hydrogen）回执不单列 AUDIO，不据此拒收段缓存", () => {
    for (const model of ["gemini-4-argon", "gemini-4-carbon", "gemini-4-hydrogen"]) {
      expect(nativeDeepReadModelMayOmitAudioTokens(model)).toBe(true);
    }
  });
  it("3.8 Flash 与 3.1 Pro 仍要求 AUDIO 用量", () => {
    expect(nativeDeepReadModelMayOmitAudioTokens("gemini-3.8-flash")).toBe(false);
    expect(nativeDeepReadModelMayOmitAudioTokens("gemini-3.1-pro-preview")).toBe(false);
  });
});

describe("单片五发不过后的重读模型", () => {
  it("站长 2026-12-17 Q2：Hydrogen 首读五发不过不升级任何模型（不改 3.8 Flash、也不升 Carbon），不随环境变量变化", () => {
    expect(resolveManhuaNativeDeepReadEscalationModelFor("gemini-4-hydrogen", {})).toBe("gemini-4-hydrogen");
    expect(resolveManhuaNativeDeepReadEscalationModelFor("gemini-4-hydrogen", { MANHUA_DEEP_READ_ESCALATION_MODEL: "gemini-4-carbon" })).toBe("gemini-4-hydrogen");
    expect(resolveManhuaNativeDeepReadEscalationModelFor("gemini-4-hydrogen", { MANHUA_DEEP_READ_ESCALATION_MODEL: "gemini-3.8-flash" })).toBe("gemini-4-hydrogen");
    expect(resolveManhuaNativeDeepReadEscalationModelFor("gemini-4-hydrogen", { MANHUA_DEEP_READ_ESCALATION_MODEL: "gemini-3.9-flash", MANHUA_DEEP_READ_MODEL: "gemini-4-hydrogen" })).toBe("gemini-4-hydrogen");
  });
  it("3.8 Flash 旧车道（恢复已付费原稿）同样不升级，不在 -g38f 系列里混入别的模型", () => {
    expect(resolveManhuaNativeDeepReadEscalationModelFor("gemini-3.8-flash", {})).toBe("gemini-3.8-flash");
    expect(resolveManhuaNativeDeepReadEscalationModelFor("gemini-3.8-flash", { MANHUA_DEEP_READ_ESCALATION_MODEL: "gemini-4-carbon" })).toBe("gemini-3.8-flash");
  });
  it("其他首读模型仍按配置（缺省同首读 = 不升级）", () => {
    expect(resolveManhuaNativeDeepReadEscalationModelFor("gemini-3.9-flash", { MANHUA_DEEP_READ_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    expect(resolveManhuaNativeDeepReadEscalationModelFor("gemini-3.9-flash", { MANHUA_DEEP_READ_ESCALATION_MODEL: "gemini-4.0-flash" })).toBe("gemini-4.0-flash");
  });
});
