/**
 * 一个人的出生信息字段（受控）：性别、公历出生年月日时分、出生地、称呼。
 * 八字诊断输入页与合婚输入页共用；夏令时 / 晚子时提示与校验口径同 guoxueForm.ts。
 * 合婚另传 mainlandToggle：出生地不填时由用户自己选是否在中国大陆出生。
 */
import { BirthplacePicker } from "./BirthplacePicker";
import { Switch } from "@/components/ui/switch";
import {
  GUOXUE_DST_HINT,
  GUOXUE_LATE_ZI_HINT,
  birthYearOptions,
  clampDay,
  daysInMonth,
  isLateZiHour,
  needsChinaDstHint,
  resolvePlace,
  type GuoxuePlace,
} from "./guoxueForm";
import { guoxueInputClass, guoxueSelectClass } from "./guoxueStyles";

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const toNum = (v: string) => (v === "" ? null : Number(v));

export interface GuoxueBirthFieldsState {
  gender: "" | "male" | "female";
  year: number | null;
  month: number | null;
  day: number | null;
  hour: number | null;
  minute: number | null;
  place: GuoxuePlace;
  name: string;
}

export function GuoxueBirthFields<T extends GuoxueBirthFieldsState>(props: {
  value: T;
  /** 合并更新（年月变化时日已按上限收好） */
  onPatch: (next: Partial<GuoxueBirthFieldsState>) => void;
  currentYear: number;
  /** 区分同页多份表单的 aria 前缀，如「第一位」 */
  ariaPrefixZh?: string;
  hideName?: boolean;
  nameLabelZh?: string;
  namePlaceholderZh?: string;
  /** 出生地不填时是否大陆出生（合婚用）；不传则按出生地推断（八字诊断原行为） */
  mainlandToggle?: { value: boolean; onChange: (next: boolean) => void };
}) {
  const { value: form, onPatch: patch, currentYear } = props;
  const p = props.ariaPrefixZh ?? "";
  const setDate = (next: Partial<Pick<GuoxueBirthFieldsState, "year" | "month" | "day">>) => {
    const merged = { year: form.year, month: form.month, day: form.day, ...next };
    patch({ ...next, day: clampDay(merged.day, merged.year, merged.month) });
  };
  const toggle = props.mainlandToggle;
  const mainland = toggle && form.place.kind === "none" ? toggle.value : resolvePlace(form.place).bornInMainlandChina;
  const showDst = needsChinaDstHint(form.year, mainland);
  const showLateZi = isLateZiHour(form.hour);
  const maxDay = daysInMonth(form.year, form.month);

  return (
    <>
      <fieldset className="space-y-2">
        <legend className="text-sm text-white/75">性别<span className="ml-1 text-amber-300">*</span></legend>
        <div role="radiogroup" aria-label={`${p}性别`} className="grid grid-cols-2 gap-2 sm:max-w-xs">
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

      <fieldset className="space-y-2">
        <legend className="text-sm text-white/75">公历出生时间<span className="ml-1 text-amber-300">*</span></legend>
        <div className="grid grid-cols-3 gap-2">
          <select aria-label={`${p}出生年`} value={form.year ?? ""} onChange={(e) => setDate({ year: toNum(e.target.value) })} className={guoxueSelectClass}>
            <option value="">年</option>
            {birthYearOptions(currentYear).map((y) => <option key={y} value={y}>{y} 年</option>)}
          </select>
          <select aria-label={`${p}出生月`} value={form.month ?? ""} onChange={(e) => setDate({ month: toNum(e.target.value) })} className={guoxueSelectClass}>
            <option value="">月</option>
            {range(1, 12).map((m) => <option key={m} value={m}>{m} 月</option>)}
          </select>
          <select aria-label={`${p}出生日`} value={form.day ?? ""} onChange={(e) => setDate({ day: toNum(e.target.value) })} className={guoxueSelectClass}>
            <option value="">日</option>
            {range(1, maxDay).map((d) => <option key={d} value={d}>{d} 日</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          <select aria-label={`${p}出生时`} value={form.hour ?? ""} onChange={(e) => patch({ hour: toNum(e.target.value) })} className={guoxueSelectClass}>
            <option value="">时</option>
            {range(0, 23).map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")} 时</option>)}
          </select>
          <select aria-label={`${p}出生分`} value={form.minute ?? ""} onChange={(e) => patch({ minute: toNum(e.target.value) })} className={guoxueSelectClass}>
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

      {toggle && (
        <label className="flex items-center justify-between gap-3 rounded-xl border border-white/15 px-4 py-3 text-sm text-white/80" data-guoxue-mainland>
          <span>
            出生在中国大陆
            {form.place.kind !== "none" && <span className="mt-0.5 block text-xs text-white/45">已按所选出生地判断</span>}
          </span>
          <Switch
            aria-label={`${p}出生在中国大陆`}
            checked={mainland}
            disabled={form.place.kind !== "none"}
            onCheckedChange={(v) => toggle.onChange(v)}
          />
        </label>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm text-white/75">出生地<span className="ml-1 text-xs text-white/40">选填</span></legend>
        <BirthplacePicker value={form.place} onChange={(place) => patch({ place })} />
      </fieldset>

      {!props.hideName && <label className="block space-y-2">
        <span className="text-sm text-white/75">{props.nameLabelZh ?? "姓名"}<span className="ml-1 text-xs text-white/40">选填</span></span>
        <input
          aria-label={`${p}${props.nameLabelZh ?? "姓名"}`}
          value={form.name}
          maxLength={20}
          onChange={(e) => patch({ name: e.target.value })}
          placeholder={props.namePlaceholderZh ?? "报告里怎么称呼你"}
          className={`${guoxueInputClass} sm:max-w-sm`}
        />
      </label>}
    </>
  );
}
