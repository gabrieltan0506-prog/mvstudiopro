// 公历缴租日只确定要核对的时间范围。未给时分，交节当天两段都保留。
function validDay(date) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = Date.parse(date + "T00:00:00Z");
  return (
    Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date
  );
}
function covers(row, start, end) {
  const phases = row.phases;
  if (!phases?.length) return false;
  // 旧的完整节月只有一项综合值，起止沿用节月。部分月与多段不能这样补齐。
  if (
    !row.partial &&
    phases.length === 1 &&
    !("from" in phases[0]) &&
    !("to" in phases[0])
  )
    return true;
  return (
    phases[0].from <= start &&
    phases.at(-1).to >= end &&
    phases.every((p, i) => p.from < p.to && (!i || phases[i - 1].to === p.from))
  );
}
function matchingRows(rows, date) {
  const first = (date.length === 7 ? date + "-01" : date) + " 00:00:00";
  const next = new Date(first.slice(0, 10) + "T00:00:00Z");
  if (date.length === 7) next.setUTCMonth(next.getUTCMonth() + 1);
  else next.setUTCDate(next.getUTCDate() + 1);
  const after = next.toISOString().slice(0, 10) + " 00:00:00";
  const parts = rows.filter(r => r.start < after && r.end > first);
  const complete =
    parts[0]?.start <= first &&
    parts.at(-1)?.end >= after &&
    parts.every(
      (r, j) =>
        covers(
          r,
          j ? r.start : first,
          j === parts.length - 1 ? after : r.end
        ) &&
        (!j || parts[j - 1].end === r.start)
    );
  if (!complete) return [];
  // 缴租日可能在同一个节月的换运之前。仅截取实际相交的运段，不回写原月。
  return parts
    .map(row => {
      if (row.phases.length === 1) return row;
      const phases = row.phases.filter(p => p.from < after && p.to > first);
      return { ...row, phases };
    })
    .filter(row => row.phases.length);
}

// 未填期限列四期。已填期限时最多展示五年，只多列到期后第一期，供续租时核对。
export function quarterlyRent(rows, start, leaseEnd = "", now = Date.now()) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])(-\d{2})?$/.test(start))
    throw Error("请选择本轮首个缴租月");
  const exact = start.length === 10;
  if (exact && !validDay(start)) throw Error("首月没有该缴租日，请核对");
  if (leaseEnd) {
    if (!validDay(leaseEnd)) throw Error("请核对租约到期日");
    if (leaseEnd < start) throw Error("到期日早于首期，请核对租期");
  }
  const [year, month, day] = start.split("-").map(Number);
  const today = new Date(now + 28800000).toISOString().slice(0, start.length);
  const periods = [];
  for (let i = 0; i < (leaseEnd ? 20 : 4); i++) {
    const ym = new Date(Date.UTC(year, month - 1 + i * 3, 1))
      .toISOString()
      .slice(0, 7);
    const date = ym + start.slice(7);
    if (exact && !validDay(date)) {
      // 短月不能补造缴租日。只有整个月在租期之后，才确定属于续租。
      const conditional = !!leaseEnd && ym > leaseEnd.slice(0, 7);
      periods.push({
        ym,
        date: ym,
        state:
          (conditional ? "续租才缴 · " : "") +
          "本月没有" +
          day +
          "日，核对租约",
        parts: [],
        conditional,
        invalid: true,
      });
      if (conditional) break;
      continue;
    }
    const conditional = !!leaseEnd && date > leaseEnd;
    let state;
    if (conditional) state = "续租才缴";
    else if (!exact && ym === leaseEnd.slice(0, 7))
      state = "到期当月，核对缴租日";
    else if (date < today) state = "回看";
    else if (date === today) state = exact ? "今日核对" : "本月核对";
    else state = leaseEnd ? "租期内待缴" : "按周期推列";
    periods.push({
      ym,
      date,
      state,
      conditional,
      parts: matchingRows(rows, date),
    });
    if (conditional) break;
  }
  return periods;
}
