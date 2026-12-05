/**
 * 生成中的进度卡（八字诊断与合婚深度档共用）：阶段一句话 + 进度条 + 一行说明。打印时隐藏。
 */
import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { guoxueCardClass } from "./guoxueStyles";

export function GuoxueProgressCard({ stageZh, percent, detailZh }: { stageZh: string; percent: number; detailZh: string }) {
  return (
    <div data-guoxue-progress data-guoxue-print-hide className={`${guoxueCardClass} space-y-3`}>
      <div className="flex items-center gap-3">
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-violet-300" />
        <p role="status" aria-live="polite" className="text-sm font-semibold text-white">{stageZh}</p>
      </div>
      <Progress value={percent} className="h-2" aria-label="生成进度" />
      <p className="text-xs text-white/50">{detailZh}</p>
    </div>
  );
}
