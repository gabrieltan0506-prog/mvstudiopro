import { Fragment, useState } from "react";
import type { BaziTimingPoint } from "@shared/baziDiagnosis";
import { formatTimingDates, timingYearMarks } from "./layout";

const LIKELIHOOD_ZH: Record<BaziTimingPoint["likelihood"], string> = { most: "最可能", possible: "也有可能" };

export interface TimingPointsProps {
  points: BaziTimingPoint[];
  /** 小标题，默认「最可能的时间点」 */
  captionZh?: string;
  captionNoteZh?: string;
}

/**
 * 时间点竖向时间线：左侧年份与干支时间点、其下公历月份与具体日期；中间时间轴节点
 * （最可能 = 主色实心，也有可能 = 空心）；右侧「事」加粗、「因」常规。同年多点只标一次年份。
 */
export function TimingPoints({ points, captionZh = "最可能的时间点", captionNoteZh }: TimingPointsProps) {
  if (!points.length) return null;
  const hasMost = points.some((p) => p.likelihood === "most");
  const hasPossible = points.some((p) => p.likelihood === "possible");
  return (
    <figure className="bz-tl">
      <figcaption className="bz-caption">
        <span>{captionZh}</span>
        {captionNoteZh && <span className="bz-caption__note">{captionNoteZh}</span>}
      </figcaption>
      <ol className="bz-tl__list">
        {timingYearMarks(points).map(({ point: p, showYear }, i) => {
          const dates = formatTimingDates(p.datesZh);
          return (
            <li key={`${p.year}-${p.whenZh}-${i}`} className={showYear ? "bz-tl__item bz-tl__item--year" : "bz-tl__item"}>
              <div className="bz-tl__when">
                {showYear && <span className="bz-tl__year">{p.year}</span>}
                <span className="bz-tl__gz">{p.whenZh}</span>
                <span className="bz-tl__range">
                  {!showYear && <span className="bz-sr">{p.year} 年 </span>}
                  {p.monthRangeZh}
                </span>
                {dates && (
                  <span className="bz-tl__dates">
                    {dates.split(" · ").map((d, k) => (
                      <Fragment key={k}>
                        {k > 0 ? " · " : ""}
                        <span className="bz-tl__date">{d}</span>
                      </Fragment>
                    ))}
                  </span>
                )}
              </div>
              <div className="bz-tl__rail" aria-hidden="true">
                <i className={p.likelihood === "most" ? "bz-tl__node bz-tl__node--most" : "bz-tl__node"} />
              </div>
              <div className="bz-tl__what">
                <span className="bz-sr">{LIKELIHOOD_ZH[p.likelihood]}：</span>
                <p className="bz-tl__event">
                  <span className="bz-tl__tag" aria-hidden="true">
                    事
                  </span>
                  {p.eventZh}
                </p>
                <p className="bz-tl__reason">
                  <span className="bz-tl__tag" aria-hidden="true">
                    因
                  </span>
                  <span className="bz-sr">原因：</span>
                  {p.reasonZh}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {(hasMost || hasPossible) && (
        <ul className="bz-legend bz-tl__legend" aria-hidden="true">
          {hasMost && (
            <li>
              <i className="bz-tl__node bz-tl__node--most bz-tl__node--sm" />
              最可能
            </li>
          )}
          {hasPossible && (
            <li>
              <i className="bz-tl__node bz-tl__node--sm" />
              也有可能
            </li>
          )}
        </ul>
      )}
    </figure>
  );
}

export interface ContactService {
  titleZh: string;
  textZh: string;
  email: string;
  wechatQrUrl: string | null;
}

export interface ContactCardProps {
  /** 形状同契约常量 BAZI_CUSTOM_SERVICE */
  service: ContactService;
  /** 二维码下的小字，默认「微信扫码」 */
  qrCaptionZh?: string;
}

/** 报告末页「订制化解析与化解」卡：左侧标题、说明、邮箱（可选中复制），右侧微信二维码。 */
export function ContactCard({ service, qrCaptionZh = "微信扫码" }: ContactCardProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(service.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <aside className="bz-contact" aria-label={service.titleZh} data-bz-contact>
      <div className="bz-contact__main">
        <p className="bz-contact__title">{service.titleZh}</p>
        <p className="bz-contact__text">{service.textZh}</p>
        <p className="bz-contact__mail">
          <span className="bz-contact__label">邮箱</span>
          <a className="bz-contact__email" href={`mailto:${service.email}`}>
            {service.email}
          </a>
          <button type="button" className="bz-contact__copy" onClick={() => void copy()}>
            {copied ? "已复制" : "复制"}
          </button>
          <span className="bz-sr" aria-live="polite">
            {copied ? "邮箱已复制" : ""}
          </span>
        </p>
      </div>
      {service.wechatQrUrl && (
        <figure className="bz-contact__qr">
          <img src={service.wechatQrUrl} alt="微信二维码" width={106} height={106} />
          <figcaption>{qrCaptionZh}</figcaption>
        </figure>
      )}
    </aside>
  );
}
