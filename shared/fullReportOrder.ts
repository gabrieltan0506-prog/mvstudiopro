import { qimenMethods } from "./qimenMethod";
import { z } from "zod";
import { weeklyAnswers } from "./fullReportWeekly";
import { baziDiagnosisInputObjectSchema } from "./baziDiagnosis";

export const readingDeniedMessage = "找不到这份记录，或当前账号没有查看权限。";
export const answerPoints = 18;
export const fullReportPrices = { book: 500, wellness: 200 } as const;
export const reportProfile = baziDiagnosisInputObjectSchema
  .pick({
    gender: true,
    birth: true,
    bornInMainlandChina: true,
    birthplace: true,
  })
  .strict()
  .refine(
    ({ birth: b }) =>
      new Date(Date.UTC(b.year, b.month - 1, b.day)).getUTCDate() === b.day,
    "出生日期不存在"
  );
export type ReportProfile = z.infer<typeof reportProfile>;
export const orderKey = z.uuid();
const confirmation = {
  requestId: orderKey,
  confirmedPoints: z.int().nonnegative(),
  confirm: z.literal(true),
};
export const purchaseSchema = z.discriminatedUnion("product", [
  z.strictObject({
    ...confirmation,
    product: z.literal("book"),
    profile: reportProfile,
    qimenMethod: z.enum(qimenMethods).optional(),
    edition: z.enum(["ordinary", "personal", "commission"]),
    meal: weeklyAnswers
      .pick({ menuStyle: true, restrictFood: true, supplement: true })
      .optional(),
  }),
  z.strictObject({
    ...confirmation,
    product: z.literal("wellness"),
    profile: reportProfile.optional(),
  }),
]);
export type Purchase = z.infer<typeof purchaseSchema>;
export type Product = Purchase["product"];
export type LibraryItem = {
  id: string;
  product: Product;
  start: string;
  endExclusive: string;
  amount: number;
  language: "zh-Hans" | "zh-Hant" | null;
};
export type Library = {
  items: LibraryItem[];
  today: string;
  prices: Record<Product, number>;
  owner: boolean;
  chatPoints: number;
  pending?: {
    id: string;
    amount: number;
    product: Product;
    phase: "charging" | "refunding";
  };
};
