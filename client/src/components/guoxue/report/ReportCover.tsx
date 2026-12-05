import { useId, useState } from "react";
import type { BaziChartSummary, BaziElementZh, BaziReportCover } from "@shared/baziDiagnosis";
import { useBaziPaletteTokens } from "./BaziReportTheme";
import { stripBaziMarks } from "./marks";

export interface ReportCoverProps {
  cover: BaziReportCover;
  /** 盘面：cover.metaLines 为空时用它补「命造 / 现运 / 范围」三行 */
  chart?: BaziChartSummary;
}

const v = (name: string) => `var(--bz-${name})`;

/**
 * 象意图占位：按配色生成的竖幅抽象山水（2:3）。五行不同，点景不同：
 * 木 = 坡上松，火 = 暖日，土 = 梯田，金 = 素月，水 = 远舟。
 */
export function CoverArt({ element, titleZh }: { element: BaziElementZh | null; titleZh?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const sky = `bz-sky-${uid}`;
  const water = `bz-water-${uid}`;
  const mist = `bz-mist-${uid}`;
  const isMoon = element === "金" || element === "水";
  const discR = element === "火" ? 40 : 30;
  return (
    <svg viewBox="0 0 300 450" role="img" aria-labelledby={`${uid}-t ${uid}-d`} preserveAspectRatio="xMidYMid slice">
      <title id={`${uid}-t`}>{titleZh ? `象意图：${titleZh}` : "象意图"}</title>
      <desc id={`${uid}-d`}>按本盘配色绘成的山水示意：远山、近坡、水面与{isMoon ? "一轮素月" : "一轮暖日"}。</desc>
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: v("primary-soft") }} />
          <stop offset="0.62" style={{ stopColor: v("page-from") }} />
        </linearGradient>
        <linearGradient id={water} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: v("primary-soft") }} />
          <stop offset="1" style={{ stopColor: v("page-to") }} />
        </linearGradient>
        <radialGradient id={`${uid}-halo`}>
          <stop offset="0.45" style={{ stopColor: isMoon ? v("card") : v("accent") }} stopOpacity={isMoon ? 0.9 : 0.32} />
          <stop offset="1" style={{ stopColor: isMoon ? v("card") : v("accent") }} stopOpacity="0" />
        </radialGradient>
        <filter id={mist} x="-20%" y="-200%" width="140%" height="500%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      <rect width="300" height="450" fill={`url(#${sky})`} />

      {/* 日 / 月 */}
      {isMoon ? (
        <g>
          <circle cx="206" cy="112" r={discR * 2.2} fill={`url(#${uid}-halo)`} />
          <circle cx="206" cy="112" r={discR} style={{ fill: v("card"), stroke: v("secondary") }} strokeOpacity="0.35" strokeWidth="1" />
        </g>
      ) : (
        <g>
          <circle cx="206" cy="112" r={discR * 2.2} fill={`url(#${uid}-halo)`} />
          <circle cx="206" cy="112" r={discR} style={{ fill: element === "火" ? v("secondary") : v("accent") }} opacity={element === "火" ? 0.62 : 0.4} />
        </g>
      )}

      {/* 远山 */}
      <path
        d="M0 252 C38 218 66 204 98 216 C128 228 150 172 186 160 C214 151 240 202 268 191 C284 185 294 194 300 200 V360 H0 Z"
        style={{ fill: v("secondary") }}
        opacity="0.26"
      />
      {/* 中山 */}
      <path
        d="M0 292 C30 270 56 236 90 240 C120 244 136 276 166 270 C200 262 220 226 255 232 C280 236 292 254 300 262 V360 H0 Z"
        style={{ fill: v("secondary") }}
        opacity="0.5"
      />
      {element === "土" && (
        <g fill="none" style={{ stroke: v("page-from") }} strokeOpacity="0.55" strokeWidth="1.2">
          <path d="M40 300 C80 290 120 296 160 300" />
          <path d="M30 316 C80 304 130 312 180 316" />
          <path d="M20 332 C80 320 140 328 200 332" />
        </g>
      )}
      {/* 雾 */}
      <ellipse cx="150" cy="300" rx="210" ry="13" style={{ fill: v("page-from") }} opacity="0.75" filter={`url(#${mist})`} />

      {/* 近坡 */}
      <path
        d="M0 330 C24 302 46 262 76 266 C102 270 114 302 140 318 C164 333 190 332 212 352 V356 H0 Z"
        style={{ fill: v("primary") }}
        opacity="0.78"
      />
      <path d="M176 356 C210 336 244 306 270 310 C288 313 296 322 300 326 V356 Z" style={{ fill: v("primary") }} opacity="0.6" />

      {element === "木" && (
        <g style={{ fill: v("primary") }}>
          {[
            [58, 270, 1],
            [76, 262, 1.25],
            [96, 272, 0.9],
          ].map(([x, y, s], i) => (
            <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
              <rect x="-0.8" y="-4" width="1.6" height="16" />
              <path d="M0 -26 L9 -12 H-9 Z M0 -18 L11 -2 H-11 Z M0 -9 L12 7 H-12 Z" />
            </g>
          ))}
        </g>
      )}

      {/* 水面与倒影 */}
      <rect y="355" width="300" height="95" fill={`url(#${water})`} />
      <path d="M0 356 H300" style={{ stroke: v("primary") }} strokeOpacity="0.25" strokeWidth="1.5" />
      <path
        d="M0 356 C24 378 46 410 76 407 C102 404 114 382 140 372 C164 362 190 362 212 357 Z"
        style={{ fill: v("primary") }}
        opacity="0.12"
      />
      <g style={{ stroke: v("secondary") }} strokeOpacity="0.45" strokeWidth="1" strokeLinecap="round">
        <path d="M150 372 H232" />
        <path d="M30 388 H96 M180 386 H268" />
        <path d="M70 404 H160 M214 408 H284" />
        <path d="M20 424 H120 M150 428 H210" />
        <path d="M90 442 H250" />
      </g>
      {element === "水" && (
        <g style={{ stroke: v("primary"), fill: v("primary") }} strokeWidth="1.4" strokeLinecap="round">
          <path d="M196 396 Q212 404 232 396 Z" />
          <path d="M214 398 V380" fill="none" />
        </g>
      )}
      {element === "火" && <path d="M182 372 H230" style={{ stroke: v("secondary") }} strokeOpacity="0.4" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

function metaFromChart(chart: BaziChartSummary): { labelZh: string; textZh: string }[] {
  const lines: { labelZh: string; textZh: string }[] = [];
  const p = chart.pillars;
  lines.push({ labelZh: "命造", textZh: [p.year, p.month, p.day, p.hour].join(" · ") });
  if (chart.luckGanzhi.length) lines.push({ labelZh: "现运", textZh: chart.luckGanzhi.join(" → ") });
  if (chart.years.length)
    lines.push({
      labelZh: "范围",
      textZh: chart.years.length > 1 ? `流年 ${chart.years[0]} — ${chart.years[chart.years.length - 1]}` : `流年 ${chart.years[0]}`,
    });
  return lines;
}

/**
 * 封面：眉题 / 大号题名 / 副题 / 提要 / 上联下联横批 / 中央竖幅象意图 / 底部命造三行。
 * 放在 <ReportPage> 里用；象意图为空或加载失败时用 CoverArt 占位，封面照样完整。
 */
export function ReportCover({ cover, chart }: ReportCoverProps) {
  const tokens = useBaziPaletteTokens();
  const [imgFailed, setImgFailed] = useState(false);
  const meta = cover.metaLines.length ? cover.metaLines : chart ? metaFromChart(chart) : [];
  const showImg = !!cover.imageUrl && !imgFailed;
  return (
    <div className="bz-cover" data-bz-cover>
      <p className="bz-cover__kicker">{stripBaziMarks(cover.kickerZh)}</p>
      <h1 className="bz-cover__title">{stripBaziMarks(cover.titleZh)}</h1>
      {cover.subtitleZh && <p className="bz-cover__subtitle">{stripBaziMarks(cover.subtitleZh)}</p>}
      {cover.taglineZh && <p className="bz-cover__tagline">{stripBaziMarks(cover.taglineZh)}</p>}
      <div className="bz-cover__couplet">
        <p>
          <span className="bz-cover__clabel">上联</span>
          {stripBaziMarks(cover.couplet.upperZh)}
        </p>
        <p className="bz-cover__lower">
          <span className="bz-cover__clabel">下联</span>
          {stripBaziMarks(cover.couplet.lowerZh)}
        </p>
        <p className="bz-cover__hz">
          <span className="bz-cover__clabel" style={{ color: "inherit" }}>
            横批
          </span>
          {stripBaziMarks(cover.couplet.horizontalZh)}
        </p>
      </div>
      <figure className="bz-cover__figure">
        {showImg ? (
          <img src={cover.imageUrl} alt={`象意图：${stripBaziMarks(cover.titleZh)}`} onError={() => setImgFailed(true)} />
        ) : (
          <CoverArt element={tokens?.element ?? null} titleZh={stripBaziMarks(cover.titleZh)} />
        )}
      </figure>
      {meta.length > 0 && (
        <dl className="bz-cover__meta">
          {meta.map((m, i) => (
            <div key={`${stripBaziMarks(m.labelZh)}-${i}`}>
              <dt>{stripBaziMarks(m.labelZh)}</dt>
              <dd>{stripBaziMarks(m.textZh)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
