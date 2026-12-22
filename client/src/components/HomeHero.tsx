import { DIGITAL_HUMAN_WORKSPACE_HREF } from "@/lib/platformWorkbenchMode";
import { Link } from "wouter";
import React, { useRef, useState } from "react";

/** Hero 主能力入口（视频下方横排一行；用户 2026-08-12：不许再遮视频） */
const FLAGSHIP: { href: string; label: string; desc: string }[] = [
  { href: "/platform?mode=create", label: "平台创作与营销指南", desc: "从推广方案到选题、内容制作与发布建议。" },
  { href: DIGITAL_HUMAN_WORKSPACE_HREF, label: "数字人创作", desc: "本人声音、表演分镜与立体声成片。" },
  { href: "/canvas", label: "创作画布", desc: "节点式生图、分镜与成片编排。" },
];

/** 用户指定的完整样片，标题和切换按钮放在播放器外。 */
const slides = [
  { title: "数字人口播", videoUrl: "/home-assets/digital-human-talk-20261020.mp4", poster: "/home-assets/digital-human-talk-20261020-poster.jpg" },
  { title: "墨菁傳 · 第一集", videoUrl: "/home-assets/mojing-episode-01-20261007.mp4", poster: "/home-assets/mojing-episode-01-20261007-poster.jpg" },
  { title: "战船", videoUrl: "/home-assets/warship-2k-1.2x.mp4", poster: "/home-assets/warship-2k-poster.jpg" },
  { title: "Seedance 2.6 · 样片", videoUrl: "/home-assets/seedance26-demo-20261221.mp4", poster: "/home-assets/seedance26-demo-20261221-poster.jpg" },
  { title: "全能参考引擎 · 样片", videoUrl: "/home-assets/happywan-demo-20261221.mp4", poster: "/home-assets/happywan-demo-20261221-poster.jpg" },
];

export default function HomeHero() {
  const [idx, setIdx] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const [portrait, setPortrait] = useState(true);
  const [notice, setNotice] = useState("");
  const attempt = useRef(0);

  const play = (index = idx) => {
    const player = video.current;
    if (!player) return;
    const request = ++attempt.current;
    if (player.getAttribute("src") !== slides[index]!.videoUrl) {
      player.pause();
      player.src = slides[index]!.videoUrl;
      player.poster = slides[index]!.poster;
      player.load();
    }
    setIdx(index);
    setNotice("");
    // 切片和播放保持在同一次点击中，保留浏览器的用户手势授权。
    void player.play().catch((error: DOMException) => {
      if (request !== attempt.current || error.name === "AbortError") return;
      setNotice(error.name === "NotAllowedError" ? "点击播放，开启声音" : "视频暂时无法播放，请重试");
    });
  };

  return (
    <section className="home-product-hero relative mx-auto max-w-[1240px] px-5 pt-7">
      <div className="home-product-intro">
        <p className="home-product-eyebrow">MV Studio Pro</p>
        <h1>把灵感，<br className="sm:hidden" />变成<span>作品。</span></h1>
        <p className="home-product-description">从一张照片、一份文件，到你的下一部成片。<br />创作所需，在这里展开。</p>
        <div className="home-product-intro-actions">
          <a href="#photo-tools" className="home-product-primary">开始创作 <span aria-hidden>↗</span></a>
          <a href="#file-conversion" className="home-product-link">转换文件 <span aria-hidden>→</span></a>
        </div>
      </div>
      {/* 视频全幅干净展示：片名切换条放在播放器外，不遮挡画面与播放控制 */}
      <div className={`home-product-screen relative mx-auto overflow-hidden rounded-3xl border border-[var(--hp-line)] bg-[var(--hp-input)] ${portrait ? "aspect-[9/16] w-full max-w-[min(100%,45dvh)]" : "aspect-video w-full"}`}>
        <video
          ref={video}
          src={slides[0]!.videoUrl}
          poster={slides[0]!.poster}
          controls
          playsInline
          preload="metadata"
          onMouseEnter={() => play()}
          onLoadedMetadata={event => setPortrait(event.currentTarget.videoHeight > event.currentTarget.videoWidth)}
          onPlay={() => setNotice("")}
          onError={() => setNotice("视频暂时无法播放，请重试")}
          aria-label={slides[idx]!.title}
          className="absolute inset-0 h-full w-full object-contain"
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
          {slides.map((s, i) => (
            <button
              key={s.title}
              type="button"
              onClick={() => play(i)}
              onMouseEnter={() => play(i)}
              aria-pressed={i === idx}
              className={`home-liquid-glass shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                i === idx ? "text-[var(--hp-ink)] ring-1 ring-[var(--hp-line)]" : "text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
              }`}
            >
              {s.title}
            </button>
          ))}
        <span role="status" className="ml-2 text-xs text-[var(--hp-muted)]">{notice || "点击或停留播放 · 默认有声 · 完整播放"}</span>
      </div>

      {/* 工作台独立入口：视频下方横排一行，不占画面 */}
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {FLAGSHIP.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="home-liquid-glass flex flex-wrap items-center justify-between gap-2 rounded-2xl px-5 py-3.5 text-[var(--hp-ink)] no-underline transition hover:bg-[var(--hp-card)]"
          >
            <span className="text-sm font-bold">{item.label}</span>
            <span className="order-3 w-full text-left text-[12px] text-[var(--hp-muted)]">{item.desc}</span>
            <span aria-hidden className="text-[var(--hp-muted)]">→</span>
          </Link>
        ))}
      </div>

    </section>
  );
}
