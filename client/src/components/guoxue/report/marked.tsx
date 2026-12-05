/**
 * 亮点 / 警告记号的渲染、「源头 · 护卫」一节、「下一页」预告（结果页用；PDF 在服务端模板里按同一口径另写）。
 */
import { createContext, useContext } from "react";
import { BAZI_CONTACT_ANCHOR_ID, BAZI_REMEDY_HINT_ZH, type BaziReportFrame, type BaziSourceGuardBlock } from "@shared/baziDiagnosis";
import { useBaziPaletteTokens } from "./BaziReportTheme";
import { hasWarnMark, markedSegments } from "./marks";
export { hasWarnMark };
import { BAZI_PALETTES, BAZI_NEUTRAL_TEMPLATE_ID } from "./palettes";
import { buildSourceGuardSvg, sourceGuardCellZh, sourceGuardEffectKind } from "./sourceGuardSvg";

/**
 * 带记号的正文：〔亮〕…〔/亮〕出橙色、〔警〕…〔/警〕出红色，粗体加底线；keyZh 那一句另加荧光底。
 * 不成对、嵌套的记号都吞掉；没有记号的旧报告原样输出。
 */
export function MarkedText({ text, keyZh }: { text?: string | null; keyZh?: string | null }) {
  const segs = markedSegments(text, keyZh);
  if (!segs.length) return null;
  if (segs.length === 1 && !segs[0]!.kind && !segs[0]!.hl) return <>{segs[0]!.text}</>;
  return (
    <>
      {segs.map((s, i) => {
        const inner = s.kind ? <strong key={i} className={`bz-mk bz-mk--${s.kind}`}>{s.text}</strong> : s.text;
        return s.hl ? <mark key={i} className="bz-hl">{inner}</mark> : s.kind ? inner : <span key={i}>{inner}</span>;
      })}
    </>
  );
}

/** 「源头 · 护卫」：上面一张图，下面一张表；没有数据不出 */
export function SourceGuardBody({ block }: { block?: BaziSourceGuardBlock | null }) {
  const tokens = useBaziPaletteTokens() ?? BAZI_PALETTES[BAZI_NEUTRAL_TEMPLATE_ID]!;
  const rows = (block?.rows ?? []).filter((r) => r && String(r.char || "").trim());
  if (!block || !rows.length) return null;
  const svg = buildSourceGuardSvg(block, tokens);
  return (
    <div className="bz-stack" data-guoxue-source-guard>
      <p className="bz-what">这一页说：自身、财、官、印四样，各自有没有「源头」（生它的）和「护卫」（替它挡的）。只认紧挨着的天干和同一柱上下的字；缺的就写缺。</p>
      {block.leadZh && <p className="bz-p"><MarkedText text={block.leadZh} /></p>}
      <figure className="bz-fig" data-guoxue-figure="source-guard">
        <div className="bz-fig__svg" dangerouslySetInnerHTML={{ __html: svg }} />
      </figure>
      <div className="bz-scroll">
        <table className="bz-table bz-table--dense">
          <caption className="bz-sr">源头与护卫</caption>
          <colgroup>
            <col style={{ width: "11%" }} /><col style={{ width: "13%" }} /><col style={{ width: "13%" }} /><col style={{ width: "12%" }} /><col /><col style={{ width: "20%" }} />
          </colgroup>
          <thead>
            <tr><th scope="col">对象</th><th scope="col">源头</th><th scope="col">护卫</th><th scope="col">是否有效</th><th scope="col">对你意味着什么</th><th scope="col">哪年受影响</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const kind = sourceGuardEffectKind(r.effective);
              return (
                <tr key={r.key} data-bz-sg={r.key}>
                  <th scope="row" className="bz-table__name">{r.labelZh} · {r.char}</th>
                  <td data-empty={r.source.state === "缺" ? "1" : undefined}>{sourceGuardCellZh(r.source)}</td>
                  <td data-empty={r.guard.state === "缺" ? "1" : undefined}>{sourceGuardCellZh(r.guard)}</td>
                  <td>{kind ? <strong className={`bz-mk bz-mk--${kind}`}>{r.effective}</strong> : r.effective}</td>
                  <td><MarkedText text={r.meaningZh} /></td>
                  <td><MarkedText text={r.yearsZh} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {block.closingZh && <p className="bz-p"><strong>怎么用这一页：</strong><MarkedText text={block.closingZh} /></p>}
    </div>
  );
}

/** 站长本人的视图（有站长专属内容）：化解指引不出。由报告根节点提供，缺省按普通用户。 */
export const BaziAdminViewContext = createContext(false);

/** 化解指引：这一节正文里有警告记号才出；站长本人的视图不出。解法不在报告里，链接到文末联系卡。 */
export function RemedyHint({ source }: { source: unknown }) {
  const admin = useContext(BaziAdminViewContext);
  if (admin || !hasWarnMark(source)) return null;
  return (
    <p className="bz-remedy" data-bz-remedy-hint>
      <a href={`#${BAZI_CONTACT_ANCHOR_ID}`}>{BAZI_REMEDY_HINT_ZH}</a>
    </p>
  );
}

/** 节 key → 预告；frame.nextHints 没有这个键就不出。warnSource 给了就先出化解指引（在预告之前）。 */
export function NextHint({ frame, sectionKey, warnSource }: { frame?: Pick<BaziReportFrame, "nextHints"> | null; sectionKey: string; warnSource?: unknown }) {
  const remedy = warnSource === undefined ? null : <RemedyHint source={warnSource} />;
  const hint = frame?.nextHints?.[sectionKey];
  const title = String(hint?.titleZh || "").trim();
  const text = String(hint?.textZh || "").trim();
  if (!title && !text) return remedy;
  return (
    <>
    {remedy}
    <aside className="bz-nxt" data-bz-next={sectionKey}>
      <p className="bz-nxt__head"><span className="bz-nxt__k">下一页</span>{title && <b><MarkedText text={title} /></b>}</p>
      {text && <p className="bz-nxt__text"><MarkedText text={text} /></p>}
    </aside>
    </>
  );
}
