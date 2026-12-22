import React from "react";
import { PartyPopper, ArrowRight, Clapperboard } from "lucide-react";
import { Link } from "wouter";

/**
 * 首页 Seedance 2.6 与 HappyWan 上线宣传区（2026-12-22 站长指定，取代 Seedance 2.5 文案）。
 *
 * 样片统一在 HomeHero 展示。本处按用户明文授权对外写出引擎名，属前台零技术泄漏规则的显式例外；
 * 画布选单里 HappyWan 仍叫「全能参考引擎」，所以文案要点明对应关系，否则用户进去找不到。
 */

export function LaunchCountdownBanner() {
  return (
    <section className="home-product-launch mx-auto max-w-[1240px] px-5 py-8 sm:py-11">
      <div className="mx-auto grid w-full max-w-[1120px] items-center gap-7">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--hp-accent-line)] bg-[var(--hp-accent-soft)] px-3 py-1 text-xs font-bold text-[var(--hp-success)]">
            <PartyPopper size={14} className="text-[var(--hp-warning)]" /> 正式上线
          </div>
          <h2 className="mt-4 text-3xl font-black leading-tight text-[var(--hp-ink)] sm:text-4xl">
            Seedance 2.6 与 HappyWan 已经上线
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-7 text-[var(--hp-muted)]">
            单段最长约 30 秒，可选 720p / 1080p。Seedance 2.6 带五种成片模式；HappyWan 支持多图、视频、音频参考，在画布里选「全能参考引擎」就是它。两款都已接入漫剧工厂和创作画布，正式会员可用。
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold text-[var(--hp-muted)]">
            {["文生视频", "图生视频", "多图参考", "视频参考", "音频参考", "视频编辑", "视频延长"].map(label => (
              <span key={label} className="rounded-full border border-[var(--hp-line)] bg-[var(--hp-card)] px-3 py-1.5">
                {label}
              </span>
            ))}
          </div>
          <Link
            href="/canvas"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--hp-peach)] to-[var(--hp-blush)] px-5 py-3 text-sm font-black text-[var(--hp-accent)] transition hover:brightness-110"
          >
            <Clapperboard className="h-4 w-4" /> 进入漫剧工厂与画布
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
