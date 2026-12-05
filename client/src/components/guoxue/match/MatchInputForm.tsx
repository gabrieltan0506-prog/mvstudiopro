/**
 * 合婚输入：两人资料并排（手机上下排）→ 选档（免费 / 深度）→ 免费档先确认说明、深度档选关系并二次确认扣费。
 * 每人字段与校验重用 GuoxueBirthFields / guoxueForm（含 1986–1991 夏令时提示）。
 */
import { useState, type Dispatch, type SetStateAction } from "react";
import { Link } from "wouter";
import { Loader2, Sparkles } from "lucide-react";
import { BAZI_MATCH_RELATIONSHIPS, BAZI_MATCH_RELATIONSHIP_LABEL_ZH, BAZI_MATCH_TEXT_ZH, type BaziMatchDeepQuote } from "@shared/baziMatch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { GuoxueBirthFields, type GuoxueBirthFieldsState } from "../GuoxueBirthFields";
import { guoxueCardClass } from "../guoxueStyles";
import { MATCH_DEEP_POINTS_ZH, MATCH_SIDES, MATCH_SIDE_LABEL_ZH, deepConfirmZh, deepPriceZh, type MatchFormState, type MatchFreeQuotaView, type MatchTier } from "./matchForm";

export function MatchInputForm(props: {
  form: MatchFormState;
  setForm: Dispatch<SetStateAction<MatchFormState>>;
  currentYear: number;
  quota: MatchFreeQuotaView;
  /** 服务端报价（标价、是否本次不扣）；未到时按契约常数显示 */
  deepQuote: BaziMatchDeepQuote | null;
  problemsZh: string[];
  submitting: boolean;
  notice: string;
  showRecharge: boolean;
  onSubmitFree: () => void;
  onSubmitDeep: () => void;
}) {
  const { form, setForm, quota, deepQuote } = props;
  const priceZh = deepQuote?.privileged ? `${deepPriceZh(deepQuote)} · 本次不扣` : deepPriceZh(deepQuote);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const patchPerson = (side: "a" | "b", next: Partial<GuoxueBirthFieldsState> | { bornInMainland: boolean }) =>
    setForm((prev) => ({ ...prev, [side]: { ...prev[side], ...next } }));
  const setTier = (tier: MatchTier) => setForm((prev) => ({ ...prev, tier }));
  const freeBlocked = quota.exhausted;
  const isFree = form.tier === "free";
  const disabled = props.submitting || props.problemsZh.length > 0 || (isFree && freeBlocked);

  return (
    <form
      className="space-y-5"
      data-match-form
      onSubmit={(e) => {
        e.preventDefault();
        if (disabled) return;
        if (isFree) props.onSubmitFree();
        else setConfirmOpen(true);
      }}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {MATCH_SIDES.map((side) => (
          <section key={side} className={`${guoxueCardClass} space-y-5`} data-match-person={side}>
            <h2 className="text-base font-bold text-white">{MATCH_SIDE_LABEL_ZH[side]}</h2>
            <GuoxueBirthFields
              value={form[side]}
              onPatch={(next) => patchPerson(side, next)}
              currentYear={props.currentYear}
              ariaPrefixZh={MATCH_SIDE_LABEL_ZH[side]}
              nameLabelZh="称呼"
              namePlaceholderZh="报告里怎么称呼"
              mainlandToggle={{ value: form[side].bornInMainland, onChange: (v) => patchPerson(side, { bornInMainland: v }) }}
            />
          </section>
        ))}
      </div>

      <section className={`${guoxueCardClass} space-y-4`}>
        <h2 className="text-base font-bold text-white">选择看哪一档</h2>
        <div role="radiogroup" aria-label="合婚档位" className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            role="radio"
            aria-checked={isFree}
            data-match-tier="free"
            onClick={() => setTier("free")}
            className={`space-y-1 rounded-xl border px-4 py-3 text-left text-sm transition ${isFree ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/75 hover:border-white/35"}`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="font-semibold">免费合婚</span>
              <span data-match-free-quota className={`text-xs ${freeBlocked ? "text-amber-300" : "text-white/55"}`}>{quota.labelZh}</span>
            </span>
            <span className="block text-xs text-white/55">民间四法：属相、日主、夫妻宫、同旬</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!isFree}
            data-match-tier="deep"
            onClick={() => setTier("deep")}
            className={`space-y-1 rounded-xl border px-4 py-3 text-left text-sm transition ${!isFree ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/75 hover:border-white/35"}`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="font-semibold">深度合婚</span>
              <span data-match-deep-price className="text-xs text-white/70">{priceZh}</span>
            </span>
            <span className="block text-xs text-white/55">{MATCH_DEEP_POINTS_ZH.join(" · ")}</span>
          </button>
        </div>

        {isFree ? (
          <div className="space-y-3" data-match-free-panel>
            <label
              htmlFor="match-free-ack"
              className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-sm transition ${form.freeAcknowledged ? "border-sky-300/50 bg-sky-400/10 text-white" : "border-white/15 text-white/80"}`}
            >
              <Checkbox id="match-free-ack" className="mt-0.5" checked={form.freeAcknowledged} onCheckedChange={(v) => setForm((prev) => ({ ...prev, freeAcknowledged: v === true }))} />
              <span>
                <span data-match-free-disclaimer className="block font-semibold">{BAZI_MATCH_TEXT_ZH.freeDisclaimer}</span>
                <span className="mt-0.5 block text-xs text-white/55">我已了解，开始免费合婚</span>
              </span>
            </label>
            {freeBlocked && (
              <p data-match-free-exhausted className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                {BAZI_MATCH_TEXT_ZH.freeQuotaExhausted}。{" "}
                <button type="button" onClick={() => setTier("deep")} className="underline underline-offset-4">改看深度合婚</button>
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3" data-match-deep-panel>
            <fieldset className="space-y-2">
              <legend className="text-sm text-white/75">你们现在的关系<span className="ml-1 text-amber-300">*</span></legend>
              <div role="radiogroup" aria-label="你们现在的关系" className="grid grid-cols-2 gap-2 sm:max-w-xs">
                {BAZI_MATCH_RELATIONSHIPS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={form.relationship === r}
                    onClick={() => setForm((prev) => ({ ...prev, relationship: r }))}
                    className={`h-11 rounded-xl border text-sm transition ${form.relationship === r ? "border-violet-400/70 bg-violet-500/15 text-white" : "border-white/15 text-white/70 hover:border-white/35"}`}
                  >
                    {BAZI_MATCH_RELATIONSHIP_LABEL_ZH[r]}
                  </button>
                ))}
              </div>
              <span className="block text-xs text-white/45">未婚在谈看婚期是否同步；已婚看要留心的年份。</span>
            </fieldset>
          </div>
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
          data-match-submit={form.tier}
          disabled={disabled}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-violet-600 px-6 text-sm font-semibold text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300"
        >
          {props.submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {props.submitting ? "正在提交…" : isFree ? "开始免费合婚" : `开始深度合婚（${priceZh}）`}
        </button>
      </div>
      {props.problemsZh.length > 0 && !props.submitting && <p className="text-xs text-white/45">还差：{props.problemsZh.join("；")}</p>}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认开始深度合婚</AlertDialogTitle>
            <AlertDialogDescription data-match-confirm-text>{deepConfirmZh(deepQuote)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>再想想</AlertDialogCancel>
            <AlertDialogAction
              data-match-confirm-deep
              onClick={() => {
                setConfirmOpen(false);
                props.onSubmitDeep();
              }}
            >
              {deepQuote?.privileged ? "确认开始" : "确认扣费并开始"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
