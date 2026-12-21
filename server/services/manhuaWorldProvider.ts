/**
 * 3D 世界上游开关（2026-12-21）：MANHUA_WORLD_PROVIDER = marble | atlas（Fly secrets / 环境变量，改了只重启不用重新部署）。
 *
 * - 显式 marble：照旧走 Marble（Marble 与 Marble API 2027-01-08 停服，之后必失败）。
 * - 显式 atlas：新任务全部走 Atlas；没有 Atlas 钥匙时提交回「服务暂未配置」，不会悄悄回落 Marble。
 * - 未设置（缺省）：一律走 Marble（站长先放钥匙、付费试打通过后才显式设 atlas；放钥匙本身不切换）。
 *
 * 付费试打（切换前）：开关仍是 marble 时，管理员 / 监管可显式请求 atlas-* 档（Atlas 已配钥匙才放行），一般用户的 atlas 请求降回 Marble 同档。
 * 开关为 atlas 时，任何 Marble 档请求（旧前端、代码动画空间 manifest 的 marble-1.1）都按同档改投 Atlas。
 */
import {
  isManhuaWorldAtlasModel,
  manhuaWorldModelForProvider,
  type ManhuaWorld3dModel,
  type ManhuaWorldProvider,
} from "../../shared/manhuaWorld3d.js";
import { isWorldlabsAtlasConfigured } from "./worldlabsAtlas.js";

export function resolveManhuaWorldProvider(env: NodeJS.ProcessEnv = process.env, atlasConfigured: boolean = isWorldlabsAtlasConfigured()): ManhuaWorldProvider {
  const raw = String(env.MANHUA_WORLD_PROVIDER || "").trim().toLowerCase();
  if (raw === "marble") return "marble";
  if (raw === "atlas") return "atlas";
  void atlasConfigured;
  return "marble";
}

/**
 * 任务模块用：只做「开关为 atlas 时 Marble 档改投 Atlas」；atlas 档原样保留（调用方已决定可用）。
 */
export function resolveManhuaWorldTaskModel(requested: ManhuaWorld3dModel, provider: ManhuaWorldProvider = resolveManhuaWorldProvider()): ManhuaWorld3dModel {
  if (provider === "atlas") return manhuaWorldModelForProvider(requested, "atlas");
  return requested;
}

/**
 * 路由层用（面向用户的入口）：开关 marble 时，只有管理员 / 监管且 Atlas 已配置才可显式用 atlas 档（付费试打），其他人降回 Marble 同档。
 */
export function resolveManhuaWorldSubmitModel(
  requested: ManhuaWorld3dModel,
  user: { role?: string | null } | null | undefined,
  opts: { provider?: ManhuaWorldProvider; atlasConfigured?: boolean } = {},
): ManhuaWorld3dModel {
  const atlasConfigured = opts.atlasConfigured ?? isWorldlabsAtlasConfigured();
  const provider = opts.provider ?? resolveManhuaWorldProvider(process.env, atlasConfigured);
  if (provider === "atlas") return manhuaWorldModelForProvider(requested, "atlas");
  if (isManhuaWorldAtlasModel(requested)) {
    const privileged = user?.role === "admin" || user?.role === "supervisor";
    return privileged && atlasConfigured ? requested : manhuaWorldModelForProvider(requested, "marble");
  }
  return requested;
}
