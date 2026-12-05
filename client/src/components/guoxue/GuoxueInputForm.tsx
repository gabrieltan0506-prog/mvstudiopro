/**
 * 八字诊断输入表单（受控）：性别、公历出生时间、出生地、姓名、时段、起算年份、勾选项、封面色调、合计积分。
 * 不做农历输入、四柱反推与择日入口。
 */
import type { Dispatch, SetStateAction } from "react";
import { Link } from "wouter";
import { Loader2, Sparkles } from "lucide-react";
import {
  BAZI_COVER_PALETTES,
  BAZI_COVER_PALETTE_LABEL_ZH,
  BAZI_COVER_STYLES,
  BAZI_COVER_STYLE_LABEL_ZH,
  BAZI_MARITAL_LABEL_ZH,
  BAZI_MARITAL_STATUSES,
  BAZI_OUTLOOK_SPANS,
  BAZI_OUTLOOK_SPAN_LABEL_ZH,
  BAZI_OUTLOOK_TITLE_ZH,
  BAZI_SINGLE_STAGES,
  BAZI_SINGLE_STAGE_LABEL_ZH,
  baziOutlookPlan,
  BAZI_SPANS,
  BAZI_SPAN_CREDITS,
  BAZI_SPAN_LABEL_ZH,
  BAZI_TOPICS,
  BAZI_TOPIC_ADDON_CREDITS,
  BAZI_TOPIC_LABEL_ZH,
  type BaziTopic,
} from "@shared/baziDiagnosis";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { BirthplacePicker } from "./BirthplacePicker";
import {
  GUOXUE_DST_HINT,
  GUOXUE_LATE_ZI_HINT,
  GUOXUE_MONTHLY_NOTE_ZH,
  guoxueOutlookFields,
  guoxueOutlookState,
  monthlyPriceNoteZh,
  birthYearOptions,
  clampDay,
  daysInMonth,
  isLateZiHour,
  needsChinaDstHint,
  resolvePlace,
  startYearBounds,
  type GuoxueFormState,
} from "./guoxueForm";
import { guoxueCardClass, guoxueInputClass, guoxueSelectClass } from "./guoxueStyles";

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const toNum = (v: string) => (v === "" ? null : Number(v));

export interface GuoxueCreditsDisplay {
  credits: number | null;
  privileged: boolean;
  /** 服务端报价是否还在核对 */
  checking: boolean;
}

export function GuoxueInputForm(props: {
  form: GuoxueFormState;
  setForm: Dispatch<SetStateAction<GuoxueFormState>>;
  currentYear: number;
  canIncludeAdminOnly: boolean;
  /** 当前时段的逐月加购价 */
  monthlyPrice: number;
  credits: GuoxueCreditsDisplay;
  problemsZh: string[];
  submitting: boolean;
  notice: string;
  showRecharge: boolean;
  onSubmit: () => void;
}) {
  const { form, setForm, currentYear } = props;
  const patch = (next: Partial<GuoxueFormState>) => setForm((prev) => ({ ...prev, ...next }));
  const setDate = (next: Partial<Pick<GuoxueFormState, "year" | "month" | "day">>) =>
    setForm((prev) => {
      const merged = { ...prev, ...next };
      return { ...merged, day: clampDay(merged.day, merged.year, merged.month) };
    });
  const toggleTopic = (topic: BaziTopic, on: boolean) =>
    setForm((prev) => ({ ...prev, topics: on ? BAZI_TOPICS.filter((t) => t === topic || prev.topics.includes(t)) : prev.topics.filter((t) => t !== topic) }));

  const mainland = resolvePlace(form.place).bornInMainlandChina;
  const showDst = needsChinaDstHint(form.year, mainland);
  const showLateZi = isLateZiHour(form.hour);
  const bounds = startYearBounds(currentYear, form.year);
  const maxDay = daysInMonth(form.year, form.month);
  // 往后大势：价格一律由契约 baziOutlookPlan 算（与服务端扣费同源）
  const outlook = guoxueOutlookState(form);
  const outlookChoices = BAZI_OUTLOOK_SPANS.filter((sp) => !outlook.included || sp !== "half").map((sp) => {
    const plan = baziOutlookPlan({ ...guoxueOutlookFields({ ...form, includeOutlook: true, outlookSpan: sp }) });
    return { span: sp, credits: plan.credits };
  });

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmit();
      }}
    >
      <section className={`${guoxueCardClass} space-y-5`}>
        <h2 className="text-base font-bold text-white">出生信息</h2>

        <fieldset className="space-y-2">
          <legend className="text-sm text-white/75">性别<span className="ml-1 text-amber-300">*</span></legend>
          <div role="radiogroup" aria-label="性别" className="grid grid-cols-2 gap-2 sm:max-w-xs">
            {(["male", "female"] as const).map((g) => (
              <button
                key={g}
                type="button"
                role="radio"
                aria-checked={form.gender === g}
                onClick={() => patch({ gender: g })}
                className={`h-11 rounded-xl border text-sm transition ${form.gender === g ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/70 hover:border-white/35"}`}
              >
                {g === "male" ? "男" : "女"}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2" data-guoxue-marital>
          <legend className="text-sm text-white/75">婚姻状况<span className="ml-1 text-amber-300">*</span></legend>
          <div role="radiogroup" aria-label="婚姻状况" className="grid grid-cols-3 gap-2 sm:max-w-sm">
            {BAZI_MARITAL_STATUSES.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={form.maritalStatus === m}
                onClick={() => patch({ maritalStatus: m, ...(m === "single" ? {} : { singleStage: "" }) })}
                className={`h-11 rounded-xl border text-sm transition ${form.maritalStatus === m ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/70 hover:border-white/35"}`}
              >
                {BAZI_MARITAL_LABEL_ZH[m]}
              </button>
            ))}
          </div>
          {form.maritalStatus === "single" && (
            <div role="radiogroup" aria-label="在学或已工作" className="grid grid-cols-2 gap-2 sm:max-w-xs" data-guoxue-single-stage>
              {BAZI_SINGLE_STAGES.map((st) => (
                <button
                  key={st}
                  type="button"
                  role="radio"
                  aria-checked={form.singleStage === st}
                  onClick={() => patch({ singleStage: st })}
                  className={`h-10 rounded-xl border text-sm transition ${form.singleStage === st ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/70 hover:border-white/35"}`}
                >
                  {BAZI_SINGLE_STAGE_LABEL_ZH[st]}
                </button>
              ))}
            </div>
          )}
          <span className="block text-xs text-white/45">感情与子女两部分按你的情况来写。</span>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm text-white/75">公历出生时间<span className="ml-1 text-amber-300">*</span></legend>
          <div className="grid grid-cols-3 gap-2">
            <select aria-label="出生年" value={form.year ?? ""} onChange={(e) => setDate({ year: toNum(e.target.value) })} className={guoxueSelectClass}>
              <option value="">年</option>
              {birthYearOptions(currentYear).map((y) => <option key={y} value={y}>{y} 年</option>)}
            </select>
            <select aria-label="出生月" value={form.month ?? ""} onChange={(e) => setDate({ month: toNum(e.target.value) })} className={guoxueSelectClass}>
              <option value="">月</option>
              {range(1, 12).map((m) => <option key={m} value={m}>{m} 月</option>)}
            </select>
            <select aria-label="出生日" value={form.day ?? ""} onChange={(e) => setDate({ day: toNum(e.target.value) })} className={guoxueSelectClass}>
              <option value="">日</option>
              {range(1, maxDay).map((d) => <option key={d} value={d}>{d} 日</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
            <select aria-label="出生时" value={form.hour ?? ""} onChange={(e) => patch({ hour: toNum(e.target.value) })} className={guoxueSelectClass}>
              <option value="">时</option>
              {range(0, 23).map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")} 时</option>)}
            </select>
            <select aria-label="出生分" value={form.minute ?? ""} onChange={(e) => patch({ minute: toNum(e.target.value) })} className={guoxueSelectClass}>
              <option value="">分</option>
              {range(0, 59).map((m) => <option key={m} value={m}>{String(m).padStart(2, "0")} 分</option>)}
            </select>
          </div>
          {(showDst || showLateZi) && (
            <ul className="space-y-1 text-xs text-sky-200/85" aria-live="polite">
              {showDst && <li data-guoxue-dst-hint>{GUOXUE_DST_HINT}</li>}
              {showLateZi && <li data-guoxue-late-zi-hint>{GUOXUE_LATE_ZI_HINT}</li>}
            </ul>
          )}
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm text-white/75">出生地<span className="ml-1 text-xs text-white/40">选填</span></legend>
          <BirthplacePicker value={form.place} onChange={(place) => patch({ place })} />
        </fieldset>

        <label className="block space-y-2">
          <span className="text-sm text-white/75">姓名<span className="ml-1 text-xs text-white/40">选填</span></span>
          <input value={form.name} maxLength={20} onChange={(e) => patch({ name: e.target.value })} placeholder="报告里怎么称呼你" className={`${guoxueInputClass} sm:max-w-sm`} />
        </label>
      </section>

      <section className={`${guoxueCardClass} space-y-5`}>
        <h2 className="text-base font-bold text-white">看哪段时间、看什么</h2>

        <div role="radiogroup" aria-label="时段" className="grid gap-2 sm:grid-cols-3">
          {BAZI_SPANS.map((span) => (
            <button
              key={span}
              type="button"
              role="radio"
              aria-checked={form.span === span}
              onClick={() => patch({ span })}
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-sm transition sm:flex-col sm:items-start ${form.span === span ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/75 hover:border-white/35"}`}
            >
              <span className="font-semibold">{BAZI_SPAN_LABEL_ZH[span]}</span>
              <span className="text-xs text-white/55">{BAZI_SPAN_CREDITS[span]} 积分</span>
            </button>
          ))}
        </div>

        <label
          htmlFor="guoxue-monthly"
          data-guoxue-monthly-addon
          className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-sm transition ${form.includeMonthly ? "border-violet-400/60 bg-violet-500/10 text-white" : "border-white/15 text-white/75 hover:border-white/35"}`}
        >
          <Checkbox id="guoxue-monthly" className="mt-0.5" checked={form.includeMonthly} onCheckedChange={(v) => patch({ includeMonthly: v === true })} />
          <span className="flex-1">
            <span className="font-semibold">逐月细断</span>
            <span className="mt-0.5 block text-xs text-white/50">{GUOXUE_MONTHLY_NOTE_ZH[form.span]}</span>
          </span>
          <span className="shrink-0 text-right text-xs text-white/45">{monthlyPriceNoteZh(form.span, props.monthlyPrice)}</span>
        </label>

        {form.maritalStatus && (form.maritalStatus !== "single" || form.singleStage) && (
          <div
            data-guoxue-outlook-addon
            className={`space-y-2 rounded-xl border px-4 py-3 text-sm transition ${form.includeOutlook || outlook.included ? "border-violet-400/60 bg-violet-500/10 text-white" : "border-white/15 text-white/75"}`}
          >
            {outlook.included && (
              <p className="text-xs text-emerald-300" data-guoxue-outlook-included>
                已含：{BAZI_OUTLOOK_TITLE_ZH} · {BAZI_OUTLOOK_SPAN_LABEL_ZH[outlook.included]}，不另收费
              </p>
            )}
            <label htmlFor="guoxue-outlook" className="flex cursor-pointer items-start gap-3">
              <Checkbox id="guoxue-outlook" className="mt-0.5" checked={form.includeOutlook} onCheckedChange={(v) => patch({ includeOutlook: v === true, ...(outlook.included && form.outlookSpan !== "step2" && form.outlookSpan !== "step3" ? { outlookSpan: "step2" } : {}) })} />
              <span className="flex-1">
                <span className="font-semibold">{outlook.included ? `加长：${BAZI_OUTLOOK_TITLE_ZH}` : `加购：${BAZI_OUTLOOK_TITLE_ZH}`}</span>
                <span className="mt-0.5 block text-xs text-white/50">按大运讲感情、前途、钱、子女的大势，只到大运层级</span>
              </span>
              {form.includeOutlook && <span className="shrink-0 text-right text-xs text-white/45">+{outlook.credits} 积分</span>}
            </label>
            {form.includeOutlook && (
              <div role="radiogroup" aria-label="看多长" className="flex flex-wrap gap-2 pl-7">
                {outlookChoices.filter((c) => !outlook.included || c.credits > 0).map((c) => (
                  <button
                    key={c.span}
                    type="button"
                    role="radio"
                    aria-checked={form.outlookSpan === c.span}
                    onClick={() => patch({ outlookSpan: c.span })}
                    className={`rounded-full border px-3 py-1.5 text-xs transition ${form.outlookSpan === c.span ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/70 hover:border-white/35"}`}
                  >
                    {BAZI_OUTLOOK_SPAN_LABEL_ZH[c.span]} · +{c.credits} 积分
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <label className="block space-y-2">
          <span className="text-sm text-white/75">起算年份</span>
          <input
            inputMode="numeric"
            value={form.startYear}
            onChange={(e) => patch({ startYear: e.target.value.replace(/[^\d]/g, "").slice(0, 4) })}
            className={`${guoxueInputClass} sm:max-w-[10rem]`}
            aria-describedby="guoxue-start-year-hint"
          />
          <span id="guoxue-start-year-hint" className="block text-xs text-white/45">
            缺省为今年；可填 {bounds.min}–{bounds.max}。{form.span === "luck10" ? "取这一年所在的那一步大运。" : ""}
          </span>
        </label>

        <fieldset className="space-y-2">
          <legend className="text-sm text-white/75">关注哪些方面<span className="ml-1 text-xs text-white/40">至少选一项</span></legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {BAZI_TOPICS.map((topic) => {
              const checked = form.topics.includes(topic);
              const id = `guoxue-topic-${topic}`;
              return (
                <label
                  key={topic}
                  htmlFor={id}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${checked ? "border-violet-400/60 bg-violet-500/10 text-white" : "border-white/15 text-white/75 hover:border-white/35"}`}
                >
                  <Checkbox id={id} checked={checked} onCheckedChange={(v) => toggleTopic(topic, v === true)} />
                  <span className="flex-1">{BAZI_TOPIC_LABEL_ZH[topic]}</span>
                  <span className="text-xs text-white/45">+{BAZI_TOPIC_ADDON_CREDITS} 积分</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2" data-guoxue-cover-palette>
          <legend className="text-sm text-white/75">封面色调<span className="ml-1 text-xs text-white/40">选填，不加价</span></legend>
          <div role="radiogroup" aria-label="封面色调" className="flex flex-wrap gap-2">
            {BAZI_COVER_PALETTES.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={form.coverPalette === p}
                onClick={() => patch({ coverPalette: p })}
                className={`h-9 rounded-full border px-4 text-sm transition ${form.coverPalette === p ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/70 hover:border-white/35"}`}
              >
                {BAZI_COVER_PALETTE_LABEL_ZH[p]}
              </button>
            ))}
          </div>
          <span className="block text-xs text-white/45">自动匹配按命盘取色；也可以自选一种五行色调，只改报告配色与封面画面。</span>
        </fieldset>

        <fieldset className="space-y-2" data-guoxue-cover-style>
          <legend className="text-sm text-white/75">封面画风<span className="ml-1 text-xs text-white/40">选填，不加价</span></legend>
          <div role="radiogroup" aria-label="封面画风" className="flex flex-wrap gap-2">
            {BAZI_COVER_STYLES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={form.coverStyle === s}
                onClick={() => patch({ coverStyle: s })}
                className={`h-9 rounded-full border px-4 text-sm transition ${form.coverStyle === s ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/70 hover:border-white/35"}`}
              >
                {BAZI_COVER_STYLE_LABEL_ZH[s]}
              </button>
            ))}
          </div>
          <span className="block text-xs text-white/45">每份报告都有一张按命盘取象的封面图，配标题与对联；画风只改这张图怎么画。</span>
        </fieldset>

        {props.canIncludeAdminOnly && (
          <label className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-amber-300/30 px-4 py-3 text-sm text-white/80">
            <span>站长专属内容</span>
            <Switch checked={form.includeAdminOnly} onCheckedChange={(v) => patch({ includeAdminOnly: v })} />
          </label>
        )}
      </section>

      {props.notice && (
        <p role="alert" className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          {props.notice}
          {props.showRecharge && (
            <>
              {" "}
              <Link href="/pricing" className="underline underline-offset-4">前往充值</Link>
            </>
          )}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="submit"
          disabled={props.submitting || props.problemsZh.length > 0}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-violet-600 px-6 text-sm font-semibold text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300"
        >
          {props.submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {props.submitting ? "正在提交…" : "开始诊断"}
        </button>
        <div data-guoxue-total className="text-sm text-white/70" aria-live="polite">
          {props.credits.credits == null ? (
            <span className="text-white/45">勾选关注的方面后显示合计积分</span>
          ) : (
            <>
              合计 <strong className="text-base text-white">{props.credits.credits}</strong> 积分
              {props.credits.privileged && <span className="ml-2 text-emerald-300">本次不扣积分</span>}
              {props.credits.checking && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin text-white/40" aria-label="核对中" />}
            </>
          )}
        </div>
      </div>
      {props.problemsZh.length > 0 && !props.submitting && (
        <p className="text-xs text-white/45">还差：{props.problemsZh.join("；")}</p>
      )}
    </form>
  );
}
