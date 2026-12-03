/**
 * 流式过程中的结果拼装（纯函数，便于单测）。
 * 重连同一 jobId 时服务端会补发已完成的 section；正在写的那一节可能从头重发，
 * 所以每条新连接里某一部分收到的第一段 delta 会先清空旧草稿，避免文字重复。
 */
import type {
  BaziChartSummary,
  BaziDiagnosisStreamEvent,
  BaziDiagnosisView,
  BaziReportFrame,
  BaziTopic,
  BaziTopicSection,
} from "@shared/baziDiagnosis";

export interface BaziLiveState {
  chart?: BaziChartSummary;
  frame?: BaziReportFrame;
  /** cover_image 先于 frame 到达时暂存 */
  pendingCoverImage?: string;
  stageZh?: string;
  /** stage 事件带的进度（已完成 / 总共） */
  stageProgress?: { done: number; total: number };
  introDraft: string;
  drafts: Partial<Record<BaziTopic, string>>;
  sections: Partial<Record<BaziTopic, BaziTopicSection>>;
  final?: BaziDiagnosisView;
  failure?: { messageZh: string; refunded: boolean };
  /** 本条连接里已开始接收 delta 的部分 */
  freshKeys: Array<BaziTopic | "intro">;
}

export const EMPTY_BAZI_LIVE: BaziLiveState = { introDraft: "", drafts: {}, sections: {}, freshKeys: [] };

/** 新连接开始：草稿保留到这条连接的第一段 delta 再替换。 */
export function beginBaziConnection(state: BaziLiveState): BaziLiveState {
  return { ...state, freshKeys: [] };
}

function withCover(frame: BaziReportFrame, imageUrl: string | undefined): BaziReportFrame {
  return imageUrl && !frame.cover.imageUrl ? { ...frame, cover: { ...frame.cover, imageUrl } } : frame;
}

export function reduceBaziEvent(state: BaziLiveState, ev: BaziDiagnosisStreamEvent): BaziLiveState {
  switch (ev.event) {
    case "chart":
      return { ...state, chart: ev.data };
    case "stage":
    {
      const { done, total } = ev.data;
      const progress = typeof done === "number" && typeof total === "number" && total > 0 ? { done, total } : state.stageProgress;
      return { ...state, stageZh: ev.data.labelZh, stageProgress: progress };
    }
    case "frame":
      return { ...state, frame: withCover(ev.data, state.pendingCoverImage), pendingCoverImage: undefined };
    case "cover_image":
      if (!ev.data.imageUrl) return state;
      return state.frame
        ? { ...state, frame: { ...state.frame, cover: { ...state.frame.cover, imageUrl: ev.data.imageUrl } } }
        : { ...state, pendingCoverImage: ev.data.imageUrl };
    case "delta": {
      const key = ev.data.topic;
      const text = typeof ev.data.text === "string" ? ev.data.text : "";
      const fresh = !state.freshKeys.includes(key);
      const freshKeys = fresh ? [...state.freshKeys, key] : state.freshKeys;
      if (key === "intro") return { ...state, freshKeys, introDraft: fresh ? text : state.introDraft + text };
      if (state.sections[key]) return { ...state, freshKeys };
      const prev = state.drafts[key] ?? "";
      return { ...state, freshKeys, drafts: { ...state.drafts, [key]: fresh ? text : prev + text } };
    }
    case "section": {
      const drafts = { ...state.drafts };
      delete drafts[ev.data.topic];
      return { ...state, drafts, sections: { ...state.sections, [ev.data.topic]: ev.data } };
    }
    case "done":
      return { ...state, final: ev.data };
    case "error":
      return { ...state, failure: { messageZh: ev.data.messageZh, refunded: ev.data.refunded === true } };
    default:
      return state;
  }
}

/** 已落定的节：流式与轮询结果取并集。 */
export function completedTopics(live: BaziLiveState, polled: BaziDiagnosisView | undefined): Set<BaziTopic> {
  const done = new Set<BaziTopic>(Object.keys(live.sections) as BaziTopic[]);
  for (const s of polled?.sections ?? []) done.add(s.topic);
  return done;
}
