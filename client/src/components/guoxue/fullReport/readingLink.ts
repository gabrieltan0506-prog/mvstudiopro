// 只允許站內固定入口和隨機單號。月份只記序號，不把日期、問卷或問答放入網址。
export function readingPosition(hash: string) {
  const m =
    /^#reading\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:\/m([1-9]|1\d|2[0-4]))?$/i.exec(
      hash
    );
  return m ? { id: m[1], month: m[2] ? Number(m[2]) : undefined } : undefined;
}
export function readingLogin(hash: string) {
  return "/login" + (readingPosition(hash) ? hash : "#reading");
}
export function afterLogin(hash: string) {
  if (hash === "#reading") return "/guoxue?tab=reading";
  return readingPosition(hash) ? "/guoxue?tab=reading" + hash : "/";
}
export function writeReadingPosition(id?: string, month?: number) {
  const url = new URL(window.location.href);
  if (url.pathname !== "/guoxue" || url.searchParams.get("tab") !== "reading")
    return;
  const hash = id ? "#reading/" + id + (month ? "/m" + month : "") : "";
  if (
    (hash && !readingPosition(hash)) ||
    url.hash === hash ||
    (!hash && !readingPosition(url.hash))
  )
    return;
  url.hash = hash;
  window.history.replaceState(
    window.history.state,
    "",
    url.pathname + url.search + url.hash
  );
}
