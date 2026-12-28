// W01 ¶206、W04 ¶514、W05 ¶414。用户定九个阴盘日，按北京时间 22:55 换日。
// 布局完成时间只核期限，不拿它重排四柱、阴阳遁或局数。
const day = 86400000;
const boundary = (22 * 60 + 55) * 60000;
// 以 UTC 字段做北京时间的日历运算，避免本机时区或夏令时偏移。
function clock(time) {
  if (
    typeof time === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(time)
  ) {
    const n = Date.parse(time + "Z");
    if (
      Number.isFinite(n) &&
      new Date(n).toISOString().slice(0, time.length) === time
    )
      return n;
  }
  throw Error("请填写完整有效的北京时间。");
}
function dayIndex(ms) {
  return Math.floor((ms - boundary) / day);
}
export function layoutExecution(opening, finish = opening) {
  const start = clock(opening);
  const index = dayIndex(start);
  const until = (index + 9) * day + boundary;
  const endExclusive = new Date(until).toISOString().slice(0, 16);
  const latest = new Date(until - 1000).toISOString().slice(0, 19);
  const actual = clock(finish);
  if (actual < start) throw Error("布局完成时间不能早于开局时间。");
  if (actual >= until) throw Error("已超出九天布局期限，请重新选局。");
  return { endExclusive, latest, day: dayIndex(actual) - index + 1 };
}
export function layoutDeadline(time) {
  return (
    "九天内布完 · " +
    layoutExecution(time).endExclusive.replace("T", " ") +
    " 前"
  );
}
