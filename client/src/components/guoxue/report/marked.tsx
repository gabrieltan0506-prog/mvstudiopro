/**
 * 亮点 / 警告记号的渲染、「源头 · 护卫」一节、「下一页」预告（结果页用；PDF 在服务端模板里按同一口径另写）。
 */
import { createContext, useContext } from "react";
import { BAZI_CONTACT_ANCHOR_ID, BAZI_DISTINCTIVE_LABEL_ZH, BAZI_DISTINCTIVE_NOTE_ZH, BAZI_REMEDY_HINT_ZH, buildBaziOriginUseCards, isBaziDistinctive, type BaziOriginUseCard, type BaziReportFrame, type BaziSourceGuardBlock } from "@shared/baziDiagnosis";
import { useBaziPaletteTokens } from "./BaziReportTheme";
import { hasWarnMark, markedSegments } from "./marks";
export { hasWarnMark };
import { BAZI_PALETTES, BAZI_NEUTRAL_TEMPLATE_ID } from "./palettes";
import { SOURCE_GUARD_INTRO_NO_ORIGIN_ZH, SOURCE_GUARD_INTRO_ZH, buildSourceGuardSvg, sourceGuardCellZh, sourceGuardEffectKind, sourceGuardHasOrigin, sourceGuardOriginCellZh } from "./sourceGuardSvg";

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

/** 「特有」小标签：k 在 BAZI_DISTINCTIVE_KEYS 里才出（节的 kind、structure:<组>、figure:<名>、timing） */
export function DistinctiveTag({ k }: { k?: string | null }) {
  if (!k || !isBaziDistinctive(k)) return null;
  return <span className="bz-tf" data-bz-tf={k}>{BAZI_DISTINCTIVE_LABEL_ZH}</span>;
}

/** 报告开头的一句固定说明：标「特有」的是这份报告独有的看法 */
export function DistinctiveNote() {
  return (
    <p className="bz-tf-note" data-bz-tf-note>
      <span className="bz-tf">{BAZI_DISTINCTIVE_LABEL_ZH}</span>
      {BAZI_DISTINCTIVE_NOTE_ZH}
    </p>
  );
}

/** 这一节的三张卡：存档里有就用存档的（带范围内流年动出处的那几行），没有就按行里的出处事实现算；旧报告没有出处事实时为空 */
export function originUseCardsOf(block?: Pick<BaziSourceGuardBlock, "rows" | "originUse"> | null): BaziOriginUseCard[] {
  if (!block) return [];
  if (Array.isArray(block.originUse) && block.originUse.length) return block.originUse;
  return buildBaziOriginUseCards(block.rows ?? []);
}

/** 「出处怎么用：三件事」：是谁的、有多大、是真是虚（代码按引擎数据生成）；没有出处事实不出 */
export function OriginUseCards({ block }: { block?: BaziSourceGuardBlock | null }) {
  const cards = originUseCardsOf(block);
  if (!cards.length) return null;
  return (
    <section className="bz-ou" data-guoxue-origin-use aria-label="出处怎么用：三件事">
      <h4 className="bz-ou__title">出处怎么用：三件事</h4>
      <div className="bz-ou__grid">
        {cards.map((c) => (
          <article key={c.key} className="bz-ou__card" data-bz-ou={c.key}>
            <p className="bz-ou__k">{c.kZh}</p>
            <h5 className="bz-ou__h">{c.titleZh}</h5>
            <p className="bz-ou__lead">{c.leadZh}</p>
            <ul className="bz-ou__list">
              {c.linesZh.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
            {c.tailZh && <p className="bz-ou__tail">{c.tailZh}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

/** 「出处 · 源头 · 护卫」：上面一张图，图下「出处怎么用」三张卡，再一张表；没有数据不出 */
export function SourceGuardBody({ block }: { block?: BaziSourceGuardBlock | null }) {
  const tokens = useBaziPaletteTokens() ?? BAZI_PALETTES[BAZI_NEUTRAL_TEMPLATE_ID]!;
  const rows = (block?.rows ?? []).filter((r) => r && String(r.char || "").trim());
  if (!block || !rows.length) return null;
  const svg = buildSourceGuardSvg(block, tokens);
  // 出处（新报告才有）：有就三样都列；旧报告没有 origin 字段时不显示
  const hasOrigin = sourceGuardHasOrigin(rows);
  return (
    <div className="bz-stack" data-guoxue-source-guard>
      <p className="bz-what">{hasOrigin ? SOURCE_GUARD_INTRO_ZH : SOURCE_GUARD_INTRO_NO_ORIGIN_ZH}</p>
      {block.leadZh && <p className="bz-p"><MarkedText text={block.leadZh} /></p>}
      <figure className="bz-fig" data-guoxue-figure="source-guard">
        <div className="bz-fig__svg" dangerouslySetInnerHTML={{ __html: svg }} />
      </figure>
      <OriginUseCards block={block} />
      <div className="bz-scroll">
        <table className="bz-table bz-table--dense">
          <caption className="bz-sr">出处、源头与护卫</caption>
          <colgroup>
            <col style={{ width: "10%" }} />{hasOrigin && <col style={{ width: "18%" }} />}<col style={{ width: "12%" }} /><col style={{ width: "12%" }} /><col style={{ width: "11%" }} /><col /><col style={{ width: "17%" }} />
          </colgroup>
          <thead>
            <tr><th scope="col">对象</th>{hasOrigin && <th scope="col">出处</th>}<th scope="col">源头</th><th scope="col">护卫</th><th scope="col">是否有效</th><th scope="col">对你意味着什么</th><th scope="col">哪年受影响</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const kind = sourceGuardEffectKind(r.effective);
              return (
                <tr key={r.key} data-bz-sg={r.key}>
                  <th scope="row" className="bz-table__name">{r.labelZh} · {r.char}</th>
                  {hasOrigin && (
                    <td data-bz-sg-origin={r.origin?.state ?? ""} data-empty={r.origin?.state === "虚" ? "1" : undefined}>
                      {sourceGuardOriginCellZh(r.origin)}
                      {r.origin?.noteZh && <span className="bz-table__note">{r.origin.noteZh}</span>}
                    </td>
                  )}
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
