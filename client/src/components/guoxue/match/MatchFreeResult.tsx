/**
 * 免费档结果：民间四法各一张卡（合 / 平 / 不和 + 一句白话理由）。
 * 不显示任何总评、总分；页首、页末都有说明，页末是升级入口（带着两人资料去深度档）。
 */
import { ArrowRight, RotateCcw } from "lucide-react";
import { BAZI_FOLK_METHOD_LABEL_ZH, BAZI_MATCH_TEXT_ZH, type BaziFolkVerdict, type BaziFreeMatchResult, type BaziMatchPillarsBrief } from "@shared/baziMatch";
import { guoxueCardClass } from "../guoxueStyles";
import { MATCH_DEEP_POINTS_ZH, MATCH_SIDES, deepPriceZh, matchNames, orderFolkItems } from "./matchForm";

const VERDICT_CLASS: Record<BaziFolkVerdict, string> = {
  合: "border-emerald-300/50 bg-emerald-400/10 text-emerald-200",
  平: "border-white/20 bg-white/[0.06] text-white/80",
  不和: "border-amber-300/50 bg-amber-400/10 text-amber-200",
};

export function MatchPillarsLine({ chart, nameZh }: { chart: BaziMatchPillarsBrief; nameZh: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 px-3 py-2">
      <p className="text-xs text-white/50">{nameZh} · {chart.gender === "male" ? "男" : "女"}</p>
      <p className="mt-0.5 text-sm tracking-wider text-white/85">{chart.year}　{chart.month}　{chart.day}　{chart.hour}</p>
    </div>
  );
}

export function MatchFreeResult({ result, onUpgrade, onRestart }: { result: BaziFreeMatchResult; onUpgrade: () => void; onRestart: () => void }) {
  const names = matchNames(result.charts);
  const disclaimer = result.disclaimerZh || BAZI_MATCH_TEXT_ZH.freeDisclaimer;
  return (
    <div className="space-y-5" data-match-free-result>
      <p data-match-free-disclaimer className="rounded-xl border border-sky-300/30 bg-sky-400/10 px-4 py-3 text-sm text-sky-100">{disclaimer}</p>

      <div className="grid gap-2 sm:grid-cols-2">
        {MATCH_SIDES.map((s) => <MatchPillarsLine key={s} chart={result.charts[s]} nameZh={names[s]} />)}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {orderFolkItems(result.items).map((item) => (
          <article key={item.method} data-match-folk={item.method} className={`${guoxueCardClass} space-y-2`}>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-white">{BAZI_FOLK_METHOD_LABEL_ZH[item.method] ?? item.labelZh}</h3>
              <span data-match-verdict className={`rounded-full border px-3 py-0.5 text-sm font-semibold ${VERDICT_CLASS[item.verdict] ?? VERDICT_CLASS.平}`}>{item.verdict}</span>
            </div>
            <p className="text-xs text-white/50">{names.a} {item.aZh} · {names.b} {item.bZh}</p>
            <p className="text-sm leading-7 text-white/80">{item.reasonZh}</p>
          </article>
        ))}
      </div>

      <section data-match-upgrade className="rounded-2xl border border-violet-400/40 bg-violet-500/10 p-4 sm:p-6">
        <h3 className="text-base font-bold text-white">想看两人真正合不合，看深度合婚</h3>
        <ul className="mt-2 grid gap-1 text-sm text-white/75 sm:grid-cols-2">
          {MATCH_DEEP_POINTS_ZH.map((p) => <li key={p}>· {p}</li>)}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={onUpgrade} className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500">
            用这两份资料看深度合婚<ArrowRight className="h-4 w-4" />
          </button>
          <span className="text-xs text-white/55">{deepPriceZh()} · 不用重新填写</span>
          <button type="button" onClick={onRestart} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs text-white/75 hover:border-white/40"><RotateCcw className="h-3.5 w-3.5" />重新填写</button>
        </div>
      </section>
    </div>
  );
}
