/**
 * 出生地：省 → 市两级；另有「其他地区」手填经度与时区。不填则不用真太阳时。
 */
import { BAZI_CITY_PROVINCES, baziCitiesOf } from "@shared/baziCities";
import { GUOXUE_TRUE_SOLAR_HINT, GUOXUE_UTC_OFFSETS, formatUtcOffset, type GuoxuePlace } from "./guoxueForm";
import { guoxueSelectClass, guoxueInputClass } from "./guoxueStyles";

const OTHER = "__other__";

export function BirthplacePicker({ value, onChange }: { value: GuoxuePlace; onChange: (next: GuoxuePlace) => void }) {
  const provinceValue = value.kind === "city" ? value.province : value.kind === "other" ? OTHER : "";
  const cities = value.kind === "city" ? baziCitiesOf(value.province) : [];

  const pickProvince = (next: string) => {
    if (!next) return onChange({ kind: "none" });
    if (next === OTHER) return onChange({ kind: "other", longitude: "", offsetMinutes: "" });
    const list = baziCitiesOf(next);
    // 直辖市、港澳只有一项，直接选上
    onChange({ kind: "city", province: next, city: list.length === 1 ? list[0].city : "" });
  };

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <select aria-label="出生省份" value={provinceValue} onChange={(e) => pickProvince(e.target.value)} className={guoxueSelectClass}>
          <option value="">不填（不用真太阳时）</option>
          {BAZI_CITY_PROVINCES.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
          <option value={OTHER}>其他地区（手填经度）</option>
        </select>
        {value.kind === "city" && (
          <select
            aria-label="出生城市"
            value={value.city}
            onChange={(e) => onChange({ kind: "city", province: value.province, city: e.target.value })}
            className={guoxueSelectClass}
          >
            <option value="">选择城市</option>
            {cities.map((c) => (
              <option key={c.city} value={c.city}>{c.city}</option>
            ))}
          </select>
        )}
      </div>
      {value.kind === "other" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs text-white/55">经度（东经为正、西经为负）</span>
            <input
              inputMode="decimal"
              placeholder="如 139.69"
              value={value.longitude}
              onChange={(e) => onChange({ ...value, longitude: e.target.value })}
              className={guoxueInputClass}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-white/55">出生当时的时区（含夏令时）</span>
            <select value={value.offsetMinutes} onChange={(e) => onChange({ ...value, offsetMinutes: e.target.value })} className={guoxueSelectClass}>
              <option value="">选择时区</option>
              {GUOXUE_UTC_OFFSETS.map((m) => (
                <option key={m} value={String(m)}>{formatUtcOffset(m)}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      <p data-guoxue-true-solar-hint className="text-xs text-white/50">
        {GUOXUE_TRUE_SOLAR_HINT}
        {value.kind === "other" ? "。大陆城市请从列表中选择。" : "。"}
      </p>
    </div>
  );
}
