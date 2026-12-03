/**
 * 「订制化解析与化解」联系卡：站长联系方式，不是站内功能、不扣积分。
 * variant="site"：输入页表单下方（站点深色风格，次要位置）；variant="report"：报告最后一页页内（组件库 ContactCard，打印保留）。
 * 二维码为 null 时只显示邮箱。
 */
import { Copy, Mail } from "lucide-react";
import { toast } from "sonner";
import { BAZI_CUSTOM_SERVICE } from "@shared/baziDiagnosis";
import { ContactCard } from "./report";

async function copyEmail(email: string) {
  try {
    await navigator.clipboard.writeText(email);
    toast.success("邮箱已复制");
  } catch {
    toast.error("没能复制，请长按邮箱手动复制");
  }
}

export function GuoxueCustomService({ variant }: { variant: "site" | "report" }) {
  const { titleZh, textZh, email, wechatQrUrl } = BAZI_CUSTOM_SERVICE;

  if (variant === "report") {
    // 报告末页：组件库的联系卡（含复制与二维码），打印 / 导出保留
    return (
      <div data-guoxue-custom-service="report">
        <ContactCard service={BAZI_CUSTOM_SERVICE} />
      </div>
    );
  }

  return (
    <aside data-guoxue-custom-service="site" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/70 sm:flex sm:items-start sm:gap-5 sm:p-5">
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-semibold text-white/85">{titleZh}</p>
        <p className="text-xs leading-relaxed text-white/55">{textZh}</p>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`mailto:${email}`} className="inline-flex min-w-0 items-center gap-1.5 break-all text-violet-200 underline-offset-4 hover:underline">
            <Mail className="h-4 w-4 shrink-0" />
            {email}
          </a>
          <button type="button" onClick={() => void copyEmail(email)} className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-1 text-xs text-white/70 hover:border-white/40">
            <Copy className="h-3.5 w-3.5" />
            复制
          </button>
        </div>
      </div>
      {wechatQrUrl && (
        <figure className="mt-3 shrink-0 text-center sm:mt-0">
          {/* 二维码原图 662×662 方图：固定正方形框 + object-contain，不变形；112px 足够手机扫码，桌面放大到 128px */}
          <img src={wechatQrUrl} alt="微信二维码" width={662} height={662} loading="lazy" className="mx-auto aspect-square h-28 w-28 rounded-lg bg-white object-contain p-1 sm:h-32 sm:w-32" />
          <figcaption className="mt-1 text-[11px] text-white/45">微信扫码联系</figcaption>
        </figure>
      )}
    </aside>
  );
}
