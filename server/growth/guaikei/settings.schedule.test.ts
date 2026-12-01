/**
 * 独立测试（测试工程师，2026-12-01）：抖音、小红书外部采集由每天两窗（18、22 点）改为四窗（9、13、20、23 点）。
 * 站长规则：默认值改为四窗；已存配置只有某平台 hours 仍恰为 [18, 22] 时才在读取时迁移，任何改过的值不动，迁移幂等；
 * TikTok、视频号仍每小时。时间窗口 = 中心小时前后各一小时（北京时间）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ReactElement } from "react";
import {
  defaultGuaikeiSettings, guaikeiDiscoveryKeywords, guaikeiPlatformSettingsSchema, guaikeiSettingsSchema, guaikeiPlatforms,
  type GuaikeiSettings,
} from "../../../shared/guaikei";
import { GuaikeiAutomation, dueGuaikeiRun, migrateGuaikeiState } from "./automation";

// ── 设置界面：用真组件的保存按钮跑真解析逻辑（不渲染 DOM：替换 useState / trpc，直接调用组件拿 JSX 树）──
const ui = vi.hoisted(() => ({
  states: [] as unknown[], setters: [] as Array<ReturnType<typeof vi.fn>>,
  mutate: null as null | ((data: unknown) => void), settings: null as unknown,
}));
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  let call = 0;
  return { ...actual, useState: (initial: unknown) => {
    const i = call++ % 3; // 组件依次用 draft / message / hoursText 三个 state
    if (!ui.setters[i]) ui.setters[i] = vi.fn();
    return [i < ui.states.length && ui.states[i] !== undefined ? ui.states[i] : initial, ui.setters[i]];
  } };
});
vi.mock("@/lib/trpc", () => ({ trpc: {
  guaikei: {
    settings: { useQuery: () => ({ data: { settings: ui.settings }, error: null }) },
    balance: { useQuery: () => ({ data: undefined, error: null, isFetching: false, refetch: () => {} }) },
    saveSettings: { useMutation: () => ({ isPending: false, mutate: (data: unknown) => ui.mutate?.(data) }) },
  },
  useUtils: () => ({ guaikei: { settings: { invalidate: async () => {} } } }),
} }));

type State = Parameters<typeof dueGuaikeiRun>[0];
type Platform = (typeof guaikeiPlatforms)[number];
const NEW = [9, 13, 20, 23];
const OLD = [18, 22];
/** 北京时间 2026-12-day hh:mm 的毫秒时间戳。 */
const bj = (day: number, hour: number, minute = 0) => Date.UTC(2026, 11, day, hour - 8, minute);

function state(settings: GuaikeiSettings = defaultGuaikeiSettings()): State {
  settings.enabled = true;
  return { version: 1, owner: 7, settings, slots: {}, cursors: {}, lastAt: {}, native: {}, runs: [] } as unknown as State;
}
/** 存一份「改版前」格式的调度台账（没有 migrations 字段）。 */
function legacySettings(): GuaikeiSettings {
  const s = defaultGuaikeiSettings();
  for (const p of guaikeiPlatforms) s.platforms[p].hours = [...OLD];
  return s;
}

let root: string;
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), "guaikei-schedule-")); vi.stubEnv("GROWTH_STORE_DIR", root); });
afterEach(async () => { vi.unstubAllEnvs(); await fs.rm(root, { recursive: true, force: true }); });
const writeStore = (settings: GuaikeiSettings, extra: Record<string, unknown> = {}) => fs.writeFile(path.join(root, "automation.json"),
  JSON.stringify({ version: 1, owner: 7, settings, slots: {}, cursors: {}, lastAt: {}, native: {}, runs: [], ...extra }));
const readStoreFile = async () => JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8"));
const fakeService = () => ({ pending: vi.fn(async () => []), poll: vi.fn(),
  quote: vi.fn(async () => ({ reservedCents: 10 })),
  submit: vi.fn(async (_owner: number, _input: unknown, requestId: string) => ({ id: `job-${requestId.slice(0, 8)}` })) });

describe("默认值", () => {
  it("抖音、小红书默认四窗 [9, 13, 20, 23]、按时段模式", () => {
    const s = defaultGuaikeiSettings();
    for (const p of ["douyin", "xiaohongshu"] as const) {
      expect(s.platforms[p].hours).toEqual(NEW);
      expect(s.platforms[p].mode).toBe("windows");
    }
  });
  it("其他平台的模式、开关、关键词、条数不变：TikTok、视频号每小时，快手仅手动且关闭", () => {
    const s = defaultGuaikeiSettings();
    expect(s.platforms.tiktok).toMatchObject({ mode: "hourly", enabled: true, keywords: guaikeiDiscoveryKeywords.tiktok, limit: 20, rounds: 1, surgeEnabled: false });
    expect(s.platforms.wechat).toMatchObject({ mode: "hourly", enabled: true, keywords: guaikeiDiscoveryKeywords.wechat, limit: 20, rounds: 1, surgeEnabled: false });
    expect(s.platforms.kuaishou).toMatchObject({ mode: "manual", enabled: false, keywords: guaikeiDiscoveryKeywords.kuaishou, surgeEnabled: false });
    expect(s.enabled).toBe(false); expect(s.windowDays).toBe(15);
  });
  it("其他平台的 hours 默认值不变（仍为 [18, 22]）——规则只改抖音、小红书；见 findings_tests.md", () => {
    // 现实现把公共 base.hours 改成了四窗，快手 / TikTok / 视频号的默认 hours 也跟着变了；
    // 它们当前不是按时段模式，所以不影响排程，但站长把快手切到「每天指定时段」时会得到与改版前不同的默认时段，
    // 且已存为 [18, 22] 的快手不会被迁移（迁移只看抖音、小红书），新旧安装的默认不一致。
    const s = defaultGuaikeiSettings();
    for (const p of ["kuaishou", "tiktok", "wechat"] as const) expect(s.platforms[p].hours).toEqual(OLD);
  });
  it("每次调用返回独立副本，改一个不影响下一次默认值", () => {
    const a = defaultGuaikeiSettings(); a.platforms.douyin.hours.push(1); a.platforms.xiaohongshu.hours.length = 0;
    expect(defaultGuaikeiSettings().platforms.douyin.hours).toEqual(NEW);
    expect(defaultGuaikeiSettings().platforms.xiaohongshu.hours).toEqual(NEW);
  });
  it("全新安装（无台账）读到的就是四窗，并且之后手动存回 [18, 22] 不会被改写", async () => {
    const automation = new GuaikeiAutomation({ root, service: fakeService() as any });
    const fresh = (await automation.settings()).settings;
    expect(fresh.platforms.douyin.hours).toEqual(NEW);
    fresh.platforms.douyin.hours = [...OLD];
    await automation.save(7, fresh);
    expect((await automation.settings()).settings.platforms.douyin.hours).toEqual(OLD);
  });
});

describe("读取时迁移", () => {
  const migrateVia = async (settings: GuaikeiSettings) => {
    await writeStore(settings);
    return (await new GuaikeiAutomation({ root, service: fakeService() as any }).settings()).settings;
  };
  it("已存 [18, 22] → 抖音、小红书都变成 [9, 13, 20, 23]", async () => {
    const s = await migrateVia(legacySettings());
    expect(s.platforms.douyin.hours).toEqual(NEW);
    expect(s.platforms.xiaohongshu.hours).toEqual(NEW);
  });
  it("只迁移抖音、小红书：快手、TikTok、视频号存的 [18, 22] 原样保留", async () => {
    const s = await migrateVia(legacySettings());
    for (const p of ["kuaishou", "tiktok", "wechat"] as const) expect(s.platforms[p].hours).toEqual(OLD);
    expect(s.platforms.tiktok.mode).toBe("hourly"); expect(s.platforms.wechat.mode).toBe("hourly");
  });
  it.each([
    ["[22, 18]（同一组小时、顺序不同；按「恰为 [18, 22]」字面理解视为改过——有歧义，见报告）", [22, 18]],
    ["[18]", [18]],
    ["[18, 22, 23]", [18, 22, 23]],
    ["[9, 13, 20, 23]", [...NEW]],
    ["[18, 22, 22]（含重复）", [18, 22, 22]],
  ])("已存 %s 不动", async (_label, hours) => {
    const settings = legacySettings();
    settings.platforms.douyin.hours = [...hours]; settings.platforms.xiaohongshu.hours = [...hours];
    const s = await migrateVia(settings);
    expect(s.platforms.douyin.hours).toEqual(hours);
    expect(s.platforms.xiaohongshu.hours).toEqual(hours);
  });
  it("已存 []（仅手动 / 每小时模式下合法）不动", async () => {
    const settings = legacySettings();
    Object.assign(settings.platforms.douyin, { mode: "manual", hours: [] });
    Object.assign(settings.platforms.xiaohongshu, { mode: "hourly", hours: [] });
    const s = await migrateVia(settings);
    expect(s.platforms.douyin).toMatchObject({ mode: "manual", hours: [] });
    expect(s.platforms.xiaohongshu).toMatchObject({ mode: "hourly", hours: [] });
  });
  it("一个平台改过、另一个仍是 [18, 22]：只迁移后者", async () => {
    const settings = legacySettings(); settings.platforms.xiaohongshu.hours = [10, 21];
    const s = await migrateVia(settings);
    expect(s.platforms.douyin.hours).toEqual(NEW);
    expect(s.platforms.xiaohongshu.hours).toEqual([10, 21]);
  });
  it("关键词等其他字段改过、hours 仍是 [18, 22]：只换 hours，关键词与其余字段原样保留（规则只看 hours——有歧义，见报告）", async () => {
    const settings = legacySettings();
    Object.assign(settings.platforms.douyin, { keywords: ["自定义A", "自定义B"], limit: 37, rounds: 3, enabled: false, surgePercent: 55 });
    const before = structuredClone(settings.platforms.douyin);
    const s = await migrateVia(settings);
    expect(s.platforms.douyin).toEqual({ ...before, hours: NEW });
  });
  it("迁移不改其他设置（总开关、窗口天数、各平台其余字段）", async () => {
    const settings = legacySettings(); settings.enabled = true; settings.windowDays = 7;
    const s = await migrateVia(settings);
    const expected = structuredClone(settings);
    expected.platforms.douyin.hours = [...NEW]; expected.platforms.xiaohongshu.hours = [...NEW];
    expect(s).toEqual(expected);
  });
  it("幂等：纯函数连跑两次与一次结果相同；反复读取结果不变", async () => {
    const st = state(legacySettings());
    const once = structuredClone(migrateGuaikeiState(st));
    const twice = migrateGuaikeiState(migrateGuaikeiState(structuredClone(once)));
    expect(twice).toEqual(once);
    expect(once.settings.platforms.douyin.hours).toEqual(NEW);
    await writeStore(legacySettings());
    const automation = new GuaikeiAutomation({ root, service: fakeService() as any });
    const a = (await automation.settings()).settings, b = (await automation.settings()).settings;
    expect(b).toEqual(a);
  });
  it("迁移结果随下一次写入落盘；落盘后再读不再变化", async () => {
    await writeStore(legacySettings());
    const automation = new GuaikeiAutomation({ root, service: fakeService() as any });
    await automation.nativeGrowth("douyin", 1, 1, new Date().toISOString()); // 任意一次写入
    const disk = await readStoreFile();
    expect(disk.settings.platforms.douyin.hours).toEqual(NEW);
    expect(disk.settings.platforms.xiaohongshu.hours).toEqual(NEW);
    expect(disk.settings.platforms.kuaishou.hours).toEqual(OLD);
    const again = (await new GuaikeiAutomation({ root, service: fakeService() as any }).settings()).settings;
    expect(again).toEqual(guaikeiSettingsSchema.parse(disk.settings));
  });
  it("迁移落盘后站长手动改回 [18, 22]：不再被改写（改过即是自定义）", async () => {
    await writeStore(legacySettings());
    const automation = new GuaikeiAutomation({ root, service: fakeService() as any });
    const s = (await automation.settings()).settings;
    s.platforms.douyin.hours = [...OLD];
    await automation.save(7, s);
    expect((await automation.settings()).settings.platforms.douyin.hours).toEqual(OLD);
    expect((await readStoreFile()).settings.platforms.douyin.hours).toEqual(OLD);
  });
  it("迁移前就排程：旧台账未写回时 tick 也按新窗口（北京 08:30 属于 9 点窗）发起抖音、小红书", async () => {
    const settings = legacySettings(); settings.enabled = true;
    for (const p of ["kuaishou", "tiktok", "wechat"] as const) settings.platforms[p].enabled = false;
    await writeStore(settings);
    const service = fakeService();
    const automation = new GuaikeiAutomation({ root, service: service as any, balance: async () => ({ lowBalance: false }) });
    await automation.tick(bj(2, 8, 30));
    const runs = (await automation.settings()).runs.map(r => r.id).sort();
    expect(runs).toEqual(["douyin:2026-12-02:9", "xiaohongshu:2026-12-02:9"]);
  });
});

describe("dueGuaikeiRun：四个窗口", () => {
  const expectations: Array<[string, number, number | null]> = [
    ["07:59", bj(2, 7, 59), null], ["08:00", bj(2, 8, 0), 9], ["09:30", bj(2, 9, 30), 9], ["09:59", bj(2, 9, 59), 9],
    ["10:00", bj(2, 10, 0), null], ["11:59", bj(2, 11, 59), null], ["12:00", bj(2, 12, 0), 13], ["13:59", bj(2, 13, 59), 13],
    ["18:59", bj(2, 18, 59), null], ["19:00", bj(2, 19, 0), 20], ["20:59", bj(2, 20, 59), 20], ["21:00", bj(2, 21, 0), null],
    ["21:59", bj(2, 21, 59), null], ["22:00", bj(2, 22, 0), 23], ["23:59", bj(2, 23, 59), 23], ["次日 00:00", bj(3, 0, 0), null],
  ];
  for (const platform of ["douyin", "xiaohongshu"] as const) {
    it.each(expectations)(`${platform} 北京 %s（空台账）`, (_label, now, hour) => {
      const decision = dueGuaikeiRun(state(), platform, now);
      if (hour === null) expect(decision).toBeNull();
      else expect(decision).toEqual({ slot: `${platform}:2026-12-02:${hour}`, reason: "每日时间窗口补采" });
    });
  }
  it("按时间顺序走完一天（每次落位都记入 slots / lastAt）：每窗恰一次、四个槽位互不相同、窗口外不发、23 点窗不跨到次日", () => {
    const st = state();
    const fired: string[] = [];
    for (const [, now] of expectations) {
      const d = dueGuaikeiRun(st, "douyin", now);
      if (!d) continue;
      fired.push(d.slot); st.slots[d.slot] = new Date(now).toISOString(); (st.lastAt as Record<string, string>).douyin = new Date(now).toISOString();
    }
    expect(fired).toEqual(["douyin:2026-12-02:9", "douyin:2026-12-02:13", "douyin:2026-12-02:20", "douyin:2026-12-02:23"]);
    expect(new Set(fired).size).toBe(4);
    // 次日：0 点到 7:59 都没有窗口，8 点才开新一天的 9 点窗，日期是次日
    for (let m = 0; m < 8 * 60; m += 7) expect(dueGuaikeiRun(st, "douyin", bj(3, 0, m))).toBeNull();
    expect(dueGuaikeiRun(st, "douyin", bj(3, 8, 0))?.slot).toBe("douyin:2026-12-03:9");
  });
  it("逐分钟扫一整天：只有 08–09、12–13、19–20、22–23 点有到点窗口，且每个窗口内的槽位都一致", () => {
    const st = state();
    const byHour = new Map<number, Set<string>>();
    for (let m = 0; m < 24 * 60; m++) {
      const d = dueGuaikeiRun(st, "xiaohongshu", bj(2, 0, m));
      if (d) (byHour.get(Math.floor(m / 60)) ?? byHour.set(Math.floor(m / 60), new Set()).get(Math.floor(m / 60))!).add(d.slot);
    }
    expect(Array.from(byHour.keys()).sort((a, b) => a - b)).toEqual([8, 9, 12, 13, 19, 20, 22, 23]);
    const slotOf = (h: number) => Array.from(byHour.get(h)!);
    expect(slotOf(8)).toEqual(["xiaohongshu:2026-12-02:9"]); expect(slotOf(9)).toEqual(slotOf(8));
    expect(slotOf(12)).toEqual(["xiaohongshu:2026-12-02:13"]); expect(slotOf(13)).toEqual(slotOf(12));
    expect(slotOf(19)).toEqual(["xiaohongshu:2026-12-02:20"]); expect(slotOf(20)).toEqual(slotOf(19));
    expect(slotOf(22)).toEqual(["xiaohongshu:2026-12-02:23"]); expect(slotOf(23)).toEqual(slotOf(22));
  });
  it("真实 tick 驱动两整天（每 10 分钟一次）：抖音、小红书各 4 轮 / 天，TikTok、视频号各 24 轮 / 天，快手 0 轮", async () => {
    const settings = defaultGuaikeiSettings(); settings.enabled = true;
    await writeStore(settings);
    const service = fakeService();
    const automation = new GuaikeiAutomation({ root, service: service as any, balance: async () => ({ lowBalance: false }) });
    for (let t = bj(2, 0, 0); t < bj(4, 0, 0); t += 10 * 60_000) await automation.tick(t);
    const runs = JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8")).runs as Array<{ id: string; platform: Platform; status: string }>;
    const count = (p: Platform, date: string) => runs.filter(r => r.platform === p && r.id.includes(`:${date}:`)).length;
    for (const date of ["2026-12-02", "2026-12-03"]) {
      expect(count("douyin", date)).toBe(4); expect(count("xiaohongshu", date)).toBe(4);
      expect(count("tiktok", date)).toBe(24); expect(count("wechat", date)).toBe(24);
      expect(count("kuaishou", date)).toBe(0);
    }
    expect(runs.filter(r => r.platform === "douyin").map(r => r.id)).toEqual([
      "douyin:2026-12-02:9", "douyin:2026-12-02:13", "douyin:2026-12-02:20", "douyin:2026-12-02:23",
      "douyin:2026-12-03:9", "douyin:2026-12-03:13", "douyin:2026-12-03:20", "douyin:2026-12-03:23"]);
    expect(runs.every(r => r.status === "submitted")).toBe(true);
    expect(new Set(runs.map(r => r.id)).size).toBe(runs.length);
  });
  it("窗口内已有槽位时不再发；突增补采后一小时内不叠加常规轮次（原有保护不变）", () => {
    const st = state();
    st.slots["douyin:2026-12-02:13"] = new Date(bj(2, 12, 0)).toISOString();
    expect(dueGuaikeiRun(st, "douyin", bj(2, 13, 30))).toBeNull();
    const st2 = state(); (st2.lastAt as Record<string, string>).douyin = new Date(bj(2, 18, 30)).toISOString();
    expect(dueGuaikeiRun(st2, "douyin", bj(2, 19, 10))).toBeNull();
    expect(dueGuaikeiRun(st2, "douyin", bj(2, 19, 31))?.slot).toBe("douyin:2026-12-02:20");
  });
  it("总开关关闭 / 平台关闭 / 仅手动时不发", () => {
    const off = state(); off.settings.enabled = false;
    expect(dueGuaikeiRun(off, "douyin", bj(2, 9, 0))).toBeNull();
    const pOff = state(); pOff.settings.platforms.douyin.enabled = false;
    expect(dueGuaikeiRun(pOff, "douyin", bj(2, 9, 0))).toBeNull();
    const manual = state(); manual.settings.platforms.xiaohongshu.mode = "manual";
    expect(dueGuaikeiRun(manual, "xiaohongshu", bj(2, 9, 0))).toBeNull();
  });
});

describe("每小时平台不受影响", () => {
  it.each(["tiktok", "wechat"] as const)("%s 每个整点都有一轮、槽位按小时；与 hours 取值无关", platform => {
    for (const hours of [NEW, OLD, [3]]) {
      const st = state(); st.settings.platforms[platform].hours = [...hours];
      for (let h = 0; h < 24; h++) expect(dueGuaikeiRun(st, platform, bj(2, h, 5))).toEqual({ slot: `${platform}:2026-12-02:${h}`, reason: "每小时补采" });
    }
  });
});

describe("设置校验", () => {
  const withHours = (hours: unknown[]) => ({ ...defaultGuaikeiSettings().platforms.douyin, hours });
  it("schema 接受 9,13,20,23（及 0、23 边界）", () => {
    expect(guaikeiPlatformSettingsSchema.safeParse(withHours(NEW)).success).toBe(true);
    expect(guaikeiPlatformSettingsSchema.safeParse(withHours([0, 23])).success).toBe(true);
    expect(guaikeiSettingsSchema.safeParse(defaultGuaikeiSettings()).success).toBe(true);
  });
  it.each([[[24]], [[-1]], [[9.5]], [[Number.NaN]], [["9"]], [[9, 13, 20, 24]]])("schema 拒绝 hours=%j", hours => {
    expect(guaikeiPlatformSettingsSchema.safeParse(withHours(hours)).success).toBe(false);
  });
  it("按时段模式下 [] 仍被拒绝，其他模式下 [] 可存（与改版前一致）", () => {
    expect(guaikeiPlatformSettingsSchema.safeParse(withHours([])).success).toBe(false);
    expect(guaikeiPlatformSettingsSchema.safeParse({ ...withHours([]), mode: "hourly" }).success).toBe(true);
  });
});

describe("设置界面保存按钮的解析", () => {
  type El = ReactElement<Record<string, any>>;
  const find = (node: unknown, pred: (el: El) => boolean): El | null => {
    if (Array.isArray(node)) { for (const n of node) { const f = find(n, pred); if (f) return f; } return null; }
    if (!node || typeof node !== "object" || !("props" in (node as object))) return null;
    const el = node as El;
    if (pred(el)) return el;
    return find(el.props.children, pred);
  };
  const text = (node: unknown): string => Array.isArray(node) ? node.map(text).join("") : typeof node === "string" || typeof node === "number" ? String(node)
    : node && typeof node === "object" && "props" in (node as object) ? text((node as El).props.children) : "";
  async function render(hoursText: Record<string, string>) {
    (globalThis as { React?: unknown }).React ??= await import("react"); // 组件走经典 JSX 转换
    const { GuaikeiAutomationSettings } = await import("../../../client/src/components/GuaikeiAutomationSettings");
    ui.settings = defaultGuaikeiSettings(); ui.states = [undefined, undefined, hoursText]; ui.setters = [];
    const saved: unknown[] = []; ui.mutate = data => saved.push(data);
    const tree = (GuaikeiAutomationSettings as () => El)();
    return { tree, saved, setMessage: () => ui.setters[1] };
  }
  const clickSave = async (input: string) => {
    const { tree, saved, setMessage } = await render({ douyin: input });
    find(tree, el => el.type === "button" && text(el.props.children) === "保存自动采集配置")!.props.onClick();
    return { saved: saved as GuaikeiSettings[], message: setMessage()!.mock.calls.map(c => c[0]) };
  };
  it("默认显示抖音、小红书时段 9,13,20,23", async () => {
    const { tree } = await render({});
    const inputs: string[] = [];
    // 只有按时段模式的平台（抖音、小红书）有时段输入框
    const walk = (node: unknown) => { if (Array.isArray(node)) return node.forEach(walk); if (!node || typeof node !== "object" || !("props" in (node as object))) return;
      const el = node as El; if (el.type === "input" && typeof el.props.value === "string" && /^\d+(,\d+)*$/.test(el.props.value)) inputs.push(el.props.value); walk(el.props.children); };
    walk(tree);
    expect(inputs).toEqual(["9,13,20,23", "9,13,20,23"]);
  });
  it.each([["9,13,20,23", NEW], [" 9 , 13 ,20, 23 ", NEW], ["18,22", OLD]])("输入 %j 可保存为 %j", async (input, hours) => {
    const { saved, message } = await clickSave(input);
    expect(message).toEqual([]);
    expect(saved).toHaveLength(1);
    expect(saved[0].platforms.douyin.hours).toEqual(hours);
  });
  it.each(["24", "-1", "9.5", "9,,13", "abc", "", "9,13,20,24"])("输入 %j 被拒绝、不提交", async input => {
    const { saved, message } = await clickSave(input);
    expect(saved).toHaveLength(0);
    expect(message).toEqual(["请核对关键词、时间、条数和阈值范围，空关键词不能保存。"]);
  });
});
