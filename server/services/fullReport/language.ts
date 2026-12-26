import { toSimplifiedChinese } from "../simplifiedChinese";

type Designation = Readonly<{
  requestedBy: string;
  subjectId: string;
  orderId: string;
}>;

declare const verified: unique symbol;
type Commission = { readonly [verified]: true };
export type BookOrder = { orderId?: string; commission?: Commission };
const issued = new WeakMap<Commission, Designation>();

export function validBookId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 128 &&
    value.trim() === value &&
    !new RegExp("[\\p{Cc}\\p{Cf}]", "u").test(value)
  );
}

// 僅由服務端核實本人指名的委託紀錄後呼叫。重導要重新核對紀錄，不能從請求還原憑據。
export function authorizeBookCommission({
  requestedBy,
  subjectId,
  orderId,
}: Designation): Commission {
  if (![requestedBy, subjectId, orderId].every(validBookId))
    throw Error("指定命書資料不完整");
  const token = Object.freeze({}) as Commission;
  issued.set(token, { requestedBy, subjectId, orderId });
  return token;
}

// 本人識別和當前訂單只取自服務端。語言判斷不賦予閱讀權限。
export function reportLanguage(
  subjectId: string,
  privateBookOwner?: string,
  { orderId, commission }: BookOrder = {}
) {
  const grant = commission && issued.get(commission);
  const traditional =
    validBookId(privateBookOwner) &&
    (subjectId === privateBookOwner ||
      (grant?.requestedBy === privateBookOwner &&
        grant.subjectId === subjectId &&
        grant.orderId === orderId));
  const book = traditional ? ("zh-Hant" as const) : ("zh-Hans" as const);
  return { ui: "zh-Hans" as const, book, preview: book };
}

export const interfaceText = (s: string) =>
  toSimplifiedChinese(s)
    // 简繁转换把卦名“乾”也变成了“干”，只校正带九宫数字的专名。
    .replaceAll("干六宫", "乾六宫")
    .replaceAll("覆诊", "复诊")
    .replaceAll("萤幕", "屏幕")
    .replaceAll("纪录", "记录")
    .replaceAll("帐", "账");
