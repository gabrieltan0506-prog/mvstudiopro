import { beijingTimeBasis } from "../../shared/bazi/yinBirth.ts";
import { watchPartialInput } from "./partialInput.mjs";

// 不明时刻保留当天已过的区间。只填时分保留整分钟，给到秒按所填时刻核对。
export function observedRange(label, day, clock, now) {
  if (
    typeof day !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(day) ||
    typeof clock !== "string" ||
    (clock && !/^\d\d:\d\d(:\d\d)?$/.test(clock)) ||
    !Number.isFinite(now)
  )
    throw Error(`请核对实际${label}日期和时间。`);
  const start = beijingTimeBasis(day + "T" + (clock || "00:00")).utcMs;
  if (start > now) throw Error(`${label}时间尚未到，请只核对已发生的记录。`);
  const duration = !clock ? 86400000 : clock.length === 5 ? 60000 : 1;
  const end = Math.min(start + duration, now + 1);
  return { start, end };
}

export function observedFields(label, review) {
  const box = document.createElement("div");
  box.innerHTML =
    '<div class="when-pick"><label><span></span>日（选填）<input type="date" min="1901-01-01" max="2099-12-31" autocomplete="off"></label>' +
    '<label>时分（选填）<input type="time" autocomplete="off" disabled></label>' +
    '<label>秒数（选填）<input type="text" inputmode="numeric" placeholder="00–59" autocomplete="off" disabled></label></div>' +
    "<small>仅核对已发生的记录，按北京时间填写。时刻不明请留空，只比较已过时段。切换事项或换盘即清除，不保存。</small>" +
    '<p aria-live="polite"></p>';
  box.querySelector("span").textContent = "实际" + label;
  const [day, clock, second] = box.querySelectorAll("input");
  const out = box.querySelector("p");
  const check = () => {
    out.textContent = "";
    if (!day.validity.valid || !clock.validity.valid) {
      out.textContent = `请填完整的${label}日期或时间。`;
      return;
    }
    if (!day.value) return;
    if (second.value && !/^[0-5]\d$/.test(second.value)) {
      out.textContent = "请填写两位秒数（00–59），不确定时留空。";
      return;
    }
    try {
      out.textContent = review(
        day.value,
        clock.value + (second.value ? ":" + second.value : "")
      );
    } catch (e) {
      out.textContent = e.message;
    }
  };
  clock.oninput = () => {
    second.value = "";
    second.disabled = !clock.value || !clock.validity.valid;
    check();
  };
  day.oninput = () => {
    clock.value = "";
    clock.disabled = !day.value || !day.validity.valid;
    syncClock();
    clock.oninput();
  };
  second.oninput = check;
  const syncClock = watchPartialInput(clock, clock.oninput);
  watchPartialInput(day, day.oninput);
  return box;
}
