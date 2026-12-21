/**
 * 编剧室（连载扩写 / 小说改编）送出前的积分文案（2026-12-20 降档收费）。
 *
 * 服务端按实际完成的那条线路结算、且不高于所选线路（shared/manhuaWriterModels 的 actual 参数）；
 * 送出前只能给所选线路的报价，可能由更便宜的线路完成时文案写「最多」并注明按实际结算。只写中性口径。
 */
import {
  MANHUA_WRITER_MODELS,
  manhuaWriterEpisodeCredits,
  type ManhuaWriterModel,
} from "@shared/manhuaWriterModels";

/** 每集价最低的线路（实际结算的下限）；取 shared 清单，不在前端另写。 */
export function manhuaWriterCheapestModel(): ManhuaWriterModel {
  return MANHUA_WRITER_MODELS.reduce<ManhuaWriterModel>(
    (low, m) => (manhuaWriterEpisodeCredits(m.id) < manhuaWriterEpisodeCredits(low) ? m.id : low),
    MANHUA_WRITER_MODELS[0].id
  );
}

/** 报价高于可能的最低实扣时补一句结算说明；否则返回空串。 */
export function manhuaWriterSettleNote(max: number, min: number) {
  return min < max ? "（按实际完成的线路结算，可能更少）" : "";
}
