import { describe, expect, it } from "vitest";
import {
  NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH,
  NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH,
  NATIVE_DEEP_READ_RESUME_SERIES_MISMATCH_ZH,
  assertNativeDeepReadResumeSeriesPlan,
  hasNativeDeepReadJobFields,
  nativeDeepReadResumeLaneModel,
  nativeDeepReadSeriesKeyForModel,
  parseNativeDeepReadJobConfirmation,
  parseNewNativeDeepReadJobConfirmation,
  readNativeDeepReadResumeSeriesKey,
} from "./manhuaNativeDeepReadJob";

const params = { url: "https://www.douyin.com/video/12345", batchSize: 1,
  nativeDeepReadConfirmed: true, nativeMaxCalls: 200, nativePlanLimit: 1 };
const MODEL_NAME_PATTERN = /gemini|argon|flash|hydrogen|pro\b|3\.8|3\.1|g4a|g38f/i;
const HYDROGEN_SERIES = nativeDeepReadSeriesKeyForModel("abc", "gemini-4-hydrogen");

describe("已入库系列按原保存模型续学（#1771 回归）", () => {
  it("未配置 Argon 时：已入库的 -g4a 系列照旧按 Argon 续学，不被当前配置拒收", () => {
    const resumed = parseNewNativeDeepReadJobConfirmation(
      { ...params, nativeReadModel: "gemini-4-argon", nativeResumeSeriesKey: "abc123-g4a" },
      { env: {}, storedSeriesKey: "abc123-g4a" },
    );
    expect(resumed.readModel).toBe("gemini-4-argon");
    // 续学落回同一系列车道，段缓存 / 已付费证据身份不变
    expect(nativeDeepReadSeriesKeyForModel("abc123-g4a", resumed.readModel)).toBe("abc123-g4a");
    // worker 侧按保存的模型恢复，与当前配置无关
    expect(parseNativeDeepReadJobConfirmation({ ...params, nativeReadModel: resumed.readModel }).readModel).toBe("gemini-4-argon");
  });

  it("客户端没带模型时，已入库系列仍按系列模型续学，不换成当前配置模型", () => {
    const env = { MANHUA_DEEP_READ_MODEL: "gemini-3.9-flash" };
    expect(parseNewNativeDeepReadJobConfirmation(params, { env, storedSeriesKey: "abc-g4a" }).readModel).toBe("gemini-4-argon");
    expect(parseNewNativeDeepReadJobConfirmation(params, { env, storedSeriesKey: HYDROGEN_SERIES }).readModel).toBe("gemini-4-hydrogen");
    // 2026-12-17 Q1：-g38f（3.8 Flash 已由 Hydrogen 取代）不再续学，另见下方专用用例
    expect(() => parseNewNativeDeepReadJobConfirmation(params, { env, storedSeriesKey: "abc-g38f" })).toThrow(NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH);
  });

  it("配置换成别的模型后，旧配置模型车道（-gm-）的已入库系列仍按原模型续学", () => {
    const key = nativeDeepReadSeriesKeyForModel("abc123", "gemini-3.9-flash");
    const env = { MANHUA_DEEP_READ_MODEL: "gemini-4.0-flash" };
    expect(() => parseNewNativeDeepReadJobConfirmation({ ...params, nativeReadModel: "gemini-3.9-flash" }, { env }))
      .toThrow(NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH);
    expect(parseNewNativeDeepReadJobConfirmation({ ...params, nativeReadModel: "gemini-3.9-flash" }, { env, storedSeriesKey: key }).readModel)
      .toBe("gemini-3.9-flash");
  });

  it("不拿别的模型去续这个系列：显式模型与系列模型不一致即拒收，哪怕该模型当前可新发", () => {
    expect(() => parseNewNativeDeepReadJobConfirmation(
      { ...params, nativeReadModel: "gemini-3.8-flash" }, { env: {}, storedSeriesKey: "abc-g4a" },
    )).toThrow(NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH);
    expect(() => parseNewNativeDeepReadJobConfirmation(
      { ...params, nativeReadModel: "gemini-4-argon" }, { env: { MANHUA_DEEP_READ_MODEL: "gemini-4-argon" }, storedSeriesKey: HYDROGEN_SERIES },
    )).toThrow(NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH);
    expect(() => parseNewNativeDeepReadJobConfirmation(
      { ...params, nativeReadModel: "gemini-4-hydrogen" }, { env: {}, storedSeriesKey: "abc-g4a" },
    )).toThrow(NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH);
  });

  it("新系列才用配置模型：没有服务端核实过的系列键，客户端只声明续学不作数", () => {
    // 客户端自带 nativeResumeSeriesKey 但服务端未核实（未传 storedSeriesKey）→ 仍按新任务规则拒收
    expect(() => parseNewNativeDeepReadJobConfirmation(
      { ...params, nativeReadModel: "gemini-4-argon", nativeResumeSeriesKey: "abc-g4a" }, { env: {} },
    )).toThrow(NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH);
    expect(parseNewNativeDeepReadJobConfirmation(params, { env: {} }).readModel).toBe("gemini-4-hydrogen");
    expect(parseNewNativeDeepReadJobConfirmation(params, { env: { MANHUA_DEEP_READ_MODEL: "gemini-3.9-flash" } }).readModel).toBe("gemini-3.9-flash");
  });

  it("无后缀的历史车道不因续学重启：仍按配置模型（另起车道），显式要旧模型照旧拒收", () => {
    expect(nativeDeepReadResumeLaneModel("abc123")).toBeUndefined();
    const resumed = parseNewNativeDeepReadJobConfirmation(params, { env: {}, storedSeriesKey: "abc123" });
    expect(resumed.readModel).toBe("gemini-4-hydrogen");
    expect(nativeDeepReadSeriesKeyForModel("abc123", resumed.readModel)).toBe("abc123-gm-4-hydrogen");
    expect(() => parseNewNativeDeepReadJobConfirmation(
      { ...params, nativeReadModel: "gemini-3.1-pro-preview" }, { env: {}, storedSeriesKey: "abc123" },
    )).toThrow(NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH);
  });

  it("站长 2026-12-17 Q1：-g38f 系列续学一律拒收并提示另起新学习（核实过或仅客户端声明都拒）；不混模型、不另起 Hydrogen 车道", () => {
    expect(NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH).toBe("此系列的读片模型已由新型号取代，请另起新学习；已学的卡照常可读");
    for (const nativeReadModel of [undefined, "gemini-3.8-flash", "gemini-4-hydrogen"]) {
      const withModel = nativeReadModel ? { ...params, nativeReadModel } : params;
      // 服务端核实过的 -g38f 系列
      expect(() => parseNewNativeDeepReadJobConfirmation({ ...withModel, nativeResumeSeriesKey: "abc-g38f" }, { env: {}, storedSeriesKey: "abc-g38f" }))
        .toThrow(NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH);
      // 客户端声明续学 -g38f 但未核实：同样拒收，不被别名成 Hydrogen 另起系列
      expect(() => parseNewNativeDeepReadJobConfirmation({ ...withModel, nativeResumeSeriesKey: "abc-g38f" }, { env: {} }))
        .toThrow(NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH);
    }
    // 升级档也不能借道续 -g38f
    expect(() => parseNewNativeDeepReadJobConfirmation({ ...params, nativeReadTier: "upgrade" }, { env: {}, storedSeriesKey: "abc-g38f" }))
      .toThrow(NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH);
    // 已学的卡照常可读：worker / 读取侧仍按 -g38f 身份解析出 3.8 Flash，系列键不变
    expect(nativeDeepReadResumeLaneModel("abc-g38f")).toBe("gemini-3.8-flash");
    expect(parseNativeDeepReadJobConfirmation({ ...params, nativeReadModel: "gemini-3.8-flash" }).readModel).toBe("gemini-3.8-flash");
    expect(nativeDeepReadSeriesKeyForModel("abc-g38f", "gemini-3.8-flash")).toBe("abc-g38f");
  });

  it("站长 2026-12-17：新学习前端旧缓存送 3.8 Flash → 改用 Hydrogen（新系列 -gm-4-hydrogen），不报错", () => {
    const fresh = parseNewNativeDeepReadJobConfirmation({ ...params, nativeReadModel: "gemini-3.8-flash" }, { env: {} });
    expect(fresh.readModel).toBe("gemini-4-hydrogen");
    expect(nativeDeepReadSeriesKeyForModel("abc123", fresh.readModel)).toBe("abc123-gm-4-hydrogen");
    expect(parseNewNativeDeepReadJobConfirmation({ ...params, nativeReadModel: " gemini-3.8-flash " }, { env: {} }).readModel).toBe("gemini-4-hydrogen");
    // 无后缀历史车道（核实过）也按新学习规则：别名后落 Hydrogen 新车道
    expect(parseNewNativeDeepReadJobConfirmation({ ...params, nativeReadModel: "gemini-3.8-flash" }, { env: {}, storedSeriesKey: "abc123" }).readModel)
      .toBe("gemini-4-hydrogen");
    // 升级档显式送 3.8 Flash 仍与档位冲突拒收（不悄悄降档）
    expect(() => parseNewNativeDeepReadJobConfirmation({ ...params, nativeReadTier: "upgrade", nativeReadModel: "gemini-3.8-flash" }, { env: {} }))
      .toThrow(NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH);
  });

  it("拒收提示不含模型名", () => {
    for (const message of [NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH, NATIVE_DEEP_READ_RESUME_SERIES_MISMATCH_ZH, NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH]) {
      expect(message).not.toMatch(MODEL_NAME_PATTERN);
    }
    let thrown = "";
    try {
      parseNewNativeDeepReadJobConfirmation({ ...params, nativeReadModel: "gemini-4-argon" }, { env: {} });
    } catch (error) { thrown = (error as Error).message; }
    expect(thrown).toBe(NATIVE_DEEP_READ_READ_MODEL_REJECTED_ZH);
  });

  it("续学系列键：格式校验、属原生精读字段（无确认的旁路任务关闭式拒绝）", () => {
    expect(readNativeDeepReadResumeSeriesKey({})).toBeUndefined();
    expect(readNativeDeepReadResumeSeriesKey({ nativeResumeSeriesKey: "abc-g4a" })).toBe("abc-g4a");
    for (const bad of ["../x", "a/b", "a".repeat(41), 12, {}]) {
      expect(() => readNativeDeepReadResumeSeriesKey({ nativeResumeSeriesKey: bad })).toThrow("续学系列标识无效");
    }
    expect(hasNativeDeepReadJobFields({ nativeResumeSeriesKey: "abc-g4a" })).toBe(true);
  });
});

describe("worker 续学绑定：非配置模型只能落在被续的那个系列", () => {
  it("计划系列 = 续学系列 → 放行；无续学键 → 不干预", () => {
    expect(() => assertNativeDeepReadResumeSeriesPlan({ resumeSeriesKey: "abc-g4a", readModel: "gemini-4-argon", planSeriesKey: "abc-g4a", env: {} })).not.toThrow();
    expect(() => assertNativeDeepReadResumeSeriesPlan({ readModel: "gemini-4-argon", planSeriesKey: "zzz-g4a", env: {} })).not.toThrow();
  });
  it("计划解析成另一个系列且模型当前不可新发 → 拒收，不用非配置模型另起新系列", () => {
    expect(() => assertNativeDeepReadResumeSeriesPlan({ resumeSeriesKey: "abc-g4a", readModel: "gemini-4-argon", planSeriesKey: "zzz-g4a", env: {} }))
      .toThrow(NATIVE_DEEP_READ_RESUME_SERIES_MISMATCH_ZH);
  });
  it("模型当前可新发（配置模型 / 标准档 Hydrogen 车道）时沿用既有行为，不因系列键不同拒收", () => {
    expect(() => assertNativeDeepReadResumeSeriesPlan({ resumeSeriesKey: HYDROGEN_SERIES, readModel: "gemini-4-hydrogen", planSeriesKey: "zzz-gm-4-hydrogen", env: {} })).not.toThrow();
    expect(() => assertNativeDeepReadResumeSeriesPlan({ resumeSeriesKey: "abc-g4a", readModel: "gemini-4-argon", planSeriesKey: "zzz-g4a",
      env: { MANHUA_DEEP_READ_MODEL: "gemini-4-argon" } })).not.toThrow();
  });
  it("2026-12-17：3.8 Flash 已不可新发（已由 Hydrogen 取代），-g38f 计划系列不同即拒收", () => {
    expect(() => assertNativeDeepReadResumeSeriesPlan({ resumeSeriesKey: "abc-g38f", readModel: "gemini-3.8-flash", planSeriesKey: "zzz-g38f", env: {} }))
      .toThrow(NATIVE_DEEP_READ_RESUME_SERIES_MISMATCH_ZH);
    expect(() => assertNativeDeepReadResumeSeriesPlan({ resumeSeriesKey: "abc-g38f", readModel: "gemini-3.8-flash", planSeriesKey: "abc-g38f", env: {} })).not.toThrow();
  });
});
