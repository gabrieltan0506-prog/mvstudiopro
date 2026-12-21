import { manhuaPrevisAnimationSource } from "@shared/manhuaPrevisAnimationSource";
import type {ArtMotionSpec} from "@shared/artMotion";
import type { AdvisorEffectsRegistration } from "@shared/manhuaAdvisorEffects";
import type { ManhuaAdvisorStudioContext } from "@shared/manhuaAdvisorStudioContext";
import type { AdvisorEditControl, AdvisorEditRegistration, AdvisorModelRegistration, AdvisorWorldControl, AdvisorWorldRegistration } from "@/lib/manhuaAdvisorWorkflowControl";
import { ManhuaShotSearch } from "./ManhuaShotSearch";
import { filterManhuaShots } from "@/lib/manhuaShotSearch";
import { ManhuaToolBoundary } from "./canvas/ManhuaToolBoundary";
import { UrlMaskedTextarea } from "@/components/UrlMaskedTextarea";
import { maskMediaUrls, maskMediaProviderDetails } from "@/lib/maskMediaUrls";
import { normalizeManhuaPromptSeconds } from "@shared/manhuaPromptSeconds";
import { ManhuaSecondaryToolTabs } from "./canvas/ManhuaSecondaryToolTabs";
import { createAdvisorPrevisStudio, selectPrevisCharacterSlots, inferPrevisCharacterShape } from "@shared/manhuaAdvisorPrevisInitial";
import { buildAdvisorPrevisShotSource } from "@shared/manhuaAdvisorPrevisShotSource";
import { previsInitialDurationSec } from "@shared/manhuaPrevisScript";
import { ManhuaPrevisAudioControls } from "./canvas/ManhuaPrevisAudioControls";
import { summarizeManhuaFinalSegmentEvidence } from "@/lib/manhuaFinalSegmentEvidence";
import { ManhuaTimingRecovery } from "./ManhuaTimingRecovery";
import { ManhuaShotTimingEditor } from "./ManhuaShotTimingEditor";
import { ManhuaShotDescriptionEditor } from "./ManhuaShotDescriptionEditor";
import { ManhuaSevenCoreEditor } from "./canvas/ManhuaSevenCoreEditor";
import { extractManhuaShotSevenCore, upsertManhuaShotSevenCore, clearManhuaShotSevenCore } from "@shared/manhuaSevenCoreSupplement";
import { ManhuaVfxPicker } from "./canvas/ManhuaVfxPicker";
import { extractManhuaShotVfx, upsertManhuaShotVfx } from "@shared/manhuaVfxSupplement";
import { ManhuaDirectorExecutionTable } from "./canvas/ManhuaDirectorExecutionTable";
import { manhuaEditTransitionOf, type ManhuaEditTransition } from "@shared/manhuaEditTransition";
import { buildManhuaEditMultitrack } from "@shared/manhuaEditMultitrack";
import { ManhuaDirectionOverridePanel } from "./canvas/ManhuaDirectionOverridePanel";
import type { ManhuaDirectionOverride } from "@shared/manhuaDirectionCanon";
import { ManhuaSceneSpacePanel } from "./canvas/ManhuaSceneSpacePanel";
import type { ManhuaSceneSpace } from "@shared/manhuaSceneSpace";
import { hasAdoptedManhuaAudio } from "@shared/manhuaSoundPanelSummary";
import { formatManhuaAdvisorAssetGapZh, formatManhuaAdvisorPipeline3dZh } from "@/lib/manhuaAdvisorProject";
import { collectPreparedRigProfiles } from "@/lib/manhuaPrevisProfiles";
import ManhuaAutoRigEditor from "@/components/canvas/ManhuaAutoRigEditor";
import Manhua3dAssetImportPanel from "@/components/canvas/Manhua3dAssetImportPanel";
import type { AutoRigAdoptedModel } from "@shared/manhuaAutoRig";
/**
 * 剧本工作台：左=本集资产 · 中=一集剧本+按段静帧 · 右=预览 · 底=集/段时间线
 * 原稿按真实秒位与引擎单段上限自动分段；每段一条成片，关键静帧按原镜一镜一张。
 */
import type { ManhuaSegmentReferenceEntry } from "@shared/manhuaSegmentReference";
import type { ManhuaDirectionCanon, ManhuaDirectionSceneType } from "@shared/manhuaDirectionCanon";
import { listManhuaDirectionCards, MANHUA_DIRECTION_SCENE_TYPES, MANHUA_DIRECTION_SCENE_TYPE_LABEL_ZH } from "@shared/manhuaDirectionCanonLibrary";
import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { StockFootageDrawer } from "@/components/stockFootage/StockFootageDrawer";
import type { StockFootageAssetView } from "@shared/stockFootage";
import { ManhuaSecondaryStudioSurface as SecondaryStudioSurface } from "./canvas/ManhuaSecondaryStudioSurface";
import { assertOpenAiImagePromptWithinLimit } from "@shared/manhuaKeyartPromptCompact";
import type { BgmBriefModel } from "@shared/manhuaBgmBrief";
import { isManhuaKeyartLookCurrent, isManhuaKeyartSourceCurrent, manhuaKeyartVersionAdviceZh } from "@shared/manhuaKeyartLookState";
import { buildWorkbenchShotsFromSegmentPlan } from "@shared/manhuaStoryDistill";
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Focus,
  Download,
  LayoutGrid,
  Loader2,
  Play,
  RefreshCw,
  SlidersHorizontal,
  ShieldCheck,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { type CanvasBlock } from "@/lib/canvasTypes";
import { CanvasAudioStudio } from "@/components/canvas/CanvasAudioStudio";
import type { CanvasAudioVoiceControlRegistration } from "@/lib/canvasAudioVoiceControl";
import { ManhuaPrevisStudio } from "@/components/canvas/ManhuaPrevisStudio";
import { ManhuaActionTimeline } from "@/components/canvas/ManhuaActionTimeline";
import { Manhua3dModelStudio, manhua3dModelCounts, manhua3dRigLookupCharacters } from "@/components/canvas/Manhua3dModelStudio";
import { resolveManhuaRigSource } from "@shared/manhuaRigSource";
import { ManhuaWorldStudio, manhuaWorldCounts, type ManhuaStageFrameBindingDraft, type ManhuaWorldGenerateOptions, type ManhuaWorldLayoutActor, type ManhuaWorldLayoutSubmitOptions } from "@/components/canvas/ManhuaWorldStudio";
import { ManhuaStageFrameAdoptPanel } from "@/components/canvas/ManhuaStageFrameAdoptPanel";
import { evaluateManhuaStageFrameAdoption, MANHUA_STAGE_FRAME_ADOPTION_MAX } from "@shared/manhuaStageFrameAdoption";
import { manhuaActionPlanShotId } from "@/lib/manhuaActionPlanEditor";
import type { ManhuaStageCharacter } from "@/components/canvas/ManhuaWorldStagePreview";
import { resolveManhuaModelHeightM } from "@shared/manhuaModelHeight";
import { resolveManhuaStageActorModel } from "@/lib/manhuaStageActorModel";
import { evaluateManhuaWorld3dEligibility } from "@shared/manhuaWorld3d";
import { buildManhuaStateDerivePromptZh } from "@shared/manhuaCharacterStates";
import { splitManhuaActionPlanForPrevis } from "@shared/manhuaActionPlanSplit";
import { manhuaPrevisDraftFromExecutableShot, resolveManhuaPrevisCharacterLinks } from "@shared/manhuaPrevisFromActionPlan";
import { resolveManhuaCameraTempo } from "@shared/manhuaCameraTempo";
import type { ManhuaActionPlan } from "@shared/manhuaActionPlan";
import type { ManhuaActionPlanBindingContext } from "@shared/manhuaActionPlanBindings";
import {
  collectManhuaCharacterSheetUrlById,
  collectManhuaEpisodeSegmentPromptsForVoiceGate,
  collectManhuaPropImageUrlById,
  ensureManhuaFragmentClips,
  getBlockEpisodeIndex,
  hasExplicitManhuaShotStructure,
  MANHUA_FACTORY_STAGE_LABEL_ZH,
  queuedManhuaClipBlocks,
  queuedManhuaKeyartBlocks,
  resolveShotsForEpisodeKeyarts,
  resolveShotsForEpisodeKeyartsResult,
  stageKeyFromBlockId,
} from "@/lib/canvasDramaStudio";
import {
  manhuaClipQualityAllowsAssemble,
  resolveManhuaClipQualityEffectiveStatus,
} from "@shared/manhuaClipQuality";
import {
  buildManhuaAssetsGapItems,
  buildManhuaAssetsGapZh,
  type ManhuaAssetsGapAnchor,
} from "@/lib/manhuaPhaseGapText";
import { ManhuaAssetImage } from "@/components/ManhuaAssetImage";
import { resolveAssetImagePreviewUrl } from "@/lib/manhuaAssetImageSource";
import { ManhuaAssetEditInput } from "@/components/ManhuaAssetEditInput";
import {
  getManhuaCharacterById,
  getManhuaCharacterDisplayName,
  getManhuaCharacterPreviewUrl,
  MANHUA_ART_STYLE_PRESETS,
  getManhuaArtStylePreset,
  isManhua3dArtStyle,
  normalizeManhuaArtStyleId,
  type ManhuaArtStyleId,
} from "@shared/manhuaCharacterAssetLibrary";
import { getAncientArchetypeById } from "@shared/manhuaAncientArchetypeLibrary";
import { getManhuaSceneTemplate } from "@shared/manhuaSceneAssetLibrary";
import {
  getManhuaDemoAsset,
  getManhuaDemoAssetPublicUrl,
  listManhuaDemoAssetsForSceneTemplate,
} from "@shared/manhuaScenePropDemoCatalog";
import {
  evaluateManhuaAssetImageGate,
  MANHUA_PROP_SHEET_MAX,
  shouldSpawnManhuaPropPlate,
} from "@shared/manhuaAssetImageGate";
import {
  resolveEpisodeMainScene,
  type ManhuaWriterAssetAnchor,
  type ManhuaWriterAssetCanon,
} from "@shared/manhuaWriterAssetCanon";
import {
  findManhuaCharacterPrimaryRefId,
  MANHUA_CUSTOM_ASSET_REF_DUTY_LABEL_ZH,
  MANHUA_CUSTOM_ASSET_ROLE_LABEL_ZH,
  MANHUA_CUSTOM_ASSET_ROLES,
  summarizeCustomAssetRefsZh,
  type ManhuaCustomAssetRef,
  type ManhuaCustomAssetRefDuty,
  type ManhuaCustomAssetRole,
  type ManhuaCharacterPrimaryDuty,
} from "@shared/manhuaCustomAssetRefs";
import {
  consumableManhuaCustomAssetRefsForCanon,
  customAssetRefClaimsAnchor,
  resolveManhuaAssetClaimEntry,
} from "@shared/manhuaAssetScriptSync";
import { buildManhuaAssetRoleGroups } from "@/lib/manhuaAssetEntityGroups";
import { manhuaKeyartEntryVisible } from "@/lib/manhuaKeyartEntry";
import { buildManhuaDirectorCardView } from "@shared/manhuaDirectorCardView";
import { buildManhuaShotParamFields } from "@shared/manhuaShotParamFields";
import { buildManhuaFinalReviewChecklist } from "@shared/manhuaFinalReviewChecklist";
import { classifyManhuaDirectionSceneType } from "@shared/manhuaDirectionCanon";
import {
  manhuaCanvasNodeBelongsToSegment,
  readManhuaCanvasNodeIdentity,
} from "@shared/manhuaCanvasNodeIdentity";
import { buildManhuaMainTaskState, manhuaIssueResolutionZh } from "@/lib/manhuaMainTaskBlockers";
import {
  MANHUA_SECONDARY_TOOL_LABEL_ZH,
  manhuaDrawerSecondaryTools,
  manhuaSecondaryToolHome,
  type ManhuaSecondaryTool,
} from "@/lib/manhuaSecondaryTools";
import {
  manhuaShotKeyartState,
  manhuaShotKeyartStateZh,
} from "@/lib/manhuaShotKeyartState";
import type { AdvisorIssue } from "@/lib/manhuaAdvisorProject";


import {
  buildManhuaAtReferenceIndex,
  resolveManhuaAtReferences,
} from "@shared/manhuaAtReference";
import {
  MANHUA_ASSET_REGEN_NOTE_MAX,
  manhuaAssetRegenPriceLabelZh,
  normalizeManhuaAssetRegenNoteZh,
  type ManhuaAssetRegenMode,
} from "@shared/manhuaAssetRegenRequest";
import {
  countManhuaSheetSelectionByKind,
  isManhuaCustomSheetId,
  isManhuaSheetSectionAllSelected,
  pruneManhuaSheetSelection,
  resolveManhuaSheetBatchRegen,
  resolveManhuaSheetCustomRefIds,
  setManhuaSheetSectionSelection,
  toggleManhuaSheetSelection,
} from "@/lib/manhuaSheetSelection";
import type { ManhuaDeliveryPackage } from "@shared/manhuaDeliveryPackage";
import { syncDeliveryPackageSubtitleEnabled } from "@shared/manhuaDeliveryPackage";
import type { ManhuaCineVocabLocale } from "@shared/manhuaCineVocabBank";
import type { ManhuaRetakeVariable } from "@shared/manhuaDirectingWorkflow";
import { ManhuaPilotReviewPanel, type ManhuaPilotPanelState } from "./ManhuaPilotReviewPanel";
import type { ManhuaAssetStandardizeQuality } from "@shared/manhuaAssetStandardize";
import { MANHUA_REF_DUTIES } from "@shared/manhuaDirectingWorkflow";
import ModelViewer from "@/components/ModelViewer";
import {
  isBindableAssetPath,
  isManhuaKeyartPixelLocked,
  buildManhuaAssetLockRegistry,
  parseManhuaAssetImageBindBlock,
  resolveManhuaSegmentClipAllowedAssets,
  resolveManhuaSegmentCastZh,
} from "@shared/manhuaAssetLockRegistry";
import {
  confirmManhuaSegmentLookBindingSource,
  ensureDefaultLookSetsForCharacters,
  getManhuaSegmentLookBinding,
  getManhuaSegmentLookSourceRevision,
  listManhuaLookSetsForCharacter,
  listManhuaLookReferenceCandidates,
  MANHUA_LOOK_SETS_PER_CHARACTER_MAX,
  setManhuaSegmentLookBinding,
  upsertManhuaCharacterLookSet,
  type ManhuaCharacterLookSet,
} from "@shared/manhuaCharacterLookSets";
import { buildManhuaAutoSegmentBinding } from "@shared/manhuaAutoSegment";
import {
  collectManhuaCharacterTagsFromPrompt,
  evaluateManhuaCrossSegmentVoiceGate,
  resolveManhuaVoiceExtractWindow,
  type ManhuaCharacterVoiceLock,
} from "@shared/manhuaCharacterVoiceLock";
import { resolveSavedPromptAudioCharacters } from "@shared/manhuaAudioSavedPrompt";
import { type ManhuaAudioReferenceLock } from "@shared/manhuaAudioReferenceLock";
import type { ManhuaDirectorStrategyContract } from "@shared/manhuaDirectorStrategy";
import {
  groupShotsIntoSegments,
  MANHUA_FACTORY_DEFAULT_VIDEO_MODEL,
  parseManhuaClipTargetDurationSec,
  resolveManhuaClipDisplayDurationSec,
  resolveClipLocalSegmentIndex,
  resolveClipSegmentIndex,
  resolveKeyartShotIndex,
  resolveSegmentIndexFromShotIndex,
  resolveSegmentIndexesFromShotIndex,
  resolveWorkbenchShotAssetMount,
  workbenchShotTotalSec,
  type ManhuaWorkbenchSegment,
  type ManhuaWorkbenchShot,
} from "@shared/manhuaScriptWorkbench";
import {
  MANHUA_SEGMENT_CAPACITY_MODES,
  MANHUA_SEGMENT_CAPACITY_MODE_LABEL_ZH,
  getManhuaSegmentCapacityMode,
  planManhuaSegmentCapacity,
  type ManhuaSegmentCapacityMode,
} from "@shared/manhuaSegmentCapacity";
import { canvasVideoClipCredits } from "@shared/canvasGenerationPricing";
import { manhuaSegmentClipCredits } from "@/lib/manhuaSegmentClipCredits";
import {
  canManhuaBurnVideo,
  type ManhuaProductionProgress,
} from "@shared/manhuaProductionPipeline";
import { resolveManhuaWorkbenchNextCta } from "@shared/manhuaWorkbenchNextCta";
import {
  explainManhuaClipActionGate,
  explainManhuaKeyartActionGate,
} from "@shared/manhuaWorkbenchActionGate";
import {
  buildManhuaSecondCueSheet,
  evaluateManhuaCueSheetReady,
} from "@shared/manhuaStoryDistill";
import {
  inferManhuaCastZhFromDialogue,
  parseManhuaEpisodeSegmentPlanFromMarkdown,
  getManhuaSegmentDialogueZh, getManhuaSegmentIntentZh,
  type ManhuaEpisodeSegmentPlan,
} from "@shared/manhuaEpisodeSegmentPlan";
import { MANHUA_DIALOGUE_SILENCE_TOKEN } from "@shared/manhuaShotDialoguePersist";
import {
  upsertManhuaClipUserSupplement,
} from "@shared/manhuaClipUserSupplement";
import { summarizeManhuaVisualBriefForUi } from "@shared/manhuaScriptVisualBrief";
import { evaluateManhuaAsset3dEligibility } from "@shared/manhuaAsset3d";
import { MANHUA_DRAFT_RETENTION_HINT_ZH } from "@shared/manhuaCloudDraft";
import {
  type ManhuaBoardAspectRatio,
  type ManhuaBoardMotionOverlay,
} from "@shared/manhuaDirectorBoardOverlay";
import {
  resolveManhuaDirectorOverlayBaseUrl as resolveManhuaDirectorOverlayBaseUrlShared,
} from "@shared/manhuaDirectorBoardOverlayCompile";
import { downloadRemoteFile } from "@/lib/downloadRemoteFile";
import { mergeManhuaMediaVersions } from "@/lib/manhuaMediaVersions";
import ManhuaRoughEditTimeline from "@/components/ManhuaRoughEditTimeline";
import ManhuaStylePackPanel from "@/components/ManhuaStylePackPanel";
import type { ManhuaStylePack } from "@shared/manhuaStylePack";
import ManhuaEditMultitrackPanel from "@/components/ManhuaEditMultitrackPanel";
import { ManhuaFineCutSurface } from "@/components/canvas/ManhuaFineCutSurface";
import {
  MANHUA_CAMERA_ANGLE_ORDER,
  formatManhuaCameraAngleLine,
  getManhuaCameraAngle,
  recommendManhuaCameraAngleFromText,
  type ManhuaCameraAngleId,
} from "@shared/manhuaCameraAngleBank";
import { buildRoughCutClipsFromShots } from "@shared/manhuaEditWorkflowBank";
import { normalizeManhuaRoughShotOrder, restoreManhuaRoughShotOrder, stampManhuaTimelineOrder } from "@shared/manhuaEditOrder";
import type { ManhuaFineCutByShot, ManhuaFineCutTrim } from "@shared/manhuaEditFineCut";
import {
  loadManhuaWorkbenchBPersist,
  manhuaWorkbenchBPersistKey,
  saveManhuaWorkbenchBPersist,
} from "@shared/manhuaShotAnglePersist";
import { toast } from "sonner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { suggestManhuaClipCuts } from "@/lib/manhuaEditAutoCutApi";
import { parseFineCutByShot } from "@shared/manhuaEditFineCut";
import {
  buildManhuaManualClipEditTrim,
  restoreManhuaFineCutsFromShotPieces,
} from "@shared/manhuaEditAutoCut";
import {
  isManhuaAssetCardExpanded,
  shouldShowManhuaAssetFoldToggle,
  shouldShowManhuaAssetRoleChip,
  resolveManhuaAssetPreviewId,
} from "@/lib/manhuaAssetCardFold";
import {
  shouldShowToolbarAssetWallEntry,
  shouldShowToolbarCharacterLibraryEntry,
} from "@/lib/manhuaCharacterEntry";
import { manhuaToolbarActionCost } from "@/lib/manhuaToolbarGroups";
import type { ManhuaWorkflowPhase } from "@shared/manhuaWriterSession";
import type { ManhuaStoryEmotion } from "@shared/manhuaStoryEmotion";
import { ManhuaStoryEmotionPanel } from "./canvas/ManhuaStoryEmotionPanel";

export type ManhuaWorkbenchAdvisorSignals = {
  episodeIndex: number;
  plannedSegments: Array<{ intentZh: string; dialogueZh: string }>;
  assetGap: string;
  keyframeBlock: string;
  pipeline3d: string;
  lockedCharacterNames: string[];
};

/** 阶段枚举收口在 shared：此处只取别名，不再另写一份 */
type WorkflowPhaseId = ManhuaWorkflowPhase;

/** 剧本设定表能出图的三类；与 planManhuaAssetImageSpawns 的 kind 对齐 */
type ManhuaCanonSheetKind = "charsheet" | "sceneplate" | "propsheet";

/** 定妆最吃紧排前，场景次之，道具垫后 */
const CANON_SHEET_KIND_ORDER: ManhuaCanonSheetKind[] = [
  "charsheet",
  "sceneplate",
  "propsheet",
];

const CANON_SHEET_SECTIONS: Array<{ kind: ManhuaCanonSheetKind; titleZh: string }> = [
  { kind: "charsheet", titleZh: "本集定妆" },
  { kind: "sceneplate", titleZh: "本集场景" },
  { kind: "propsheet", titleZh: "关键道具" },
];

type ManhuaPendingSheetAnchor = {
  anchorId: string;
  kind: ManhuaCanonSheetKind;
  nameZh: string;
  lookZh: string;
};

type ManhuaAssetOverviewStatus = "ready" | "pending" | "running" | "failed";

/** 来源说明不改变镜数、预算、生成权限或旧稿内容。 */
export function ManhuaShotSourceLabel({ isFallback }: { isFallback: boolean }) {
  return (
    <span data-manhua-shot-source={isFallback ? "fallback" : "parsed"} className="ml-2 text-[10px] font-normal text-amber-100/70">
      {isFallback ? "占位规划·未解析原稿" : "画布分镜规划"}
    </span>
  );
}

type Props = {
  advisorRigRequest?: { id:string; assetId:string };
  onAdvisorRigControl?: AdvisorModelRegistration;
  advisorWorldRequest?: { id:string; assetId:string; clipId?:string };
  onAdvisorWorldControl?: AdvisorWorldRegistration;
  onAdvisorEditControl?: AdvisorEditRegistration;
  blocks: CanvasBlock[];
  /** 顶部当前真选的成片引擎；优先于尚未重铺的旧 clip 盖章。 */
  videoModel?: string | null;
  /** 已冻结的去名导演策略；前台只展示中性策略名与批准修订。 */
  directorStrategyContract?: ManhuaDirectorStrategyContract | null;
  /** 导演法典（导演包）：Bible 冻结值或确认前草稿 */
  directionCanon?: ManhuaDirectionCanon | null;
  /** 编剧确认后随 Bible 冻结，不再改卡（改卡等于换整套手法，需重铺） */
  directionLocked?: boolean;
  onDirectionOverridesChange?: (overrides: ManhuaDirectionOverride[]) => void;
  onSelectDirectionCard?: (mainCardId: string | null) => void;
  /** 场次副卡：某类场景（打戏/对白/揭露/情感/过场）改用另一张卡；null=该类场景走主卡 */
  onSelectDirectionSceneCard?: (scene: ManhuaDirectionSceneType, cardId: string | null) => void;
  topic: string;
  seriesTitle?: string;
  logline?: string;
  /** 配乐来源可选项（Suno v6 三档，走 TTAPI 网关） */
  bgmModels?: Array<{ model: BgmBriefModel; labelZh: string }>;
  /** 大纲页分集卡：保留编剧原文与片尾悬念。 */
  outlineEpisodes?: Array<{ index: number; title: string; body?: string; endHook?: string }>;
  /** 当前集剧情编辑，宿主共用顾问采用的备份与写回事务。 */
  episodeEditor?: ReactNode;
  episodeCount: number;
  focusEpisode: number;
  onFocusEpisode: (ep: number) => void;
  characterIds: string[];
  ancientArchetypeIds?: string[];
  sceneId?: string;
  propIds: string[];
  artStyleLabelZh?: string;
  /** 专案 Bible 一行摘要（确认编剧后） */
  projectBibleSummary?: string;
  /** 0919 剧情与情绪（唯一生产者入口在剧本列的折叠区） */
  storyEmotion?: ManhuaStoryEmotion | null;
  /** 当前剧本版本标识；换剧本后旧分析标失效 */
  storyEmotionScriptVersionKey?: string;
  onChangeStoryEmotion?: (next: ManhuaStoryEmotion | undefined) => void;
  /** 编剧表资产真源：系列人物/道具/场景池 + 每集主场景 */
  assetCanon?: ManhuaWriterAssetCanon | null;
  /** Bible 已绑定造型的集号（1-based） */
  bibleBoundEpisodes?: number[];
  /** 蓝/红轨 + 叙事灯光状态行 */
  pathTrackLabelZh?: string;
  narrativeLightingLabelZh?: string;
  /** 运镜配方（路径/动作，预设文本，无手绘） */
  pathRecipeId?: string;
  actionRecipeId?: string;
  onPathRecipeIdChange?: (id: string) => void;
  onActionRecipeIdChange?: (id: string) => void;
  /** 合成长片预览（成片坞合成后） */
  finalVideoUrl?: string | null;
  onGenerateCurrentVersion?: (episodeIndex: number) => void;
  currentVersionCredits?: number;
  editTransitionByEpisode?: Record<string, ManhuaEditTransition>;
  onEditTransitionChange?: (episode: number, next: ManhuaEditTransition) => void | boolean;
  /**
   * 终审那条长片是不是旧料合的（判据在 shared/manhuaFinalCutSource.ts）。
   * `finalCutStale` 为真时阶段条不许显示「终审已完成」—— 产物在，但不是当前这批镜头的。
   * 为假时 reason 也可能非空：旧长片没留用料记录，如实说无法核对。
   */
  finalCutStale?: boolean;
  finalCutVerified?: boolean;
  finalCutStaleReasonZh?: string;
  /** 画布上此刻选中的节点 id（对照图 02：侧栏显示所选镜头）。只读身份，不接管选中。 */
  canvasSelectedBlockId?: string | null;
  /** 0902 烧字：把字幕轨烧进已合成长片（无长片时不传，面板按钮自灰） */
  onBurnSubtitle?: (subtitleSrt: string) => void | Promise<void>;
  finalSubtitleTimeline?: import("@shared/manhuaRenderedSubtitle").ManhuaRenderedSubtitle;
  burnSubtitleBusy?: boolean;
  burnSubtitleResultUrl?: string | null;
  burnSubtitleRecoveryError?: string | null;
  finalVideoVersions?: { activeUrl?: string; urls: string[] };
  onSelectFinalVideoVersion?: (url: string) => void;
  factoryBusy?: boolean;
  /** 工厂进度一行（如「第2集 · 静帧」） */
  factoryProgress?: string;
  /** 生成中随时中断（测试不必跑完整条链） */
  onStopFactory?: () => void;
  canRun?: boolean;
  /** 当前剧本的真实确认状态；编导解锁不等于确认，不能用于生成权限。 */
  outlineConfirmed: boolean;
  /** 剧情包已出、尚未确认编剧 */
  writerPackReady?: boolean;
  onConfirmOutline?: () => void;
  /** 本集已有带付费产物的链条时：只恢复确认，不重铺（只改了镜头时长/切点时用）。 */
  onRestoreOutlineConfirmation?: () => void;
  /** 打开可粘贴/导入完整人物表的编剧入口；缺 canon 时禁止只给不可操作的认领提示。 */
  onOpenWriterEditor?: () => void;
  /** 把内部真实选中镜只读上报给同页顾问；无镜头时上报 null。 */
  onAdvisorStudioChange?: (context: ManhuaAdvisorStudioContext | null) => void;
  onAdvisorSelectionChange?: (
    selection: {
      episodeIndex: number;
      segmentIndex: number;
      shot: ManhuaWorkbenchShot | null;
    } | null,
  ) => void;
  /**
   * 创作顾问状态补喂：资产缺口／关键静帧拦截／3D 管线／已锁脸人名，只读上报给同页顾问。
   * 这些量本就在工作台算好，父级不重算一份。
   */
  onAdvisorSignalsChange?: (signals: ManhuaWorkbenchAdvisorSignals | null) => void;
  /** 阶段条当前格旁的「顾问：…」一行；点它打开顾问面板并定位 */
  advisorTopIssue?: { id: string; text: string } | null;
  onOpenAdvisorIssue?: (issueId?: string) => void;
  /** 打开创作顾问并直接定位剧本模板优化；只打开，不自动提问或扣点。 */
  onOpenAdvisorTemplates?: () => void;
  onOpenAdvisorPrevis?: (clipId: string, requestId?: string) => void;
  advisorPrevisActiveClipId?: string | null;
  advisorPrevisRequest?: {id:string;clipId:string;episode:number;segment:number;tool?:"scene"|"generative"} | null;
  onAdvisorPrevisRequestHandled?: (id:string, opened:boolean, reason?:string) => void;
  advisorAudioRequest?: { id: string; clipId: string; scopeId: string } | null;
  onAdvisorAudioRequestHandled?: (id: string) => void;
  onOpenAdvisor3d?: (clipId?: string, sceneRefId?: string, mode?: "model" | "world" | "general") => void;
  advisorOpen?: boolean;
  /** 共用创作顾问入口，固定在终审之后，沿用父级打开逻辑。 */
  advisorAction?: ReactNode;
  onAdvisorDockChange?: (host: HTMLDivElement | null) => void;
  onAdvisorPreviewHostChange?: (host: HTMLDivElement | null) => void;
  /** 剧本页独立模板改写入口；创作顾问只保留可选辅助。 */
  rewriteWorkspace?: ReactNode;
  /**
   * 全部顾问问题（含阻断/提醒分级），用来在主任务条下面集中显示阻断卡。
   * 只读消费，判据仍在 `manhuaAdvisorProject`，这里不重算。
   */
  advisorIssues?: readonly AdvisorIssue[];
  /** @deprecated 方案 B 已取消跳过；保留字段仅兼容旧会话 */
  assetsSkipped?: boolean;
  onAssetsSkippedChange?: (skipped: boolean) => void;
  /** 三阶段（父级可持久化） */
  workflowPhase?: WorkflowPhaseId;
  onWorkflowPhaseChange?: (phase: WorkflowPhaseId) => void;
  onOpenCharacterCard?: () => void;
  onOpenAssetWall?: () => void;
  /**
   * 打开成片坞。坞渲染在 extras 视图（沉浸工作台下是 display:none），
   * 组件内部直接 scrollIntoView 对隐藏元素无效——必须由父级先切开视图再滚动。
   */
  onOpenClipDock?: () => void;
  fineCutInCanvas?: boolean;
  onOpenFineCutCanvas?: () => void;
  onReturnFineCutReview?: () => void;
  /** 确认资产：先按序出角色图→场景图，再进分镜 */
  onConfirmAssetsAndPrepareImages?: () => void | Promise<void>;
  /** 清掉与现稿不符的旧设定图，并按剧本强制重出 */
  onRegenerateAssetsFromScript?: () => void | Promise<void>;
  /** 只清掉旧生成图、不触发重出（不扣费）；用户有现成资产时用这个 */
  onPurgeStaleAssets?: () => void;
  /** 剧本人物/场景与当前设定图不对齐时的提示 */
  assetScriptStaleHintZh?: string | null;
  /** 已锁 canon 与现剧本人物表换角漂移（重出会出旧角色）时的强警示 */
  canonWriterDriftHintZh?: string | null;
  /** 产品化风格包（色卡 + 光影构图 DNA） */
  stylePack?: ManhuaStylePack | null;
  onStylePackChange?: (pack: ManhuaStylePack | null) => void;
  /** 用户上传 / 基于库参考生成的参考图（人物 / 场景 / 服装 / 道具分栏） */
  customAssetRefs?: ManhuaCustomAssetRef[];
  /** 人物造型套（每人最多 3；服装为子类） */
  characterLookSets?: ManhuaCharacterLookSet[];
  onCharacterLookSetsChange?: (next: ManhuaCharacterLookSet[]) => void;
  /** 段手选造型绑定 */
  segmentLookBindings?: Record<string, Record<string, string>>;
  onSegmentLookBindingsChange?: (next: Record<string, Record<string, string>>) => void;
  /** 每集「分镜→成片容量」模式（集号 → auto_by_source / block_when_over） */
  segmentCapacityModeByEpisode?: Record<string, ManhuaSegmentCapacityMode>;
  onSegmentCapacityModeChange?: (episodeIndex: number, mode: ManhuaSegmentCapacityMode) => void;
  /** 编剧室时长档：容量对照按档取段数 */
  episodeLengthTierId?: string | null;
  /** 从有声成片抠出的角色声线参考 */
  characterVoiceLocks?: ManhuaCharacterVoiceLock[];
  /** 参考音频·全集参考（软·可选）：BGM/对白口音基准；不硬锁、不挡出片 */
  audioReferenceLock?: ManhuaAudioReferenceLock | null;
  onAudioReferenceLockChange?: (next: ManhuaAudioReferenceLock | null) => void;
  onExtractCharacterVoice?: (input: {
    clipId: string;
    characterTag: string;
    labelZh?: string;
    startSec?: number;
    durationSec?: number;
  }) => void | Promise<void>;
  onRemoveCharacterVoice?: (id: string) => void;
  onUploadCustomAssets?: (
    files: FileList | File[],
    role?: ManhuaCustomAssetRole,
  ) => void | Promise<void>;
  /**
   * 道具拼板拆分导入：一张拼板图（多件道具挤一张）→ 服务端切成单件图，
   * 各自进「我的道具」。仅在道具分栏出现「拼板拆分」按钮时用。
   */
  onImportPropSheetFile?: (file: File) => void | Promise<void>;
  onCustomAssetRoleChange?: (id: string, role: ManhuaCustomAssetRef["role"]) => void;
  onCustomAssetDutyChange?: (id: string, duty: ManhuaCustomAssetRefDuty | null) => void;
  /** 0916 绑骨模型来源钉选：人物锁脸 ref → 用哪张同人物候选图的模型绑骨（null = 回到自动规则） */
  onCustomAssetRigSourceChange?: (characterRefId: string, rigSourceRefId: string | null) => void;
  /** 0916 视角图采用到某一镜（同一个开关：已采用则取消） */
  onToggleStageFrameAdoption?: (refId: string, shotId: string) => void;
  /** 手动改名：改成与剧本表一致的名字即被认领（自动识别不追求 100%） */
  onCustomAssetSceneSpaceChange?: (id: string, space: ManhuaSceneSpace) => void;
  onCustomAssetLabelChange?: (id: string, labelZh: string) => void;
  /** AI 去字（3 分）：物理擦除画面文字 */
  onDetextCustomAsset?: (id: string) => void | Promise<void>;
  /** 按用户指令编辑图片；原图保留，新图作为同类参考入库。 */
  onEditCustomAsset?: (id: string, instructionZh: string, quality?: ManhuaAssetStandardizeQuality) => void | boolean | Promise<void | boolean>;
  /** 免费裁字：按保留区比例裁剪后入库为新参考图 */
  onCropCustomAsset?: (id: string, crop: { x: number; y: number; w: number; h: number }) => void | Promise<void>;
  /** 明确认领稳定锚点；场景允许一图多选，替代用显示名猜主键。 */
  onCustomAssetClaimsChange?: (id: string, anchorIds: string[]) => void;
  /** 同一人物同一职责只选一张当前图；其余图片保留为候选。 */
  onSetCharacterPrimaryRef?: (
    id: string,
    anchorId: string,
    duty: ManhuaCharacterPrimaryDuty,
    groupRefIds: string[],
    /** 0916 状态变体：省略 = 常态 */
    stateId?: string,
  ) => void;
  onCustomAssetReviewAccept?: (id: string) => void;
  onStandardizeCustomAsset?: (id: string, quality: ManhuaAssetStandardizeQuality) => void | Promise<void>;
  /** 以当前人物正面参考建立可选 3D 参考；不进入默认出片门禁。 */
  onGenerateAsset3d?: (id: string) => void | Promise<void>;
  /** 导入用户已有 GLB；不调用建模服务，仍绑定当前人物图版本。 */
  onImportAsset3d?: (id: string, file: File) => void | Promise<void>;
  /** 0916 多视角：出四视角图（付费改图）；views 省略 = 四张全出 */
  onGenerateAsset3dMultiview?: (id: string, views?: import("@shared/manhuaMultiview").ManhuaMultiviewView[]) => void | Promise<void>;
  /** 0916 多视角：用四视角草稿提交 Tripo multiview-to-3d */
  onSubmitAsset3dMultiview?: (id: string) => void | Promise<void>;
  /** 0916 场景 3D 世界（Marble）：生成 / 重试 / 删除；产物在 Fly 桥 */
  onGenerateSceneWorld?: (id: string, options: ManhuaWorldGenerateOptions) => void | Promise<void>;
  onRetrySceneWorld?: (id: string) => void | Promise<void>;
  onRemoveSceneWorld?: (id: string) => void | Promise<void>;
  /** PR-10：3D 世界视角 PNG → 该场景候选参考图 */
  onExportSceneStageFrame?: (id: string, blob: Blob, frame: ManhuaStageFrameBindingDraft & { episode?: number; segmentIndex?: number }) => void | Promise<void>;
  /** PR-11：按本段白模布局（深度全景）生成世界 */
  onSubmitLayoutSceneWorld?: (id: string, options: ManhuaWorldLayoutSubmitOptions) => void | Promise<void>;
  sceneWorldBusyIds?: readonly string[];
  onApplyRiggedModel?: (model: AutoRigAdoptedModel, expectedTaskId: string) => boolean | Promise<boolean>;
  asset3dBusyIds?: readonly string[];
  assetStandardizeBusyId?: string | null;
  onRemoveCustomAsset?: (id: string) => void;
  /** 一键清空全部参考图（清了重导资产包用）；带确认 */
  onClearAllCustomAssets?: () => void;
  /** 删除本集设定图画廊里的一张（画布块）；可随时重出，不扣费 */
  onRemoveEpisodeSheet?: (blockId: string) => void;
  /** 批量删画布块：必须一次传全部 id（逐个调会因闭包旧值只删掉最后一张） */
  onRemoveEpisodeSheets?: (blockIds: readonly string[]) => void;
  /** 段意图写回可拍表（工作台编辑） */
  onSegmentIntentChange?: (segmentIndex: number, intentZh: string) => void;
  /** 段出场角色写回可拍表（工作台编辑） */
  onSegmentCastChange?: (segmentIndex: number, castZh: string) => void;
  deliveryPackage?: ManhuaDeliveryPackage | null;
  onDeliveryPackageChange?: (next: ManhuaDeliveryPackage) => void;
  cineVocabLocale?: ManhuaCineVocabLocale;
  onCineVocabLocaleChange?: (locale: ManhuaCineVocabLocale) => void;
  onRetakeClip?: (clipBlockId: string, variable: ManhuaRetakeVariable) => void;
  effectsScopeKey?: string;
  onAdvisorEffectsControl?: AdvisorEffectsRegistration;
  onVideoEditClip?: (clipBlockId: string, instructionZh: string) => void;
  onSelectClipVersion?: (clipBlockId: string, url: string) => void;
  /** 可拍表点名的角色在资产库找不到；非空则拦住出片并在左栏红条提示 */
  segmentCastMismatchHintZh?: string | null;
  /** 有人在场却没绑上任何角色定妆图；非空则拦住出片并在左栏提示去补图 */
  segmentNoFaceLockHintZh?: string | null;
  /** 基于当前库选条目生成新参考（库仅为种子） */
  onGenerateCustomAssetFromLibrary?: (opts: {
    role: ManhuaCustomAssetRole;
    seedLibraryId: string;
  }) => void | Promise<void>;
  /** 单补剧本表里某个还没图的角色/场景（左栏「待生成」卡） */
  onGenerateCanonAssetSheet?: (opts: {
    anchorId: string;
    nameZh: string;
  }) => void | Promise<void>;
  /** 补齐这一批缺图的资产（只出这几张、不清已出）；「补齐 N 张」按钮用 */
  onFillPendingSheets?: (anchorIds: string[]) => void | Promise<void>;
  /**
   * 重出这一批**已有图**的资产（按新编译提示词重来）；「重出本类 N 张」按钮用。
   * 画布节点重跑已接 compileManhuaRerun；工作台批量入口仍保留。
   */
  onRegenerateSheets?: (opts: {
    anchorIds: string[];
    /** 用户写的「哪里要改进」；接到这几张的提示词尾部 */
    noteZh: string;
    /** redraw=按描述重画；library=换成公有库里挑的那张（都另外扣积分） */
    mode: ManhuaAssetRegenMode;
    /** mode=library 时用户点选的库图 */
    libraryImageUrl?: string;
  }) => void | Promise<void>;
  /** 公有参考库候选（按类给弹框里的「从库里挑一张」用） */
  libraryPickerItems?: Array<{
    publicId: string;
    role: string;
    imageUrl: string;
    labelZh: string;
  }>;
  /** 打开弹框时按类拉库候选 */
  onRequestLibraryPicker?: (role: ManhuaCustomAssetRole) => void;
  /** 资产暂存区条数（清图/重出前存的，可恢复） */
  assetStashCount?: number;
  /** 从暂存区恢复被清掉的资产图 */
  onRestoreAssetStash?: () => void;
  /** 画布已出图但没进「我的角色/场景/道具」的设定卡，重新挂回 @ 号（不扣积分） */
  onAdoptEpisodeSheets?: () => void;
  /** 待认领张数：>0 说明有定妆图还没拿到 @ 槽位，静帧会锁不到这些脸 */
  unadoptedSheetCount?: number;
  /** 清理暂存区（清空暂存的旧设定图） */
  onClearAssetStash?: () => void;
  /** 授权进库半价（付费积分）；兑换码赠送积分路径由父级锁定强制进库 */
  shareAssetToLibrary?: boolean;
  onShareAssetToLibraryChange?: (next: boolean) => void;
  assetShareBilling?: {
    credits: number;
    halfPriceApplied: boolean;
    giftedBlocksHalfPrice: boolean;
    noticeZh: string;
    priceLabelZh: string;
  };

  /** 生成当前选中段（段内缺静帧则先补 + 该段一条成片） */
  onSpawnAndRunClip?: () => void;
  onGenerateSelectedClips?: (clipIds: string[]) => void;
  onGenerateFragment?: (opts: {
    /** 段号 1-based（工厂按段出一条成片） */
    shotIndex: number;
    pilotRun?: boolean;
    keyartId?: string;
    clipId?: string;
  }) => void;
  /** 将已有视频登记到当前原稿的指定段；不依赖预先生成静帧节点。 */
  onRegisterSegmentClip?: (segmentIndex: number, file: File) => void;
  /** 1108 图库无人物空镜登记为本段成片（多轨剪辑台当前片段处） */
  onRegisterStockEmptyShot?: ComponentProps<typeof ManhuaEditMultitrackPanel>["onRegisterStockEmptyShot"];
  stockEmptyShotCreditBySegment?: Record<number, string>;
  stockProjectId?: string;
  /** 1108 图库照片采用为「我的场景」场景参考图（只当空间/画风参考，不入片、不进角色） */
  onAdoptStockSceneReference?: (asset: StockFootageAssetView) => void | Promise<void>;
  segmentReferenceBusy?: boolean;
  segmentReferenceProgress?: number | null;
  /** 本集缺成片/质检失败的段号依次生成 */
  onGenerateMissingFragments?: (segmentIndexes: number[], sourceIdentity: string) => void;
  /** 可选首段试片审核，不限制正式生成。 */
  pilotGate?: ManhuaPilotPanelState & {
    videoModel: string;
    durationSec: 5 | 10;
  } | null;
  onReviewPilot?: (decision: "approve" | "reject", taskId: string) => Promise<void>;
  onRefreshPilot?: () => void;
  onPilotDurationChange?: (duration: 5 | 10) => void;
  /** 资产锁定后：一次生成本集全部分镜静帧（主路径） */
  onGenerateAllEpisodeKeyarts?: () => void;
  /** 画布竖排：资产行 → 静帧行 → 成片提示词行 */
  onLayoutReadableChain?: () => void;
  /** 确保本集段成片节点已铺好（审阅提示词前） */
  onEnsureSegmentClips?: () => void;
  /**
   * 集级导演分镜板（阿硕对照）：上传整版 → 裁主画面 → 写入成片垫图。
   * 只接现成图，本入口不出图。
   */
  directorBoardMainUrl?: string | null;
  /** 本集段号(1 起) → 段级导演板 URL（段级为主、集级兜底；用于段选择接入状态） */
  directorBoardSegUrls?: Record<number, string> | null;
  /** 本集段号 → 与底图分离的动作／运镜矢量层。 */
  directorBoardMotionOverlays?: Record<number, ManhuaBoardMotionOverlay> | null;
  onDirectorBoardMotionOverlayChange?: (
    segmentIndex: number,
    overlay: ManhuaBoardMotionOverlay,
  ) => void;
  /** segIndex 为空/0 = 本集共用；>0 = 只作用该段 */
  onIngestDirectorBoardFile?: (file: File, segIndex?: number | null) => void | Promise<void>;
  onClearDirectorBoard?: () => void;
  directorBoardBusy?: boolean;
  /** 复制导演板出图提示词（用户自行出图后再上传裁切） */
  onCopyDirectorBoardPrompt?: () => void | Promise<void>;
  /** 导入资产 ZIP（含 director_boards/） */
  onImportAssetZipFile?: (file: File) => void | Promise<void>;
  assetZipBusy?: boolean;
  /**
   * 审阅成片提示词主路径：铺段节点 + 竖排后，聚焦并高亮目标段节点到视口中央。
   * 有此回调时优先走它，避免「先 focus 再 layout」滚到空白区。
   */
  onReviewClipPromptsOnCanvas?: (opts?: { segmentIndex?: number; revealCanvas?: boolean }) => void;
  /** 写回段成片节点 prompt（审阅编辑） */
  onUpdateClipPrompt?: (clipId: string, prompt: string) => void;
  onSetClipGenerationHold?: (clipId: string, hold: boolean) => void;
  onUseOnlyBoundPrevis?: (clipId: string) => boolean;
  onSaveFullClipPrompt?: (clipId: string, text: string | null) => boolean;
  /** 在工厂内按当前段保存声音，不跳转到自由画布。 */
  onUpdateClipAudioStudio?: (clipId: string, studio: NonNullable<CanvasBlock["audioStudio"]>) => boolean | void;
  audioVoiceClipId?: string;
  onAudioVoiceControl?: CanvasAudioVoiceControlRegistration;
  onRenderStageAnimation?: (spec:ArtMotionSpec)=>Promise<void>;
  onUpdateClipPrevisStudio?: (clipId:string,studio:NonNullable<CanvasBlock["previsStudio"]>,reference?:ManhuaSegmentReferenceEntry)=>void|boolean;
  /** 0915 动作节奏（PR-2）：本集动作计划；OmniCanvas 是唯一状态源，这里只展示与回传 */
  manhuaActionPlan?: ManhuaActionPlan | null;
  /** 导演板落点/相机解析结果（适配器产物），时间轴据此挑落点与判引用是否仍一致 */
  manhuaActionPlanBindingContext?: ManhuaActionPlanBindingContext | null;
  onChangeManhuaActionPlan?: (episodeIndex: number, plan: ManhuaActionPlan | null) => void;
  /** 配音间「一键预混母轨」出好后挂到本段 manhuaSegmentRefs（slot 固定 master） */
  onSetClipSegmentReference?: (clipId: string, slot: "master", entry: ManhuaSegmentReferenceEntry) => boolean | void;
  onResumeFromFailure?: () => void;
  /** 从编导反推强制重跑本集静帧（覆盖旧图；工作台主路径入口） */
  onRerunKeyartsFromReverse?: () => void;
  /** 只重跑当前分镜静帧，保留同集其他已完成镜头。 */
  onRerunKeyartShot?: (blockId: string, shotIndex: number) => void;
  /** 当前镜首次生成/重出，同一明确集镜目标；没有节点也可提交。 */
  onGenerateKeyartShot?: (target: { episodeIndex: number; shotIndex: number; blockId?: string }) => void;
  /** 质检软拦：用户仍采用当前镜成片进入成片坞 */
  onAcceptClipDespiteQc?: (clipBlockId: string) => void;
  /** 同次剪辑批量写入所有受影响段，避免跨段顺序只保存一半。 */
  onApplyClipEditTrims?: (updates: Array<{
    clipBlockId: string;
    trim: NonNullable<CanvasBlock["manhuaEditTrim"]>;
  }>) => void | boolean;
  /** 成片坞勾选集（剪辑阶段可改） */
  dockSelectedIds?: Set<string>;
  onDockSelectedIdsChange?: (next: Set<string>) => void;
  onFocusBlock?: (blockId: string) => void;
  /** 0903 原地 image-2 改图：返回新图 URL；抛错=失败（由本组件展示错误）。 */
  onEditImageBlock?: (input: { blockId: string; prompt: string }) => Promise<string>;
  /**
   * 生成前确认：算出该段**真正会发出去**的请求内容。
   *
   * 面板里原本展示的是节点上存的 prompt，而出站前还要过引擎方言与格式层
   * （Seedance 还会把 @图N 还原成 @图片N），两者不是同一个串。
   * 由持有 CanvasRunDeps 的画布页传入；本组件只展示，不发起生成。
   */
  onPreviewClipOutbound?: (blockId: string, pilotRun?: boolean) => Promise<{
    /** 这一份内容的标识；确认时原样回传，保证批准的就是用户看到的那一份 */
    snapshotId: string;
    body: Record<string, unknown>;
    compile: { text: string; blocked: boolean; fatalZh?: string; issues: Array<{ detailZh: string }> };
    durationSec: number;
    refCounts: { image: number; video: number; audio: number };
    refs: { imageUrls: string[]; videoUrls: string[]; audioUrls: string[] };
  }>;
  /**
   * 确认这一段的出站内容。确认后到真正生成之间若提示词、模型、时长或参考素材有变化，
   * 运行前核对会中止本次提交、不扣费。出站校验未通过时拒绝确认并抛出原因。
   */
  onConfirmClipOutbound?: (blockId: string, shownSnapshotId: string, pilotRun?: boolean) => Promise<void>;
  /** 各段确认时刻（毫秒）；用于显示「已确认」状态 */
  outboundConfirmedAtByBlock?: Record<string, number>;
  /** 已确认出站指纹；只有与当前预览完全一致时才显示已确认。 */
  outboundConfirmedSnapshotByBlock?: Record<string, string>;
  /** 确认编剧后：整屏编辑器壳（无圆角卡片、三栏占满视口） */
  immersive?: boolean;
  /**
   * 分镜右栏常驻画布（阿硕式）。有值时替换单路预览主区，质检条保留在下方。
   */
  previewCanvas?: ReactNode;
  /** 右栏画布工具条（呈现切换等） */
  previewCanvasToolbar?: ReactNode;
  /** 同集镜间接力：A 静帧←上镜静帧；B 成片←上镜成片末段 */
  shotContinuity?: {
    keyartFromPrevStill: boolean;
    clipFromPrevTail: boolean;
  };
  onShotContinuityChange?: (next: {
    keyartFromPrevStill: boolean;
    clipFromPrevTail: boolean;
  }) => void;
  /** 画风：仿真人 / CG 漫剧（资产设定页可自选） */
  artStyleId?: ManhuaArtStyleId;
  onArtStyleChange?: (id: ManhuaArtStyleId) => void;
  /** 创作顾问：同步规划产物到工厂节点 */
  /** 机位选定写回反推/节拍（供工厂注入） */
  onUpdateShotTiming?: (shotIndex: number, durationSec: number, segmentBreakBefore?: boolean) => void;
  onUpsertShotAngles?: (angles: Record<number, string>) => void;
  /** 分镜台词写回（成片注入用；静帧不读字面） */
  onUpsertShotDialogues?: (
    dialogues: Record<number, string>,
    segmentIndex: number,
    segmentShots: ManhuaWorkbenchShot[],
    segmentDurationSec: number,
  ) => void;
  onUpsertShotDescriptions?: (descriptions: Record<number, string>) => void;
};

function blockByStage(blocks: CanvasBlock[], episode: number, stage: string): CanvasBlock | undefined {
  return blocks.find((b) => stageKeyFromBlockId(b.id) === stage && (getBlockEpisodeIndex(b) ?? 1) === episode);
}

function keyartsForEpisode(blocks: CanvasBlock[], episode: number): CanvasBlock[] {
  return blocks
    .filter((b) => b.id.startsWith("keyart-") && !b.archivedFromPreviousScript && (getBlockEpisodeIndex(b) ?? 1) === episode)
    .sort(
      (a, b) =>
        resolveKeyartShotIndex(a.id, a.prompt) - resolveKeyartShotIndex(b.id, b.prompt) ||
        a.id.localeCompare(b.id),
    );
}

/**
 * 一个镜头静帧块 → `manhuaShotKeyartState` 的入参。
 *
 * 0919 第三轮探针观察：状态机虽然统一到 `manhuaShotKeyartState`，但两个调用点
 * 各写一份 `pixelLocked` 推导（列表卡 `Boolean(thumb) && !keyartUnlocked`、
 * 面板 `Boolean(thumb && key && isManhuaKeyartPixelLocked(key))`）—— 当时穷举验过等价，
 * 但下次改一处就会分叉。推导也收到这里，同源做到入参层。
 */
export function manhuaShotKeyartInputOf(key?: CanvasBlock) {
  const output = keyartOutputUrl(key);
  return {
    hasImage: Boolean(output),
    failed: Boolean(key && (key.status === "error" || Boolean(key.error))) && !output,
    running: key?.status === "running" && !output,
    pixelLocked: Boolean(output && key && isManhuaKeyartPixelLocked(key)),
    // 垫图只是输入；只有已有成图才报告原稿或造型过期，旧图继续保留。
    sourceCurrent: !key || !output || isManhuaWorkbenchKeyartCurrent(key),
  };
}

/** 成片门禁逐镜核当前原稿；未铺节点不能把 2/18 误算成 2/2。 */
export function summarizeManhuaCurrentShotKeyarts(
  shots: readonly Pick<ManhuaWorkbenchShot, "index">[],
  keyarts: readonly CanvasBlock[],
) {
  const indexes = shots.map((shot) => shot.index);
  const uniqueShots = indexes.every((index) => Number.isInteger(index) && index > 0) &&
    new Set(indexes).size === indexes.length;
  const firstKeyartByShot = new Map<number, CanvasBlock>();
  for (const keyart of keyarts) {
    const index = resolveKeyartShotIndex(keyart.id, keyart.prompt);
    if (!firstKeyartByShot.has(index)) firstKeyartByShot.set(index, keyart);
  }
  let present = 0;
  let ready = 0;
  for (const index of indexes) {
    const keyart = firstKeyartByShot.get(index);
    if (!keyart || !keyartOutputUrl(keyart)) continue;
    present += 1;
    if (manhuaShotKeyartInputOf(keyart).pixelLocked) ready += 1;
  }
  const target = shots.length;
  return {
    target,
    present,
    ready,
    countReady: uniqueShots && target > 0 && present === target,
    pixelLocked: present > 0 && ready === present,
  };
}

/** 当前镜真正生成的图；参考图只用于预览与输入，不能计入完成进度。 */
export function keyartOutputUrl(b?: {
  outputUrl?: string | null;
  outputUrls?: string[] | null;
}): string | undefined {
  return b?.outputUrl?.trim() || b?.outputUrls?.find((url) => url.trim())?.trim() || undefined;
}

function mediaUrl(b?: CanvasBlock): string | undefined {
  if (!b) return undefined;
  // 成图优先（含 local-media: / blob:）；缺成图时回退垫图/融合参考
  return (
    keyartOutputUrl(b) ||
    b.refImageUrl ||
    b.editFusionUrls?.[0] ||
    undefined
  );
}

/**
 * 真实产出地址——**只认 outputUrl / outputUrls**，绝不回退垫图。
 *
 * 铺段时每个 clip 都会写 `refImageUrl` 当首帧垫图，所以 `mediaUrl()` 对一个还没出片的
 * 空壳段也返回非空。凡是拿它判「已出片 / 可播放 / 缺段 / 粗剪输入」的地方，都会把
 * 空壳段算成已完成：底栏显示段已齐、预览把静帧当视频播、粗剪把垫图送进自动切点。
 *
 * `mediaUrl()` 只保留给缩略图兜底（没出片时显示垫图是对的）。
 */
function clipOutputUrl(b?: CanvasBlock): string | undefined {
  if (!b) return undefined;
  return b.outputUrl || b.outputUrls?.[0] || undefined;
}

const CLIP_QUALITY_ROWS = [
  ["CHARACTER_MATCH", "角色"],
  ["SCENE_MATCH", "场景"],
  ["PLOT_MATCH", "剧情"],
  ["CAMERA_MOTION", "运镜"],
  ["LIGHTING", "灯光"],
  ["DURATION_OK", "时长"],
] as const;

/**
 * 轨迹坐标只允许叠在同段导演板或该段首镜静帧上。
 * 整集共用板和别段静帧仍可用于普通预览／成片参考，但布局不对应，不能拿来承载当前段坐标。
 */
export const resolveManhuaDirectorOverlayBaseUrl =
  resolveManhuaDirectorOverlayBaseUrlShared;

/** SVG 与底图必须共用实际像素比例；尺寸未知时不生成可确认的轨迹。 */
export function resolveManhuaDirectorBoardImageGeometry(input: {
  width: number;
  height: number;
}): {
  width: number;
  height: number;
  ratio: number;
  baseAspectRatio: ManhuaBoardAspectRatio;
} | null {
  const width = Math.floor(Number(input.width));
  const height = Math.floor(Number(input.height));
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return {
    width,
    height,
    ratio: width / height,
    baseAspectRatio: width < height ? "9:16" : "16:9",
  };
}

/** 两个导演板上传入口共用同一错误反馈，避免快捷入口只留下未处理 Promise。 */
export async function ingestManhuaDirectorBoardFileWithFeedback(input: {
  file: File;
  segmentIndex: number | null;
  onIngest: (file: File, segmentIndex: number | null) => void | Promise<void>;
  onError: (message: string) => void;
}): Promise<boolean> {
  try {
    await input.onIngest(input.file, input.segmentIndex);
    return true;
  } catch (error) {
    input.onError(error instanceof Error ? maskMediaProviderDetails(error.message) : "导演板接入失败");
    return false;
  }
}

export type ManhuaMotionPanelState =
  | "missing-base"
  | "invalid-base"
  | "measuring-base"
  | "missing-direction"
  | "needs-review"
  | "needs-review-readonly"
  | "confirmed";

/** 轨迹板状态必须按实际底图、测量、方向与确认权限逐级判定，禁止把待确认误报成已接入。 */
export function resolveManhuaMotionPanelStatus(input: {
  hasBase: boolean;
  measureFailed: boolean;
  geometryReady: boolean;
  overlay: Pick<ManhuaBoardMotionOverlay, "needsReview"> | null | undefined;
  canChange: boolean;
}): { state: ManhuaMotionPanelState; labelZh: string } {
  if (!input.hasBase) return { state: "missing-base", labelZh: "缺少本段底图" };
  if (input.measureFailed) return { state: "invalid-base", labelZh: "底图读取失败" };
  if (!input.geometryReady) return { state: "measuring-base", labelZh: "正在核对底图尺寸" };
  if (!input.overlay) return { state: "missing-direction", labelZh: "本段暂无明确轨迹" };
  if (input.overlay.needsReview) {
    return input.canChange
      ? { state: "needs-review", labelZh: "待确认" }
      : { state: "needs-review-readonly", labelZh: "待确认 · 当前只读" };
  }
  return { state: "confirmed", labelZh: "已确认 · 接入成片调度" };
}

/** 左栏入口直接带用户到现有矢量轨迹板；中栏仍保留文字运镜配方。 */
export function ManhuaMotionEntryButton({
  panelRef,
  onOpenPathTab,
  pathTrackLabelZh,
  narrativeLightingLabelZh,
}: {
  panelRef: { current: HTMLElement | null };
  onOpenPathTab: () => void;
  pathTrackLabelZh?: string;
  narrativeLightingLabelZh?: string;
}) {
  const focusMotionPanel = () => {
    onOpenPathTab();
    const panel = panelRef.current;
    if (!panel) return;
    const disclosure = panel.closest("details");
    if (disclosure) disclosure.open = true;
    panel.scrollIntoView({ behavior: "instant", block: "center", inline: "nearest" });
    panel.focus({ preventScroll: true });
  };
  return (
    <button
      type="button"
      data-manhua-open-path-tab
      onClick={focusMotionPanel}
      className="mt-3 w-full rounded-xl border border-cyan-400/25 bg-cyan-500/[0.08] px-2.5 py-2 text-left text-[10px] leading-relaxed text-white/65 hover:border-cyan-300/40 hover:bg-cyan-500/[0.12]"
    >
      <div className="mb-1 text-[10px] font-semibold text-cyan-100/90">
        人物动作与运镜
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className="rounded-md border border-sky-400/35 bg-sky-500/20 px-1.5 py-0.5 text-sky-50">
          青色虚线 · 摄影机
        </span>
        <span className="rounded-md border border-rose-400/35 bg-rose-500/20 px-1.5 py-0.5 text-rose-50">
          红色实线 · 人物／道具
        </span>
      </div>
      <div className="mt-1.5 text-white/55">
        {pathTrackLabelZh || "点击到右侧校准轨迹；中栏运镜用于文字配方"}
      </div>
      <div className="mt-0.5 text-white/45">
        灯光：{narrativeLightingLabelZh || "未选"}
      </div>
    </button>
  );
}

/** 3D 是人物卡的可选辅助层；非人物资产不展示无关的资格原因。 */
export function shouldShowManhuaAsset3dRow(input: {
  role: unknown;
  cardExpanded: boolean;
  hasAction: boolean;
}): boolean {
  return input.role === "character" && input.cardExpanded && input.hasAction;
}

export function resolveManhuaAdvisorSelection(input: {
  episodeIndex: number;
  shot: ManhuaWorkbenchShot | null | undefined;
  /** 长镜跨段时由真实工作台选择提供；旧调用省略仍保留首匹配语义。 */
  segmentIndex?: number;
  segments?: ManhuaWorkbenchSegment[];
}): {
  episodeIndex: number;
  segmentIndex: number;
  shot: ManhuaWorkbenchShot;
} | null {
  if (!input.shot) return null;
  return {
    episodeIndex: Math.max(1, Math.floor(input.episodeIndex || 1)),
    segmentIndex: input.segmentIndex ?? resolveSegmentIndexFromShotIndex(input.shot.index, input.segments),
    shot: input.shot,
  };
}

/** 长镜跨段时优先保留用户点中的段；普通镜返回唯一真实段。 */
export function resolveManhuaActiveSegmentIndex(input: {
  shotIndex: number;
  segments: ManhuaWorkbenchSegment[];
  preferredSegmentIndex?: number | null;
}): number {
  const matches = resolveSegmentIndexesFromShotIndex(input.shotIndex, input.segments);
  return input.preferredSegmentIndex != null && matches.includes(input.preferredSegmentIndex)
    ? input.preferredSegmentIndex
    : matches[0] ?? 1;
}

/** 节点进度或图片回填不改变选段；只有原稿、生成档或集号改变才失效。 */
export function manhuaSegmentSelectionIdentity(
  episodeIndex: number,
  videoModel: string,
  segments: ManhuaWorkbenchSegment[],
): string {
  return JSON.stringify({ episodeIndex, videoModel, segments });
}

/** 原稿与计划逐镜完全一致且本段只归属一个旧段时，才读取该段补充信息。 */
export function resolveManhuaSourcePlanBeat(
  plan: ManhuaEpisodeSegmentPlan,
  shots: ManhuaWorkbenchShot[],
  segment: ManhuaWorkbenchSegment | undefined,
) {
  const originalPlanIndexes = new Set((segment?.shots || []).map((shot) => Math.floor((shot.index - 1) / 3)));
  return JSON.stringify(buildWorkbenchShotsFromSegmentPlan(plan)) === JSON.stringify(shots) && originalPlanIndexes.size === 1
    ? [...plan.segments].sort((a, b) => a.index - b.index)[Array.from(originalPlanIndexes)[0]!]
    : undefined;
}

/** 造型相同但原镜已改稿的旧图，也不能成为新段的生成凭据。 */
export function isManhuaWorkbenchKeyartCurrent(block: Pick<CanvasBlock,
  "manhuaKeyartLookState" | "manhuaKeyartSourceState" | "outputUrl"
> & Partial<Pick<CanvasBlock, "outputUrls">>): boolean {
  const generated = { ...block, outputUrl: keyartOutputUrl(block) };
  return isManhuaKeyartLookCurrent(generated) && isManhuaKeyartSourceCurrent({
    manhuaKeyartSourceState: block.manhuaKeyartSourceState,
    outputUrl: generated.outputUrl,
  });
}

/** 批量按钮只认当前真实段号，并按现行单段价显示提交总额。 */
export function resolveManhuaSegmentBatchCharge(input: {
  requestedSegmentIndexes: number[];
  segments: ManhuaWorkbenchSegment[];
  videoModel?: string | null;
  /** 传入画布块与集号时，按各段成片块已选画质取段价（2.6 / Flash 的 1080p 段） */
  blocks?: readonly CanvasBlock[];
  episodeIndex?: number;
}): { segmentIndexes: number[]; credits: number } {
  const available = new Set(input.segments.map((segment) => segment.index));
  const segmentIndexes = Array.from(new Set(input.requestedSegmentIndexes))
    .filter((index) => available.has(index))
    .sort((a, b) => a - b);
  return {
    segmentIndexes,
    credits: input.blocks && input.episodeIndex
      ? manhuaSegmentClipCredits({ blocks: input.blocks, episodeIndex: input.episodeIndex, segmentIndexes, videoModel: input.videoModel })
      : segmentIndexes.length * canvasVideoClipCredits({ isEpisodeSegment: true, videoModel: input.videoModel }),
  };
}

/**
 * 顾问只读真实产物：节点 prompt 是待运行模板，不能当成已生成分镜。
 * 仅 outputText 中的可拍段表或至少两条逐镜可上报；无结构正文不生成默认骨架。
 */
export function resolveManhuaAdvisorShotsFromBlocks(input: {
  beats?: Pick<CanvasBlock, "outputText" | "prompt"> | null;
  reverse?: Pick<CanvasBlock, "outputText" | "prompt"> | null;
  story?: Pick<CanvasBlock, "outputText" | "prompt"> | null;
  /** 工作台已从统一生产函数取得的同镜列表；生产渲染传入它，测试/旧调用可省略。 */
  productionShots?: ManhuaWorkbenchShot[];
}): ManhuaWorkbenchShot[] {
  const beatsText = String(input.beats?.outputText || "").trim();
  const reverseText = String(input.reverse?.outputText || "").trim();
  const storyText = String(input.story?.outputText || "").trim();
  if (![beatsText, reverseText, storyText].some(hasExplicitManhuaShotStructure)) return [];
  if (input.productionShots) return input.productionShots;
  const blocks = [
    input.reverse ? { ...input.reverse, id: "reverse-e01", kind: "text" as const } : null,
    input.beats ? { ...input.beats, id: "beats-e01", kind: "text" as const } : null,
    input.story ? { ...input.story, id: "story-e01", kind: "text" as const } : null,
  ].filter((block): block is NonNullable<typeof block> => Boolean(block)) as CanvasBlock[];
  return resolveShotsForEpisodeKeyarts(blocks, 1);
}

export default function ManhuaScriptWorkbench({
  advisorRigRequest, onAdvisorRigControl, advisorWorldRequest, onAdvisorWorldControl, onAdvisorEditControl,
  blocks,
  videoModel,
  directorStrategyContract,
  directionCanon,
  onDirectionOverridesChange,
  directionLocked,
  onSelectDirectionSceneCard,
  onSelectDirectionCard,
  topic,
  seriesTitle,
  logline,
  bgmModels,
  outlineEpisodes = [],
  episodeEditor,
  episodeCount,
  focusEpisode,
  onFocusEpisode,
  characterIds,
  ancientArchetypeIds = [],
  sceneId,
  propIds,
  artStyleLabelZh,
  projectBibleSummary,
  storyEmotion,
  storyEmotionScriptVersionKey,
  onChangeStoryEmotion,
  assetCanon = null,
  bibleBoundEpisodes = [],
  pathTrackLabelZh,
  narrativeLightingLabelZh,
  pathRecipeId,
  actionRecipeId,
  onPathRecipeIdChange,
  onActionRecipeIdChange,
  finalVideoUrl,
  onGenerateCurrentVersion,
  currentVersionCredits,
  editTransitionByEpisode,
  onEditTransitionChange,
  finalCutStale = false,
  finalCutVerified = false,
  finalCutStaleReasonZh = "",
  canvasSelectedBlockId = null,
  onBurnSubtitle,
  finalSubtitleTimeline,
  burnSubtitleBusy,
  burnSubtitleResultUrl,
  burnSubtitleRecoveryError,
  finalVideoVersions,
  onSelectFinalVideoVersion,
  factoryBusy,
  factoryProgress,
  onStopFactory,
  canRun,
  outlineConfirmed,
  writerPackReady,
  onConfirmOutline,
  onRestoreOutlineConfirmation,
  onOpenWriterEditor,
  onAdvisorStudioChange,
  onAdvisorSelectionChange,
  onAdvisorSignalsChange,
  advisorTopIssue = null,
  onOpenAdvisorTemplates,
  onOpenAdvisorPrevis,
  advisorPrevisActiveClipId,
  advisorPrevisRequest,
  onAdvisorPrevisRequestHandled,
  advisorAudioRequest,
  onAdvisorAudioRequestHandled,
  onOpenAdvisor3d,
  advisorOpen,
  advisorAction,
  onAdvisorDockChange,
  onAdvisorPreviewHostChange,
  rewriteWorkspace,
  onOpenAdvisorIssue,
  advisorIssues,
  onPreviewClipOutbound,
  onConfirmClipOutbound,
  outboundConfirmedAtByBlock,
  outboundConfirmedSnapshotByBlock,
  assetsSkipped: _assetsSkippedProp,
  onAssetsSkippedChange: _onAssetsSkippedChange,
  workflowPhase: workflowPhaseProp,
  onWorkflowPhaseChange,
  onOpenCharacterCard,
  onOpenAssetWall,
  onOpenClipDock,
  fineCutInCanvas,
  onOpenFineCutCanvas,
  onReturnFineCutReview,
  onConfirmAssetsAndPrepareImages,
  onRegenerateAssetsFromScript,
  onPurgeStaleAssets,
  assetScriptStaleHintZh = null,
  canonWriterDriftHintZh = null,
  stylePack = null,
  onStylePackChange,
  customAssetRefs = [],
  characterLookSets = [],
  onCharacterLookSetsChange,
  segmentLookBindings = {},
  onSegmentLookBindingsChange,
  segmentCapacityModeByEpisode,
  onSegmentCapacityModeChange,
  episodeLengthTierId,
  characterVoiceLocks = [],
  audioReferenceLock = null,
  onAudioReferenceLockChange,
  onExtractCharacterVoice,
  onRemoveCharacterVoice,
  onUploadCustomAssets,
  onImportPropSheetFile,
  onCustomAssetRoleChange,
  onCustomAssetDutyChange,
  onCustomAssetRigSourceChange,
  onCustomAssetLabelChange,
  onCustomAssetSceneSpaceChange,
  onDetextCustomAsset,
  onEditCustomAsset,
  onCropCustomAsset,
  onCustomAssetClaimsChange,
  onSetCharacterPrimaryRef,
  onCustomAssetReviewAccept,
  onStandardizeCustomAsset,
  onGenerateAsset3d,
  onImportAsset3d,
  onGenerateAsset3dMultiview,
  onSubmitAsset3dMultiview,
  onGenerateSceneWorld,
  onRetrySceneWorld,
  onRemoveSceneWorld,
  onExportSceneStageFrame,
  onToggleStageFrameAdoption,
  onSubmitLayoutSceneWorld,
  sceneWorldBusyIds = [],
  onApplyRiggedModel,
  asset3dBusyIds = [],
  assetStandardizeBusyId = null,
  onRemoveCustomAsset,
  onClearAllCustomAssets,
  onRemoveEpisodeSheet,
  onRemoveEpisodeSheets,
  onSegmentIntentChange,
  onSegmentCastChange,
  deliveryPackage = null,
  onDeliveryPackageChange,
  cineVocabLocale,
  onCineVocabLocaleChange,
  onRetakeClip,
  onVideoEditClip,
  effectsScopeKey,
  onAdvisorEffectsControl,
  onSelectClipVersion,
  segmentCastMismatchHintZh = null,
  segmentNoFaceLockHintZh = null,
  onGenerateCustomAssetFromLibrary,
  onGenerateCanonAssetSheet,
  onFillPendingSheets,
  onRegenerateSheets,
  libraryPickerItems,
  onRequestLibraryPicker,
  assetStashCount = 0,
  onRestoreAssetStash,
  onAdoptEpisodeSheets,
  unadoptedSheetCount = 0,
  onClearAssetStash,
  shareAssetToLibrary = false,
  onShareAssetToLibraryChange,
  assetShareBilling,
  onSpawnAndRunClip,
  onGenerateFragment,
  onGenerateSelectedClips,
  onRegisterSegmentClip,
  onRegisterStockEmptyShot,
  stockEmptyShotCreditBySegment,
  stockProjectId,
  onAdoptStockSceneReference,
  segmentReferenceBusy = false,
  segmentReferenceProgress = null,
  onGenerateMissingFragments,
  pilotGate,
  onReviewPilot,
  onRefreshPilot,
  onPilotDurationChange,
  onGenerateAllEpisodeKeyarts,
  onLayoutReadableChain,
  onEnsureSegmentClips,
  directorBoardMainUrl = null,
  directorBoardSegUrls = null,
  directorBoardMotionOverlays = null,
  onDirectorBoardMotionOverlayChange,
  onIngestDirectorBoardFile,
  onClearDirectorBoard,
  directorBoardBusy = false,
  onCopyDirectorBoardPrompt,
  onImportAssetZipFile,
  assetZipBusy = false,
  onReviewClipPromptsOnCanvas,
  onUpdateClipPrompt,
  onSetClipGenerationHold,
  onUseOnlyBoundPrevis,
  onSaveFullClipPrompt,
  onUpdateClipAudioStudio,
  audioVoiceClipId,
  onAudioVoiceControl,
  onUpdateClipPrevisStudio,
  onRenderStageAnimation,
  manhuaActionPlan,
  manhuaActionPlanBindingContext,
  onChangeManhuaActionPlan,
  onSetClipSegmentReference,
  onResumeFromFailure,
  onRerunKeyartsFromReverse,
  onRerunKeyartShot,
  onGenerateKeyartShot,
  onAcceptClipDespiteQc,
  onApplyClipEditTrims,
  dockSelectedIds,
  onDockSelectedIdsChange,
  onFocusBlock,
  onEditImageBlock,
  immersive = false,
  previewCanvas,
  previewCanvasToolbar,
  shotContinuity,
  onShotContinuityChange,
  artStyleId,
  onArtStyleChange,
  onUpdateShotTiming,
  onUpsertShotAngles,
  onUpsertShotDialogues,
  onUpsertShotDescriptions,
}: Props) {
  const dockCanvas = Boolean(previewCanvas);
  const episodeVoiceGatePrompts = useMemo(
    () => collectManhuaEpisodeSegmentPromptsForVoiceGate(blocks, focusEpisode),
    [blocks, focusEpisode],
  );
  const continuity = shotContinuity || {
    keyartFromPrevStill: true,
    clipFromPrevTail: true,
  };
  const activeArtStyleId: ManhuaArtStyleId = normalizeManhuaArtStyleId(artStyleId);
  const [shotIndex, setShotIndex] = useState(0);
  const [shotSearch, setShotSearch] = useState({ episode: focusEpisode, query: "" });
  const shotSearchQuery = shotSearch.episode === focusEpisode ? shotSearch.query : "";
  useEffect(() => { setShotSearch({ episode: focusEpisode, query: "" }); }, [focusEpisode]);
  const [outlineTemplateOpen, setOutlineTemplateOpen] = useState(false);
  const [parallelClipSelection, setParallelClipSelection] = useState<string[]>([]);
  const [clipPromptReviewOpen, setClipPromptReviewOpen] = useState(false);
  /**
   * 每段的「实际出站内容」。按段按需计算——展开时一次性给所有段算会重复续签、
   * 且面板一打开就发一串请求。键是节点 id。
   */
  const [clipOutboundPreview, setClipOutboundPreview] = useState<
    Record<
      string,
      | { state: "loading" }
      | { state: "error"; messageZh: string }
      | {
          state: "ready";
          snapshotId: string;
          promptText: string;
          blocked: boolean;
          issuesZh: string[];
          durationSec: number;
          refs: { imageUrls: string[]; videoUrls: string[]; audioUrls: string[] };
        }
    >
  >({});
  /** 代际号：迟到的预览回执不得覆盖更新的一份 */
  const [clipOutboundPilotById, setClipOutboundPilotById] = useState<Record<string, boolean>>({});
  const clipOutboundGenerationRef = useRef<Record<string, number>>({});
  const [narrowWorkbenchColumn, setNarrowWorkbenchColumn] = useState<"script" | "preview" | "assets">("script");
  const loadClipOutboundPreview = useCallback(
    async (blockId: string, pilotRun = false) => {
      if (!onPreviewClipOutbound || !blockId) return;
      const generation = (clipOutboundGenerationRef.current[blockId] || 0) + 1;
      clipOutboundGenerationRef.current[blockId] = generation;
      setClipOutboundPreview((prev) => ({ ...prev, [blockId]: { state: "loading" } }));
      try {
        const preview = await onPreviewClipOutbound(blockId, pilotRun);
        if (clipOutboundGenerationRef.current[blockId] !== generation) return;
        setClipOutboundPreview((prev) => ({
          ...prev,
          [blockId]: {
            state: "ready",
            snapshotId: preview.snapshotId,
            promptText: String(preview.compile.text || ""),
            blocked: Boolean(preview.compile.blocked || preview.compile.fatalZh),
            issuesZh: preview.compile.fatalZh
              ? [preview.compile.fatalZh]
              : (preview.compile.issues || []).map((issue) => issue.detailZh),
            durationSec: preview.durationSec,
            refs: preview.refs,
          },
        }));
      } catch (error) {
        if (clipOutboundGenerationRef.current[blockId] !== generation) return;
        // 不支持的模式与编译失败都走这里：**明确显示原因，不静默跳过确认**。
        setClipOutboundPreview((prev) => ({
          ...prev,
          [blockId]: {
            state: "error",
            messageZh:
              error instanceof Error ? maskMediaProviderDetails(error.message) : "无法取得实际出站内容",
          },
        }));
      }
    },
    [onPreviewClipOutbound],
  );
  const [audioStudioOpen, setAudioStudioOpen] = useState(false);
  const [audioStudioPhase, setAudioStudioPhase] = useState<WorkflowPhaseId | null>(null);
  const [previsStudioOpen,setPrevisStudioOpen] = useState(false);
  const [actionTimelineOpen, setActionTimelineOpen] = useState(false);
  const [modelStudioOpen, setModelStudioOpen] = useState(false);
  const [worldStudioOpen, setWorldStudioOpen] = useState(false);
  const [advisorModelAssetId, setAdvisorModelAssetId] = useState<string | null>(null);
  const [advisorWorldAssetId, setAdvisorWorldAssetId] = useState<string | null>(null);
  const [activeSecondaryTool, setActiveSecondaryTool] = useState<ManhuaSecondaryTool | null>(null);
  const toggleSecondaryTool = (tool: ManhuaSecondaryTool) => {
    setClipPromptReviewOpen(false);
    setActiveSecondaryTool(tool);
    if (tool === "model3d") setModelStudioOpen(true);
    if (tool === "world3d") setWorldStudioOpen(true);
    if (tool === "previs") setPrevisStudioOpen(true);
    if (tool === "actionTimeline") setActionTimelineOpen(true);
    if (tool === "audio") setAudioStudioOpen(true);
    if (tool === "audio") setAudioStudioPhase(activePhase);
    if ((tool === "audio" || tool === "previs") && !activeClip) onEnsureSegmentClips?.();
  };
  /** 免费裁字弹层：拖框选保留区，框外（含烧字边缘）裁掉 */
  const [cropTarget, setCropTarget] = useState<{ id: string; url: string; labelZh: string } | null>(null);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const cropDragRef = useRef<{ startX: number; startY: number } | null>(null);
  /** 参考图批量勾选：图角勾选 → 底部一键删除；删除后自动清勾 */
  const [selectedAssetIds, setSelectedAssetIds] = useState<ReadonlySet<string>>(new Set());
  const toggleAssetSelected = (id: string) => {
    setSelectedAssetIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  /**
   * 本集设定图画廊的勾选集合（与上面「我的参考图」那套分开：两片画廊 id 空间不同，
   * 混一个 state 会出现在 A 区勾了、B 区批量条也亮着的鬼影）。
   *
   * 2026-08-23 实测：设定图画廊全页没有一个多选框，唯一的「批量」批的是重出（烧钱），
   * 而用户真正天天要批的是删除与设置。
   */
  const [selectedSheetIds, setSelectedSheetIds] = useState<ReadonlySet<string>>(new Set());
  const toggleSheetSelected = (id: string) => {
    setSelectedSheetIds((prev) => toggleManhuaSheetSelection(prev, id));
  };
  const clearSheetSelection = useCallback(() => setSelectedSheetIds(new Set()), []);
  /**
   * 逐卡展开态：简洁模式下资产卡只留 图/名字/✕/⋯，其余点「⋯」才出。
   * 单卡 11–13 个控件 × 13 张全平铺，是用户说「太复杂跟繁琐」的直接来源。
   */
  const [expandedAssetIds, setExpandedAssetIds] = useState<ReadonlySet<string>>(new Set());
  const [assetPreviewByGroup, setAssetPreviewByGroup] = useState<Record<string, string>>({});
  /**
   * 非简洁模式下用户手动收起的卡。
   *
   * 为什么要单独一个集合：简洁模式的默认态是「收起」，非简洁是「展开」，
   * 同一个 Set 表达不了两种默认下的「用户改过」。分开存，切模式时各记各的，
   * 不会出现「切回去发现全乱了」。
   */
  const [collapsedAssetIds, setCollapsedAssetIds] = useState<ReadonlySet<string>>(new Set());
  const toggleAssetExpanded = (id: string) => {
    const flip = (prev: ReadonlySet<string>) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    };
    // 简洁模式记「谁被展开了」，非简洁模式记「谁被收起了」
    if (compactUi) setExpandedAssetIds(flip);
    else setCollapsedAssetIds(flip);
  };
  /** 待生成虚线卡折条：默认收起（26 张铺满一屏太吵），点「展开补图」再出卡 */
  const [pendingOpenKinds, setPendingOpenKinds] = useState<ReadonlySet<string>>(new Set());
  const [episodeSheetsOpen, setEpisodeSheetsOpen] = useState(false);
  const togglePendingOpen = (kind: string) => {
    setPendingOpenKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };
  /** 简洁模式（默认开）：说明性灰色小字与低频控件收起；「显示说明」随时展开 */
  /**
   * 「我的角色/场景/道具」三栏的展开态。
   *
   * 为什么默认收起：这三栏与上方「本集设定图」展示的是同一批图
   * （设定图生成后会同步进这里），同屏两处看同样的东西，用户得先想「点哪个」——
   * 0823 实测四问第①条不过的直接原因之一。
   * 分工是：上方「本集设定图」= 看本集出了什么；这三栏 = 上传/生成参考图的工具区。
   * 工具区默认收起，用到才展开；已经传过参考图的那一栏保持展开，不替用户收走他在用的东西。
   */
  const [openCustomRefRoles, setOpenCustomRefRoles] = useState<Record<string, boolean>>({});
  const [stockSceneOpen, setStockSceneOpen] = useState(false);
  const [activeAssetRole, setActiveAssetRole] = useState<ManhuaCustomAssetRole>("character");
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const workbenchToolsRef = useRef<HTMLDetailsElement | null>(null);
  const [visibleViewportWidth, setVisibleViewportWidth] = useState<number | null>(null);
  useEffect(() => {
    const updateVisibleWidth = () => {
      const width = window.visualViewport?.width;
      setVisibleViewportWidth(
        width && width < window.innerWidth - 16 ? Math.max(320, Math.floor(width - 32)) : null,
      );
    };
    updateVisibleWidth();
    window.visualViewport?.addEventListener("resize", updateVisibleWidth);
    window.addEventListener("resize", updateVisibleWidth);
    return () => {
      window.visualViewport?.removeEventListener("resize", updateVisibleWidth);
      window.removeEventListener("resize", updateVisibleWidth);
    };
  }, []);
  const [compactUi, setCompactUi] = useState(() => {
    try {
      return window.localStorage.getItem("manhua_compact_ui") !== "0";
    } catch {
      return true;
    }
  });
  const toggleCompactUi = () => {
    setCompactUi((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("manhua_compact_ui", next ? "1" : "0");
      } catch {
        /* 无痕模式没 localStorage 也不影响本次会话 */
      }
      return next;
    });
  };
  // 批量操作只保留仍显示的卡片，切版本或收起分组不留下隐藏勾选。
  useEffect(() => {
    const visible = new Set<string>();
    for (const role of MANHUA_CUSTOM_ASSET_ROLES) {
      if (openCustomRefRoles[role] === false) continue;
      const groups = buildManhuaAssetRoleGroups({ refs: customAssetRefs, assetCanon, role }).groups;
      for (const group of groups) {
        const previewId = resolveManhuaAssetPreviewId(group.refs, assetPreviewByGroup[group.key]);
        for (const ref of group.refs) {
          if (!compactUi || group.kind !== "entity" || ref.reviewStatus === "needs_review" || ref.id === previewId) visible.add(ref.id);
        }
      }
    }
    setSelectedAssetIds(previous => {
      const kept = new Set(Array.from(previous).filter(id => visible.has(id)));
      return kept.size === previous.size ? previous : kept;
    });
  }, [customAssetRefs, assetCanon, compactUi, assetPreviewByGroup, openCustomRefRoles]);

  const [downloadBusy, setDownloadBusy] = useState(false);
  const [fullPromptDrafts, setFullPromptDrafts] = useState<Record<string, string>>({});
  /** 药丸缩略图：对照表只给 id，图得从已挂资产里配 */
  const chipThumbByAssetId = useMemo(() => {
    const out: Record<string, string> = {};
    for (const r of customAssetRefs) {
      const id = String(r?.id || "").trim();
      const url = String(r?.url || "").trim();
      if (id && url) out[id] = url;
    }
    return out;
  }, [customAssetRefs]);
  useEffect(() => {
    setClipPromptReviewOpen(false);
  }, [focusEpisode, topic, seriesTitle]);
  /** 中栏：分镜 | 粗剪；站位与运镜由白模工作台处理。 */
  const [scriptTab, setScriptTab] = useState<"shots" | "edit">("shots");
  /** 每镜机位密码（可点选覆盖推荐） */
  const [shotAngleByIndex, setShotAngleByIndex] = useState<Record<number, ManhuaCameraAngleId>>(
    {},
  );
  /** 粗剪顺序（镜号列表）；空则按分镜序 */
  const [roughShotOrder, setRoughShotOrder] = useState<number[]>([]);
  /** 细剪进出点 */
  const [fineCutByShot, setFineCutByShot] = useState<ManhuaFineCutByShot>({});
  /** 气口建议切点分析中 */
  const [suggestAutoCutsBusy, setSuggestAutoCutsBusy] = useState(false);
  /** 剪辑台字幕轨：开则生成轨数据，默认不烧字 */
  const [editSubtitleEnabled, setEditSubtitleEnabled] = useState(false);
  const bPersistKey = manhuaWorkbenchBPersistKey(topic || seriesTitle || "manhua", focusEpisode);
  useEffect(() => {
    for (const id of Object.keys(clipOutboundGenerationRef.current)) clipOutboundGenerationRef.current[id] += 1;
    setClipOutboundPreview({});
    setClipOutboundPilotById({});
  }, [bPersistKey]);
  /** 只允许把已经完成当前集加载的状态写回该集，避免切集首帧把上一集状态写进新 key。 */
  const [hydratedBPersistKey, setHydratedBPersistKey] = useState<string | null>(null);
  /** 节点画布仅在用户主动进入高级模式时显示，默认聚焦当前镜媒体。 */
  const [canvasDockOpen, setCanvasDockOpen] = useState(false);
  const [shotPreviewMode, setShotPreviewMode] = useState<"still" | "clip">("still");
  /** 胶片多选：直接保存段号；长镜跨段时不能再用重复的原镜号代替段身份。 */
  const [selectedSegmentIndexes, setSelectedSegmentIndexes] = useState<number[]>([]);
  /** 同一原镜跨多个生成段时，保留用户点中的具体段，不强制跳回首段。 */
  const [activeSegmentOverride, setActiveSegmentOverride] = useState<number | null>(null);
  const [activePhaseLocal, setActivePhaseLocal] = useState<WorkflowPhaseId>(() =>
    canRun ? "storyboard" : "outline",
  );
  const activePhase = workflowPhaseProp ?? activePhaseLocal;
  const setActivePhase = (next: WorkflowPhaseId) => {
    if (workflowPhaseProp === undefined) setActivePhaseLocal(next);
    onWorkflowPhaseChange?.(next);
  };

  const episodeIndexes = useMemo(() => {
    const fromBlocks = new Set<number>();
    for (const b of blocks) {
      const ep = getBlockEpisodeIndex(b);
      if (ep) fromBlocks.add(ep);
    }
    const max = Math.max(episodeCount || 1, ...Array.from(fromBlocks), focusEpisode || 1);
    return Array.from({ length: Math.min(Math.max(max, 1), 12) }, (_, i) => i + 1);
  }, [blocks, episodeCount, focusEpisode]);

  const beats = blockByStage(blocks, focusEpisode, "beats");
  const reverse = blockByStage(blocks, focusEpisode, "reverse");
  const episodeClips = useMemo(
    () =>
      queuedManhuaClipBlocks(blocks, focusEpisode, videoModel)
        .sort(
          (a, b) =>
            resolveClipLocalSegmentIndex(a.id, a.prompt, focusEpisode) -
              resolveClipLocalSegmentIndex(b.id, b.prompt, focusEpisode) ||
            a.id.localeCompare(b.id),
        ),
    [blocks, focusEpisode, videoModel],
  );
  const legacyClip = blockByStage(episodeClips, focusEpisode, "clip");
  const editClipBlocks = useMemo(() => Array.from(new Map(
    [...episodeClips, ...(legacyClip ? [legacyClip] : [])].map((block) => [block.id, block]),
  ).values()), [episodeClips, legacyClip]);
  // 仅展示本集已编排提示词中的真实资产 ID，不推断旧成片是否采用了当前图片。
  const assetClipUsage = useMemo(() => {
    const usage = new Map<string, Set<number>>();
    for (const clip of editClipBlocks) {
      const segment = resolveClipLocalSegmentIndex(clip.id, clip.prompt, focusEpisode);
      if (!Number.isInteger(segment) || segment < 1) continue;
      for (const row of parseManhuaAssetImageBindBlock(clip.prompt)) {
        if (!row.id) continue;
        const indexes = usage.get(row.id) ?? new Set<number>();
        indexes.add(segment);
        usage.set(row.id, indexes);
      }
    }
    return usage;
  }, [editClipBlocks, focusEpisode]);
  const story = blockByStage(blocks, focusEpisode, "story");

  // 与静帧展开、成片编排共用真实来源，不能拿待运行模板生成另一套界面骨架。
  const shots: ManhuaWorkbenchShot[] = useMemo(
    () => resolveShotsForEpisodeKeyarts(blocks, focusEpisode),
    [blocks, focusEpisode],
  );
  const visibleShots = useMemo(() => filterManhuaShots(shots, shotSearchQuery), [shots, shotSearchQuery]);
  const shotSourceIsFallback = useMemo(
    () => resolveShotsForEpisodeKeyartsResult(blocks, focusEpisode).isFallback,
    [blocks, focusEpisode],
  );

  const episodeVideoModel =
    String(videoModel || "").trim() ||
    episodeClips[0]?.videoModel ||
    legacyClip?.videoModel ||
    MANHUA_FACTORY_DEFAULT_VIDEO_MODEL;
  // 静帧一律取「这一轮真正会被跑到」的节点：从 mini（18 张）改选 2.5（12 张）后，
  // 超出新段表的静帧只是停放，队列不会跑它们。分母若仍按画布节点数算，成片门禁会卡死在 12/18。
  const episodeKeyartReview = useMemo(() => {
    const queued = new Set(
      queuedManhuaKeyartBlocks(blocks, focusEpisode, episodeVideoModel).map((b) => b.id),
    );
    const current = keyartsForEpisode(blocks, focusEpisode).filter((b) => queued.has(b.id));
    try {
      // 只推导当前锁定状态，不写画布、不提交生成；与真实出片共用段造型编译器。
      const compiled = ensureManhuaFragmentClips(blocks, [], focusEpisode, {
        assetCanon,
        customRefs: consumableManhuaCustomAssetRefsForCanon(customAssetRefs, assetCanon),
        lookRefs: customAssetRefs,
        characterLookSets,
        segmentLookBindings,
        characterSheetUrlById: collectManhuaCharacterSheetUrlById(blocks, assetCanon),
        propImageUrlById: collectManhuaPropImageUrlById(customAssetRefs, assetCanon),
        videoModel: episodeVideoModel,
      });
      const byId = new Map(compiled.blocks.map((block) => [block.id, block]));
      return { blocks: current.map((block) => byId.get(block.id) || block), error: "" };
    } catch (error) {
      // 无法证明选图有效时不能显示已锁定；保留原图，错误就地展示。
      return {
        blocks: current.map((block) => ({ ...block, manhuaKeyartLookState: { required: "invalid" } })),
        error: error instanceof Error ? maskMediaProviderDetails(error.message) : "本段造型参考无法核验，请重新确认选图。",
      };
    }
  }, [blocks, focusEpisode, episodeVideoModel, assetCanon, customAssetRefs, characterLookSets, segmentLookBindings]);
  const episodeKeyarts = episodeKeyartReview.blocks;
  const completedKeyartShots = episodeKeyarts
    .filter((block) => keyartOutputUrl(block))
    .map((block) => resolveKeyartShotIndex(block.id, block.prompt))
    .filter((index) => shots.some((shot) => shot.index === index));
  const completedKeyartShotKey = completedKeyartShots.join(",");
  const keyartFollowRef = useRef({ episode: focusEpisode, seen: completedKeyartShotKey, running: false, enabled: true });
  useEffect(() => {
    const follow = keyartFollowRef.current;
    if (!factoryBusy || activePhase !== "storyboard") {
      keyartFollowRef.current = { episode: focusEpisode, seen: completedKeyartShotKey, running: false, enabled: true };
      return;
    }
    if (!follow.running || follow.episode !== focusEpisode) {
      keyartFollowRef.current = { episode: focusEpisode, seen: completedKeyartShotKey, running: true, enabled: true };
      return;
    }
    const seen = new Set(follow.seen.split(",").filter(Boolean).map(Number));
    const newShot = completedKeyartShots.findLast((index) => !seen.has(index));
    follow.seen = completedKeyartShotKey;
    if (newShot == null || !follow.enabled) return;
    const nextIndex = shots.findIndex((shot) => shot.index === newShot);
    if (nextIndex >= 0) {
      setShotIndex(nextIndex);
      setActiveSegmentOverride(null);
    }
  }, [activePhase, completedKeyartShotKey, factoryBusy, focusEpisode, shots]);
  const staleLookStillCount = episodeKeyarts.filter((block) => !isManhuaWorkbenchKeyartCurrent(block)).length;
  const keyart = episodeKeyarts[0];
  const episodeVideoLabelZh = "视频制作";
  const segments = useMemo(
    () =>
      groupShotsIntoSegments(shots, {
        videoModel: episodeVideoModel,
      }),
    [shots, episodeVideoModel],
  );
  const segmentSelectionIdentity = manhuaSegmentSelectionIdentity(focusEpisode, episodeVideoModel, segments);
  useEffect(() => {
    setSelectedSegmentIndexes([]);
    setActiveSegmentOverride(null);
  }, [segmentSelectionIdentity]);
  /** 导演板上传作用范围：0=本集共用；>0=只作用该段（段级为主、集级兜底） */
  const [boardSegChoice, setBoardSegChoice] = useState(0);
  const shootablePlan = useMemo(
    () =>
      parseManhuaEpisodeSegmentPlanFromMarkdown(
        [
          story?.outputText || story?.prompt || "",
          beats?.outputText || beats?.prompt || "",
          reverse?.outputText || reverse?.prompt || "",
        ].join("\n"),
      ),
    [
      story?.outputText,
      story?.prompt,
      beats?.outputText,
      beats?.prompt,
      reverse?.outputText,
      reverse?.prompt,
    ],
  );

  const visualBrief = useMemo(() => {
    const scriptBlob = [
      story?.outputText || story?.prompt || "",
      reverse?.outputText || reverse?.prompt || "",
      topic || "",
    ]
      .filter(Boolean)
      .join("\n\n");
    return summarizeManhuaVisualBriefForUi(scriptBlob, {
      topic,
      forStage: "key_art",
      maxChars: 900,
    });
  }, [story?.outputText, story?.prompt, reverse?.outputText, reverse?.prompt, topic]);
  const episodeStillCount = episodeKeyarts.filter((b) => keyartOutputUrl(b)).length;
  // 当前原稿真实镜号是唯一分母；旧稿13镜按13，不用段数或已铺节点数猜镜数。
  const currentShotKeyarts = summarizeManhuaCurrentShotKeyarts(shots, episodeKeyarts);
  const currentStillTarget = currentShotKeyarts.target;
  const currentStillPresent = currentShotKeyarts.present;
  const currentStillReady = currentShotKeyarts.ready;
  const expectedStillCount = currentStillTarget;
  const stillsCountReady = currentShotKeyarts.countReady;
  /** 有图仍需垫图改图锁定；版本差异另作建议，缺镜由 countReady 拦截。 */
  const keyartsPixelLocked = currentShotKeyarts.pixelLocked;
  const stillsReadyEnough = !shotSourceIsFallback && stillsCountReady && keyartsPixelLocked && !episodeKeyartReview.error;

  const totalSec = workbenchShotTotalSec(shots, episodeVideoModel);
  /** 本集容量模式与对照：超容量且为 block 模式时，生成入口会在扣费前被拦（runFactory 同源） */
  const segmentCapacityMode = getManhuaSegmentCapacityMode(segmentCapacityModeByEpisode, focusEpisode);
  const segmentCapacityPlan = useMemo(
    () =>
      planManhuaSegmentCapacity({
        shots,
        mode: segmentCapacityMode,
        videoModel: episodeVideoModel,
        lengthTierId: episodeLengthTierId,
        episodeIndex: focusEpisode,
      }),
    [shots, segmentCapacityMode, episodeVideoModel, episodeLengthTierId, focusEpisode],
  );


  const stillIndexSet = useMemo(() => {
    const s = new Set<number>();
    for (const b of episodeKeyarts) {
      if (keyartOutputUrl(b)) s.add(resolveKeyartShotIndex(b.id, b.prompt));
    }
    return s;
  }, [episodeKeyarts]);

  const clipIndexSet = useMemo(() => {
    const s = new Set<number>();
    // 粗剪只能吃真出片的段；垫图进来会被自动切点当成画面
    for (const b of episodeClips) {
      if (clipOutputUrl(b)) s.add(resolveKeyartShotIndex(b.id, b.prompt));
    }
    if (legacyClip && clipOutputUrl(legacyClip)) s.add(1);
    return s;
  }, [episodeClips, legacyClip]);

  const roughClips = useMemo(
    () =>
      buildRoughCutClipsFromShots(shots, {
        stillIndexes: stillIndexSet,
        clipIndexes: clipIndexSet,
        order: roughShotOrder.length ? roughShotOrder : undefined,
      }),
    [shots, stillIndexSet, clipIndexSet, roughShotOrder],
  );

  const editSourceIdentity = JSON.stringify([
    bPersistKey,
    editClipBlocks.map((block) => [block.id, clipOutputUrl(block), block.prompt, block.manhuaEditTrim?.updatedAt]),
    roughClips.map((clip) => [clip.shotIndex, clip.durationSec, clip.order]),
  ]);
  const latestEditSourceIdentity = useRef(editSourceIdentity);
  latestEditSourceIdentity.current = editSourceIdentity;

  const editShotMedia = useMemo(() => {
    return roughClips.map((c) => {
      const shotClip =
        episodeClips.find(
          (b) =>
            resolveClipLocalSegmentIndex(b.id, b.prompt, focusEpisode) ===
            resolveSegmentIndexFromShotIndex(c.shotIndex, segments),
        ) || (resolveSegmentIndexFromShotIndex(c.shotIndex, segments) === 1 ? legacyClip : undefined);
      const shotKeyart =
        episodeKeyarts.find((b) => resolveKeyartShotIndex(b.id, b.prompt) === c.shotIndex) ||
        (c.shotIndex === 1 ? keyart : undefined);
      return {
        shotIndex: c.shotIndex,
        clipBlockId: shotClip?.id,
        keyartBlockId: shotKeyart?.id,
        outputUrl: clipOutputUrl(shotClip),
        quality: shotClip?.manhuaClipQuality ?? null,
      };
    });
  }, [roughClips, episodeClips, episodeKeyarts, legacyClip, keyart, segments]);

  useEffect(() => {
    setHydratedBPersistKey(null);
    const hit = loadManhuaWorkbenchBPersist(bPersistKey);
    // 按集加载只依赖 key；媒体或粗剪变化不得重新加载 localStorage 覆盖用户刚改的值。
    setShotAngleByIndex(hit?.shotAngleByIndex || {});
    setRoughShotOrder(hit?.roughShotOrder || []);
    setFineCutByShot(hit?.fineCutByShot || {});
    setEditSubtitleEnabled(Boolean(hit?.subtitleEnabled));
    setHydratedBPersistKey(bPersistKey);
  }, [bPersistKey]);

  useEffect(() => {
    if (hydratedBPersistKey !== bPersistKey) return;
    const restoredOrder = restoreManhuaRoughShotOrder(
      editClipBlocks
        .flatMap((block) => block.manhuaEditTrim?.shotPieces || []),
      shots.map((shot) => shot.index),
    );
    if (restoredOrder) {
      setRoughShotOrder((previous) => previous.join(",") === restoredOrder.join(",") ? previous : restoredOrder);
    }
    const restoredFromBlocks: ManhuaFineCutByShot = {};
    for (const clipBlock of editClipBlocks) {
      const pieces = clipBlock.manhuaEditTrim?.shotPieces || [];
      if (!pieces.length) continue;
      const localSegment = resolveClipLocalSegmentIndex(
        clipBlock.id,
        clipBlock.prompt,
        focusEpisode,
      );
      const group = segments.find((segment) => segment.index === localSegment)?.shots || [];
      if (!group.length) continue;
      const persistedDurationSec = Number(clipBlock.manhuaEditTrim?.sourceDurationSec) || 0;
      const videoDurationSec =
        persistedDurationSec > 0
          ? persistedDurationSec
          : parseManhuaClipTargetDurationSec(clipBlock.prompt) ||
            Number(segments[localSegment - 1]?.durationSec) ||
            group.reduce((sum, shot) => sum + shot.durationSec, 0);
      Object.assign(
        restoredFromBlocks,
        restoreManhuaFineCutsFromShotPieces({
          videoDurationSec,
          directorPrompt: clipBlock.prompt,
          shots: group.map((shot) => ({
            shotIndex: shot.index,
            durationSec: shot.durationSec,
          })),
          shotPieces: pieces,
        }),
      );
    }
    if (!Object.keys(restoredFromBlocks).length) return;
    // 画布是可恢复真源，只覆盖确实落盘的镜号；其余镜保留当前集本地状态。
    setFineCutByShot((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const [rawShotIndex, trim] of Object.entries(restoredFromBlocks)) {
        const shotIndex = Number(rawShotIndex);
        const before = previous[shotIndex];
        if (before?.inSec === trim.inSec && before?.outSec === trim.outSec) continue;
        next[shotIndex] = trim;
        changed = true;
      }
      return changed ? next : previous;
    });
  }, [
    bPersistKey,
    editClipBlocks,
    episodeClips,
    focusEpisode,
    hydratedBPersistKey,
    legacyClip,
    segments,
    shots,
  ]);

  useEffect(() => {
    if (hydratedBPersistKey !== bPersistKey) return;
    saveManhuaWorkbenchBPersist(bPersistKey, {
      shotAngleByIndex,
      roughShotOrder,
      fineCutByShot,
      subtitleEnabled: editSubtitleEnabled,
    });
  }, [
    bPersistKey,
    hydratedBPersistKey,
    shotAngleByIndex,
    roughShotOrder,
    fineCutByShot,
    editSubtitleEnabled,
  ]);

  const persistClipEdits = useCallback(
    (nextFineCutByShot: ManhuaFineCutByShot, nextOrder?: number[], onlyShotIndex?: number) => {
      if (factoryBusy || suggestAutoCutsBusy || !onApplyClipEditTrims) return false;
      const clipBlocks = editClipBlocks;
      const displayedOrder = roughClips.map((rough) => rough.shotIndex);
      const hasSavedOrder = clipBlocks.some((block) => block.manhuaEditTrim?.shotPieces?.some((piece) => piece.timelineOrder !== undefined));
      const legacyOrderNeedsPersist = !hasSavedOrder && displayedOrder.join(",") !== [...displayedOrder].sort((a, b) => a - b).join(",");
      // 旧面板顺序首次随用户细剪写入时必须整集写回，不能只给当前段盖新序号。
      const targets = onlyShotIndex == null || legacyOrderNeedsPersist ? editShotMedia : editShotMedia.filter((row) => row.shotIndex === onlyShotIndex);
      if (!targets.length || targets.some((row) => !clipBlocks.some((block) => block.id === row.clipBlockId))) {
        toast.message("请先铺出本集成片段，再调整剪辑");
        return false;
      }
      const order = nextOrder || (hasSavedOrder || legacyOrderNeedsPersist ? displayedOrder : undefined);
      const targetIds = new Set(targets.map((row) => row.clipBlockId));
      const updates = clipBlocks.filter((block) => targetIds.has(block.id)).map((clipBlock) => {
        const group = roughClips.filter((rough) => editShotMedia.some(
          (row) => row.shotIndex === rough.shotIndex && row.clipBlockId === clipBlock.id,
        ));
        const localSegment = resolveClipLocalSegmentIndex(clipBlock.id, clipBlock.prompt, focusEpisode);
        const persistedDurationSec = Number(clipBlock.manhuaEditTrim?.sourceDurationSec) || 0;
        // 首段试片沿用已编译的实际目标秒数，不能被原段规划抬高。
        const videoDurationSec = persistedDurationSec > 0 ? persistedDurationSec
          : parseManhuaClipTargetDurationSec(clipBlock.prompt) || Number(segments[localSegment - 1]?.durationSec) ||
            group.reduce((sum, rough) => sum + rough.durationSec, 0);
        const trim = buildManhuaManualClipEditTrim({
          videoDurationSec, directorPrompt: clipBlock.prompt,
          shots: group.map((rough) => ({ shotIndex: rough.shotIndex, durationSec: rough.durationSec })),
          fineCutByShot: nextFineCutByShot,
        });
        return { clipBlockId: clipBlock.id, trim: {
          ...trim,
          shotPieces: order ? stampManhuaTimelineOrder(trim.shotPieces, order) : trim.shotPieces,
          updatedAt: Date.now(),
        } };
      });
      return onApplyClipEditTrims(updates) !== false;
    },
    [
      editShotMedia, editClipBlocks, focusEpisode, onApplyClipEditTrims,
      roughClips, segments, factoryBusy, suggestAutoCutsBusy,
    ],
  );

  const handleFineCutChange = useCallback((shotIndex: number, trim: ManhuaFineCutTrim) => {
    const next = { ...fineCutByShot, [shotIndex]: trim };
    if (!persistClipEdits(next, undefined, shotIndex)) return false;
    setFineCutByShot(next);
    return true;
  }, [fineCutByShot, persistClipEdits]);

  const handleRoughShotReorder = useCallback((requested: number[]) => {
    const order = normalizeManhuaRoughShotOrder(shots.map((shot) => shot.index), requested);
    if (!persistClipEdits(fineCutByShot, order)) return false;
    setRoughShotOrder(order);
    return true;
  }, [shots, fineCutByShot, persistClipEdits]);

  const advisorEditControl = useRef<AdvisorEditControl | null>(null);
  advisorEditControl.current = async (action, signal) => {
    signal.throwIfAborted();
    if (action.episode !== focusEpisode) throw new Error("请先切换到目标集再读取剪辑清单");
    if (action.operation === "inspect") return JSON.stringify({ episode: focusEpisode, shots: roughClips.map(row => ({ shotIndex: row.shotIndex, durationSec: row.durationSec, trim: fineCutByShot[row.shotIndex] })), order: roughShotOrder, transition: manhuaEditTransitionOf(editTransitionByEpisode, focusEpisode), busy: factoryBusy || suggestAutoCutsBusy });
    if (factoryBusy || suggestAutoCutsBusy) throw new Error("剪辑正在处理任务，未改动");
    if (action.operation === "grade" || action.operation === "gradeAdvice" || action.transitionSettings || (action.operation === "transition" && action.transition !== "cut" && action.transition !== "fade")) throw new Error("本集剪辑台只支持直接切换或淡入淡出；调色与溶解、左划请在剪辑方案里设置，未改动");
    if (!window.confirm("确认将本次剪辑建议保存到当前集？原片保留。")) throw new Error("用户未确认剪辑改动");
    signal.throwIfAborted();
    if (action.operation === "reorder") {
      const ids = shots.map(shot => shot.index);
      if (!action.order || action.order.length !== ids.length || new Set(action.order).size !== ids.length || action.order.some(id => !ids.includes(id))) throw new Error("顺序必须包含本集全部镜头且不得重复");
      if (!handleRoughShotReorder(action.order)) throw new Error("镜头顺序未保存");
    } else if (action.operation === "trim") {
      const row = roughClips.find(row => row.shotIndex === action.shotIndex);
      if (!row || action.inSec == null || action.outSec == null || action.inSec % 0.5 || action.outSec % 0.5 || action.outSec - action.inSec < 0.5 || action.outSec > row.durationSec) throw new Error("进出点须在本镜头时长内，步进0.5秒，至少保留0.5秒");
      if (!handleFineCutChange(row.shotIndex, { inSec: action.inSec, outSec: action.outSec })) throw new Error("镜头进出点未保存");
    } else {
      if (!onEditTransitionChange || (action.transition !== "cut" && action.transition !== "fade")) throw new Error("转场保存入口不可用");
      if (onEditTransitionChange(focusEpisode, action.transition) === false) throw new Error("转场未保存");
    }
    return JSON.stringify({ status: "saved", episode: focusEpisode, operation: action.operation });
  };
  useEffect(() => {
    onAdvisorEditControl?.((action, signal) => {
      if (!advisorEditControl.current) throw new Error("剪辑台尚未就绪");
      return advisorEditControl.current(action, signal);
    });
    return () => onAdvisorEditControl?.(null);
  }, [onAdvisorEditControl]);

  const handleSuggestAutoCuts = useCallback(async () => {
    if (suggestAutoCutsBusy || factoryBusy || !onApplyClipEditTrims) return;
    const sourceIdentity = latestEditSourceIdentity.current;
    type CutGroup = {
      videoUrl: string;
      clipBlockId: string;
      directorPrompt: string;
      shots: Array<{ shotIndex: number; durationSec: number }>;
    };
    const groups = new Map<string, CutGroup>();
    for (const media of editShotMedia) {
      const url = String(media.outputUrl || "").trim();
      const clipBlockId = String(media.clipBlockId || "").trim();
      if (!/^https:\/\//i.test(url) || !clipBlockId) continue;
      const rough = roughClips.find((c) => c.shotIndex === media.shotIndex);
      if (!rough) continue;
      const clipBlock =
        episodeClips.find((b) => b.id === clipBlockId) ||
        (legacyClip?.id === clipBlockId ? legacyClip : undefined);
      const g = groups.get(clipBlockId) || {
        videoUrl: url,
        clipBlockId,
        directorPrompt: String(clipBlock?.prompt || ""),
        shots: [],
      };
      g.shots.push({ shotIndex: rough.shotIndex, durationSec: rough.durationSec });
      groups.set(clipBlockId, g);
    }
    if (!groups.size) {
      toast.message("请先生成有声段成片，再建议切点");
      return;
    }
    setSuggestAutoCutsBusy(true);
    toast.message("正在按气口与导戏秒轴分析切点…", {
      description: `${groups.size} 段成片`,
    });
    try {
      const merged: ManhuaFineCutByShot = { ...fineCutByShot };
      const labels: string[] = [];
      const updates: Parameters<NonNullable<typeof onApplyClipEditTrims>>[0] = [];
      const displayedOrder = roughClips.map((rough) => rough.shotIndex);
      const hasSavedOrder = editClipBlocks
        .some((block) => block.manhuaEditTrim?.shotPieces?.some((piece) => piece.timelineOrder !== undefined)) ||
        displayedOrder.join(",") !== [...displayedOrder].sort((a, b) => a - b).join(",");
      for (const g of Array.from(groups.values())) {
        const out = await suggestManhuaClipCuts({
          videoUrl: g.videoUrl,
          shots: [...g.shots].sort((a, b) => a.shotIndex - b.shotIndex),
          directorPrompt: g.directorPrompt,
        });
        const parsed = parseFineCutByShot(out.fineCutByShot);
        for (const [k, trim] of Object.entries(parsed)) {
          merged[Number(k)] = trim;
        }
        if (out.segmentLabelZh) labels.push(out.segmentLabelZh);
        updates.push({ clipBlockId: g.clipBlockId, trim: {
          sourceDurationSec: out.durationSec,
          inSec: out.segmentTrim.inSec,
          outSec: out.segmentTrim.outSec,
          shotPieces: hasSavedOrder ? stampManhuaTimelineOrder(out.shotPieces, roughClips.map((rough) => rough.shotIndex)) : out.shotPieces,
          updatedAt: Date.now(),
        } });
      }
      if (latestEditSourceIdentity.current !== sourceIdentity) {
        toast.message("当前剧集或成片已变化，未用旧分析覆盖新的剪辑");
        return;
      }
      onApplyClipEditTrims(updates);
      setFineCutByShot(merged);
      toast.message("切点已写入并挂到成片", {
        description: labels[0] || `已更新 ${Object.keys(merged).length} 镜 · 合成将按此裁切`,
      });
    } catch (e) {
      toast.message(e instanceof Error ? maskMediaProviderDetails(e.message) : "切点分析失败");
    } finally {
      setSuggestAutoCutsBusy(false);
    }
  }, [
    suggestAutoCutsBusy,
    factoryBusy,
    editShotMedia,
    roughClips,
    fineCutByShot,
    episodeClips,
    legacyClip,
    editClipBlocks,
    onApplyClipEditTrims,
  ]);

  useEffect(() => {
    // 新分镜到来时，为缺失镜号补推荐机位
    setShotAngleByIndex((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const shot of shots) {
        if (next[shot.index]) continue;
        const rec = recommendManhuaCameraAngleFromText(
          `${shot.cameraZh} ${shot.actionZh} ${shot.emotionZh || ""}`,
        );
        next[shot.index] = rec.id;
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [shots]);

  const activeShot = shots[Math.min(shotIndex, Math.max(0, shots.length - 1))] || shots[0];
  /** 当前镜的静帧状态文案：与列表卡共用 manhuaShotKeyartState，不各算一份 */
  const activeShotKeyartStateZh = activeShot
    ? manhuaShotKeyartStateZh(
        manhuaShotKeyartInputOf(
          episodeKeyarts.find((b) => resolveKeyartShotIndex(b.id, b.prompt) === activeShot.index),
        ),
      )
    : "";

  /** 当前镜参数面板（对照图 01 右栏）：三栏模式渲染在右栏，否则跟在镜头清单下面 */
  /**
   * 分镜三栏（README 明写「分镜页固定三栏：镜头清单、主预览、当前镜参数」）。
   * 只在分镜阶段且真有镜头时成立；其余阶段维持原来的「本段挂载资产 / 分镜卡 / 主预览」。
   */
  const activeShotNo = activeShot?.index ?? 1;
  const activeSegNo = resolveManhuaActiveSegmentIndex({
    shotIndex: activeShotNo,
    segments,
    preferredSegmentIndex: activeSegmentOverride,
  });
  const activeSegment = segments.find((s) => s.index === activeSegNo) || segments[0];
  const activeSourceBeat = resolveManhuaSourcePlanBeat(shootablePlan, shots, activeSegment);
  const activeSegmentSourceRevision = activeSegment
    ? buildManhuaAutoSegmentBinding(focusEpisode, activeSegment, episodeVideoModel).revision
    : "";
  const activeSegmentLookBinding = getManhuaSegmentLookBinding(
    segmentLookBindings,
    focusEpisode,
    activeSegNo,
  );
  const activeSegmentLookNeedsReview = Boolean(
    activeSegmentSourceRevision &&
      Object.keys(activeSegmentLookBinding).length > 0 &&
      getManhuaSegmentLookSourceRevision(segmentLookBindings, focusEpisode, activeSegNo) !==
        activeSegmentSourceRevision,
  );
  const advisorShots = useMemo(
    () => resolveManhuaAdvisorShotsFromBlocks({ beats, reverse, story, productionShots: shots }),
    [beats, reverse, story, shots],
  );
  const advisorActiveShot = activeShot
    ? advisorShots.find((shot) => shot.index === activeShot.index) || null
    : null;
  useEffect(() => {
    onAdvisorSelectionChange?.(
      resolveManhuaAdvisorSelection({
        episodeIndex: focusEpisode,
        shot: advisorActiveShot,
        segmentIndex: activeSegNo,
        segments,
      }),
    );
  }, [activeSegNo, advisorActiveShot, focusEpisode, onAdvisorSelectionChange, segments]);
  useEffect(
    () => () => {
      onAdvisorSelectionChange?.(null);
    },
    [onAdvisorSelectionChange],
  );
  // 严格按镜号对齐：禁止用「列表第 N 张」顶替，避免剧本与静帧错位
  const activeKeyart =
    episodeKeyarts.find((b) => resolveKeyartShotIndex(b.id, b.prompt) === activeShotNo);
  const activeClip =
    episodeClips.find(
      (b) => resolveClipLocalSegmentIndex(b.id, b.prompt, focusEpisode) === activeSegNo,
    );
  const handledAudioVoiceClip = useRef("");
  useEffect(() => {
    if (!audioVoiceClipId) { handledAudioVoiceClip.current = ""; return; }
    if (handledAudioVoiceClip.current === audioVoiceClipId || !onUpdateClipAudioStudio) return;
    const target = episodeClips.find(row => row.id === audioVoiceClipId);
    if (!target) return;
    const targetSegment = resolveClipLocalSegmentIndex(target.id, target.prompt, focusEpisode);
    if (!segments.some(segment => segment.index === targetSegment)) return;
    if (activeSegNo !== targetSegment) { setActiveSegmentOverride(targetSegment); return; }
    if (activeClip?.id !== target.id) return;
    handledAudioVoiceClip.current = audioVoiceClipId;
    setActiveSecondaryTool("audio");
    setAudioStudioOpen(true);
    setAudioStudioPhase(activePhase);
  }, [audioVoiceClipId, episodeClips, focusEpisode, segments, activeSegNo, activeClip?.id, activePhase, onUpdateClipAudioStudio]);
  useEffect(() => {
    const tool = activeSecondaryTool || (activePhase === "edit" ? "edit" : null);
    const assetId = tool === "model3d" ? advisorModelAssetId : tool === "world3d" ? advisorWorldAssetId : null;
    onAdvisorStudioChange?.(tool ? { tool, episodeIndex: focusEpisode,
      ...(assetId ? { assetId } : {}),
      ...(activeSegment ? { segmentIndex: activeSegNo } : {}),
      ...(activeClip ? { clipId: activeClip.id } : {}),
    } : null);
  }, [advisorModelAssetId, advisorWorldAssetId, activeSecondaryTool, activePhase, focusEpisode, Boolean(activeSegment), activeSegNo, activeClip?.id, onAdvisorStudioChange]);
  useEffect(() => () => onAdvisorStudioChange?.(null), [onAdvisorStudioChange]);
  const clip = activeClip;
  const clipQuality = clip?.manhuaClipQuality;
  // unverified + 用户已放行 → unverified_waived（持久化只存放行标记，展示层派生）
  const clipQualityEffective = resolveManhuaClipQualityEffectiveStatus(clipQuality);
  const clipVideoUrl = clipOutputUrl(clip);
  const approvedClipUrl =
    clipQuality?.status === "passed" && clipVideoUrl ? clipVideoUrl : undefined;
  // 有成片就播：质检未过/服务暂不可用时仍可看，避免「生成成功却像失败」
  const playableClipUrl = approvedClipUrl || clipVideoUrl;
  const anyKeyartUrl = episodeKeyarts.map(keyartOutputUrl).find(Boolean);
  // 分镜只展示当前镜或当前段的产物，缺图不借其它镜头冒充。
  const focusedClipPreview = activePhase === "storyboard" &&
    Boolean(clipOutputUrl(activeClip)) && (shotPreviewMode === "clip" || !keyartOutputUrl(activeKeyart));
  const previewUrl = activePhase === "storyboard"
    ? focusedClipPreview ? clipOutputUrl(activeClip) : mediaUrl(activeKeyart)
    : playableClipUrl || keyartOutputUrl(activeKeyart) || anyKeyartUrl;
  const previewIsReference = activePhase === "storyboard" && !focusedClipPreview &&
    Boolean(previewUrl) && !keyartOutputUrl(activeKeyart);
  const previewIsVideo = activePhase === "storyboard"
    ? focusedClipPreview
    : Boolean(playableClipUrl);
  // 整集成片只属于粗剪与终审。剧本、资产和分镜阶段不能拿旧整集成片
  // 覆盖当前镜或当前阶段内容，否则用户会误以为正在审阅本镜产物。
  const previewFinalVideoUrl =
    activePhase === "edit" || activePhase === "final" ? finalVideoUrl : undefined;
  const activeShotStillUrl = keyartOutputUrl(activeKeyart);
  const annotateStillUrl = activeShotStillUrl || anyKeyartUrl;
  const previewStillUrl = activePhase === "storyboard" ? activeShotStillUrl : annotateStillUrl;

  const enterCanvasAfterPhaseRef = useRef(false);
  // 切换集或阶段回到媒体预览；同阶段选镜不强制打开或关闭高级模式。
  useEffect(() => {
    setCanvasDockOpen(enterCanvasAfterPhaseRef.current && activePhase === "storyboard");
    enterCanvasAfterPhaseRef.current = false;
  }, [focusEpisode, activePhase]);

  const openCanvasDock = () => { setNarrowWorkbenchColumn("preview"); setCanvasDockOpen(true); };
  const closeCanvasDock = () => setCanvasDockOpen(false);
  // 阿硕 C2：首次进分镜且有静帧 → 自动铺段节点 + 写入垫图锁提示词
  const autoLaidClipLocksRef = useRef(false);
  useEffect(() => {
    if (activePhase !== "storyboard" || episodeStillCount <= 0) return;
    if (autoLaidClipLocksRef.current) return;
    if (!onReviewClipPromptsOnCanvas) return;
    autoLaidClipLocksRef.current = true;
    onReviewClipPromptsOnCanvas({ segmentIndex: activeSegNo, revealCanvas: false });
  }, [activePhase, episodeStillCount, activeSegNo, onReviewClipPromptsOnCanvas]);
  const imageEditSubmitLockRef = useRef(false);
  const [imageEditDraft, setImageEditDraft] = useState<{
    blockId: string;
    prompt: string;
    busy: boolean;
    errorZh: string;
  } | null>(null);
  const focusBlockAndOpenCanvas = (blockId: string) => {
    if (!blockId) return;
    setCanvasDockOpen(true);
    onFocusBlock?.(blockId);
  };
  /** 胶片 / 分镜列表：切镜后立刻把对应静帧或段成片滚入画布并高亮 */
  const selectShotAndFocusCanvas = (shotListIndex: number, preferredSegmentIndex?: number) => {
    if (factoryBusy) keyartFollowRef.current.enabled = false;
    const i = Math.max(0, Math.min(shotListIndex, Math.max(shots.length, 1) - 1));
    setShotIndex(i);
    const shot = shots[i];
    if (!shot) {
      openCanvasDock();
      return;
    }
    const keyart = episodeKeyarts.find(
      (b) => resolveKeyartShotIndex(b.id, b.prompt) === shot.index,
    );
    const shotSegments = resolveSegmentIndexesFromShotIndex(shot.index, segments);
    const segNo = preferredSegmentIndex != null && shotSegments.includes(preferredSegmentIndex)
      ? preferredSegmentIndex
      : shotSegments[0] ?? 1;
    setActiveSegmentOverride(segNo);
    const clipBlock =
      episodeClips.find(
        (b) => resolveClipLocalSegmentIndex(b.id, b.prompt, focusEpisode) === segNo,
      ) || null;
    const focusId = keyart?.id || clipBlock?.id;
    if (focusId) onFocusBlock?.(focusId);
  };

  useEffect(() => { setShotPreviewMode("still"); }, [focusEpisode, activeShotNo, activeSegNo]);

  const showCanvasDock = dockCanvas && canvasDockOpen;

  // runGenerateFragment 定义在门槛文案之后（避免静默 disabled）

  const characters = characterIds
    .map((id) => getManhuaCharacterById(id))
    .filter(Boolean);
  const archetypes = ancientArchetypeIds
    .map((id) => getAncientArchetypeById(id))
    .filter(Boolean);
  const scene = sceneId ? getManhuaSceneTemplate(sceneId) : null;
  const sceneDemos = useMemo(
    () => listManhuaDemoAssetsForSceneTemplate(sceneId).slice(0, 4),
    [sceneId],
  );
  const props = propIds.map((id) => getManhuaDemoAsset(id)).filter(Boolean);
  const shotMount = useMemo(
    () =>
      resolveWorkbenchShotAssetMount({
        actionZh: activeShot?.actionZh,
        cameraZh: activeShot?.cameraZh,
        keyartPrompt: activeKeyart?.prompt,
        characters: characters.map((c) => ({ id: c!.id, nameZh: c!.nameZh })),
        archetypes: archetypes.map((a) => ({ id: a!.id, nameZh: a!.nameZh })),
        props: props.map((p) => ({ id: p!.id, nameZh: p!.nameZh })),
      }),
    [
      activeShot?.actionZh,
      activeShot?.cameraZh,
      activeKeyart?.prompt,
      characterIds.join("|"),
      ancientArchetypeIds.join("|"),
      propIds.join("|"),
    ],
  );
  const mountedCharacterIdSet = useMemo(
    () => new Set(shotMount.characterIds),
    [shotMount.characterIds],
  );
  const mountedArchetypeIdSet = useMemo(
    () => new Set(shotMount.ancientArchetypeIds),
    [shotMount.ancientArchetypeIds],
  );
  const mountedPropIdSet = useMemo(() => new Set(shotMount.propIds), [shotMount.propIds]);
  const mountedCastCount =
    shotMount.characterIds.length + shotMount.ancientArchetypeIds.length;
  const missingFragmentIndexes = useMemo(() => {
    return segments
      .filter((seg) => {
        const segClip =
          episodeClips.find(
            (b) => resolveClipLocalSegmentIndex(b.id, b.prompt, focusEpisode) === seg.index,
          ) || (seg.index === 1 ? legacyClip : undefined);
        // 只认真实产出：垫图不算出片，否则铺完段就显示「段已齐」
        if (segClip?.manhuaGenerationHold) return false;
        const playable = Boolean(clipOutputUrl(segClip));
        const failed = segClip?.manhuaClipQuality?.status === "failed";
        return !playable || failed;
      })
      .map((seg) => seg.index);
  }, [segments, episodeClips, legacyClip, focusEpisode]);
  const segmentClipReviewList = useMemo(() => {
    return segments.map((seg) => {
      const segClip =
        episodeClips.find(
          (b) => resolveClipLocalSegmentIndex(b.id, b.prompt, focusEpisode) === seg.index,
        ) || (seg.index === 1 ? legacyClip : undefined);
      return {
        segmentIndex: seg.index,
        durationSec: resolveManhuaClipDisplayDurationSec(segClip?.prompt, seg.durationSec),
        clip: segClip,
        shotIndexes: seg.shots.map((s) => s.index),
      };
    });
  }, [segments, episodeClips, legacyClip, focusEpisode]);
  const selectedSorted = useMemo(
    () => [...selectedSegmentIndexes].sort((a, b) => a - b),
    [selectedSegmentIndexes],
  );
  /**
   * 底胶片按「段」列：一格 = 一次成片调用。镜留在中栏段内列表。
   * 之前按镜列 13 格却标「片段 01–13」，且每格都挂出片按钮——同段三格点哪个
   * 都入队同一段，13 个按钮实际只有 5 个动作。
   */
  const filmstripSegments = useMemo(() => {
    const list: ManhuaWorkbenchSegment[] = segments.length
      ? segments
      : [{ index: 1, durationSec: 15, shots: [] }];
    return list.map((seg) => {
      const segClip =
        episodeClips.find(
          (b) => resolveClipLocalSegmentIndex(b.id, b.prompt, focusEpisode) === seg.index,
        ) || (seg.index === 1 ? legacyClip : undefined);
      const keyarts = seg.shots.map((s) =>
        episodeKeyarts.find((b) => resolveKeyartShotIndex(b.id, b.prompt) === s.index),
      );
      const withImage = keyarts.filter((b) => Boolean(keyartOutputUrl(b)));
      const beat = resolveManhuaSourcePlanBeat(shootablePlan, shots, seg);
      return {
        index: seg.index,
        durationSec: resolveManhuaClipDisplayDurationSec(segClip?.prompt, seg.durationSec),
        shotIndexes: seg.shots.map((s) => s.index),
        shotCount: seg.shots.length,
        continuation: seg.shots.some((shot) => shot.continuation),
        sourceStartSec: seg.sourceStartSec,
        sourceEndSec: seg.sourceEndSec,
        stillReady: withImage.length,
        // 有图但没走垫图改图 → 不能出成片，需重出该镜静帧
        unlockedCount: withImage.filter((b) => b && !isManhuaKeyartPixelLocked(b)).length,
        clip: segClip,
        // 段封面用段内首张已出静帧；缺图留占位，不挂假图
        thumb: withImage.length ? keyartOutputUrl(withImage[0]) : "",
        firstKeyartId: withImage[0]?.id || keyarts.find(Boolean)?.id || "",
        sceneZh: String(beat?.sceneZh || "").trim(),
      };
    });
  }, [segments, shots, episodeClips, episodeKeyarts, legacyClip, focusEpisode, shootablePlan]);
  /** 勾选数按「段」报，避免显示成镜数（13）让人以为要出 13 条片 */
  const selectedSegmentCount = selectedSegmentIndexes.length;
  /** 段级勾选直接保存段号；同一长镜可连续占两段，不能再用重复镜号折叠。 */
  const toggleSegmentSelected = (segmentIndex: number) => {
    setSelectedSegmentIndexes((prev) =>
      prev.includes(segmentIndex)
        ? prev.filter((index) => index !== segmentIndex)
        : [...prev, segmentIndex],
    );
  };
  /** 点段卡：选中段首镜并把该段成片（或首张静帧）滚进画布 */
  const selectSegmentAndFocusCanvas = (segmentIndex: number, shotIndexes: number[]) => {
    const first = shotIndexes[0];
    if (typeof first !== "number") return;
    const listIndex = shots.findIndex((s) => s.index === first);
    selectShotAndFocusCanvas(listIndex >= 0 ? listIndex : 0, segmentIndex);
  };
  const consumableCustomAssetRefs = useMemo(
    () => consumableManhuaCustomAssetRefsForCanon(customAssetRefs, assetCanon),
    [assetCanon, customAssetRefs],
  );
  const assetGate = useMemo(
    () =>
      evaluateManhuaAssetImageGate({
        characterIds,
        ancientArchetypeIds,
        sceneId,
        artStyleId: activeArtStyleId,
        customRefs: consumableCustomAssetRefs,
        assetCanon,
        episodeIndex: focusEpisode,
        assetBlocks: blocks.filter(
          (b) => b.id.startsWith("charsheet-") || b.id.startsWith("sceneplate-"),
        ),
      }),
    [
      characterIds,
      ancientArchetypeIds,
      sceneId,
      activeArtStyleId,
      consumableCustomAssetRefs,
      assetCanon,
      focusEpisode,
      blocks,
    ],
  );
  const episodeMainScene = useMemo(
    () => resolveEpisodeMainScene(assetCanon, focusEpisode),
    [assetCanon, focusEpisode],
  );
  /** 本集画布设定图 +「我的角色/场景/道具」已勾选图（避免场景墙空着但分栏有图） */
  const episodeSheetGallery = useMemo(() => {
    const items: Array<{
      id: string;
      kind: ManhuaCanonSheetKind;
      labelZh: string;
      url: string;
      anchorId?: string;
      isCurrent?: boolean;
      source: "canvas" | "custom";
    }> = [];
    const seenUrl = new Set<string>();
    for (const b of blocks) {
      const isChar = b.id.startsWith("charsheet-");
      const isScene = b.id.startsWith("sceneplate-");
      const isProp = b.id.startsWith("propsheet-");
      if (!isChar && !isScene && !isProp) continue;
      const url = mediaUrl(b);
      if (!url || seenUrl.has(url)) continue;
      seenUrl.add(url);
      const seedId = b.id
        .replace(/^charsheet-/, "")
        .replace(/^sceneplate-/, "")
        .replace(/^propsheet-/, "");
      const anchor = isChar
        ? assetCanon?.characters.find((c) => c.id === seedId || b.id.includes(c.id))
        : isProp
          ? assetCanon?.props.find((p) => p.id === seedId || b.id.includes(p.id))
          : assetCanon?.locations.find((l) => l.id === seedId || b.id.includes(l.id));
      const labelZh = anchor?.nameZh ||
        (isChar
          ? "角色定妆"
          : isProp
            ? "道具参考"
            : getManhuaSceneTemplate(seedId)?.nameZh || "场景参考");
      items.push({
        id: b.id,
        kind: isChar ? "charsheet" : isProp ? "propsheet" : "sceneplate",
        labelZh,
        url,
        anchorId: anchor?.id,
        source: "canvas",
      });
    }
    for (const ref of customAssetRefs) {
      const url = String(ref.url || "").trim();
      if (!/^https:\/\//i.test(url) || seenUrl.has(url)) continue;
      if (ref.role !== "character" && ref.role !== "scene" && ref.role !== "prop") continue;
      seenUrl.add(url);
      const kind: ManhuaCanonSheetKind =
        ref.role === "scene" ? "sceneplate" : ref.role === "prop" ? "propsheet" : "charsheet";
      const anchors =
        kind === "sceneplate"
          ? assetCanon?.locations || []
          : kind === "propsheet"
            ? assetCanon?.props || []
            : assetCanon?.characters || [];
      const anchor = anchors.find((candidate) => customAssetRefClaimsAnchor(ref, candidate));
      items.push({
        id: `${kind}-custom-${ref.id}`,
        kind,
        labelZh:
          anchor?.nameZh || ref.labelZh ||
          (kind === "sceneplate" ? "场景参考" : kind === "propsheet" ? "道具参考" : "角色定妆"),
        url,
        anchorId: anchor?.id,
        isCurrent: Boolean(
          anchor && (ref.primaryBindings || []).some((binding) => binding.anchorId === anchor.id),
        ),
        source: "custom",
      });
    }
    return items.sort((a, b) => {
      if (a.kind === b.kind) return a.labelZh.localeCompare(b.labelZh, "zh");
      return CANON_SHEET_KIND_ORDER.indexOf(a.kind) - CANON_SHEET_KIND_ORDER.indexOf(b.kind);
    });
  }, [blocks, assetCanon, customAssetRefs]);

  /**
   * 分镜侧栏按“剧本实体”显示，不把同一资产的基础图、编辑版和画布设定块
   * 平铺成三个人物/三件道具。历史版本仍留在资产阶段的版本组里；这里仅展示
   * 当前采用版本，并给出版本数，避免用户误以为需要重复生成。
   */
  const episodeSheetEntityGroups = useMemo(() => {
    const groups = new Map<
      string,
      { key: string; kind: ManhuaCanonSheetKind; labelZh: string; active: (typeof episodeSheetGallery)[number]; items: typeof episodeSheetGallery }
    >();
    for (const item of episodeSheetGallery) {
      const fallbackLabel = item.labelZh
        .replace(/(?:[·\-]?编辑)+$/g, "")
        .replace(/\s+/g, "")
        .toLocaleLowerCase("zh-CN");
      const key = `${item.kind}:${item.anchorId || fallbackLabel || item.id}`;
      const found = groups.get(key);
      if (!found) {
        groups.set(key, { key, kind: item.kind, labelZh: item.labelZh, active: item, items: [item] });
        continue;
      }
      found.items.push(item);
      // 明确采用的版本优先；其次采用用户资产，避免画布旧块盖住后来的编辑版本。
      if (item.isCurrent || (!found.active.isCurrent && item.source === "custom")) found.active = item;
    }
    return Array.from(groups.values()).sort((a, b) => {
      if (a.kind === b.kind) return a.labelZh.localeCompare(b.labelZh, "zh");
      return CANON_SHEET_KIND_ORDER.indexOf(a.kind) - CANON_SHEET_KIND_ORDER.indexOf(b.kind);
    });
  }, [episodeSheetGallery]);

  /**
   * 画廊删除分流：用户自传参考图的画廊 id 是 `<kind>-custom-<refId>`，不在画布块里，
   * 直接喂 onRemoveEpisodeSheet 会静默无效（2026-08-13 用户实锤「X 点了删不掉」）——
   * custom 条目必须走 onRemoveCustomAsset(refId)，画布块条目才走 onRemoveEpisodeSheet。
   */
  const removeEpisodeGalleryItem = useCallback(
    (galleryId: string) => {
      const m = /^(?:charsheet|sceneplate|propsheet)-custom-(.+)$/.exec(galleryId);
      if (m?.[1]) {
        // custom 条目只认参考图删除；没有该回调也不许 fall through 到块删除装样子
        onRemoveCustomAsset?.(m[1]);
        return;
      }
      onRemoveEpisodeSheet?.(galleryId);
    },
    [onRemoveCustomAsset, onRemoveEpisodeSheet],
  );
  /**
   * 批量删除分流。画布块那半**必须一次性交给 onRemoveEpisodeSheets**：
   * 逐个调用会各自基于同一份旧 blocks 计算、后一次覆盖前一次，
   * 结果是报「删除 5 项」只少 1 张（审查 P0 实锤）。
   * 自传参考图那半用的是函数式更新，逐个调是安全的。
   */
  const removeEpisodeGalleryItems = useCallback(
    (galleryIds: readonly string[]) => {
      const customRefIds: string[] = [];
      const blockIds: string[] = [];
      for (const id of galleryIds) {
        const m = /^(?:charsheet|sceneplate|propsheet)-custom-(.+)$/.exec(id);
        if (m?.[1]) customRefIds.push(m[1]);
        else blockIds.push(id);
      }
      customRefIds.forEach((refId) => onRemoveCustomAsset?.(refId));
      if (blockIds.length) {
        if (onRemoveEpisodeSheets) onRemoveEpisodeSheets(blockIds);
        // 没有批量口时只删一张也好过假装删了 N 张：明确只处理第一张
        else if (blockIds.length === 1) onRemoveEpisodeSheet?.(blockIds[0]!);
      }
    },
    [onRemoveCustomAsset, onRemoveEpisodeSheet, onRemoveEpisodeSheets],
  );
  /**
   * 三类设定图各自的剧本锚点全集。
   *
   * 道具必须跟出图计划同一把尺：canon 里可能写了十件，而计划只出前
   * MANHUA_PROP_SHEET_MAX 件符合条件的，按 canon 直数会报「重出 10 张」
   * 而画廊只有 6 张。
   */
  const canonAnchorIdsByKind = useMemo(
    (): Record<ManhuaCanonSheetKind, string[]> => ({
      charsheet: assetCanon?.characters.map((c) => c.id) || [],
      sceneplate: assetCanon?.locations.map((l) => l.id) || [],
      propsheet: (assetCanon?.props || [])
        .filter(shouldSpawnManhuaPropPlate)
        .slice(0, MANHUA_PROP_SHEET_MAX)
        .map((p) => p.id),
    }),
    [assetCanon],
  );
  /**
   * 画廊条目 → 剧本锚点的对照表，供多选/批量重出用。
   * 重出只认剧本锚点：hero 的 charsheet-face-* 也要落回本人，
   * 拿画布块 id 去重出会打空（与单卡「改这张」同一把尺）。
   */
  const sheetSelectionItems = useMemo(
    () =>
      episodeSheetGallery.map((it) => ({
        id: it.id,
        kind: it.kind as string,
        anchorId: canonAnchorIdsByKind[it.kind].find((anchorId) => it.id.includes(anchorId)),
      })),
    [episodeSheetGallery, canonAnchorIdsByKind],
  );
  /**
   * 清幽灵勾：图删掉、或改分类后换了画廊 id，勾必须跟着掉——
   * 否则批量条报「已选 3 项」而实际只剩 1 张，点删除还会去删不存在的 id。
   */
  useEffect(() => {
    setSelectedSheetIds((prev) => {
      if (!prev.size) return prev;
      const next = pruneManhuaSheetSelection(prev, sheetSelectionItems);
      return next.size === prev.size ? prev : next;
    });
  }, [sheetSelectionItems]);
  const selectedSheetCountByKind = useMemo(
    () => countManhuaSheetSelectionByKind(sheetSelectionItems, selectedSheetIds),
    [sheetSelectionItems, selectedSheetIds],
  );
  const sheetBatchRegen = useMemo(
    () => resolveManhuaSheetBatchRegen(sheetSelectionItems, selectedSheetIds),
    [sheetSelectionItems, selectedSheetIds],
  );
  const sheetBatchCustom = useMemo(
    () => resolveManhuaSheetCustomRefIds(sheetSelectionItems, selectedSheetIds),
    [sheetSelectionItems, selectedSheetIds],
  );
  /**
   * 真删得掉的那批：画布块走 onRemoveEpisodeSheet、自传图走 onRemoveCustomAsset，
   * 缺哪个回调就不算数——按钮上报的张数必须是真会消失的张数。
   */
  const deletableSelectedSheetIds = useMemo(
    () =>
      Array.from(selectedSheetIds).filter((id) =>
        isManhuaCustomSheetId(id) ? Boolean(onRemoveCustomAsset) : Boolean(onRemoveEpisodeSheet),
      ),
    [selectedSheetIds, onRemoveCustomAsset, onRemoveEpisodeSheet],
  );
  /**
   * 剧本表里点名、但还没有图的角色/场景/道具。
   *
   * 道具从前不收：那会儿它只并进角色定妆卡的特写格，没有独立出图路径，
   * 列出来是点了没反应的死卡。现在 planManhuaAssetImageSpawns 会出 propsheet-，
   * 占位格点下去真能补图，才敢一起列。
   */
  const pendingSheetAnchors = useMemo(() => {
    if (!assetCanon) return [] as ManhuaPendingSheetAnchor[];
    const hasImage = (
      anchor: ManhuaWriterAssetCanon["characters"][number],
      kind: ManhuaCanonSheetKind,
    ) =>
      episodeSheetGallery.some((g) => g.kind === kind && g.id.includes(anchor.id)) ||
      customAssetRefs.some((r) => {
        const role = kind === "charsheet" ? "character" : kind === "sceneplate" ? "scene" : "prop";
        return r.role === role && /^https:\/\//i.test(String(r.url || "")) && customAssetRefClaimsAnchor(r, anchor);
      });
    const out: ManhuaPendingSheetAnchor[] = [];
    for (const c of assetCanon.characters) {
      if (hasImage(c, "charsheet")) continue;
      out.push({
        anchorId: c.id,
        kind: "charsheet",
        nameZh: c.nameZh,
        lookZh: String(c.lookZh || "").trim(),
      });
    }
    for (const l of assetCanon.locations) {
      if (hasImage(l, "sceneplate")) continue;
      out.push({
        anchorId: l.id,
        kind: "sceneplate",
        nameZh: l.nameZh,
        lookZh: String(l.lookZh || "").trim(),
      });
    }
    /** 与出图计划同一把尺：那边不出的这边也别列，否则又是点不动的死卡 */
    for (const p of (assetCanon.props || [])
      .filter(shouldSpawnManhuaPropPlate)
      .slice(0, MANHUA_PROP_SHEET_MAX)) {
      if (hasImage(p, "propsheet")) continue;
      if (
        customAssetRefs.some(
          (r) =>
            r.role === "prop" &&
            String(r.labelZh || "").trim() === String(p.nameZh || "").trim() &&
            /^https:\/\//i.test(String(r.url || "")),
        )
      ) {
        continue;
      }
      out.push({
        anchorId: p.id,
        kind: "propsheet",
        nameZh: p.nameZh,
        lookZh: String(p.lookZh || "").trim(),
      });
    }
    return out;
  }, [assetCanon, episodeSheetGallery, customAssetRefs]);
  const customSummaryZh = summarizeCustomAssetRefsZh(customAssetRefs);
  /** 编剧主场景优先：有本集主场景名时，勿用题材默认的皇宫大殿库 id 去挂示范锁 */
  const lockSceneId = useMemo(() => {
    if (customAssetRefs.some((r) => r.role === "scene")) return "";
    if (episodeMainScene?.nameZh) return "";
    return sceneId;
  }, [customAssetRefs, episodeMainScene?.nameZh, sceneId]);
  /**
   * 必须与成片链路同源：左栏「本集出场对照」和成片门禁读同一份 registry，
   * 口径分叉会造成「左栏显示已挂图、出片被门禁拦下」的假信号。
   *
   * 原实现有两处分叉：用 mediaUrl() 会把只有垫图（refImageUrl / editFusionUrls）
   * 的定妆卡算成已出图；且没有「脸特写优先、无脸退全身」的定序，同角色两张图时
   * 全凭块顺序后者覆盖前者。
   */
  const characterSheetUrlById = useMemo(
    () => collectManhuaCharacterSheetUrlById(blocks, assetCanon),
    [blocks, assetCanon],
  );
  /** 漏传时 buildManhuaSheetPropSubSlots 会退回拿整张角色定妆卡当道具 path，甚至 logical:// 占位 */
  const propImageUrlById = useMemo(
    () => collectManhuaPropImageUrlById(customAssetRefs, assetCanon),
    [customAssetRefs, assetCanon],
  );
  const resolvedLookSets = useMemo(
    () =>
      ensureDefaultLookSetsForCharacters(
        characterLookSets,
        [
          ...(characterIds || []),
          ...(assetCanon?.characters || []).map((c) => c.id),
        ],
        Object.fromEntries(
          (assetCanon?.characters || []).map((c) => [c.id, c.nameZh]),
        ),
      ),
    [characterLookSets, characterIds, assetCanon],
  );
  const assetOverview = useMemo(() => {
    const kinds = [
      {
        role: "character" as const,
        kind: "charsheet" as const,
        titleZh: "人物",
        anchors: assetCanon?.characters || [],
      },
      {
        role: "scene" as const,
        kind: "sceneplate" as const,
        titleZh: "场景",
        anchors: assetCanon?.locations || [],
      },
      {
        role: "prop" as const,
        kind: "propsheet" as const,
        titleZh: "道具",
        anchors: (assetCanon?.props || []).filter(shouldSpawnManhuaPropPlate).slice(0, MANHUA_PROP_SHEET_MAX),
      },
    ];
    const canonSections = kinds.map((section) => ({
      ...section,
      rows: section.anchors.map((anchor) => {
        const custom = customAssetRefs.some(
          (ref) => ref.role === section.role && /^https:\/\//i.test(String(ref.url || "")) && customAssetRefClaimsAnchor(ref, anchor),
        );
        const blocksForAnchor = blocks.filter((block) =>
          (section.kind === "charsheet"
            ? block.id.startsWith("charsheet-")
            : section.kind === "sceneplate"
              ? block.id.startsWith("sceneplate-")
              : block.id.startsWith("propsheet-")) && block.id.includes(anchor.id),
        );
        // mediaUrl() 会回退垫图；资产就绪只能认真正产出或已认领的参考图。
        const generated = blocksForAnchor.some((block) => Boolean(keyartOutputUrl(block)));
        const status: ManhuaAssetOverviewStatus = blocksForAnchor.some((block) => block.status === "running")
          ? "running"
          : blocksForAnchor.some((block) => block.status === "error" || Boolean(block.error))
            ? "failed"
            : generated || custom
              ? "ready"
              : "pending";
        return { id: anchor.id, label: anchor.nameZh || anchor.id, status };
      }),
    }));
    const persistedLookSetIds = new Set((characterLookSets || []).map((set) => String(set.id || "")).filter(Boolean));
    const savedLookSets = resolvedLookSets.filter((set) => persistedLookSetIds.has(set.id));
    const lookRows = savedLookSets.map((set) => {
      const refId = set.wardrobeRefId || set.lookRefId;
      const ref = customAssetRefs.find((candidate) => candidate.id === refId && candidate.role === "wardrobe");
      const character = assetCanon?.characters.find((candidate) => candidate.id === set.characterId);
      return {
        id: set.id,
        label: `${character?.nameZh || set.characterId} · ${set.labelZh || `造型${set.index}`}`,
        status: ref && /^https:\/\//i.test(String(ref.url || "")) ? "ready" as const : "pending" as const,
      };
    });
    const referencedLookIds = new Set(savedLookSets.flatMap((set) => [set.lookRefId, set.wardrobeRefId].filter(Boolean)));
    for (const ref of customAssetRefs) {
      if (ref.role !== "wardrobe" || !/^https:\/\//i.test(String(ref.url || "")) || referencedLookIds.has(ref.id)) continue;
      lookRows.push({ id: ref.id, label: ref.labelZh || "服装参考", status: "ready" });
    }
    return [...canonSections, {
      role: "wardrobe" as const,
      kind: "lookset" as const,
      titleZh: "造型",
      rows: lookRows,
    }];
  }, [assetCanon, blocks, characterLookSets, customAssetRefs, resolvedLookSets]);
  const assetOverviewCounts = useMemo(() => {
    const rows = assetOverview.flatMap((section) => section.rows);
    return {
      total: rows.length,
      ready: rows.filter((row) => row.status === "ready").length,
      running: rows.filter((row) => row.status === "running").length,
      failed: rows.filter((row) => row.status === "failed").length,
    };
  }, [assetOverview]);
  const assetLockRegistry = useMemo(
    () =>
      buildManhuaAssetLockRegistry({
        characterIds,
        artStyleId: activeArtStyleId,
        sceneId: lockSceneId,
        propIds,
        customRefs: consumableCustomAssetRefs,
        assetCanon,
        characterSheetUrlById,
        propImageUrlById,
        characterLookSets: resolvedLookSets,
        lookRefs: customAssetRefs,
      }),
    [
      characterIds,
      activeArtStyleId,
      lockSceneId,
      propIds,
      consumableCustomAssetRefs,
      assetCanon,
      characterSheetUrlById,
      propImageUrlById,
      resolvedLookSets,
      customAssetRefs,
    ],
  );
  /** 0915 PR-4：本段动作计划 → 白模草案（只取本段镜头；无计划则空） */
  const previsDraftsFromPlan = useMemo(() => {
    if (!manhuaActionPlan) return [];
    const prefix = `ap_shot_e${focusEpisode}_s${activeSegNo}_`;
    const { shots } = splitManhuaActionPlanForPrevis(manhuaActionPlan);
    const links = resolveManhuaPrevisCharacterLinks(manhuaActionPlan.actors,
      selectPrevisCharacterSlots(assetLockRegistry.byRole.character).map(asset => {
        const anchor = assetCanon?.characters.find(character => character.id === (asset.seedLibraryId || asset.id));
        return { ...asset, shape: inferPrevisCharacterShape(anchor?.lookZh) };
      }));
    const aspect = activeClip?.previsStudio?.spec.aspect === "9:16" ? ("9:16" as const) : ("16:9" as const);
    // PR-6：段意图（可拍表）+ 导演包主卡 + 是否有接触事件 → 节奏档；用户在白模区手改的风格档覆盖 tempo.style
    const intentZh = getManhuaSegmentIntentZh(shootablePlan, activeSegNo);
    const cameraStyle = activeClip?.previsStudio?.cameraStyle;
    return shots
      .filter((s) => s.sourceShotId.startsWith(prefix))
      .map((shot) => {
        const hasContact = shot.events.some((e) => e.kind === "attack" || e.kind === "land" || e.kind === "emerge");
        const tempo = resolveManhuaCameraTempo({ intentZh, directionCardId: directionCanon?.mainCardId ?? null, hasContact });
        return manhuaPrevisDraftFromExecutableShot({ plan: manhuaActionPlan, shot, resolvedCamera: null, aspect, links, tempo, cameraStyle, actionRecipeId, dialogueZh: getManhuaSegmentDialogueZh(shootablePlan, activeSegNo) });
      });
  }, [manhuaActionPlan, focusEpisode, activeSegNo, assetLockRegistry.byRole.character, assetCanon, activeClip?.previsStudio?.spec.aspect, activeClip?.previsStudio?.cameraStyle, actionRecipeId, shootablePlan, directionCanon?.mainCardId]);
  const modelStudioCharacters = useMemo(
    () =>
      assetLockRegistry.byRole.character.map((a) => {
        const ref = customAssetRefs.find((r) => r.id === a.id);
        // 0916 绑骨模型来源：锁脸图优先，否则同人物候选图（A-pose 定妆）的就绪模型
        const rig = resolveManhuaRigSource(ref, customAssetRefs);
        return {
          id: a.id,
          labelZh: a.labelZh,
          thumbUrl: ref?.url,
          eligibility: ref ? evaluateManhuaAsset3dEligibility(ref) : { eligible: false, reasonZh: "找不到这张人物参考图", sourceVersion: "" },
          ...(rig.source ? { rigSource: rig.source } : {}),
          ...(rig.options.length ? { rigOptions: rig.options } : {}),
        };
      }),
    [assetLockRegistry.byRole.character, customAssetRefs],
  );
  /** 0916 场景 3D 世界工作台的行：已锁场景 + 场景表氛围句作默认提示词 */
  const worldStudioScenes = useMemo(
    () =>
      assetLockRegistry.byRole.scene.map((a) => {
        const ref = customAssetRefs.find((r) => r.id === a.id);
        const canonHit = (assetCanon?.locations || []).find((l) => l.id === a.seedLibraryId || l.nameZh === a.labelZh);
        return {
          id: a.id,
          labelZh: a.labelZh,
          thumbUrl: ref?.url,
          hintZh: canonHit ? [canonHit.lookZh, canonHit.motiveZh].filter(Boolean).join("，") : undefined,
          eligibility: ref ? evaluateManhuaWorld3dEligibility(ref) : { eligible: false, reasonZh: "找不到这张场景参考图", sourceVersion: "" },
        };
      }),
    [assetLockRegistry.byRole.scene, customAssetRefs, assetCanon],
  );
  /** PR-11：当前段白模站位（草稿允许非法数，只取有限值），给布局可控深度全景 */
  const worldLayoutActors = useMemo((): ManhuaWorldLayoutActor[] | undefined => {
    const actors = activeClip?.previsStudio?.spec.actors;
    if (!actors?.length) return undefined;
    return actors
      .filter((a) => Number.isFinite(a.start[0]) && Number.isFinite(a.start[1]))
      .map((a) => ({ id: a.id, nameZh: a.nameZh, start: [a.start[0], a.start[1]] as const, shape: a.shape }));
  }, [activeClip?.previsStudio?.spec.actors]);
  /** PR-10：只取本段必需 actor，不混入其他段，不伪造站位 */
  /** 0916 本段镜头清单（shotId 与 manhuaActionPlan 同口径，重排不变），供视角图采用面板用 */
  const stageFrameShotOptions = useMemo(
    () =>
      (activeSegment?.shots || []).map((shot, i) => ({
        shotId: manhuaActionPlanShotId(focusEpisode, activeSegNo, shot.index),
        labelZh: `镜${i + 1}`,
      })),
    [activeSegment?.shots, focusEpisode, activeSegNo],
  );
  /** 判采用是否失效的本段当前状态：世界、演员、集段 */
  const stageFrameAdoptContext = useMemo(() => {
    // 场景图版本 → 该场景当前的世界任务号。本剧多个场景，不能只拿「第一个有世界的」去比。
    const currentWorldTaskIdBySourceVersion: Record<string, string> = {};
    for (const r of customAssetRefs) {
      if (r.role !== "scene" || r.world3d?.status !== "succeeded" || !r.world3d.taskId) continue;
      const eligibility = evaluateManhuaWorld3dEligibility(r);
      const version = eligibility.currentWorld3d ? eligibility.sourceVersion : undefined;
      if (version) currentWorldTaskIdBySourceVersion[version] = r.world3d.taskId;
    }
    return {
      episode: focusEpisode,
      segmentIndex: activeSegNo,
      actorIds: (activeClip?.previsStudio?.spec.actors || []).map((a) => a.id),
      currentWorldTaskIdBySourceVersion,
    };
  }, [customAssetRefs, focusEpisode, activeSegNo, activeClip?.previsStudio?.spec.actors]);
  const stageFrameProgress = useMemo(() => {
    const frames = customAssetRefs.filter((ref) => ref.stageFrame?.episode === focusEpisode && ref.stageFrame?.segmentIndex === activeSegNo);
    return {
      saved: frames.length,
      adopted: frames.reduce((count, ref) => count + stageFrameShotOptions.filter((shot) =>
        evaluateManhuaStageFrameAdoption(ref, { ...stageFrameAdoptContext, shotId: shot.shotId }).usable,
      ).length, 0),
    };
  }, [customAssetRefs, focusEpisode, activeSegNo, stageFrameShotOptions, stageFrameAdoptContext]);
  const previsStatusParts = [
    activeClip?.previsStudio?.spec.actors.some(actor => !actor.assetRef && /^打手[甲乙]$/.test(actor.nameZh))
      ? "打手甲乙按独立临时基础人形预演，不建立专属资产" : "",
    activeClip?.previsStudio?.selectedJobId ? "已有采用参考，请核对是否对应当前配置" : "",
    activeClip?.previsStudio?.pending ? "有待查询的渲染任务，请回白模面板查原编号" : "",
    !activeClip?.previsStudio?.selectedJobId && activeClip?.previsStudio?.history.length
      ? `已有 ${activeClip.previsStudio.history.length} 条候选，尚未采用` : "",
  ].filter(Boolean);
  const previsStatusZh = previsStatusParts.join("；") || "尚未渲染或采用";
  const previsStudioCharacters = selectPrevisCharacterSlots(assetLockRegistry.byRole.character).map(a => {
    const ref = customAssetRefs.find(ref => ref.id === a.id);
    const source = resolveManhuaRigSource(ref, customAssetRefs).source;
    const anchor = assetCanon?.characters.find(c => c.id === (a.seedLibraryId || a.id));
    return { id: a.id, label: anchor?.nameZh || a.labelZh, aliasZh: anchor?.aliasZh, tag: a.tag,
      shape: inferPrevisCharacterShape(anchor?.lookZh),
      model: source ? { taskId: source.model.taskId, assetRef: source.refId, ...(typeof source.model.glbHeightM === "number" ? { glbHeightM: source.model.glbHeightM } : {}) } : undefined };
  });
  const openPrevisAdvisor = (requestId?: string, preparedStudio?: NonNullable<CanvasBlock["previsStudio"]>) => {
    if (!activeClip || !onOpenAdvisorPrevis || !onUpdateClipPrevisStudio || factoryBusy || activeClip.status === "running" || activeClip.videoTaskStatus === "queued") return {opened:false,reason:"当前片段未就绪、正在制作或白模入口不可用。"};
    try {
      let studio = preparedStudio || activeClip.previsStudio;
      const currentSource = resolveShotsForEpisodeKeyartsResult(blocks, focusEpisode);
      if (currentSource.isFallback || currentSource.sourceErrors.length) throw new Error(currentSource.sourceErrors.join("；") || "本段尚无真实分镜，不能把默认示例交给动画顾问。");
      const sourceShots = (activeSegment?.shots || []).map(shot => ({ index: shot.index,
        durationSec: shot.durationSec, actionZh: shot.actionZh, cameraZh: shot.cameraZh,
        dialogueZh: shot.dialogueSuppressed ? "无对白" : shot.dialogueZh, soundZh: shot.soundZh }));
      if (!studio) {
        const shots = (activeSegment?.shots || []).map(shot => ({ index: shot.index, durationSec: shot.durationSec, actionZh: shot.actionZh }));
        const durationSec = previsInitialDurationSec(shots, parseManhuaClipTargetDurationSec(activeClip.prompt || ""));
        studio = createAdvisorPrevisStudio({ durationSec, characters: previsStudioCharacters, shots,
          transientCharacterNames: ["打手甲", "打手乙"],
          castZh: resolveManhuaSegmentCastZh({ castZh: activeSourceBeat?.castZh, dialogueZh: activeSourceBeat?.dialogueZh, shots: activeSegment?.shots, registry: assetLockRegistry, assetCanon }) });
      }
      // 每次进入都读取本段当前分镜，防止旧顾问候选沿用已经修改的剧情和秒窗。
      studio = { ...studio, advisorShotSource: buildAdvisorPrevisShotSource(activeClip.id, sourceShots) };
      // 新打开白模顾问先无声预演；在同一会话切换音轨页后返回，保留用户刚选的带声状态。
      if (!advisorOpen || advisorPrevisActiveClipId !== activeClip.id) studio = { ...studio, audioEnabled: false };
      if (studio !== activeClip.previsStudio && onUpdateClipPrevisStudio(activeClip.id, studio) === false) throw new Error("本段白模设置未保存，请重试。原声音与配置保留。");
      onOpenAdvisorPrevis(activeClip.id, requestId);
      return {opened:true};
    } catch (error) { const reason = error instanceof Error ? maskMediaProviderDetails(error.message) : "本段人物读取失败"; toast.error(reason); return {opened:false,reason}; }
  };
  const handledVoicePrevis = useRef("");
  useEffect(() => {
    const request = advisorPrevisRequest;
    if (!request || handledVoicePrevis.current === request.id || request.episode !== focusEpisode || factoryBusy) return;
    if (activeSegNo !== request.segment) { setActiveSegmentOverride(request.segment); return; }
    handledVoicePrevis.current = request.id;
    let result: {opened:boolean;reason?:string} = {opened:false,reason:"目标片段已变化，未建立白模或提交任务。"};
    if (activeClip?.id !== request.clipId) {
      toast.error("目标片段已变化，未建立白模或提交任务。");
    } else if (request.tool === "generative") {
      const targetShot = editShotMedia.find(row => row.clipBlockId === request.clipId)?.shotIndex;
      const targetIndex = shots.findIndex(shot => shot.index === targetShot);
      if (targetIndex < 0) result = { opened: false, reason: "目标片段尚未映射到剪辑镜头，未操作旧片段" };
      else { setShotIndex(targetIndex); setActiveSecondaryTool(null); result = { opened: true }; }
    } else {
      setActiveSecondaryTool("previs"); setPrevisStudioOpen(true);
      // effects inspect only navigates: the legacy advisor opener also changes audioEnabled.
      result = request.tool === "scene" ? { opened: Boolean(activeClip.previsStudio), reason: activeClip.previsStudio ? undefined : "目标片段尚无白模配置" } : openPrevisAdvisor();
    }
    onAdvisorPrevisRequestHandled?.(request.id, result.opened, result.reason);
  }, [advisorPrevisRequest, focusEpisode, activeSegNo, activeClip?.id, factoryBusy, onAdvisorPrevisRequestHandled, editShotMedia, shots]);
  const openSecondaryAdvisor = (tool: ManhuaSecondaryTool) => {
    if (tool === "previs" || tool === "actionTimeline") openPrevisAdvisor();
    else onOpenAdvisor3d?.(activeClip?.id, tool === "world3d" ? advisorWorldAssetId || undefined : undefined, tool === "world3d" ? "world" : tool === "model3d" ? "model" : "general");
  };
  const selectSecondaryTool = (tool: ManhuaSecondaryTool) => {
    toggleSecondaryTool(tool);
    if (advisorOpen) openSecondaryAdvisor(tool);
  };
  useEffect(() => {
    if (!advisorAudioRequest) return;
    if (activeClip?.id === advisorAudioRequest.clipId && activeClip.previsStudio?.scopeId === advisorAudioRequest.scopeId) {
      setActiveSecondaryTool("audio"); setAudioStudioOpen(true); setAudioStudioPhase(activePhase);
    } else toast.error("当前片段已变化，请从目标片段重新打开音轨；未切换或修改其他段。");
    onAdvisorAudioRequestHandled?.(advisorAudioRequest.id);
  }, [advisorAudioRequest, activeClip?.id, activeClip?.previsStudio?.scopeId, activePhase, onAdvisorAudioRequestHandled]);
  const worldStageCharacters = useMemo((): ManhuaStageCharacter[] => {
    const actors = activeClip?.previsStudio?.spec.actors || [];
    // 本段 actor 是必需名单；缺模型仍保留，让加载门禁明确报缺，不能从名单中消失。
    return actors.map((actor): ManhuaStageCharacter => {
      const ref = customAssetRefs.find((r) => r.id === actor.assetRef);
      // 0916：模型来源与绑骨/白模同口径——锁脸图没就绪模型时用同人物候选图（A-pose）的模型；
      // 0929：没有可用模型时一并带出原因（未绑定 / 未建模 / 定妆图换过 / 建模中 / 失败 / 缺预览链接），预览按它说怎么办
      const { glbUrl, issue, glbHeightM } = resolveManhuaStageActorModel(actor.assetRef, customAssetRefs);
      // 2026-12-21：按模型实际尺寸摆人——已绑骨用绑骨身高，其次建模量出的实际高度，都没有才 1.7 米（夹 0.5–3 米）
      const heightM = resolveManhuaModelHeightM(actor.riggedModel?.targetHeight, glbHeightM);
      return {
        id: actor.id,
        assetRef: actor.assetRef,
        labelZh: actor.nameZh && actor.nameZh !== "未命名人物" ? actor.nameZh : ref?.labelZh || actor.id,
        glbUrl,
        heightM,
        ...(issue ? { modelIssue: issue } : {}),
        stagePoint: [actor.start[0], actor.start[1]],
        yawDeg: actor.facingDeg,
      };
    });
  }, [activeClip?.previsStudio?.spec.actors, assetLockRegistry.byRole.character, customAssetRefs]);
  /** 0916 多视角草稿按 ref.id 索引，给 3D 工作台面板 */
  const multiviewDrafts = useMemo(() => {
    const out: Record<string, import("@shared/manhuaMultiview").ManhuaMultiviewDraft | undefined> = {};
    for (const ref of customAssetRefs) if (ref.multiviewDraft) out[ref.id] = ref.multiviewDraft;
    return out;
  }, [customAssetRefs]);
  /** 已绑骨的人：collectPreparedRigProfiles 只认带 model.taskId 的人物（1468 R2 修：原先没传 model 永远为空） */
  const riggedAssetIds = useMemo(
    () => collectPreparedRigProfiles(blocks, manhua3dRigLookupCharacters(modelStudioCharacters)).map((p) => p.assetRef),
    [blocks, modelStudioCharacters],
  );
  // 保留既有显式解锁能力；阶段完成展示只读独立的剧本确认状态。
  const outlineComplete = Boolean(canRun);
  const activePlannedAssets = useMemo(() => {
    const beat = activeSourceBeat;
    const plannedCast = resolveManhuaSegmentCastZh({ castZh: beat?.castZh, dialogueZh: beat?.dialogueZh,
      shots: activeSegment?.shots, registry: assetLockRegistry, assetCanon });
    return resolveManhuaSegmentClipAllowedAssets({
      haystack: (activeSegment?.shots || []).flatMap((shot) => [shot.actionZh, shot.dialogueZh]).filter(Boolean).join("\n"),
      castZh: plannedCast,
      wardrobePropZh: beat?.wardrobePropZh,
      propHaystack: [beat?.wardrobePropZh, beat?.dialogueZh, beat?.performanceZh, ...(activeSegment?.shots || []).flatMap(shot => [shot.actionZh, shot.dialogueZh])].filter(Boolean).join("\n"),
      sceneZh: beat?.sceneZh,
      sceneHaystack: [beat?.performanceZh, beat?.sceneZh, ...(activeSegment?.shots || []).map(shot => shot.actionZh)].filter(Boolean).join("\n"),
      mainSceneId: assetCanon?.episodeMainSceneId[focusEpisode],
      registry: assetLockRegistry,
      assetCanon,
    });
  }, [activeSourceBeat, activeSegment, assetLockRegistry, assetCanon, focusEpisode]);
  const activeLookCharacterIds = activePlannedAssets.characterIds;
  const showCustomAssetSummary = Boolean(assetCanon?.characters.length || assetCanon?.locations.length || assetCanon?.props.length || customAssetRefs.some(ref => ref.role === "character" || ref.role === "scene" || ref.role === "prop"));
  const [summaryImageStates, setSummaryImageStates] = useState<Record<string, "loaded" | "failed">>({});
  const compiledAssetRows = parseManhuaAssetImageBindBlock(activeClip?.prompt);
  const currentAssetSummary = (["character", "scene", "prop"] as const).map(role => {
    const labelZh = role === "character" ? "角色参考" : role === "scene" ? "场景参考" : "道具参考";
    const plannedIds = role === "character" ? activePlannedAssets.characterIds : role === "scene" ? activePlannedAssets.sceneIds : activePlannedAssets.propIds;
    const compiled = compiledAssetRows.filter(row => row.tag.startsWith(role === "character" ? "@角色" : role === "scene" ? "@场景" : "@道具"));
    const ids = Array.from(new Set([...plannedIds, ...compiled.map(row => row.id)]));
    const rows = ids.map(id => {
      const slot = assetLockRegistry.byRole[role].find(item => item.id === id);
      const identity = slot?.seedLibraryId || id;
      const anchor = (role === "character" ? assetCanon?.characters : role === "scene" ? assetCanon?.locations : assetCanon?.props)?.find(item => item.id === identity);
      const path = String(slot?.path || "");
      const prefix = role === "character" ? "charsheet-" : role === "scene" ? "sceneplate-" : "propplate-";
      // 采用路径优先于节点身份：同名节点的新版本不是当前采用图，多版本也不擅自挑选。
      const candidates = blocks.filter(block => !block.archivedFromPreviousScript && block.id.startsWith(prefix) &&
        isBindableAssetPath(path) && mediaUrl(block) === path);
      return { id, label: slot?.labelZh || anchor?.nameZh || compiled.find(row => row.id === id)?.labelZh || id,
        path: isBindableAssetPath(path) ? path : "", planned: plannedIds.includes(id), compiled: compiled.some(row => row.id === id),
        nodeId: candidates.length === 1 ? candidates[0]!.id : undefined };
    });
    return { role, labelZh, rows, plannedCount: plannedIds.length, compiledCount: compiled.length };
  });
  /** 方案 B：剧本确认 + 角色/场景锁定 + 角色图/场景图齐，才可进分镜出片 */
  const assetsComplete = assetGate.ready && !assetScriptStaleHintZh;
  const productionProgress = useMemo((): ManhuaProductionProgress => {
    const segmentCount = segments.length;
    // 原稿自动分段只要求存在真实段；新写作目标段数不能再作为已有稿的硬门禁。
    const segmentPlanReady = segmentCount >= 1;
    const keyartsReady = stillsReadyEnough;
    const cueSheets = segments.map((seg) => ({
      segmentIndex: seg.index,
      beatCount: buildManhuaSecondCueSheet({
        segment: {
          index: seg.index,
          intentZh:
            String(seg.shots.find((s) => s.intentZh)?.intentZh || "").trim() ||
            "让观众感到局势或人物关系变化",
          dialogueZh: seg.shots.find((s) => s.dialogueZh)?.dialogueZh || "",
          performanceZh: seg.shots.find((s) => s.emotionZh)?.emotionZh || "",
          sceneZh: "",
          paletteZh: "",
          castZh: "",
          wardrobePropZh: "",
          lightingCameraZh: seg.shots[0]?.cameraZh || "",
        },
        shots: seg.shots,
        durationSec: seg.durationSec,
      }).length,
    }));
    const cueSheetReady =
      keyartsReady &&
      evaluateManhuaCueSheetReady({ segmentCount, cueSheets });
    return {
      hasTopic: Boolean(String(topic || "").trim()),
      hasScreenplay: outlineComplete,
      assetsLocked: assetsComplete,
      segmentPlanReady,
      keyartsReady,
      cueSheetReady,
      // 完成度判定只认真实产出：mediaUrl 会回退垫图，旧草稿/失败重跑会被当成「已有成片」
      hasClip: episodeClips.some(
        (b) => b.status === "done" && Boolean(clipOutputUrl(b)),
      ),
    };
  }, [
    segments,
    stillsReadyEnough,
    topic,
    outlineComplete,
    assetsComplete,
    episodeClips,
  ]);
  const videoBurnUnlocked = canManhuaBurnVideo(productionProgress);
  const videoBurnHint = videoBurnUnlocked
    ? null
    : !stillsCountReady
      ? "请先出齐本段所需关键静帧（按原镜一镜一张，尾段可少于 3 张）"
      : !keyartsPixelLocked
        ? episodeKeyartReview.error || "关键静帧须垫图改图锁定（改图模式 + 定妆/场景参考图），请核对对应参考图"
        : !productionProgress.keyartsReady
          ? "请先完成垫图改图锁定的关键静帧"
          : "请先确认按秒导戏单（静帧锁定后自动生成）";

  /** 顾问补喂：与左栏待生成卡、出片拦截横幅、3D 状态同源，不另算一份 */
  useEffect(() => {
    if (!onAdvisorSignalsChange) return;
    const count = (kind: ManhuaCanonSheetKind) => pendingSheetAnchors.filter((a) => a.kind === kind).length;
    const characterRefs = customAssetRefs.filter((r) => r.role === "character");
    onAdvisorSignalsChange({
      episodeIndex: focusEpisode,
      plannedSegments: segments.map((segment) => ({
        intentZh: segment.shots.map((shot) => shot.actionZh).filter(Boolean).join("\n"),
        dialogueZh: segment.shots.filter((shot) => !shot.dialogueSuppressed).map((shot) => shot.dialogueZh || "").filter(Boolean).join("\n"),
      })),
      assetGap: formatManhuaAdvisorAssetGapZh({ characters: count("charsheet"), scenes: count("sceneplate"), props: count("propsheet") }),
      keyframeBlock: videoBurnHint || manhuaKeyartVersionAdviceZh(staleLookStillCount),
      pipeline3d: formatManhuaAdvisorPipeline3dZh({
        modelReady: characterRefs.filter((r) => r.model3d?.status === "succeeded").length,
        rigged: riggedAssetIds.length,
        total: characterRefs.length,
        previsSegments: episodeClips.filter((b) => (b.previsStudio?.referenceHistory?.length ?? 0) > 0).length,
      }),
      lockedCharacterNames: assetLockRegistry.byRole.character.map((slot) => String(slot.labelZh || "").trim()).filter(Boolean),
    });
  }, [onAdvisorSignalsChange, focusEpisode, segments, pendingSheetAnchors, customAssetRefs, videoBurnHint, staleLookStillCount, riggedAssetIds, episodeClips, assetLockRegistry.byRole.character]);
  useEffect(() => () => { onAdvisorSignalsChange?.(null); }, [onAdvisorSignalsChange]);

  /** 门槛只用于点击时报错，禁止拿来把按钮静默变灰 */
  const keyartGateHint = explainManhuaKeyartActionGate({
    outlineComplete,
    assetGate,
    assetScriptStaleHintZh,
    factoryBusy,
  });
  const clipGateHint = explainManhuaClipActionGate({
    outlineComplete,
    assetGate,
    assetScriptStaleHintZh,
    factoryBusy,
    videoBurnHintZh: videoBurnHint,
    stillsReadyEnough,
    segmentCastMismatchHintZh,
    segmentNoFaceLockHintZh,
  });
  const fragmentGateHint = keyartGateHint;
  const refuseIfBlocked = (hint: string | null): boolean => {
    if (!hint) return false;
    toast.error("还差一步", { description: hint });
    return true;
  };
  const pilotSubmissionBlocked = Boolean(pilotGate && (
    pilotGate.busy || pilotGate.error || ["submitting", "reconcile_manual", "generated", "approved"].includes(pilotGate.status)
  ));
  /**
   * 审阅提示词（阿硕/OiiOii：有静帧图 → 铺段节点到画布看提示词）。
   * 只卡「有没有图」；垫图锁只拦真正出片，不拦审阅与画布展示。
   */
  const clipPromptReviewUnlocked = episodeStillCount > 0;
  const openClipPromptReview = () => {
    if (episodeStillCount <= 0) {
      toast.error("还差一步", { description: "请先出关键静帧，有图后再审阅提示词" });
      return;
    }
    setActiveSecondaryTool(null);
    setMoreToolsOpen(false);
    if (workbenchToolsRef.current) workbenchToolsRef.current.open = false;
    if (activePhase !== "storyboard") setActivePhase("storyboard");
    setClipPromptReviewOpen(true);
    if (onReviewClipPromptsOnCanvas) {
      // 布局完成后再居中高亮，禁止先 focus 再甩节点到画布底
      onReviewClipPromptsOnCanvas({ segmentIndex: activeSegNo, revealCanvas: false });
    } else {
      onEnsureSegmentClips?.();
      onLayoutReadableChain?.();
      const focusId =
        episodeClips.find(
          (b) => resolveClipLocalSegmentIndex(b.id, b.prompt, focusEpisode) === activeSegNo,
        )?.id ||
        episodeClips[0]?.id ||
        episodeKeyarts.find((b) => keyartOutputUrl(b))?.id ||
        "";
      window.setTimeout(() => {
        if (focusId) focusBlockAndOpenCanvas(focusId);
      }, 160);
    }
    toast.message("已打开当前段视频提示词", { description: "可修改本段文本，并核对真正发送给视频模型的内容；查看不生成视频。" });
  };
  const runGenerateFragment = (segmentIndex = activeSegNo, pilotRun = false) => {
    const row = filmstripSegments.find(segment => segment.index === segmentIndex);
    if (!row?.clip?.id || !onGenerateFragment) {
      toast.error("本段节点未就绪", { description: "请先铺齐本段节点，再核对提示词" });
      return;
    }
    if (fullPromptDrafts[row.clip.id] !== undefined) {
      toast.error("请先保存本段提示词", { description: "未保存的编辑不会用于生成" });
      return;
    }
    if (row.clip.manhuaGenerationHold) {
      toast.message("本段保留，不生成", { description: "原片与音轨保持；不会提交任务" });
      return;
    }
    if (pilotRun && pilotSubmissionBlocked) {
      toast.message("请先核对原试片任务并完成审核，不要重复生成");
      return;
    }
    const rowGate = explainManhuaClipActionGate({
      outlineComplete, assetGate, assetScriptStaleHintZh, factoryBusy,
      videoBurnHintZh: row.unlockedCount ? "本段静帧缺少垫图锁，请核对参考图" : undefined,
      stillsReadyEnough: row.shotCount > 0 && row.stillReady >= row.shotCount,
      segmentCastMismatchHintZh: segmentIndex === activeSegNo ? segmentCastMismatchHintZh : undefined,
      segmentNoFaceLockHintZh: segmentIndex === activeSegNo ? segmentNoFaceLockHintZh : undefined,
    });
    if (refuseIfBlocked(rowGate)) return;
    if (pilotRun && segmentIndex !== 1) {
      toast.message("试片只支持首段");
      return;
    }
    onGenerateFragment({
      shotIndex: segmentIndex,
      pilotRun,
      keyartId: row.firstKeyartId || undefined,
      clipId: row.clip.id,
    });
  };

  const nextCta = useMemo(
    () =>
      resolveManhuaWorkbenchNextCta({
        activePhase,
        outlineComplete,
        assetsComplete,
        episodeSheetCount: episodeSheetGallery.length,
        stillsReadyEnough,
        videoBurnUnlocked,
        hasClip: productionProgress.hasClip,
        factoryBusy: Boolean(factoryBusy),
        factoryProgress,
        writerPackReady: Boolean(writerPackReady),
      }),
    [
      activePhase,
      outlineComplete,
      assetsComplete,
      episodeSheetGallery.length,
      stillsReadyEnough,
      videoBurnUnlocked,
      productionProgress.hasClip,
      factoryBusy,
      factoryProgress,
      writerPackReady,
    ],
  );

  const stageStrip = useMemo(() => {
    const stages = ["story", "bible", "beats", "reverse", "keyart", "clip"] as const;
    return stages.map((stage) => {
      if (stage === "keyart") {
        // 阶段条与出片按钮使用同一逐镜门禁，缺节点不能显示已完成。
        const expected = currentStillTarget;
        const has = stillsReadyEnough;
        return {
          stage,
          label:
            expected > 1
              ? `${MANHUA_FACTORY_STAGE_LABEL_ZH[stage]} ${currentStillPresent}/${expected}`
              : MANHUA_FACTORY_STAGE_LABEL_ZH[stage],
          has,
          blockId: activeKeyart?.id || episodeKeyarts[0]?.id,
        };
      }
      if (stage === "clip") {
        /**
         * 判据与「能不能进成片坞合成」收口到同一个函数。
         *
         * 原来硬写 status === "passed"：没盖到质检报告的段是 undefined，直接判 false。
         * 而质检报告缺失是常态（失败只给第 1 段盖报告、手点重跑不补质检），
         * 于是出现「片子能合成、阶段却永远算不完成、剪辑永远待开始」——
         * 同一个业务判断两处各写一遍，合成那条修了并写了注释，这条没跟着改。
         */
        const has = episodeClips.some(
          (b) =>
            b.status === "done" &&
            manhuaClipQualityAllowsAssemble({
              outputUrl: clipOutputUrl(b),
              quality: b.manhuaClipQuality,
            }),
        );
        return {
          stage,
          label: MANHUA_FACTORY_STAGE_LABEL_ZH[stage],
          has,
          blockId: activeClip?.id || episodeClips[0]?.id || legacyClip?.id,
        };
      }
      const b = blockByStage(blocks, focusEpisode, stage);
      const has = Boolean(b && (b.outputUrl || b.outputUrls?.[0] || (b.outputText || "").trim()));
      return {
        stage,
        label: MANHUA_FACTORY_STAGE_LABEL_ZH[stage],
        has,
        blockId: b?.id,
      };
    });
  }, [
    blocks,
    focusEpisode,
    episodeKeyarts,
    episodeClips,
    activeKeyart?.id,
    activeClip?.id,
    legacyClip?.id,
    currentStillTarget,
    currentStillPresent,
    stillsReadyEnough,
  ]);
  /** 勾选集是 Set：直接进依赖数组不会因元素增减触发重算，取 size */
  const dockSelectedCount = dockSelectedIds?.size ?? 0;

  const storyboardReadyEnough =
    assetsComplete && (shots.length > 0 || Boolean(episodeStillCount));

  /** 分镜栏里的本段挂载资产（定妆/场景/道具），三栏模式下折叠进 details */
  const storyboardCanonAssets = (
    <>
          {CANON_SHEET_SECTIONS.map((sec) => {
            const groups = episodeSheetEntityGroups.filter((x) => x.kind === sec.kind);
            const pending = pendingSheetAnchors.filter((x) => x.kind === sec.kind);
            if (!groups.length && !pending.length) return null;
            return (
              <div key={sec.kind}>
                <div className="text-[10px] font-semibold tracking-wide text-white/40">
                  {sec.titleZh} · {groups.length}
                  {pending.length ? (
                    <span className="ml-1 text-amber-200/75">待出 {pending.length}</span>
                  ) : null}
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {groups.map((group) => {
                    const item = group.active;
                    return (
                    <button
                      key={group.key}
                      type="button"
                      data-manhua-canon-sheet={item.id}
                      data-manhua-canon-entity={group.key}
                      onClick={() => {
                        if (item.id) focusBlockAndOpenCanvas(item.id);
                      }}
                      className="overflow-hidden rounded-lg border border-emerald-300/40 bg-black/40 text-left hover:border-emerald-200/70"
                      title={`定位：${group.labelZh}${group.items.length > 1 ? `（${group.items.length} 个版本）` : ""}`}
                    >
                      <ManhuaAssetImage
                        src={item.url}
                        alt=""
                        className="aspect-square w-full object-cover object-top"
                        loading="lazy"
                      />
                      <div className="truncate px-1 py-0.5 text-[9px] text-white/80">
                        {group.labelZh}
                        {group.items.length > 1 ? ` · ${group.items.length}版` : ""}
                      </div>
                    </button>
                    );
                  })}
                  {pending.map((p) => (
                    <button
                      key={p.anchorId}
                      type="button"
                      data-manhua-pending-anchor={p.anchorId}
                      disabled={!outlineComplete || factoryBusy || !onGenerateCanonAssetSheet}
                      onClick={() => {
                        void onGenerateCanonAssetSheet?.({
                          anchorId: p.anchorId,
                          nameZh: p.nameZh,
                        });
                      }}
                      className="overflow-hidden rounded-lg border border-dashed border-amber-300/45 bg-amber-500/[0.07] text-left hover:bg-amber-500/15 disabled:opacity-40"
                      title={
                        p.lookZh
                          ? `补这一张：${p.nameZh}｜${p.lookZh.slice(0, 60)}`
                          : `补这一张：${p.nameZh}`
                      }
                    >
                      <span className="flex aspect-square w-full items-center justify-center text-[14px] leading-none text-amber-100/80">
                        ＋
                      </span>
                      <div className="truncate px-1 py-0.5 text-[9px] font-semibold text-amber-50/90">
                        {p.nameZh}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
    </>
  );
  /**
   * 紧凑导演卡（对照图 04 的 mvs-director-continuity）：按**当前段正文**判场次类型，
   * 算出此刻真正生效的是主卡还是副卡。线上实测：五类场次副卡下拉常驻顶栏、每个六个选项，
   * 却回答不了用户在分镜阶段真正要问的「这一段用哪张」。
   */
  const activeSegmentSceneType = classifyManhuaDirectionSceneType(
    [activeSegment?.shots.map((shot) => [shot.actionZh, shot.dialogueZh].filter(Boolean).join(" ")).join("\n")].filter(Boolean).join("\n"),
  );
  const directorCardView = buildManhuaDirectorCardView({
    canon: directionCanon,
    sceneType: activeSegmentSceneType,
    stage: "storyboard",
    context: { episodeIndex: focusEpisode, segmentIndex: activeSegNo, shotIndex: activeShot?.index },
    hasSpawnedNodes: blocks.some((b) => b.id.startsWith("story-") || b.id.startsWith("clip-")),
  });
  /**
   * 画布选中的节点是哪一段哪一镜（对照图 02「侧栏显示所选镜头」）。
   * 只读身份：判不出段号就说判不出，不默认当成本段 —— 那会让人以为改对了地方。
   */
  const canvasSelectedBlock = blocks.find((b) => b.id === canvasSelectedBlockId);
  const canvasSelectedIdentity = readManhuaCanvasNodeIdentity({
    blockId: canvasSelectedBlockId,
    prompt: canvasSelectedBlock?.prompt,
    // 选中的节点可能不在本集 blocks 里（跨集选中、节点已删）：此时 find 返回 undefined，
    // 直接喂给 getBlockEpisodeIndex 会当场崩（浏览器夹具抓到：Cannot read properties of undefined）。
    episodeIndex: canvasSelectedBlock ? getBlockEpisodeIndex(canvasSelectedBlock) : undefined,
    segments,
  });
  const canvasSelectedBelongs = manhuaCanvasNodeBelongsToSegment(canvasSelectedIdentity, {
    episode: focusEpisode,
    segmentIndex: activeSegNo,
  });
  const canvasSelectionBlock = canvasSelectedIdentity ? (
    <div
      data-manhua-canvas-selection={canvasSelectedBlockId || ""}
      data-manhua-canvas-selection-belongs={canvasSelectedBelongs}
      className={`mb-2 rounded-lg border p-2 ${
        canvasSelectedBelongs === "other"
          ? "border-amber-300/35 bg-amber-500/[0.08]"
          : "border-white/12 bg-white/[0.03]"
      }`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-[10px] text-white/45">画布选中</span>
        <span className="text-[11px] font-semibold text-white/85">{canvasSelectedIdentity.labelZh}</span>
      </div>
      {canvasSelectedBelongs === "other" ? (
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="text-[9px] leading-4 text-amber-100/85">
            它不属于当前第 {activeSegNo} 段，右边这些参数改的不是它
          </span>
          {canvasSelectedIdentity.segmentIndex && canvasSelectedIdentity.episode === focusEpisode ? (
            <button
              type="button"
              data-manhua-canvas-selection-jump={canvasSelectedIdentity.segmentIndex}
              onClick={() => setActiveSegmentOverride(canvasSelectedIdentity.segmentIndex!)}
              className="rounded border border-amber-300/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-50 hover:bg-amber-500/25"
            >
              切到第 {canvasSelectedIdentity.segmentIndex} 段
            </button>
          ) : null}
        </div>
      ) : canvasSelectedBelongs === "unknown" ? (
        <p className="mt-0.5 text-[9px] leading-4 text-white/40">
          这个节点判不出属于哪一段，右边参数只对当前第 {activeSegNo} 段生效
        </p>
      ) : null}
    </div>
  ) : null;

  /** 导演卡块：当前有效手法 · 来源 · 覆盖理由 · 影响预览 · 连续性提醒 */
  const directorCardBlock = directorCardView ? (
    <div
      data-manhua-director-card
      data-manhua-director-card-source={directorCardView.sourceZh}
      className="mb-2 rounded-lg border border-violet-300/25 bg-violet-500/[0.08] p-2"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-[11px] font-semibold text-violet-50">{directorCardView.effectiveLabelZh}</span>
        <span className="text-[9px] text-violet-100/70">{directorCardView.sourceZh}</span>
        <span className="text-[9px] text-white/35">本段判为{directorCardView.sceneTypeZh}</span>
      </div>
      {directorCardView.overrideReasonZh ? (
        <p className="mt-0.5 text-[9px] leading-4 text-violet-100/70">{directorCardView.overrideReasonZh}</p>
      ) : null}
      <p className="mt-0.5 text-[9px] leading-4 text-white/40">{directorCardView.impactZh}</p>
      {directionCanon && onDirectionOverridesChange ? <ManhuaDirectionOverridePanel canon={directionCanon} context={{ episodeIndex: focusEpisode, segmentIndex: activeSegNo, shotIndex: activeShot?.index }} onChange={onDirectionOverridesChange}/> : null}
      {directorCardView.continuityZh ? (
        <p data-manhua-director-continuity className="mt-0.5 text-[9px] leading-4 text-amber-100/80">
          {directorCardView.continuityZh}
        </p>
      ) : null}
    </div>
  ) : null;
  /**
   * 终审检查清单（对照图 03）：**只用真有证据的信号**，没证据的项写「未检」不写「通过」。
   * 线上现状是没有成片时仍展示一大堆不可执行项（README 原话），这里反过来先说清缺什么。
   */
  const reviewTimeline = buildManhuaEditMultitrack({ roughClips, shots, stillIndexes: stillIndexSet, clipIndexes: clipIndexSet, fineCutByShot, subtitleEnabled: editSubtitleEnabled });
  const reviewClipTimelineSegments = reviewTimeline.tracks.find((track) => track.kind === "v2_clip")?.segments || [];
  const reviewMediaShotCount = reviewClipTimelineSegments.filter((segment) => segment.hasMedia).length;
  const finalReviewChecklist = buildManhuaFinalReviewChecklist({
    plannedSegments: segments.length,
    ...summarizeManhuaFinalSegmentEvidence(segments, episodeClips, focusEpisode),
    keyartTotal: currentStillTarget,
    keyartPixelLocked: currentStillReady,
    finalCutVerified,
    subtitleRequired: Boolean(editSubtitleEnabled || deliveryPackage?.subtitle?.needSubtitles),
    subtitleReady: Boolean(finalSubtitleTimeline?.cues.some((cue) => cue.textZh.trim())),
    finalCutStale: Boolean(finalCutStale),
    hasFinalVideo: Boolean(finalVideoUrl),
  });
  /**
   * 终审两条进度线必须读真实证据，不能把前两步写死成绿色勾。
   * 旧长片存在但当前段素材不齐／已失效时，也不能继续显示“初版生成完成”。
   */
  const finalContentReady = finalReviewChecklist.items.find((item) => item.id === "content")?.state === "pass";
  const finalDraftReady = finalContentReady && Boolean(finalVideoUrl) && !finalCutStale;
  const finalQualityReady = finalDraftReady && finalReviewChecklist.items
    .filter((item) => item.id !== "cut_fresh")
    .every((item) => item.state === "pass" || item.state === "not_required");
  const finalProgressStates = [
    finalContentReady,
    finalDraftReady,
    finalQualityReady,
    finalReviewChecklist.readyForFinal,
    false,
  ];
  const finalCurrentProgressIndex = Math.max(0, finalProgressStates.findIndex((complete) => !complete));
  // 问题时间来自本集原稿分段；定位只切工作区，不发起生成或改变采用状态。
  const finalSegmentIssues = segments.flatMap(segment => {
    const candidates = episodeClips.filter(clip => resolveClipLocalSegmentIndex(clip.id, clip.prompt, focusEpisode) === segment.index);
    const completed = candidates.filter(item => item.status === "done" && clipOutputUrl(item));
    const passed = completed.filter(item => item.manhuaClipQuality?.status === "passed");
    const noVideo = completed.length === 0;
    const qualityPending = !noVideo && passed.length === 0;
    const qualityFailed = qualityPending && completed.some(item => item.manhuaClipQuality?.status === "failed");
    // 与逐段汇总一致，不任取候选；有通过候选时不让另一份失败候选遮住本段证据。
    const dialoguePending = !noVideo && !qualityPending && passed.every(item => item.audioStudio?.cues.some(cue => cue.enabled && cue.kind === "dialogue" && !hasAdoptedManhuaAudio(cue)));
    if (!noVideo && !qualityPending && !dialoguePending) return [];
    return [{ segment, targetAudio: Boolean(dialoguePending), labelZh: noVideo ? "尚无可用成片" : qualityPending ? (qualityFailed ? "画面质检未通过" : "画面尚待质检") : "对白尚未确认采用" }];
  });
  const storyboardThreeColumn = activePhase === "storyboard" && shots.length > 0;
  const shotParamFields = buildManhuaShotParamFields(activeShot);
  let sevenCoreValues: ReturnType<typeof extractManhuaShotSevenCore> = null;
  let sevenCoreReadError = "";
  if (activeShot) {
    try { sevenCoreValues = extractManhuaShotSevenCore(activeClip?.prompt || "", activeShot.index); }
    catch (error) { sevenCoreReadError = error instanceof Error ? maskMediaProviderDetails(error.message) : "七核心内容暂时无法读取"; }
  }
  const shotParamsPanel = activeShot ? (

              <div
                data-manhua-shot-params={activeShot.index}
                className="mt-2 shrink-0 rounded-lg border border-cyan-400/25 bg-cyan-500/[0.06] p-2"
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-[11px] font-semibold text-cyan-50">
                    当前第 {String(activeShot.index).padStart(2, "0")} 镜
                  </span>
                  <span data-manhua-shot-params-status className="text-[10px] text-white/45">
                    {activeShotKeyartStateZh}
                  </span>
                </div>
                {onUpsertShotDialogues ? (
                  <label className="mt-2 block text-xs font-medium text-rose-100/85">
                    当前镜台词 · 可直接修改
                    <UrlMaskedTextarea
                      data-manhua-current-shot-dialogue={activeShot.index}
                      aria-label={`第${activeShot.index}镜台词`}
                      value={activeShot.dialogueZh === MANHUA_DIALOGUE_SILENCE_TOKEN ? "" : activeShot.dialogueZh || ""}
                      placeholder="无对白可留空"
                      maxLength={80}
                      rows={2}
                      onChange={(event) => {
                        const line = event.target.value.slice(0, 80);
                        onUpsertShotDialogues({ [activeShot.index]: line.trim() || MANHUA_DIALOGUE_SILENCE_TOKEN }, activeSegNo, activeSegment?.shots || [], activeSegment?.durationSec || 15);
                      }}
                      className="mt-1 block w-full resize-y rounded-lg border border-rose-300/35 bg-black/25 px-3 py-2 text-sm leading-6 text-white outline-none placeholder:text-white/35 focus:border-rose-200"
                    />
                  </label>
                ) : activeShot.dialogueZh ? (
                  <p className="mt-2 text-sm leading-6 text-rose-100/85">「{activeShot.dialogueZh}」</p>
                ) : null}
                {activeShot.emotionZh || activeShot.microExpressionZh ? (
                  <p className="mt-1 text-xs leading-5 text-rose-100/65">
                    {[activeShot.emotionZh, activeShot.microExpressionZh].filter(Boolean).join(" · ")}
                  </p>
                ) : null}
                {storyboardThreeColumn && onGenerateKeyartShot ? (
                  <div data-manhua-shot-primary-action className="mt-2">
                    {currentStillTarget > 0 && currentStillPresent >= currentStillTarget ? (
                      <p data-manhua-keyarts-complete role="status" className="rounded-lg border border-emerald-300/20 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-100/80">
                        本集静帧已齐 · {currentStillPresent}/{currentStillTarget} 张
                      </p>
                    ) : <>
                    <button type="button" data-manhua-action="generate-missing-keyarts"
                      disabled={Boolean(factoryBusy) || shotSourceIsFallback || !onGenerateAllEpisodeKeyarts || currentStillPresent >= currentStillTarget}
                      onClick={() => runGenerateAllKeyarts()}
                      className="min-h-10 w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">
                      <span data-manhua-action="ashuo-step-generate" data-manhua-keyart-entry="step">
                        补齐本集缺失静帧（{Math.max(0, currentStillTarget - currentStillPresent)}张）
                      </span>
                    </button>
                    <p className="mt-1 text-[11px] text-white/50">按张计费；已出的镜头跳过，提交前会再次确认。</p>
                    </>}
                    <button type="button" data-manhua-action="generate-current-keyart"
                      disabled={Boolean(factoryBusy) || shotSourceIsFallback}
                      onClick={() => runCurrentKeyart()}
                      className="mt-2 rounded-lg border border-white/25 px-3 py-1.5 text-xs text-white/75 hover:bg-white/10 disabled:opacity-40">
                      {activeKeyart?.outputUrl || activeKeyart?.outputUrls?.length ? "重出当前镜静帧" : "生成当前镜静帧"}
                    </button>
                  </div>
                ) : null}
                {onUpsertShotDescriptions ? <ManhuaShotDescriptionEditor
                  key={`${focusEpisode}:${activeShot.index}:${shotParamFields.descriptionZh}`}
                  shotIndex={activeShot.index}
                  description={shotParamFields.descriptionZh}
                  disabled={shotSourceIsFallback || Boolean(factoryBusy)}
                  onApply={(index, description) => onUpsertShotDescriptions({ [index]: description })}
                /> : <div data-manhua-shot-description className="mt-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[9px] text-white/40">画面描述</span>
                    <span className={`text-[9px] tabular-nums ${shotParamFields.overLimit ? "text-rose-200" : "text-white/35"}`}>
                      {shotParamFields.descriptionLen}/{shotParamFields.descriptionLimit}
                    </span>
                  </div>
                  <p className="mt-1 max-h-40 overflow-y-auto rounded-lg bg-black/20 p-2 text-sm leading-6 text-white/80">
                    {shotParamFields.descriptionZh || "本镜还没有画面描述"}
                  </p>
                </div>}
                {/* 对照图 01 右栏四个字段：时长 / 景别 / 机位运动 / 画面描述（0/200） */}
                <dl data-manhua-shot-fields className="mt-3 grid grid-cols-3 gap-2">
                  {(
                    [
                      ["镜头时长", shotParamFields.durationZh],
                      ["景别", shotParamFields.shotSizeZh],
                      ["机位运动", shotParamFields.cameraMoveZh],
                    ] as Array<[string, string]>
                  ).map(([labelZh, valueZh]) => (
                    <div key={labelZh} data-manhua-shot-field={labelZh} className="min-w-0">
                      <dt className="text-xs text-white/55">{labelZh}</dt>
                      <dd
                        className={`mt-1 whitespace-normal break-words text-sm ${
                          valueZh === "未标注" ? "text-amber-100/70" : "text-white/80"
                        }`}
                        title={valueZh}
                      >
                        {valueZh}
                      </dd>
                    </div>
                  ))}
                </dl>
                {shotParamFields.cameraUnparsed && shotParamFields.rawCameraZh ? (
                  <p className="mt-0.5 text-[9px] leading-4 text-white/40">
                    机位原文：{shotParamFields.rawCameraZh}
                  </p>
                ) : null}
                {onUpdateShotTiming && <ManhuaShotTimingEditor key={`${focusEpisode}:${activeShot.index}:${activeShot.durationSec}:${activeShot.segmentBreakBefore}`} shotIndex={activeShot.index} durationSec={activeShot.durationSec} segmentBreakBefore={activeShot.segmentBreakBefore}
                  disabled={shotSourceIsFallback || Boolean(factoryBusy)} onApply={onUpdateShotTiming} />}
                <details data-manhua-shot-advanced className="mt-3 border-t border-white/10 pt-2">
                  <summary className="cursor-pointer text-xs font-semibold text-white/60">专业参数 · 镜位、导演要求与特效</summary>
                  <div className="mt-2 space-y-3">
                <ManhuaDirectorExecutionTable shots={activeSegment?.shots || [activeShot]} />
                {sevenCoreReadError && <p role="alert" className="text-xs text-amber-100">{sevenCoreReadError}，原内容已保留。</p>}
                <ManhuaSevenCoreEditor key={`seven:${focusEpisode}:${activeSegNo}:${activeShot.index}`} shotIndex={activeShot.index}
                  initialValues={sevenCoreValues}
                  disabled={Boolean(sevenCoreReadError) || shotSourceIsFallback || !activeClip || !onUpdateClipPrompt || Boolean(factoryBusy) || activeClip.status === "running" || activeClip.videoTaskStatus === "queued"}
                  onApply={values => {
                    if (shotSourceIsFallback || !activeClip || !onUpdateClipPrompt || factoryBusy || activeClip.status === "running" || activeClip.videoTaskStatus === "queued") throw new Error("当前段暂不能编辑");
                    onUpdateClipPrompt(activeClip.id, upsertManhuaShotSevenCore(activeClip.prompt || "", activeShot.index, values));
                    toast.success(`镜${activeShot.index}导演要求已保存，下次生成本段时采用`);
                  }}
                  onClear={() => {
                    if (shotSourceIsFallback || !activeClip || !onUpdateClipPrompt || factoryBusy || activeClip.status === "running" || activeClip.videoTaskStatus === "queued") throw new Error("当前段暂不能编辑");
                    onUpdateClipPrompt(activeClip.id, clearManhuaShotSevenCore(activeClip.prompt || "", activeShot.index));
                    toast.success(`已清除镜${activeShot.index}的七项自定义要求`);
                  }} />
                <ManhuaVfxPicker key={`${focusEpisode}:${activeSegNo}:${activeShot.index}`} shotIndex={activeShot.index}
                  initialDirection={extractManhuaShotVfx(activeClip?.prompt || "", activeShot.index)}
                  disabled={shotSourceIsFallback || !activeClip || !onUpdateClipPrompt || Boolean(factoryBusy) || activeClip.status === "running" || activeClip.videoTaskStatus === "queued"}
                  onApply={direction => {
                    if (shotSourceIsFallback || !activeClip || !onUpdateClipPrompt || factoryBusy || activeClip.status === "running" || activeClip.videoTaskStatus === "queued") throw new Error("当前段暂不能编辑");
                    onUpdateClipPrompt(activeClip.id, upsertManhuaShotVfx(activeClip.prompt || "", activeShot.index, direction));
                    toast.success(`镜${activeShot.index}特效已保存，下次生成本段时采用`);
                  }} />
                <p className="mh-hint mt-1 text-[9px] leading-4 text-white/35">
                  当前镜参数只改本镜，不动其它镜；保存前后均不会自动出图或扣费。
                </p>
                <div className="mt-1 flex flex-wrap gap-0.5" data-manhua-shot-angles={activeShot.index}>
                  {MANHUA_CAMERA_ANGLE_ORDER.map((id) => {
                    const ang = getManhuaCameraAngle(id)!;
                    const selected = shotAngleByIndex[activeShot.index] === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        data-manhua-shot-angle={id}
                        aria-pressed={selected}
                        title={`${ang.functionZh}｜${ang.whenToUseZh}`}
                        onClick={() => {
                          const next = { ...shotAngleByIndex, [activeShot.index]: id };
                          setShotAngleByIndex(next);
                          onUpsertShotAngles?.(next);
                          toast.message(`镜${activeShot.index} · ${ang.nameZh}`, {
                            description: formatManhuaCameraAngleLine(ang).slice(0, 80),
                          });
                        }}
                        className={`rounded px-1.5 py-0.5 text-[9px] ${
                          selected
                            ? "bg-cyan-500/30 text-cyan-50 ring-1 ring-cyan-400/40"
                            : "bg-white/[0.04] text-white/45 hover:text-white/75"
                        }`}
                      >
                        {ang.nameZh}
                      </button>
                    );
                  })}
                </div>
                  </div>
                </details>
                <details className="mt-3 border-t border-white/10 pt-2">
                  <summary className="cursor-pointer text-xs text-white/55">导演参数与画布关联</summary>
                  {canvasSelectionBlock}
                  {directorCardBlock}
                </details>
              </div>
  ) : null;

  const workflowPhases = useMemo(() => {
    const byStage = new Map(stageStrip.map((item) => [item.stage, item]));
    // 用户可见语义：大纲 → 资产 → 分镜 → 成片 → 终审；内部键保持兼容旧草稿。
    const clipHas = Boolean(byStage.get("clip")?.has);
    const clipDone = episodeClips.filter(
      (b) =>
        b.status === "done" &&
        manhuaClipQualityAllowsAssemble({
          outputUrl: clipOutputUrl(b),
          quality: b.manhuaClipQuality,
        }),
    ).length;
    const clipTotal = Math.max(episodeClips.length, segments.length || 0);

    /**
     * 每格都要能回答「我为什么是这个状态、还差什么」。
     * 只显示「已完成 / 待开始」而不显示缺口，等于把调试成本转嫁给用户 ——
     * 0823 实况：资产标「已完成」而底部准入检查同时显示「尚未选角色」。
     */
    /**
     * 缺口明细升级（0829）：「缺角色 N」→「定妆 x/y」计数、场景分「未选/图未出」
     * 两态、风格包（选填）未填提示。组装逻辑抽在 manhuaPhaseGapText 纯函数里
     * 好测；判据仍全部来自 assetGate，complete 判定表达式原样不动。
     */
    const assetsGapInput = {
      assetsComplete,
      gate: assetGate,
      // 与闸门同一本人数账（characterIds 就是喂给 evaluateManhuaAssetImageGate 的那份）
      castTotal: characterIds.length,
      stylePackMissing: !stylePack,
      scriptStale: Boolean(assetScriptStaleHintZh),
    };
    const assetsGapItems = buildManhuaAssetsGapItems(assetsGapInput);
    const assetsGapZh = buildManhuaAssetsGapZh(assetsGapInput);

    const definitions: Array<{
      id: WorkflowPhaseId;
      label: string;
      complete: boolean;
      gapZh?: string;
      /** 缺口小字里的 [去补→] 微操：只有资产格用得上 */
      gapActions?: Array<{ labelZh: string; anchor: ManhuaAssetsGapAnchor }>;
    }> = [
      {
        id: "outline",
        label: "剧本大纲",
        complete: outlineConfirmed,
        gapZh: outlineConfirmed ? "" : "请先确认剧本大纲",
      },
      {
        id: "assets",
        label: "资产设定",
        complete: assetsComplete,
        gapZh: assetsGapZh,
        gapActions: assetsGapItems
          .filter((i) => i.anchor && i.jumpLabelZh)
          .map((i) => ({ labelZh: i.jumpLabelZh as string, anchor: i.anchor as ManhuaAssetsGapAnchor })),
      },
      {
        /**
         * 原来是「或」：只要有静帧就算分镜完成，哪怕一段成片都没出。
         * 于是用户看到「分镜 ✅」以为能进成片，点进去发现待开始，
         * 而且没有任何提示说还差什么。改成与剪辑同源：至少一段成片可用。
         */
        id: "storyboard",
        label: "分镜",
        complete: clipHas,
        gapZh: clipHas
          ? ""
          : clipTotal
            ? `${shotSourceIsFallback ? "预估" : "可用"}静帧 ${currentStillReady}/${currentStillTarget} · 成片 ${clipDone}/${clipTotal}`
            : "先出静帧再出成片",
      },
      {
        id: "edit",
        label: "成片",
        complete: clipHas && roughClips.length > 0,
        gapZh: clipHas
          ? roughClips.length
            ? ""
            : "本集还没有可排的镜头"
          : "需先出至少 1 段成片",
      },
      {
        /**
         * 第五格：后期三件套（拼接 / BGM / 响度）都做完了，却不在流程条里 ——
         * 用户走到「成片 ✅」就以为到头了，根本不知道还有终审这一步，
         * 于是画布上永远没有长片。闭环的最后一格必须看得见。
         */
        id: "final",
        label: "终审",
        // 产物在也不等于完成：长片是旧料合的就不算过（对照图 08「避免未验即完成」）
        complete: finalReviewChecklist.readyForFinal,
        // 阶段格的缺口直接引用终审检查清单：用户在阶段条就看得到「卡在哪一项」
        gapZh: finalVideoUrl
          ? finalCutStale
            ? finalCutStaleReasonZh || "长片用的是旧料，需重合成"
            : finalReviewChecklist.blockingZh || ""
          : !clipHas
            ? "需先出至少 1 段成片"
            : dockSelectedCount
              ? `已勾选 ${dockSelectedCount} 段 · 待合成`
              : "成片坞未勾选镜头",
      },
    ];
    return definitions.map((phase, index) => ({
      ...phase,
      index: index + 1,
      current: phase.id === activePhase,
    }));
  }, [
    stageStrip,
    outlineConfirmed,
    assetsComplete,
    activePhase,
    episodeStillCount,
    episodeKeyarts.length,
    episodeClips,
    shots.length,
    segments.length,
    roughClips.length,
    assetGate,
    assetScriptStaleHintZh,
    characterIds,
    stylePack,
    finalVideoUrl,
    finalCutStale,
    finalCutStaleReasonZh,
    finalReviewChecklist.blockingZh,
    finalReviewChecklist.readyForFinal,
    dockSelectedCount,
  ]);

  useEffect(() => {
    // 未确认剧本时仍允许进入资产页先上传参考图；分镜、剪辑与付费生成继续受门禁保护。
    if (!outlineComplete && activePhase !== "outline" && activePhase !== "assets") {
      setActivePhase("outline");
    }
  }, [outlineComplete, activePhase]);

  // 不再因资产未齐强制踢回资产页——用横幅 + 点击报错说明，禁止静默挡操作

  const selectPhase = (phase: WorkflowPhaseId) => {
    if ((phase === "storyboard" || phase === "edit") && !outlineComplete) {
      toast.error("还差一步", { description: "请先确认剧本大纲" });
      setActivePhase("outline");
      return;
    }
    if (phase === "assets" && !outlineComplete) {
      toast.message("可以先导入参考图", {
        description: "生成设定图和进入分镜仍需先确认剧本大纲。",
      });
    }
    if (
      (phase === "storyboard" || phase === "edit") &&
      keyartGateHint &&
      activePhase !== phase
    ) {
      // 允许进入分镜查看，但明确告知还缺什么（不强制踢回、不静默）
      toast.message("分镜可看，生成仍有门槛", { description: keyartGateHint });
    }
    if (phase === "edit" && !storyboardReadyEnough) {
      toast.message("请先准备分镜镜头", {
        description: "成片台需要分镜就绪后再进入",
      });
      setActivePhase("storyboard");
      return;
    }
    setActivePhase(phase);
  };

  /**
   * [去补→] 微操：资产格缺口小字里的关键缺项一键跳到资产页对应区块。
   * 资产面板是条件渲染（activePhase === "assets" 才挂载），切页当帧查不到
   * 锚点，得等一拍再滚；风格包面板在简洁模式空包时带 hidden，滚不到就退
   * 而滚到画风选择区，保证点了总有落点、不静默。
   */
  const jumpToAssetsGapAnchor = (anchor: ManhuaAssetsGapAnchor) => {
    if (anchor !== "style") setEpisodeSheetsOpen(true);
    selectPhase("assets");
    window.setTimeout(() => {
      const bySelector = (sel: string) => document.querySelector<HTMLElement>(sel);
      let el =
        anchor === "style"
          ? bySelector("[data-manhua-style-pack-panel]")
          : anchor === "scene"
            ? bySelector('[data-manhua-episode-sheets-kind="sceneplate"]')
            : bySelector('[data-manhua-episode-sheets-kind="charsheet"]');
      if (anchor === "style" && (!el || el.offsetParent === null)) {
        el = bySelector("[data-manhua-art-style-picker]");
      }
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
  };

  /**
   * 「生成全部」双重确认（用户 2026-07-29）：全量生成会按剧本重出全部设定图、清掉旧图，
   * 误点一次就烧一整批积分（曾清掉 18 张）。改成先武装、强制等 5 秒、再点一次才放行。
   */
  const FULL_SPAWN_CONFIRM_MS = 5000;
  const [fullSpawnArmAt, setFullSpawnArmAt] = useState<number | null>(null);
  /**
   * 本集补缺静帧同屏只留一个主入口；当前镜重出另列为单镜操作。
   * 原先工具条 / 阶段底栏 / 分镜面板三处同名按钮会造成误点扣费。裁决在
   * `manhuaKeyartEntry.ts`：阶段主操作优先 → 分镜面板就地补图 → 工具条兜底。
   */
  const keyartEntryState = {
    stageCtaIsKeyart:
      fullSpawnArmAt == null &&
      episodeSheetGallery.length > 0 &&
      assetsComplete &&
      !stillsReadyEnough,
    panelNeedsKeyart: activePhase === "storyboard" && !stillsReadyEnough,
  };
  /** 阻断卡：散落各处的阻断项收成一张，接在唯一主任务条下面 */
  const mainTask = buildManhuaMainTaskState({
    issues: advisorIssues || [],
    phase: activePhase,
    busy: Boolean(factoryBusy),
  });
  const [fullSpawnTick, setFullSpawnTick] = useState(() => Date.now());
  useEffect(() => {
    if (fullSpawnArmAt == null) return;
    const timer = setInterval(() => setFullSpawnTick(Date.now()), 250);
    return () => clearInterval(timer);
  }, [fullSpawnArmAt]);
  const fullSpawnRemainSec =
    fullSpawnArmAt == null
      ? 0
      : Math.max(
          0,
          Math.ceil((fullSpawnArmAt + FULL_SPAWN_CONFIRM_MS - fullSpawnTick) / 1000),
        );

  /**
   * 重出弹框（用户 2026-07-29 定）：点「重出」不再直接烧图，先让用户写清哪里要改进，
   * 再选按描述重画、还是换成公有库里类似的那张。两条路都另外扣积分（1 张 15 / 2 张 20）。
   * 弹框本身就是防误点闸门——不写描述也得多点一次「按描述重画」才会跑。
   */
  const [regenDraft, setRegenDraft] = useState<{
    key: string;
    titleZh: string;
    role: ManhuaCustomAssetRole;
    anchorIds: string[];
    noteZh: string;
    /** 展开「从库里挑一张」的候选墙 */
    picking: boolean;
  } | null>(null);
  /** 点缩略图先放大看清，再决定定位画布还是重出（缩略图 88px 看不出形制对不对） */
  const [sheetPreview, setSheetPreview] = useState<{
    id: string;
    assetRefId?: string;
    url: string;
    labelZh: string;
  } | null>(null);
  // 简洁工厂首屏优先让用户看到可编辑的实体资产卡。缺图数量已经写在总览标题、
  // 阶段缺口和阻断卡里，不再因为“有待生成”强制撑开整面设定图墙；只有正在裁图、
  // 预览或确认重出时才锁定展开，避免把正在操作的内容从页面上收走。
  const episodeSheetsRequired = Boolean(cropTarget || sheetPreview || regenDraft);
  const episodeSheetsVisible = episodeSheetsOpen || episodeSheetsRequired;
  const [autoRigAssetId, setAutoRigAssetId] = useState<string | null>(null);
  const autoRigAsset = customAssetRefs.find(ref => ref.id === autoRigAssetId);
  const autoRigEligibility = autoRigAsset ? evaluateManhuaAsset3dEligibility(autoRigAsset) : undefined;
  const [model3dPreview, setModel3dPreview] = useState<{
    url: string;
    labelZh: string;
  } | null>(null);
  const regenTileCount = regenDraft?.anchorIds.length || 1;
  const openRegenDraft = (opts: {
    key: string;
    titleZh: string;
    role: ManhuaCustomAssetRole;
    anchorIds: string[];
  }) => {
    if (!opts.anchorIds.length || !onRegenerateSheets) return;
    setRegenDraft({ ...opts, noteZh: "", picking: false });
  };
  const submitRegenDraft = (mode: ManhuaAssetRegenMode, libraryImageUrl?: string) => {
    if (!regenDraft || !onRegenerateSheets) return;
    // 不填也能重出：这时就按当下的提示词（含联网核对的形制）重画一版
    const noteZh = normalizeManhuaAssetRegenNoteZh(regenDraft.noteZh);
    const anchorIds = regenDraft.anchorIds;
    setRegenDraft(null);
    void onRegenerateSheets({ anchorIds, noteZh, mode, libraryImageUrl });
  };

  /**
   * Esc 取消勾选：多选态最常见的动作是「我不选了」，
   * 不该逼人把手从键盘挪到底栏去找「取消选择」。
   * 弹层开着时 Esc 归弹层——别把人家的关闭键抢了。
   */
  useEffect(() => {
    if (!selectedSheetIds.size) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (regenDraft || sheetPreview || cropTarget) return;
      clearSheetSelection();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedSheetIds, regenDraft, sheetPreview, cropTarget, clearSheetSelection]);

  const enterStoryboard = () => {
    if (!outlineComplete) {
      toast.error("还差一步", { description: "请先确认剧本大纲" });
      setActivePhase("outline");
      return;
    }
    // 2026-08-10 用户明令：进分镜不得自动触发清图/出图（皆为扣费动作）。
    // 只提示缺什么，由用户在资产设定页显式选择「导 ZIP / 只清旧图 / 付费重出」。
    if (assetScriptStaleHintZh) {
      toast.message("设定图与剧本不符", {
        description: `${assetScriptStaleHintZh}（请先在资产设定处理：导入资产 ZIP、只清旧图，或付费重出）`,
      });
      setActivePhase("assets");
      return;
    }
    if (!assetsComplete) {
      toast.message("资产尚未齐备", {
        description: keyartGateHint || "请先在资产设定导入 ZIP 或手动生成设定图（生成将扣费）",
      });
      setActivePhase("assets");
      return;
    }
    if (refuseIfBlocked(keyartGateHint)) return;
    setActivePhase("storyboard");
  };

  /**
   * 全量生成统一入口：先武装、强制等 5 秒、再点一次才真跑。
   * 两个「生成全部」按钮都走这里，免得留后门。
   */
  const requestFullSpawn = () => {
    if (!outlineComplete) {
      toast.error("还差一步", { description: "请先确认剧本大纲" });
      return;
    }
    if (!assetGate.castLocked || !assetGate.sceneLocked) {
      toast.error("还差一步", {
        description: !assetGate.castLocked
          ? "请先锁定剧本人物"
          : "请先锁定本集主场景",
      });
      return;
    }
    if (!onConfirmAssetsAndPrepareImages) {
      toast.error("当前工程没有接通资产生成入口");
      return;
    }
    if (fullSpawnArmAt == null) {
      setFullSpawnArmAt(Date.now());
      setFullSpawnTick(Date.now());
      toast.message("确认要「全部生成」吗？", {
        description:
          "这会按剧本重出全部设定图、清掉已出的旧图。只想补缺图请点虚线卡或「补齐 N 张」。等 5 秒后再点一次确认。",
      });
      return;
    }
    if (fullSpawnRemainSec > 0) {
      toast.message(`再等 ${fullSpawnRemainSec} 秒`, { description: "确认期未满，防误点" });
      return;
    }
    setFullSpawnArmAt(null);
    void onConfirmAssetsAndPrepareImages();
  };

  const runCurrentKeyart = () => {
    if (factoryBusy || refuseIfBlocked(keyartGateHint)) return;
    if (!activeShot || shotSourceIsFallback || !onGenerateKeyartShot) {
      toast.error("请先选择当前剧本中的有效分镜");
      return;
    }
    onGenerateKeyartShot({ episodeIndex: focusEpisode, shotIndex: activeShot.index, blockId: activeKeyart?.id });
  };
  const currentKeyartLabel = (activeKeyart?.outputUrl || activeKeyart?.outputUrls?.length) ? "重出当前镜静帧" : "生成当前镜静帧";

  const runGenerateAllKeyarts = () => {
    if (refuseIfBlocked(keyartGateHint)) return;
    if (!onGenerateAllEpisodeKeyarts) {
      toast.error("本集批量补图暂不可用，请稍后重试");
      return;
    }
    if (shotSourceIsFallback || currentStillTarget < 2) {
      toast.error("请先确认本集分镜表，再补齐静帧");
      return;
    }
    const missing = Math.max(0, currentStillTarget - currentStillPresent);
    if (missing === 0) {
      toast.message("本集静帧已齐；如需改图，请使用当前镜重出");
      return;
    }
    if (!window.confirm(`第 ${focusEpisode} 集共 ${currentStillTarget} 镜，已出 ${currentStillPresent} 张，本次只补缺失的 ${missing} 张，按张计费；已出的图保留并跳过。确认开始吗？`)) return;
    setActivePhase("storyboard");
    onGenerateAllEpisodeKeyarts();
  };

  const runNextCta = () => {
    if (nextCta.kind === "enter_assets") {
      selectPhase("assets");
      return;
    }
    if (nextCta.kind === "busy") {
      onStopFactory?.();
      return;
    }
    if (nextCta.kind === "confirm_outline") {
      selectPhase(nextCta.targetPhase);
      if (!writerPackReady || !onConfirmOutline) {
        toast.error("还差一步", {
          description: "请先在「编剧」扩写或导入剧本，再确认大纲",
        });
        return;
      }
      onConfirmOutline();
      return;
    }
    if (nextCta.kind === "spawn_sheets") {
      requestFullSpawn();
      return;
    }
    if (nextCta.kind === "enter_storyboard") {
      enterStoryboard();
      return;
    }
    if (nextCta.kind === "generate_keyarts") {
      runGenerateAllKeyarts();
      return;
    }
    if (nextCta.kind === "generate_all_clips") {
      if (refuseIfBlocked(clipGateHint)) return;
      selectPhase("storyboard");
      const idxs =
        missingFragmentIndexes.length > 0
          ? missingFragmentIndexes
          : segments.map((s) => s.index);
      if (idxs.length) onGenerateMissingFragments?.(idxs, segmentSelectionIdentity);
      return;
    }
    if (nextCta.kind === "generate_clip") {
      runGenerateFragment();
      return;
    }
    if (nextCta.kind === "open_edit") {
      selectPhase("edit");
    }
  };


  const promptReviewFocusRef = useRef("");
  useEffect(() => {
    if (!clipPromptReviewOpen) { promptReviewFocusRef.current = ""; return; }
    const row = segmentClipReviewList.find(item => item.segmentIndex === activeSegNo);
    const pilotRun = Boolean(row?.clip?.id && clipOutboundPilotById[row.clip.id]);
    const key = `${bPersistKey}:${activeSegNo}:${row?.clip?.id || ""}:${pilotRun}`;
    if (promptReviewFocusRef.current === key) return;
    promptReviewFocusRef.current = key;
    document.querySelector(`[data-manhua-prompt-segment="${activeSegNo}"]`)?.scrollIntoView({ block: "nearest" });
    if (row?.clip?.id) void loadClipOutboundPreview(row.clip.id, pilotRun);
  }, [clipPromptReviewOpen, segmentClipReviewList, activeSegNo, bPersistKey, clipOutboundPilotById, loadClipOutboundPreview]);

  const clipPromptReviewPanel = (
clipPromptReviewOpen ? (
    <div
      role="region" aria-label="视频提示词"
      data-manhua-clip-prompt-review
      className="m-2 min-h-0 flex-1 space-y-3 overflow-y-auto rounded-lg border border-cyan-400/30 bg-cyan-500/[0.06] p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-semibold text-cyan-50">
          第{focusEpisode}集 · 视频提示词（当前第{activeSegNo}段）
        </div>
        <button
          type="button"
          className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-white/55 hover:bg-white/5"
          onClick={() => setClipPromptReviewOpen(false)}
        >
          收起
        </button>
      </div>
      {segmentClipReviewList.map((row) => (
        <div
          key={`clip-prompt-seg-${row.segmentIndex}`}
          data-manhua-prompt-segment={row.segmentIndex}
          className="rounded-md border border-white/10 bg-black/30 p-1.5"
        >
          <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[9px] text-white/55">
            <span>
              第 {String(row.segmentIndex).padStart(2, "0")} 段 · 约{" "}
              {row.durationSec}s · 镜{" "}
              {row.shotIndexes.map((n) => String(n).padStart(2, "0")).join("/")}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {row.clip?.id && onGenerateSelectedClips ? <label className="flex items-center gap-1">
                <input type="checkbox" aria-label={`选择第 ${row.segmentIndex} 段并发生成`}
                  checked={parallelClipSelection.includes(row.clip.id)} disabled={Boolean(factoryBusy || row.clip.manhuaGenerationHold)}
                  onChange={event => setParallelClipSelection(ids => event.target.checked ? [...ids.filter(id => id !== row.clip!.id), row.clip!.id] : ids.filter(id => id !== row.clip!.id))} />选择并发
              </label> : null}
              {row.clip?.id && onSetClipGenerationHold ? (
                <label className="flex items-center gap-1 text-white/75">
                  <input type="checkbox" aria-label={`第 ${row.segmentIndex} 段保留，不生成`}
                    checked={Boolean(row.clip.manhuaGenerationHold)} disabled={Boolean(factoryBusy)}
                    onChange={event => onSetClipGenerationHold(row.clip!.id, event.target.checked)} />
                  保留本段，不生成
                </label>
              ) : null}
              <button type="button" data-manhua-action="generate-after-prompt-review"
                data-manhua-generate-segment={row.segmentIndex}
                disabled={Boolean(factoryBusy) || Boolean(row.clip?.manhuaGenerationHold) || !row.clip?.id}
                onClick={() => runGenerateFragment(row.segmentIndex)}
                className="rounded border border-cyan-300/40 bg-cyan-500/20 px-2 py-1 text-[10px] font-semibold text-cyan-50 disabled:opacity-40">
                {row.clip?.manhuaGenerationHold ? `第 ${row.segmentIndex} 段已保留` : `确认并生成第 ${row.segmentIndex} 段`}
              </button>
            {row.clip?.id ? (
              <button
                type="button"
                className="text-cyan-100/80 hover:underline"
                onClick={() => focusBlockAndOpenCanvas(row.clip!.id)}
              >
                画布节点
              </button>
            ) : (
              <span className="text-amber-100/70">尚未铺节点</span>
            )}
            </div>
          </div>
          {(() => {
            const p = String(row.clip?.prompt || "");
            const hasPad =
              Boolean(String(row.clip?.refImageUrl || "").trim()) ||
              /【垫图】|【像素垫图锁/.test(p);
            const hasAssetLock = /【资产·Image对照】|【资产】|【资产锁/.test(p);
            const hasDuty = /【参考职责】/.test(p);
            const tags = p.match(/@(?:角色|场景|道具)\d+/g) || [];
            // @引用断链检查：@图NN/@音N/@板N 指到不存在的实体就标红，
            // 出片前一眼可见，绝不静默跳过（shared 解析器同源）
            const atRefMissing = resolveManhuaAtReferences({
              text: p,
              index: buildManhuaAtReferenceIndex({
                registry: assetLockRegistry,
                boardUrlByEpisode: directorBoardMainUrl
                  ? { [focusEpisode]: directorBoardMainUrl }
                  : null,
              }),
              registry: assetLockRegistry,
            }).missing;
            const voiceGate = evaluateManhuaCrossSegmentVoiceGate({
              localSegmentIndex: row.segmentIndex,
              currentPrompt: p,
              episodeSegmentPrompts: episodeVoiceGatePrompts,
              voiceLocks: characterVoiceLocks,
            });
            return (
              <div
                data-manhua-clip-lock-chips={row.segmentIndex}
                className="mb-1 flex flex-wrap gap-1"
              >
                <span
                  className={`rounded px-1 py-px text-[8px] font-semibold ${
                    hasPad
                      ? "bg-emerald-500/25 text-emerald-50"
                      : "bg-red-500/25 text-red-50"
                  }`}
                >
                  {hasPad ? "垫图锁✓" : "垫图锁缺失"}
                </span>
                <span
                  className={`rounded px-1 py-px text-[8px] font-semibold ${
                    hasAssetLock
                      ? "bg-emerald-500/25 text-emerald-50"
                      : "bg-amber-500/20 text-amber-50"
                  }`}
                >
                  {hasAssetLock ? "Image对照✓" : "Image对照缺失"}
                </span>
                {atRefMissing.map((t) => (
                  <span
                    key={`at-missing-${t}`}
                    title={`@${t} 指到的资产不存在（可能已删除或敲错）；出片前请修正或删掉这个引用`}
                    className="rounded bg-red-500/30 px-1 py-px text-[8px] font-semibold text-red-50"
                  >
                    @{t} 断链
                  </span>
                ))}
                <span
                  className={`rounded px-1 py-px text-[8px] font-semibold ${
                    voiceGate.requiredTags.length === 0
                      ? "bg-white/10 text-white/45"
                      : voiceGate.missingTags.length === 0
                        ? "bg-emerald-500/25 text-emerald-50"
                        : "bg-white/10 text-white/45"
                  }`}
                  title={
                    voiceGate.requiredTags.length
                      ? voiceGate.missingTags.length === 0
                        ? `已挂声线：${voiceGate.requiredTags.join("、")}`
                        : voiceGate.messageZh || "声线可选，缺音不挡出片"
                      : "声线可选；初登场常无参考音"
                  }
                >
                  {voiceGate.requiredTags.length === 0
                    ? "声线·可选"
                    : voiceGate.missingTags.length === 0
                      ? "声线已挂"
                      : "声线未挂·不挡"}
                </span>
                <span
                  className={`rounded px-1 py-px text-[8px] font-semibold ${
                    hasDuty
                      ? "bg-emerald-500/25 text-emerald-50"
                      : "bg-white/10 text-white/45"
                  }`}
                >
                  {hasDuty ? "参考职责✓" : "参考职责—"}
                </span>
                {tags.slice(0, 6).map((t) => (
                  <span
                    key={`${row.segmentIndex}-${t}`}
                    className="rounded border border-cyan-400/30 bg-cyan-500/10 px-1 py-px font-mono text-[8px] text-cyan-50/90"
                  >
                    {t}
                  </span>
                ))}
              </div>
            );
          })()}
          {(() => {
            const promptText = normalizeManhuaPromptSeconds(String(row.clip?.prompt || ""));
            return (
              <>
                <p className="mb-1 text-[10px] text-white/60">完整提示词 · 可直接修改并保存本段</p>
                  <div className="space-y-2">
                    <UrlMaskedTextarea aria-label={`第 ${row.segmentIndex} 段完整视频提示词`}
                      data-manhua-full-prompt-editor={row.segmentIndex}
                      disabled={!row.clip?.id || !onSaveFullClipPrompt || Boolean(factoryBusy)}
                      value={fullPromptDrafts[row.clip?.id || ""] ?? promptText}
                      onChange={event => { if (row.clip?.id) setFullPromptDrafts(previous => ({ ...previous, [row.clip!.id]: event.target.value })); }}
                      className="min-h-72 w-full resize-y rounded border border-cyan-400/30 bg-black/40 p-2 text-xs leading-relaxed text-white/90"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" data-manhua-save-prompt={row.segmentIndex}
                        disabled={!row.clip?.id || !onSaveFullClipPrompt || Boolean(factoryBusy) || !String(fullPromptDrafts[row.clip?.id || ""] ?? promptText).trim()}
                        onClick={() => {
                          if (!row.clip?.id || !onSaveFullClipPrompt?.(row.clip.id, fullPromptDrafts[row.clip.id] ?? promptText)) return;
                          setFullPromptDrafts(previous => { const next = { ...previous }; delete next[row.clip!.id]; return next; });
                          clipOutboundGenerationRef.current[row.clip.id] = (clipOutboundGenerationRef.current[row.clip.id] || 0) + 1;
                          setClipOutboundPreview(previous => { const next = { ...previous }; delete next[row.clip!.id]; return next; });
                          toast.message(`第 ${row.segmentIndex} 段全文已保存`, { description: "生成前请重新核对实际发送内容；其他段不变" });
                        }}
                        className="rounded border border-cyan-300/40 bg-cyan-500/20 px-3 py-1 text-xs text-cyan-50">保存本段全文</button>
                      {row.clip?.manhuaPromptEdit ? <button type="button" disabled={Boolean(factoryBusy) || Boolean(row.clip.manhuaGenerationHold)}
                        onClick={() => {
                          if (!onSaveFullClipPrompt?.(row.clip!.id, null)) return;
                          setFullPromptDrafts(previous => { const next = { ...previous }; delete next[row.clip!.id]; return next; });
                          clipOutboundGenerationRef.current[row.clip!.id] = (clipOutboundGenerationRef.current[row.clip!.id] || 0) + 1;
                          setClipOutboundPreview(previous => { const next = { ...previous }; delete next[row.clip!.id]; return next; });
                          onReviewClipPromptsOnCanvas?.({ segmentIndex: row.segmentIndex, revealCanvas: false });
                        }} className="rounded border border-white/15 px-2 py-1 text-[10px] text-white/65">恢复系统稿</button> : null}
                      <span className="text-[10px] text-white/55">{fullPromptDrafts[row.clip?.id || ""] !== undefined ? "有未保存的修改" : row.clip?.manhuaPromptEdit ? "使用已保存的全文稿" : "可编辑整段内容，保存后生效"}</span>
                    </div>
                  </div>

              </>
            );
          })()}
          {(() => {
            const advice = manhuaKeyartVersionAdviceZh(episodeKeyarts.filter(b => row.shotIndexes.includes(resolveKeyartShotIndex(b.id, b.prompt)) && !isManhuaWorkbenchKeyartCurrent(b)).length);
            return advice ? <p role="status" className="mt-1 text-[10px] text-amber-200">{advice}</p> : null;
          })()}
          {onPreviewClipOutbound && row.clip?.id ? (
            (() => {
              const blockId = row.clip.id;
              const preview = clipOutboundPreview[blockId];
              const previewConfirmed = preview?.state === "ready" && Boolean(outboundConfirmedAtByBlock?.[blockId])
                && outboundConfirmedSnapshotByBlock?.[blockId] === preview.snapshotId;
              return (
                <div
                  data-manhua-clip-outbound={row.segmentIndex}
                  className="mt-1.5 rounded border border-white/10 bg-black/25 p-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[9px] font-semibold text-white/60">
                      实际发送内容
                    </span>
                    <div className="flex items-center gap-1">
                      {row.clip.manhuaSegmentRefs?.previs && (row.clip.seedance25RefVideoUrls?.length || row.clip.refVideoUrl) && onUseOnlyBoundPrevis ? (
                        <button type="button" disabled={Boolean(factoryBusy) || row.clip.status === "running" || row.clip.videoTaskStatus === "queued"}
                          onClick={() => {
                            if (!onUseOnlyBoundPrevis(blockId)) return;
                            clipOutboundGenerationRef.current[blockId] = (clipOutboundGenerationRef.current[blockId] || 0) + 1;
                            setClipOutboundPreview(prev => { const next = { ...prev }; delete next[blockId]; return next; });
                            toast.message("已仅保留当前绑定白模，请重新核对发送内容");
                          }} className="rounded border border-cyan-300/40 px-2 py-1 text-[10px] text-cyan-100">
                          仅用当前白模（移除额外视频引用）
                        </button>
                      ) : null}
                      {row.segmentIndex === 1 ? <select
                        aria-label="核对生成意图"
                        value={clipOutboundPilotById[blockId] ? "pilot" : "full"}
                        onChange={event => {
                          const pilotRun = event.target.value === "pilot";
                          setClipOutboundPilotById(prev => ({ ...prev, [blockId]: pilotRun }));
                          clipOutboundGenerationRef.current[blockId] = (clipOutboundGenerationRef.current[blockId] || 0) + 1;
                          setClipOutboundPreview(prev => { const next = { ...prev }; delete next[blockId]; return next; });
                        }}
                        className="rounded bg-slate-900 text-[9px]"
                      ><option value="full">正式完整段</option><option value="pilot">可选试片</option></select> : null}
                      {previewConfirmed ? (
                        <span className="rounded bg-emerald-500/25 px-1 py-px text-[8px] font-semibold text-emerald-50">
                          已确认
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-white/70 hover:bg-white/5 disabled:opacity-50"
                        disabled={preview?.state === "loading"}
                        onClick={() => void loadClipOutboundPreview(blockId, clipOutboundPilotById[blockId] === true)}
                      >
                        {preview?.state === "loading"
                          ? "正在核对…"
                          : preview
                            ? "重新核对"
                            : "查看实际发送内容"}
                      </button>
                      {onConfirmClipOutbound &&
                      preview?.state === "ready" &&
                      !preview.blocked ? (
                        <button
                          type="button"
                          className="rounded border border-emerald-300/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-50 hover:bg-emerald-500/25"
                          onClick={() => {
                            const generation = clipOutboundGenerationRef.current[blockId];
                            void onConfirmClipOutbound(
                              blockId,
                              preview.snapshotId,
                              clipOutboundPilotById[blockId] === true,
                            ).catch((error) => {
                              if (clipOutboundGenerationRef.current[blockId] !== generation) return;
                              setClipOutboundPreview((prev) => ({
                                ...prev,
                                [blockId]: {
                                  state: "error",
                                  messageZh:
                                    error instanceof Error
                                      ? maskMediaProviderDetails(error.message)
                                      : "确认失败",
                                },
                              }));
                            });
                          }}
                        >
                          {previewConfirmed
                            ? "重新确认"
                            : "确认这一段"}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {!preview ? (
                    <div className="mt-1 text-[9px] text-white/40">
                      上面显示的是节点里存的文本；真正发给引擎的会再过一层编译（方言、
                      引用编号、时长与参考数量校验）。发车前请点开核对。
                    </div>
                  ) : preview.state === "error" ? (
                    <div className="mt-1 rounded bg-amber-500/15 px-1.5 py-1 text-[9px] text-amber-50">
                      {preview.messageZh}
                    </div>
                  ) : preview.state === "ready" ? (
                    <div className="mt-1 space-y-1">
                      {preview.blocked ? (
                        <div className="rounded bg-red-500/25 px-1.5 py-1 text-[9px] font-semibold text-red-50">
                          出站校验未通过，这一段现在点生成会被拦下、不会扣费：
                          {maskMediaProviderDetails(preview.issuesZh.join("；"))}
                        </div>
                      ) : preview.issuesZh.length ? (
                        <div className="rounded bg-white/5 px-1.5 py-1 text-[9px] text-white/60">
                          提示：{maskMediaProviderDetails(preview.issuesZh.join("；"))}
                        </div>
                      ) : null}
                      <div className="text-[9px] text-white/45">
                        目标 {preview.durationSec}s · 参考 图
                        {preview.refs.imageUrls.length}／视频
                        {preview.refs.videoUrls.length}／音频
                        {preview.refs.audioUrls.length}（按实际发送顺序）
                      </div>
                      <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-black/40 p-1.5 text-[9px] leading-relaxed text-white/80">
                        {maskMediaUrls(preview.promptText)}
                      </pre>
                      {preview.refs.imageUrls.length ||
                      preview.refs.videoUrls.length ||
                      preview.refs.audioUrls.length ? (
                        <ol className="space-y-0.5 text-[9px] text-white/50">
                          {[
                            ...preview.refs.imageUrls.map((u, i) => [`@图片${i + 1}`, u] as const),
                            ...preview.refs.videoUrls.map((u, i) => [`@视频${i + 1}`, u] as const),
                            ...preview.refs.audioUrls.map((u, i) => [`@audio${i + 1}`, u] as const),
                          ].map(([tag, url]) => (
                            <li key={`${tag}-${url}`} className="truncate" title="素材链接已隐藏">
                              {tag} · 素材已关联
                            </li>
                          ))}
                        </ol>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })()
          ) : null}
        </div>
      ))}
      {onGenerateSelectedClips ? <button type="button" disabled={Boolean(factoryBusy) || !parallelClipSelection.length}
        onClick={() => onGenerateSelectedClips(parallelClipSelection.filter(id => segmentClipReviewList.some(row => row.clip?.id === id && !row.clip.manhuaGenerationHold)))}
        className="rounded border border-cyan-300/40 px-3 py-2 text-xs text-cyan-100 disabled:opacity-40">生成所选 {parallelClipSelection.length} 段（最多三路并发）</button> : null}
      <p className="text-[10px] text-white/55">可单段生成，也可选择多段并发；每段独立保存任务与结果。</p>
    </div>
  ) : null
  );

  const advisorWorldPreview=useRef<{assetId:string;control:AdvisorWorldControl}|null>(null);
  const registerAdvisorWorldPreview=useCallback((control:AdvisorWorldControl|null,assetId:string)=>{
    if(control)advisorWorldPreview.current={assetId,control};
    else if(advisorWorldPreview.current?.assetId===assetId)advisorWorldPreview.current=null;
  },[]);
  const advisorWorldControl=useRef<AdvisorWorldControl|null>(null);
  advisorWorldControl.current=async(action,signal)=>{
    signal.throwIfAborted();
    if(factoryBusy && action.operation!=="inspect")throw new Error("原工作流忙碌，未操作场景。");
    if(action.clipId && activeClip?.id!==action.clipId)throw new Error("当前场景不属于目标片段，请先切到正确片段。");
    if(action.operation==="inspect") {
      const inventory={clipId:activeClip?.id,shots:stageFrameShotOptions,frames:customAssetRefs.filter(r=>r.stageFrame).map(r=>({id:r.id,label:r.labelZh,stageFrame:r.stageFrame,adoptions:r.stageFrameAdoptions})),scenes:worldStudioScenes.map(row=>({id:row.id,label:row.labelZh,status:row.eligibility.currentWorld3d?.status}))};
      if(!action.assetId)return JSON.stringify(inventory);
      for(let attempt=0;attempt<25;attempt++) {
        signal.throwIfAborted();
        const preview=advisorWorldPreview.current;
        if(preview?.assetId===action.assetId)return JSON.stringify({...inventory,assetId:action.assetId,view:JSON.parse(await preview.control(action,signal))});
        await new Promise(resolve=>setTimeout(resolve,200));
      }
      throw new Error("所选场景的原3D预览尚未就绪，未读取其他场景或提交生成。");
    }
    if(action.operation==="exportFrame") {
      if(!advisorWorldPreview.current || advisorWorldPreview.current.assetId!==action.assetId)throw new Error("请先在原3DGS面板载入所选场景和人物，未导出。");
      return advisorWorldPreview.current.control(action,signal);
    }
    const frame=customAssetRefs.find(r=>r.id===action.frameId && r.stageFrame);
    const shot=stageFrameShotOptions.find(row=>row.shotId===action.shotId);
    if(!frame || !shot || !onToggleStageFrameAdoption)throw new Error("须明确当前段的真实frameId和shotId，未采用。");
    const adopted=Boolean(frame.stageFrameAdoptions?.some(a=>a.shotId===shot.shotId));
    if(action.operation==="adoptFrame" && !adopted) {
      if((frame.stageFrameAdoptions||[]).length>=MANHUA_STAGE_FRAME_ADOPTION_MAX)throw new Error("本视角图采用记录已达上限，原记录保留");
      const proposed={...frame,stageFrameAdoptions:[...(frame.stageFrameAdoptions||[]),{shotId:shot.shotId,adoptedAt:Date.now()}]};
      const state=evaluateManhuaStageFrameAdoption(proposed,{...stageFrameAdoptContext,shotId:shot.shotId});
      if(!state.usable)throw new Error(state.reasonZh||"视角来源与当前段不一致，未采用。");
    }
    if(action.operation==="adoptFrame" ? !adopted : adopted) {
      if(!window.confirm(action.operation==="adoptFrame"?"将已核对视角图采用到这个镜头？":"取消这个镜头的视角采用？候选图仍保留。"))return "用户取消视角采用变更。";
      onToggleStageFrameAdoption(frame.id,shot.shotId);
    }
    return JSON.stringify({status:"handled",frameId:frame.id,shotId:shot.shotId,note:"原视角采用入口已处理；保存刷新与最终输入另行验收。"});
  };
  useEffect(()=>{
    onAdvisorWorldControl?.((action,signal)=>{if(!advisorWorldControl.current)throw new Error("场景工作台尚未就绪");return advisorWorldControl.current(action,signal);});
    return ()=>onAdvisorWorldControl?.(null);
  },[onAdvisorWorldControl]);
  useEffect(()=>{if(advisorRigRequest)setAutoRigAssetId(advisorRigRequest.assetId);},[advisorRigRequest]);
  useEffect(()=>{
    if(!advisorWorldRequest)return;
    const clip=blocks.find(b=>b.id===advisorWorldRequest.clipId);
    if(clip){const target=resolveClipLocalSegmentIndex(clip.id,clip.prompt,focusEpisode);if(activeSegNo!==target){setActiveSegmentOverride(target);return;}}
    setWorldStudioOpen(true);setActiveSecondaryTool("world3d");
  },[advisorWorldRequest,activeSegNo,blocks,focusEpisode]);

  return (
    <div
      id="manhua-workbench-shell"
      data-manhua-layout={immersive ? "immersive-3col" : "card-3col"}
      data-manhua-active-phase={activePhase}
      data-manhua-secondary-active={Boolean(activeSecondaryTool)}
      data-manhua-prompt-active={clipPromptReviewOpen}
      style={visibleViewportWidth ? { maxWidth: visibleViewportWidth } : undefined}
      className={`mh-redesign ${compactUi ? "mh-compact " : ""}${
        immersive
          ? "flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#0a0d14]"
          : "mt-1 flex h-[calc(100dvh-5.75rem)] min-h-[620px] min-w-0 w-full flex-col overflow-hidden rounded-xl border border-white/12 bg-[#0a0d14] shadow-[0_12px_48px_rgba(0,0,0,0.45)]"
      }`}
    >
      {/* 顶栏 */}
      <div data-manhua-product-header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5 md:px-4">
        <nav data-manhua-workflow-rail data-manhua-ashuo-stepper aria-label="漫剧制作阶段" className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {workflowPhases.map((phase) => (
            <div key={phase.id} data-manhua-phase-group={phase.id} className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-manhua-phase={phase.id}
                data-manhua-phase-status={phase.complete ? "complete" : phase.current ? "current" : "pending"}
                onClick={() => selectPhase(phase.id)}
                title={phase.gapZh ? `${phase.label}：${phase.gapZh}` : phase.label}
                className="inline-flex shrink-0 items-center rounded-lg px-2 py-1 text-[11px] font-semibold"
              >
                <span data-manhua-phase-badge aria-hidden="true" className="mr-1 inline-flex shrink-0 items-center justify-center rounded-full text-[9px]">
                  {phase.complete ? "✓" : phase.index}
                </span>
                {phase.label}
              </button>
              {phase.id === "assets" && activePhase === "assets" ? (
                <span data-manhua-quick-asset-upload className="flex shrink-0 items-center gap-1 border-l border-white/15 pl-1">
                  <span role="tablist" aria-label="资产分类" data-manhua-asset-tabs className="flex items-center gap-1">
                    {([ ["character", "人物"], ["scene", "场景"], ["prop", "道具"], ["wardrobe", "造型"] ] as const).map(([role, labelZh]) => {
                      const roleGroups = buildManhuaAssetRoleGroups({ refs: customAssetRefs, assetCanon, role });
                      const count = roleGroups.entityCount || roleGroups.imageCount;
                      return <button key={role} type="button" role="tab" aria-selected={activeAssetRole === role}
                        data-manhua-asset-tab={role} onClick={() => setActiveAssetRole(role)}
                        className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold ${activeAssetRole === role ? "bg-cyan-500/25 text-cyan-50 ring-1 ring-cyan-300/45" : "text-white/55 hover:bg-white/[0.06] hover:text-white/80"}`}>
                        {labelZh} ({count})
                      </button>;
                    })}
                  </span>
                  {onUploadCustomAssets ? <label data-manhua-action="add-asset" className="shrink-0 cursor-pointer rounded-md border border-emerald-300/45 px-2 py-1 text-[11px] font-semibold text-emerald-50" title="上传到当前资产分类">
                    ＋新增
                    <input type="file" accept="image/*" multiple className="hidden" onChange={(event) => {
                      const files = event.target.files;
                      if (files?.length) void onUploadCustomAssets(files, activeAssetRole);
                      event.target.value = "";
                    }} />
                  </label> : null}
                </span>
              ) : null}
            </div>
          ))}
          {advisorAction}
        </nav>
        <div data-manhua-project-identity className="flex min-w-0 items-center gap-2">
          <Clapperboard className="h-4 w-4 shrink-0 text-cyan-300" />
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-white/95">
              <span data-manhua-project-name>{seriesTitle || topic || "剧本工作室"}</span>
              <span className="ml-2 text-[11px] font-normal text-white/40">
                第{focusEpisode}集 · {segments.length} 段 · 规划约 {totalSec}s · {episodeVideoLabelZh}
                {artStyleLabelZh ? ` · ${artStyleLabelZh}` : ""}
              </span>
              <ManhuaShotSourceLabel isFallback={shotSourceIsFallback} />
            </div>
            {!segmentCapacityPlan.ok ? (
              <p role="alert" className="mt-1 text-xs text-rose-200">{segmentCapacityPlan.errorZh}</p>
            ) : null}
          </div>
        </div>
        {/*
          主操作簇居中(用户 0820:高频按钮别压在最右上角,挪到画面上方中间)。

          花钱动作统一带 data-manhua-action-cost="spend"，样式上给一圈暖色描边，
          与「对齐画布竖排」这类无害动作区分开 ——
          本仓有过误点烧掉一整批积分（曾清掉 18 张）的事故，
          双重确认拦的是点下去之后，颜色分组拦的是**点错本身**。
        */}
        <div data-manhua-header-actions className="flex shrink-0 items-center gap-2">
        <button type="button" data-manhua-action="open-video-prompts" aria-expanded={clipPromptReviewOpen} disabled={Boolean(factoryBusy)} onClick={openClipPromptReview} className="shrink-0 rounded-lg border border-cyan-300/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-50">视频提示词</button>
        <details
          ref={workbenchToolsRef}
          key={`tools-${activePhase}`}
          data-manhua-workspace-tools
          open={immersive ? undefined : true}
          className={immersive ? "relative min-w-0 shrink-0" : "min-w-0 shrink-0"}
        >
          <summary className={immersive ? "cursor-pointer rounded-lg border border-white/15 px-3 py-1.5 text-[11px] text-white/70" : "hidden"}>
            更多制作工具
          </summary>
        <div
          data-manhua-toolbar-cluster
          className={`${immersive ? "absolute right-0 top-full z-40 mt-2 max-h-[min(60dvh,28rem)] w-[min(48rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-white/20 bg-[#101821] p-3 shadow-xl" : "mx-auto"} flex flex-wrap items-center justify-center gap-1.5 [&_[data-manhua-action-cost=spend]]:ring-1 [&_[data-manhua-action-cost=spend]]:ring-amber-300/35 [&_[data-manhua-action-cost=spend]]:ring-offset-1 [&_[data-manhua-action-cost=spend]]:ring-offset-[#0a121c]`}
        >
            <details data-manhua-project-settings>
              <summary className="cursor-pointer text-xs text-white/60">制作设置</summary>
            <div
              data-manhua-segment-capacity
              className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-[10px] text-white/55"
            >
              <label className="flex items-center gap-1">
                <span>分镜容量</span>
                <select
                  data-manhua-segment-capacity-mode
                  aria-label="本集分镜容量模式"
                  value={segmentCapacityMode}
                  disabled={Boolean(factoryBusy) || !onSegmentCapacityModeChange}
                  onChange={(e) =>
                    onSegmentCapacityModeChange?.(
                      focusEpisode,
                      e.target.value as ManhuaSegmentCapacityMode,
                    )
                  }
                  title="按原稿分段：段数随原稿秒数走、一镜不丢；超容量阻止：原稿超出引擎固定段表就拒绝生成、不扣费"
                  className="rounded border border-white/15 bg-black/45 px-1 py-px text-[10px] text-white/80"
                >
                  {MANHUA_SEGMENT_CAPACITY_MODES.map((m) => (
                    <option key={m} value={m}>
                      {MANHUA_SEGMENT_CAPACITY_MODE_LABEL_ZH[m]}
                    </option>
                  ))}
                </select>
              </label>
              <span
                data-manhua-segment-capacity-summary
                className={segmentCapacityPlan.ok ? "text-white/45" : "font-semibold text-rose-200"}
                title={segmentCapacityPlan.ok ? undefined : segmentCapacityPlan.errorZh}
              >
                {segmentCapacityPlan.ok ? segmentCapacityPlan.summaryZh : segmentCapacityPlan.errorZh}
              </span>
            </div>
            {onSelectDirectionCard ? (
              <div data-manhua-direction-canon className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1 text-[9px] text-violet-100/80">
                <span className="font-semibold">导演包</span>
                <select
                  aria-label="导演包主卡"
                  value={directionCanon?.mainCardId || ""}
                  disabled={Boolean(directionLocked)}
                  onChange={(e) => onSelectDirectionCard(e.target.value || null)}
                  className="max-w-[220px] rounded border border-violet-300/25 bg-violet-500/10 px-1 py-px text-[9px] text-violet-50 disabled:opacity-70"
                  title={directionLocked ? "已随项目 Bible 冻结；换卡需新开项目" : "只借手法不借外观：剧本、分镜、关键帧、成片、审查五处按同一张卡投影"}
                >
                  <option value="">不用导演包</option>
                  {listManhuaDirectionCards().map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.labelZh}（{card.rules.length} 条手法）
                    </option>
                  ))}
                </select>
                {directionCanon ? <span className="text-emerald-200/70">{directionLocked ? "已锁定" : "确认剧本后锁定"}</span> : null}
                {directionCanon && !directionLocked && blocks.some((b) => b.id.startsWith("story-")) ? (
                  <span className="text-amber-200/80" title="已铺的剧本/分镜/关键帧/成片节点不会自动跟着换卡；用「已铺节点同步设置」重铺一次才生效">
                    换卡后已铺节点需同步设置
                  </span>
                ) : null}
                {/* 分镜阶段这五个下拉收起：右栏导演卡已经说清「这一段用哪张、为什么、影响哪几处」 */}
                {directionCanon && onSelectDirectionSceneCard && !storyboardThreeColumn ? (
                  <div data-manhua-direction-scene-cards className="flex w-full flex-wrap items-center gap-1 pl-2">
                    <span className="text-violet-100/60">场次副卡</span>
                    {MANHUA_DIRECTION_SCENE_TYPES.map((scene) => (
                      <label key={scene} className="flex items-center gap-0.5">
                        <span>{MANHUA_DIRECTION_SCENE_TYPE_LABEL_ZH[scene]}</span>
                        <select
                          aria-label={`场次副卡·${MANHUA_DIRECTION_SCENE_TYPE_LABEL_ZH[scene]}`}
                          value={directionCanon.sceneOverrides?.[scene]?.cardId || ""}
                          disabled={Boolean(directionLocked)}
                          onChange={(e) => onSelectDirectionSceneCard(scene, e.target.value || null)}
                          className="max-w-[150px] rounded border border-violet-300/25 bg-violet-500/10 px-1 py-px text-[9px] text-violet-50 disabled:opacity-70"
                          title="这类场景改用另一张卡的手法；不选＝走主卡。按段文本自动判场景类型，判不出也走主卡"
                        >
                          <option value="">同主卡</option>
                          {listManhuaDirectionCards()
                            .filter((card) => card.id !== directionCanon.mainCardId)
                            .map((card) => (
                              <option key={card.id} value={card.id}>{card.labelZh}</option>
                            ))}
                        </select>
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            {directorStrategyContract ? (
              <div
                data-manhua-director-strategy-status
                className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1 text-[9px] text-teal-100/80"
                title={directorStrategyContract.version === 2
                  ? "该策略已按项目 Bible 冻结，并投影到故事、资产、分镜、关键帧、成片与终审"
                  : "保留项目原版策略与投影，不自动升级，也不补入新版关键帧规则"}
              >
                <ShieldCheck className="h-3 w-3 shrink-0 text-teal-300" />
                <span className="font-semibold">
                  创作策略 · {directorStrategyContract.labelZh}
                </span>
                <span className="rounded border border-teal-300/20 bg-teal-500/10 px-1 py-px text-[8px] text-teal-100/65">
                  {directorStrategyContract.version === 2 ? directorStrategyContract.revision : "原版 v1 · 保持不变"}
                </span>
                <span className="text-emerald-200/70">已锁定</span>
              </div>
            ) : outlineConfirmed ? (
              <div
                data-manhua-director-strategy-status
                data-status="upgrade-required"
                className="mt-0.5 flex items-center gap-1 text-[9px] text-amber-100/75"
                title="这是旧项目，尚未冻结新版创作策略；现有剧本和资产不会被自动改写"
              >
                <AlertTriangle className="h-3 w-3 shrink-0 text-amber-300" />
                <span className="font-semibold">创作策略 · 旧项目待升级</span>
              </div>
            ) : null}
            </details>

          {factoryBusy && onStopFactory ? (
            <button
              type="button"
              data-manhua-action="stop-factory"
              onClick={onStopFactory}
              className="inline-flex items-center gap-1 rounded-lg border border-red-400/50 bg-red-500/20 px-3 py-1.5 text-[11px] font-semibold text-red-50 hover:bg-red-500/30"
              title="立刻中断当前生成，不必跑完整条链"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              中断生成
            </button>
          ) : (
            null
          )}

        </div>
        </details>
          <button type="button" data-manhua-action="open-secondary-tools" aria-expanded={Boolean(activeSecondaryTool)} className="min-h-10 rounded-lg border border-cyan-300/35 bg-cyan-500/10 px-3 text-xs text-cyan-50" onClick={() => toggleSecondaryTool(activeSecondaryTool || (onUpdateClipPrevisStudio ? "previs" : onGenerateAsset3d || onImportAsset3d ? "model3d" : onGenerateSceneWorld ? "world3d" : onUpdateClipAudioStudio ? "audio" : "actionTimeline"))}>3D · 白模 · 音轨</button>

          {factoryBusy && onStopFactory ? null : (
            <Popover open={moreToolsOpen} onOpenChange={setMoreToolsOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  data-manhua-action="open-more-tools"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-semibold text-white/70 hover:border-white/25 hover:bg-white/[0.08]"
                  title="展开导演板、分段生成、接力与工作区设置"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  更多操作
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                data-manhua-toolbar-more
                className="z-[80] w-[min(92vw,38rem)] border-white/15 bg-[#0c121d]/98 p-3 text-white shadow-2xl [&_[data-manhua-action-cost=spend]]:ring-1 [&_[data-manhua-action-cost=spend]]:ring-amber-300/35 [&_[data-manhua-action-cost=spend]]:ring-offset-1 [&_[data-manhua-action-cost=spend]]:ring-offset-[#0c121d]"
              >
                <div className="mb-3 border-b border-white/10 pb-2">
                  <div className="text-[12px] font-semibold text-white/90">更多操作</div>
                  <p className="mt-0.5 text-[10px] text-white/45">
                    主流程留在步骤条；这里收纳导演板、局部重跑与工作区设置。
                  </p>
                </div>
                {/* 二级工具统一收到这里，保证每个工具任一阶段恰好一个入口（判据在 manhuaSecondaryTools.ts） */}
                {manhuaDrawerSecondaryTools(activePhase, immersive).length ? (
                  <div
                    data-manhua-toolbar-group="secondary-tools"
                    className="mb-3 rounded-lg border border-white/10 bg-white/[0.025] p-2"
                  >
                    <div className="text-[11px] font-semibold text-white/80">二级工具</div>
                    <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/40">
                      人物与场景用来准备资产；动作白模、动作节奏和声音用于当前片段。
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {manhuaDrawerSecondaryTools(activePhase, immersive).map((tool) => {
                        const enabled =
                          tool === "model3d"
                            ? Boolean(onGenerateAsset3d || onImportAsset3d)
                            : tool === "world3d"
                              ? Boolean(onGenerateSceneWorld)
                              : tool === "previs"
                              ? Boolean(onUpdateClipPrevisStudio)
                              : tool === "actionTimeline"
                                ? Boolean(onChangeManhuaActionPlan)
                                : Boolean(onUpdateClipAudioStudio);
                        if (!enabled) return null;
                        return (
                          <button
                            key={tool}
                            type="button"
                            data-manhua-tool-home="drawer"
                            data-manhua-secondary-tool={tool}
                            disabled={Boolean(factoryBusy)}
                            onClick={() => {
                              setMoreToolsOpen(false);
                              selectSecondaryTool(tool);
                            }}
                            className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-white/70 hover:bg-white/[0.08] disabled:opacity-40"
                          >
                            {MANHUA_SECONDARY_TOOL_LABEL_ZH[tool]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
                <div
                  data-manhua-toolbar-group="director-assets"
                  className="rounded-lg border border-white/10 bg-white/[0.025] p-2"
                >
                  <div className="mb-2 text-[10px] font-semibold tracking-wide text-cyan-100/75">
                    导演板与资产
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
              {onIngestDirectorBoardFile
                ? (() => {
                    // 切集后旧段号可能越界 → 自动回落「本集共用」
                    const segChoice =
                      boardSegChoice > 0 && boardSegChoice <= segments.length
                        ? boardSegChoice
                        : 0;
                    const chosenUrl =
                      segChoice > 0
                        ? directorBoardSegUrls?.[segChoice] || null
                        : directorBoardMainUrl;
                    return (
                      <span className="inline-flex items-center gap-1">
                        <select
                          value={segChoice}
                          disabled={Boolean(factoryBusy || directorBoardBusy)}
                          onChange={(e) => setBoardSegChoice(Number(e.target.value) || 0)}
                          className="rounded-lg border border-white/15 bg-white/[0.04] px-1.5 py-1.5 text-[10px] text-white/70 focus:outline-none disabled:opacity-45"
                          title="这张导演板作用范围：本集共用，或只作用某一段（段级优先、集级兜底）"
                        >
                          <option value={0}>本集共用</option>
                          {segments.map((s) => (
                            <option key={s.index} value={s.index}>
                              段{String(s.index).padStart(2, "0")}
                              {directorBoardSegUrls?.[s.index] ? " ✓" : ""}
                            </option>
                          ))}
                        </select>
                        <label
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold ${
                            chosenUrl
                              ? "border-emerald-300/40 bg-emerald-500/15 text-emerald-50"
                              : "border-amber-300/35 bg-amber-500/10 text-amber-50/90"
                          } ${factoryBusy || directorBoardBusy ? "pointer-events-none opacity-45" : ""}`}
                          title="上传导演分镜板整版图；裁出主画面后接入成片垫图（不裁则模型易学四格拼贴）。选了段就只作用该段，未传段级板的段用本集共用板兜底"
                        >
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            disabled={Boolean(factoryBusy || directorBoardBusy)}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (!file) return;
                              void ingestManhuaDirectorBoardFileWithFeedback({
                                file,
                                segmentIndex: segChoice > 0 ? segChoice : null,
                                onIngest: onIngestDirectorBoardFile,
                                onError: (message) => toast.error(message),
                              });
                            }}
                          />
                          {directorBoardBusy
                            ? "导演板裁切中…"
                            : segChoice > 0
                              ? chosenUrl
                                ? `段${String(segChoice).padStart(2, "0")}已接入·可覆盖`
                                : `上传段${String(segChoice).padStart(2, "0")}导演板`
                              : chosenUrl
                                ? "导演板已接入"
                                : "上传导演板"}
                        </label>
                      </span>
                    );
                  })()
                : null}
              {onCopyDirectorBoardPrompt ? (
                <button
                  type="button"
                  disabled={Boolean(factoryBusy || directorBoardBusy)}
                  onClick={() => {
                    void Promise.resolve(onCopyDirectorBoardPrompt()).catch((err: unknown) => {
                      toast.error(err instanceof Error ? maskMediaProviderDetails(err.message) : "复制提示词失败");
                    });
                  }}
                  className="rounded-lg border border-white/15 bg-white/[0.04] px-2 py-1.5 text-[10px] text-white/70 hover:bg-white/[0.08] disabled:opacity-45"
                  title="按本集可拍表拼导演板出图提示词并复制；先出齐定妆/场景/道具，再出整版图，最后上传裁切"
                >
                  复制导演板提示词
                </button>
              ) : null}
              {onImportAssetZipFile ? (
                <label
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-semibold text-white/70 hover:bg-white/[0.08] ${
                    factoryBusy || assetZipBusy || directorBoardBusy
                      ? "pointer-events-none opacity-45"
                      : ""
                  }`}
                  title="导入资产 ZIP：characters/scenes/props/costumes/director_boards"
                >
                  <input
                    type="file"
                    accept=".zip,application/zip"
                    className="hidden"
                    disabled={Boolean(factoryBusy || assetZipBusy || directorBoardBusy)}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      void Promise.resolve(onImportAssetZipFile(file)).catch((err: unknown) => {
                        toast.error(err instanceof Error ? maskMediaProviderDetails(err.message) : "ZIP 导入失败");
                      });
                    }}
                  />
                  {assetZipBusy ? "资产包导入中…" : "导入资产 ZIP"}
                </label>
              ) : null}
              {directorBoardMainUrl && onClearDirectorBoard ? (
                <button
                  type="button"
                  disabled={Boolean(factoryBusy || directorBoardBusy)}
                  onClick={() => onClearDirectorBoard()}
                  className="rounded-lg border border-white/15 bg-white/[0.04] px-2 py-1.5 text-[10px] text-white/55 hover:bg-white/[0.08]"
                  title="清除本集导演板垫图绑定（不删已上传文件）"
                >
                  清除导演板
                </button>
              ) : null}
                  </div>
                </div>
                <div
                  data-manhua-toolbar-group="generation-workspace"
                  className="mt-2 rounded-lg border border-white/10 bg-white/[0.025] p-2"
                >
                <div className="mb-2 text-[10px] font-semibold tracking-wide text-violet-100/75">
                  生成范围与画布
                </div>
                {pilotGate ? <ManhuaPilotReviewPanel
                  key={`${pilotGate.reviewKey}:${pilotGate.taskId}:${pilotGate.outputUrl}`}
                  state={pilotGate} onReview={onReviewPilot} onRefresh={onRefreshPilot} onDurationChange={onPilotDurationChange}
                /> : null}
                {pilotGate && onGenerateFragment ? <button
                  type="button" data-manhua-action="generate-optional-pilot"
                  disabled={Boolean(factoryBusy) || pilotSubmissionBlocked}
                  onClick={() => runGenerateFragment(1, true)}
                  className="mb-2 rounded border border-white/15 px-2 py-1 text-[10px] text-white/70 disabled:opacity-45"
                >生成首段 {pilotGate.durationSec ?? 10} 秒试片（可选）</button> : null}
                <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-manhua-action="review-clip-prompts"
                data-manhua-action-cost={manhuaToolbarActionCost("review-clip-prompts")}
                disabled={Boolean(factoryBusy)}
                onClick={() => {
                  setMoreToolsOpen(false);
                  openClipPromptReview();
                }}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-semibold text-white/70 hover:bg-white/[0.08] disabled:opacity-45"
                title={
                  !clipPromptReviewUnlocked
                    ? "先出关键静帧；有图即可审阅并在画布展示段提示词"
                    : "铺到画布审阅段提示词；确认后再出片"
                }
              >
                审阅成片提示词
              </button>
              <button
                type="button"
                onClick={toggleCompactUi}
                title={compactUi ? "展开全部说明小字与低频控件" : "收起说明小字，界面更清爽"}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-2 py-1.5 text-[10px] text-white/55 hover:bg-white/[0.08]"
              >
                {compactUi ? "显示说明" : "简洁模式"}
              </button>
              <button
                type="button"
                data-manhua-action="generate-fragment"
                  data-manhua-action-cost={manhuaToolbarActionCost("generate-fragment")}
                disabled={Boolean(factoryBusy)}
                onClick={() => runGenerateFragment()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-semibold text-white/75 hover:bg-white/[0.08] disabled:opacity-45"
                title={`当前第 ${String(activeSegNo).padStart(2, "0")} 段（含镜 ${String(activeShotNo).padStart(2, "0")}）：缺静帧则只补本段再出片`
                }
              >
                {`生成第 ${String(activeSegNo).padStart(2, "0")} 段成片 · ${manhuaSegmentClipCredits({ blocks, episodeIndex: focusEpisode, segmentIndexes: [activeSegNo], videoModel: episodeVideoModel })} 积分`}
              </button>
          {onLayoutReadableChain ? (
            <button
              type="button"
              data-manhua-action="layout-readable-chain"
                  data-manhua-action-cost={manhuaToolbarActionCost("layout-readable-chain")}
              disabled={Boolean(factoryBusy)}
              onClick={() => {
                if (activePhase !== "storyboard") setActivePhase("storyboard");
                onLayoutReadableChain();
              }}
              className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-semibold text-white/70 hover:bg-white/[0.08] disabled:opacity-45"
              title="画布竖排：角色墙→场景墙→静帧列→按原稿秒位自动分段的成片"
            >
              对齐画布竖排
            </button>
          ) : null}
          {onGenerateMissingFragments && selectedSorted.length > 0 ? (
            <button
              type="button"
              data-manhua-action="generate-selected-fragments"
                  data-manhua-action-cost={manhuaToolbarActionCost("generate-selected-fragments")}
              disabled={Boolean(factoryBusy)}
              onClick={() => {
                if (refuseIfBlocked(clipGateHint)) return;
                setActivePhase("storyboard");
                const batch = resolveManhuaSegmentBatchCharge({
                  requestedSegmentIndexes: selectedSorted,
                  segments,
                  videoModel: episodeVideoModel,
                });
                if (batch.segmentIndexes.length !== selectedSorted.length) {
                  toast.message("分段计划已变化，请重新勾选后确认费用");
                  setSelectedSegmentIndexes([]);
                  return;
                }
                onGenerateMissingFragments(batch.segmentIndexes, segmentSelectionIdentity);
              }}
              className="rounded-lg border border-cyan-300/35 bg-cyan-500/15 px-2.5 py-1.5 text-[10px] font-semibold text-cyan-50 hover:bg-cyan-500/25 disabled:opacity-45"
              title={`依次生成已勾选段：${selectedSorted.map((n) => String(n).padStart(2, "0")).join("、")}`}
            >
              生成所选成片 {selectedSegmentCount} 段 · {manhuaSegmentClipCredits({
                blocks,
                episodeIndex: focusEpisode,
                segmentIndexes: selectedSorted,
                videoModel: episodeVideoModel,
              })} 积分
            </button>
          ) : null}
          {onGenerateMissingFragments && (missingFragmentIndexes.length > 0 || stillsReadyEnough) ? (
            <button
              type="button"
              data-manhua-action="generate-missing-fragments"
                  data-manhua-action-cost={manhuaToolbarActionCost("generate-missing-fragments")}
              disabled={Boolean(factoryBusy)}
              onClick={() => {
                if (refuseIfBlocked(clipGateHint)) return;
                if (!stillsReadyEnough) {
                  toast.error("还差一步", {
                    description: "请先点「生成关键静帧」出齐本集静帧",
                  });
                  return;
                }
                setActivePhase("storyboard");
                const idxs =
                  missingFragmentIndexes.length > 0
                    ? missingFragmentIndexes
                    : segments.map((s) => s.index);
                const batch = resolveManhuaSegmentBatchCharge({
                  requestedSegmentIndexes: idxs,
                  segments,
                  videoModel: episodeVideoModel,
                });
                onGenerateMissingFragments(batch.segmentIndexes, segmentSelectionIdentity);
              }}
              className="rounded-lg border border-fuchsia-300/35 bg-fuchsia-500/15 px-2.5 py-1.5 text-[10px] font-semibold text-fuchsia-50 hover:bg-fuchsia-500/25 disabled:opacity-45"
              title={"静帧与导戏单锁定后批量出片"}
            >
              确认静帧，生成 {missingFragmentIndexes.length || segments.length} 段成片 · {manhuaSegmentClipCredits({
                blocks,
                episodeIndex: focusEpisode,
                segmentIndexes: missingFragmentIndexes.length ? missingFragmentIndexes : segments.map((s) => s.index),
                videoModel: episodeVideoModel,
              })} 积分
            </button>
          ) : null}
          {!onGenerateKeyartShot && onRerunKeyartsFromReverse ? (
            <button
              type="button"
              data-manhua-action="rerun-keyarts"
                  data-manhua-action-cost={manhuaToolbarActionCost("rerun-keyarts")}
              disabled={Boolean(factoryBusy)}
              onClick={() => {
                if (refuseIfBlocked(keyartGateHint)) return;
                setActivePhase("storyboard");
                onRerunKeyartsFromReverse();
              }}
              title={"从编导反推重跑本集多镜静帧，覆盖旧图"}
              className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[10px] font-semibold text-amber-50 hover:bg-amber-500/25 disabled:opacity-45"
            >
              重出全部分镜
            </button>
          ) : null}
                  </div>
                </div>
                <div
                  data-manhua-toolbar-group="continuity-entries"
                  className="mt-2 rounded-lg border border-white/10 bg-white/[0.025] p-2"
                >
                  <div className="mb-2 text-[10px] font-semibold tracking-wide text-emerald-100/75">
                    连续性与入口
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
          {onShotContinuityChange ? (
            <div
              data-manhua-shot-continuity
              className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-1.5 py-1"
              title="镜间接力：减少人物/场景飘移；可分别关闭"
            >
              <span className="px-1 text-[9px] text-white/40">接力</span>
              <button
                type="button"
                data-manhua-continuity="keyart"
                aria-pressed={continuity.keyartFromPrevStill}
                onClick={() =>
                  onShotContinuityChange({
                    ...continuity,
                    keyartFromPrevStill: !continuity.keyartFromPrevStill,
                  })
                }
                className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                  continuity.keyartFromPrevStill
                    ? "border border-cyan-400/40 bg-cyan-500/20 text-cyan-50"
                    : "border border-white/10 text-white/40"
                }`}
                title="A：下一镜静帧以上一镜静帧为起点"
              >
                静帧←上镜
              </button>
              <button
                type="button"
                data-manhua-continuity="clip"
                aria-pressed={continuity.clipFromPrevTail}
                onClick={() =>
                  onShotContinuityChange({
                    ...continuity,
                    clipFromPrevTail: !continuity.clipFromPrevTail,
                  })
                }
                className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                  continuity.clipFromPrevTail
                    ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-50"
                    : "border border-white/10 text-white/40"
                }`}
                title="B：下一段成片以上一段末 3–5 秒画面为起幅参考（按当前段实际时长衔接）"
              >
                成片←上段末帧
              </button>
            </div>
          ) : null}
          {onResumeFromFailure ? (
            <button
              type="button"
              disabled={Boolean(factoryBusy)}
              onClick={() => {
                if (refuseIfBlocked(keyartGateHint)) return;
                onResumeFromFailure();
              }}
              title={"仅从失败/未完成节点接着跑；已出的错图不会重做"}
              className="rounded-lg border border-white/12 px-2 py-1.5 text-[10px] text-white/55 hover:bg-white/[0.06] disabled:opacity-45"
            >
              续跑
            </button>
          ) : null}
          {(
            <>
              {/* 入口去重：资产阶段人物卡旁边就有「去选人物 / 更换人物」，
                  同去处的远端按钮让位；其它阶段没有就近入口，这个必须留着 */}
              {shouldShowToolbarCharacterLibraryEntry({ activePhase, compactUi: false }) ? (
                <button
                  type="button"
                  onClick={() => onOpenCharacterCard?.()}
                  className="rounded-lg border border-white/12 px-2 py-1.5 text-[10px] text-white/55 hover:bg-white/[0.06]"
                >
                  角色库
                </button>
              ) : null}
              {/* 同上：资产阶段已有 5 个就近入口（库场景·道具 / 更换 / 尚未选场景…），
                  远端这个让位；其它阶段留着当唯一通路 */}
              {shouldShowToolbarAssetWallEntry({ activePhase, compactUi: false }) ? (
                <button
                  type="button"
                  onClick={() => onOpenAssetWall?.()}
                  className="rounded-lg border border-white/12 px-2 py-1.5 text-[10px] text-white/55 hover:bg-white/[0.06]"
                >
                  资产墙
                </button>
              ) : null}
            </>
          )}
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>

          {clipPromptReviewPanel}
          {activeSecondaryTool ? <SecondaryStudioSurface immersive={immersive} title="二级工具" advisorOpen={advisorOpen} onAdvisorDockChange={onAdvisorDockChange} onPreviewHostChange={onAdvisorPreviewHostChange} clipId={activeClip?.id}
            onOpenAdvisor={onOpenAdvisor3d || onOpenAdvisorPrevis ? () => openSecondaryAdvisor(activeSecondaryTool) : undefined}
            onClose={() => setActiveSecondaryTool(null)}>
            <ManhuaSecondaryToolTabs active={activeSecondaryTool} tools={(["model3d", "world3d", "previs", "actionTimeline", "audio"] as const).filter(tool => tool === "model3d" ? Boolean(onGenerateAsset3d || onImportAsset3d) : tool === "world3d" ? Boolean(worldStudioScenes.length || onGenerateSceneWorld) : tool === "previs" ? Boolean(onUpdateClipPrevisStudio) : tool === "actionTimeline" ? Boolean(onChangeManhuaActionPlan) : Boolean(onUpdateClipAudioStudio))} onSelect={selectSecondaryTool} />

          {modelStudioOpen ? <section role="tabpanel" id="manhua-tool-panel-model3d" aria-labelledby="manhua-tool-tab-model3d" hidden={activeSecondaryTool !== "model3d"}><ManhuaToolBoundary title="人物与道具建模"><Manhua3dModelStudio
                    onSelectionChange={setAdvisorModelAssetId}
            characters={modelStudioCharacters}
            busyIds={asset3dBusyIds}
            disabled={Boolean(factoryBusy)}
            onGenerate={onGenerateAsset3d}
            onImport={onImportAsset3d}
            onGenerateMultiview={onGenerateAsset3dMultiview}
            onSubmitMultiview={onSubmitAsset3dMultiview}
            multiviewDrafts={multiviewDrafts}
            riggedIds={riggedAssetIds}
            onRig={onApplyRiggedModel ? (sourceRefId, characterId)=>{
              // 用候选图（A-pose）绑骨：把来源钉在锁脸图上，白模/场景预览随之切到该模型；用回锁脸图自己的模型则清钉
              onCustomAssetRigSourceChange?.(characterId, sourceRefId===characterId ? null : sourceRefId);
              setAutoRigAssetId(sourceRefId);
            } : undefined}/></ManhuaToolBoundary></section> : null}

          {worldStudioOpen && (worldStudioScenes.length > 0 || onGenerateSceneWorld) ? <section role="tabpanel" id="manhua-tool-panel-world3d" aria-labelledby="manhua-tool-tab-world3d" hidden={activeSecondaryTool !== "world3d"}><ManhuaToolBoundary title="3DGS 场景"><ManhuaWorldStudio
                    onSelectionChange={setAdvisorWorldAssetId}
            advisorSceneRequest={advisorWorldRequest}
            onAdvisorViewControl={registerAdvisorWorldPreview}
            onOpenAdvisor={onOpenAdvisor3d ? (sceneRefId) => onOpenAdvisor3d(activeClip?.id, sceneRefId, "world") : undefined}
            scenes={worldStudioScenes}
            busyIds={sceneWorldBusyIds}
            disabled={Boolean(factoryBusy)}
            onGenerate={onGenerateSceneWorld}
            onRetry={onRetrySceneWorld}
            onRemove={onRemoveSceneWorld}
            stageCharacters={worldStageCharacters}
            onRenderStageAnimation={onRenderStageAnimation}
            previsAnimationSource={manhuaPrevisAnimationSource(activeClip?.previsStudio, activeClip?.id)}
            previsStudio={activeClip?.previsStudio}
            stageAudioStudio={activeClip?.audioStudio}
            previsStatusZh={previsStatusZh}
            stageAnimation={(() => {
              const studio=activeClip?.previsStudio;
              const take=studio?.history.find(row=>row.jobId===studio.selectedJobId);
              return take?.animation && manhuaPrevisAnimationSource(studio, activeClip?.id)
                ? {jobId:take.jobId,requestId:take.requestId,...take.animation} : undefined;
            })()}
            onOpenPrevis={onUpdateClipPrevisStudio ? () => selectSecondaryTool("previs") : undefined}
            savedFrameCount={stageFrameProgress.saved}
            adoptedFrameCount={stageFrameProgress.adopted}
            onExportStageFrame={onExportSceneStageFrame ? (id, blob, frame) => onExportSceneStageFrame(id, blob, { ...frame, episode: focusEpisode, segmentIndex: activeSegNo }) : undefined}
            layoutActors={worldLayoutActors}
            onSubmitLayoutWorld={onSubmitLayoutSceneWorld}/>
          {onToggleStageFrameAdoption ? <div className="w-full">
            <ManhuaStageFrameAdoptPanel
              refs={customAssetRefs}
              shots={stageFrameShotOptions}
              context={stageFrameAdoptContext}
              disabled={Boolean(factoryBusy)}
              onToggleAdopt={onToggleStageFrameAdoption}
              actorLabelOf={(id)=>assetLockRegistry.byRole.character.find(a=>a.id===id)?.labelZh||id}/>
          </div> : null}</ManhuaToolBoundary></section> : null}

          {previsStudioOpen&&onUpdateClipPrevisStudio ? <section role="tabpanel" id="manhua-tool-panel-previs" aria-labelledby="manhua-tool-tab-previs" hidden={activeSecondaryTool !== "previs"}><ManhuaToolBoundary title="动作白模"><div className="w-full">
            <p className="mb-2 text-xs text-cyan-100">第 {focusEpisode} 集 · 第 {activeSegNo} 段 · 动作白模</p>
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded border border-cyan-300/20 bg-cyan-500/5 p-2 text-[11px] text-white/75" data-previs-world-link>
              <span>3D 场景可尝试载入 {manhuaWorldCounts(worldStudioScenes).ready}/{worldStudioScenes.length} 个；它只取本段人物起点站位，白模动作和切镜以这里的预演为准。</span>
              {worldStudioScenes.length > 0 || onGenerateSceneWorld ? <button type="button" className="rounded border border-cyan-300/30 px-2 py-1 text-cyan-50" onClick={() => selectSecondaryTool("world3d")}>查看 3D 场景与视角图</button> : null}
            </div>
            {activeClip && onUpdateClipAudioStudio ? <div className="mb-3 text-xs text-white/70"><button type="button" className="min-h-10 rounded border border-white/20 px-3" onClick={() => selectSecondaryTool("audio")}>查看与调整本段对白、BGM</button></div> : null}
            {activeClip && onUpdateClipPrevisStudio ? <ManhuaPrevisAudioControls block={activeClip} disabled={Boolean(factoryBusy) || activeClip.status === "running" || activeClip.videoTaskStatus === "queued"} onChange={studio => onUpdateClipPrevisStudio(activeClip.id, studio)} /> : null}
            {activeClip?<ManhuaPrevisStudio effectsScopeKey={effectsScopeKey} onAdvisorEffectsControl={onAdvisorEffectsControl} key={`${activeClip.id}:${activeClip.previsStudio?.scopeId??"new"}`} block={activeClip}
              characters={previsStudioCharacters}
              profiles={collectPreparedRigProfiles(blocks, assetLockRegistry.byRole.character.map(a => {
                const ref = customAssetRefs.find(ref => ref.id === a.id);
                const source = resolveManhuaRigSource(ref, customAssetRefs).source;
                return { id: a.id, label: a.labelZh, model: source ? { taskId: source.model.taskId } : undefined };
              }))}
              sourceShots={activeSegment?.shots.map(shot=>({index:shot.index,durationSec:shot.durationSec,actionZh:shot.actionZh,cameraZh:shot.cameraZh,dialogueZh:shot.dialogueSuppressed?"无对白":shot.dialogueZh,soundZh:shot.soundZh}))}
              directionShots={activeSegment?.shots.map(shot=>({index:shot.index,durationSec:shot.durationSec,cameraZh:shot.cameraZh||"",actionZh:shot.actionZh}))}
              directionCardId={directionCanon?.mainCardId ?? null}
              onOpenAdvisor={onOpenAdvisorPrevis ? openPrevisAdvisor : undefined}
              actionPlanDrafts={previsDraftsFromPlan}
              onNextDraftVideo={onGenerateFragment ? () => runGenerateFragment() : undefined}
              disabled={Boolean(factoryBusy)||activeClip.status==="running"||activeClip.videoTaskStatus==="queued"}
              onChange={(studio,reference)=>onUpdateClipPrevisStudio(activeClip.id,studio,reference)}/>
              :<p className="text-xs text-amber-100">请先确认分段剧本并建立本段成片节点；此操作不会生成付费成片。</p>}
          </div></ManhuaToolBoundary></section>:null}

          {actionTimelineOpen&&onChangeManhuaActionPlan ? <section role="tabpanel" id="manhua-tool-panel-actionTimeline" aria-labelledby="manhua-tool-tab-actionTimeline" hidden={activeSecondaryTool !== "actionTimeline"}><ManhuaActionTimeline
            episodeIndex={focusEpisode}
            segmentIndex={activeSegNo}
            plan={manhuaActionPlan ?? null}
            sourceShots={(activeSegment?.shots||[]).map(shot=>({index:shot.index,durationSec:shot.durationSec,actionZh:shot.actionZh}))}
            actors={assetLockRegistry.byRole.character.map(a=>({id:a.id,label:a.labelZh}))}
            bindingContext={manhuaActionPlanBindingContext ?? null}
            disabled={Boolean(factoryBusy)}
            onChange={(plan)=>onChangeManhuaActionPlan(focusEpisode, plan)}/></section> : null}

          {audioStudioOpen && onUpdateClipAudioStudio ? (
            <section role="tabpanel" id="manhua-tool-panel-audio" aria-labelledby="manhua-tool-tab-audio" hidden={activeSecondaryTool !== "audio"}><section id="manhua-audio-studio" aria-label="当前段配音与背景音乐" className="w-full rounded-xl border border-cyan-300/25 bg-[#0c121d] p-3" data-manhua-audio-studio hidden={audioStudioPhase !== activePhase}>
              <div className="mb-2 flex items-center justify-between text-sm text-cyan-50">
                <span>第 {focusEpisode} 集 · 第 {activeSegNo} 段 · 配音与背景音乐</span>
                <select aria-label="音轨工作台当前段" value={activeSegNo} disabled={Boolean(factoryBusy)} className="rounded border border-white/20 bg-[#0c121d] p-1 text-xs"
                  onChange={event => { const next = Number(event.target.value); setActiveSegmentOverride(next); const firstShot = segments.find(segment => segment.index === next)?.shots[0]; if (firstShot) { const index = shots.findIndex(shot => shot.index === firstShot.index); if (index >= 0) setShotIndex(index); } }}>
                  {segments.map(segment => <option key={segment.index} value={segment.index}>第 {segment.index} 段</option>)}
                </select>
                <button type="button" onClick={() => setActiveSecondaryTool(null)}>收起</button>
              </div>
              {activeClip ? <CanvasAudioStudio key={activeClip.id} block={activeClip} compact={false} timelineDurationSec={activeSegment?.durationSec} sourceShots={activeSegment?.shots} dialogueSources={blocks}
                characters={assetCanon ? resolveSavedPromptAudioCharacters(assetCanon.characters, consumableCustomAssetRefs) : undefined}
                disabled={Boolean(factoryBusy) || activeClip.status === "running" || activeClip.videoTaskStatus === "queued"}
                onChange={studio => onUpdateClipAudioStudio(activeClip.id, studio)}
                onVoiceControl={onAudioVoiceControl}
                onMasterTrackReady={onSetClipSegmentReference ? (entry) => onSetClipSegmentReference(activeClip.id, "master", entry) : undefined}
                bgmModels={bgmModels} /> : (
                <p className="text-xs text-amber-100">当前段尚未建立成片节点。请先确认分段剧本；本入口不生成视频、不扣费，也不切换工作区。</p>
              )}
            </section></section>
          ) : null}
          </SecondaryStudioSurface> : null}

      {(activePhase !== "storyboard" && activePhase !== "edit" && activePhase !== "assets") ? <div
        data-manhua-draft-retention-hint
        className={
          // 沉浸分镜把高度留给三栏画布；提示缩成单行
          immersive
            ? "mh-hint shrink-0 truncate border-b border-white/8 bg-white/[0.03] px-3 py-0.5 text-[9px] text-white/35"
            : "mh-hint shrink-0 border-b border-white/8 bg-white/[0.03] px-3 py-1.5 text-[10px] leading-relaxed text-white/45"
        }
        title={MANHUA_DRAFT_RETENTION_HINT_ZH}
      >
        {MANHUA_DRAFT_RETENTION_HINT_ZH}
      </div> : null}
      {factoryBusy ? (
        <div
          data-manhua-status="running"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-400/25 bg-amber-500/10 px-3 py-1.5"
        >
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-amber-50">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            <span className="truncate">
              {factoryProgress?.trim() ? factoryProgress : "生成中…"}
              <span className="ml-1.5 font-normal text-amber-50/60">可随时中断</span>
            </span>
          </div>
          {onStopFactory ? (
            <button
              type="button"
              data-manhua-action="stop-factory-banner"
              onClick={onStopFactory}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-400/45 bg-red-500/20 px-2.5 py-1 text-[10px] font-semibold text-red-50 hover:bg-red-500/30"
            >
              <Square className="h-3 w-3 fill-current" />
              中断
            </button>
          ) : null}
        </div>
      ) : null}

      {/* 资产分类已接在顶部阶段旁，资产区直接承接实体卡。 */}
      {activePhase !== "assets" ? <div
        data-manhua-ashuo-step-bar
        data-manhua-step-bar-phase={activePhase}
        className={`${activePhase === "storyboard" || activePhase === "edit" ? "hidden" : "flex"} shrink-0 flex-wrap items-center gap-2 border-b border-white/10 bg-[#0a121c] px-3 py-2`}
      >
        <div className="min-w-0 flex-1">
          <div
            data-manhua-ashuo-step-title
            className="text-[13px] font-bold tracking-wide text-white/95"
          >
            {activePhase === "final" ? "终审与交付" : activePhase === "edit" ? "成片剪辑台" : nextCta.stepTitleZh}
          </div>
          <p className="mh-hint mt-0.5 text-[11px] leading-snug text-white/50">{activePhase === "final" ? "核对当前剪辑、质检结果，再选择范围生成交付包" : activePhase === "edit" ? "调整本集片段后，生成当前版本；旧成片保留" : nextCta.hintZh}</p>
        </div>
        <button
          type="button"
          data-manhua-action="ashuo-prev"
          disabled={!nextCta.prevPhase || factoryBusy}
          onClick={() => {
            if (nextCta.prevPhase) selectPhase(nextCta.prevPhase);
          }}
          className="shrink-0 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-[11px] font-semibold text-white/70 hover:bg-white/[0.08] disabled:opacity-35"
        >
          上一步
        </button>
        {activePhase === "edit" || activePhase === "final" ? <button
          type="button"
          data-manhua-action="ashuo-step-generate"
          data-manhua-full-spawn-armed={nextCta.kind === "spawn_sheets" ? (fullSpawnArmAt == null ? "false" : "true") : undefined}
          data-manhua-keyart-entry={nextCta.kind === "generate_keyarts" && onGenerateKeyartShot ? "step" : undefined}
          disabled={
            (activePhase === "final" || (activePhase === "edit" && nextCta.kind !== "busy")) ? Boolean(factoryBusy) : nextCta.kind === "busy"
              ? !onStopFactory
              : nextCta.kind === "idle_done"
                ? true
                : Boolean(factoryBusy)
          }
          onClick={activePhase === "final" ? () => selectPhase("edit") : activePhase === "edit" && nextCta.kind !== "busy" ? () => selectPhase("final") : runNextCta}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-[12px] font-bold disabled:opacity-45 ${
            (activePhase === "final" || (activePhase === "edit" && nextCta.kind !== "busy")) ? "border-white/20 bg-white/[0.04] text-white/65 hover:bg-white/[0.08]" : nextCta.kind === "busy"
              ? "border-red-400/50 bg-red-500/25 text-red-50"
              : "border-violet-300/50 bg-violet-500/30 text-violet-50 hover:bg-violet-500/40"
          }`}
        >
          {(activePhase === "final" || (activePhase === "edit" && nextCta.kind !== "busy")) ? null : nextCta.kind === "busy" ? (
            <Square className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          {activePhase === "final"
            ? "返回精剪"
            : activePhase === "edit" && nextCta.kind !== "busy"
              ? "前往终审"
              : nextCta.kind === "spawn_sheets" && fullSpawnArmAt != null
                ? fullSpawnRemainSec > 0
                  ? `确认全部生成（${fullSpawnRemainSec}s）`
                  : "再点一次确认全部生成"
                : nextCta.kind === "generate_keyarts" && onGenerateAllEpisodeKeyarts
                  ? `补齐本集缺失静帧（${Math.max(0, currentStillTarget - currentStillPresent)}张）`
                  : nextCta.labelZh}
        </button> : null}
      </div> : null}

      {activePhase === "final" ? (
        <div data-manhua-phase-panel="final" className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="grid min-w-0 gap-4 lg:grid-cols-3" data-manhua-final-dashboard>
            <section data-manhua-final-project-header className="flex items-center justify-between gap-6 rounded-xl border border-white/15 bg-white/[0.03] p-4 lg:col-span-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-emerald-500/20 to-violet-500/20 text-[10px] font-semibold text-white/55" aria-label="成片封面">
                  第{focusEpisode}集
                </div>
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-bold text-white/95">{seriesTitle || topic || "未命名项目"} · 第{focusEpisode}集</h1>
                  <p className="mt-1 text-xs text-white/50">漫剧成片 · 约 {reviewTimeline.totalSec || totalSec}s · {episodeVideoLabelZh}</p>
                </div>
              </div>
              <div data-manhua-final-stage-line className="hidden min-w-[440px] items-start justify-between lg:flex">
                {["素材剪辑", "初版生成", "质检审核", "终审成片", "交付导出"].map((label, index) => (
                  <button type="button" key={label} disabled={index >= 2} data-manhua-final-stage-state={finalProgressStates[index] ? "complete" : index === finalCurrentProgressIndex ? "current" : "pending"} onClick={() => index < 2 ? selectPhase("edit") : undefined} className="relative flex flex-1 flex-col items-center gap-1 text-center text-[10px] text-white/45 disabled:cursor-default">
                    {index < 4 ? <span className="absolute left-1/2 top-3 h-px w-full bg-white/15" /> : null}
                    <span className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold ${finalProgressStates[index] ? "border-emerald-400 bg-emerald-500 text-white" : index === finalCurrentProgressIndex ? "border-amber-400 bg-amber-50 text-amber-800" : "border-white/25 bg-slate-950/80 text-white/60"}`}>{finalProgressStates[index] ? "✓" : index + 1}</span>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </section>
              {finalSegmentIssues.length ? <section data-manhua-final-issues className="rounded-xl border border-amber-300/30 bg-amber-500/[0.06] p-4 lg:col-span-3">
                <h2 className="text-base font-semibold text-amber-100">存在 {finalSegmentIssues.length} 处需要处理的问题，才能通过终审</h2>
                <div className="mt-3 grid max-h-80 gap-2 overflow-y-auto">
                  {finalSegmentIssues.slice(0, 1).map(issue => <button type="button" key={issue.segment.index}
                    data-manhua-review-issue={issue.segment.index}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded border border-white/15 px-3 py-2 text-left text-sm hover:bg-white/10"
                    onClick={() => {
                      setActiveSegmentOverride(issue.segment.index);
                      const index = shots.findIndex(shot => shot.index === issue.segment.shots[0]?.index);
                      if (index >= 0) setShotIndex(index);
                      selectPhase("storyboard");
                      if (issue.targetAudio && outlineComplete) { setActiveSecondaryTool("audio"); setAudioStudioOpen(true); setAudioStudioPhase("storyboard"); }
                    }}>
                    <span>第{issue.segment.index}段 · {issue.labelZh}<span className="mt-1 block text-white/50">剧本时间 {typeof issue.segment.sourceStartSec === "number" ? issue.segment.sourceStartSec.toFixed(1) : "未标"}–{typeof issue.segment.sourceEndSec === "number" ? issue.segment.sourceEndSec.toFixed(1) : "未标"} 秒</span></span>
                    <span className="shrink-0 text-cyan-100">去处理 →</span>
                  </button>)}
                  {finalSegmentIssues.length > 1 ? (
                    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2">
                      <div className="mb-2 text-xs text-white/55">其余 {finalSegmentIssues.length - 1} 项</div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {finalSegmentIssues.slice(1).map(issue => <button type="button" key={issue.segment.index}
                          data-manhua-review-issue={issue.segment.index}
                          className="flex min-h-11 w-full items-center justify-between gap-3 rounded border border-white/12 px-3 py-2 text-left text-sm hover:bg-white/10"
                          onClick={() => {
                            setActiveSegmentOverride(issue.segment.index);
                            const index = shots.findIndex(shot => shot.index === issue.segment.shots[0]?.index);
                            if (index >= 0) setShotIndex(index);
                            selectPhase("storyboard");
                            if (issue.targetAudio && outlineComplete) { setActiveSecondaryTool("audio"); setAudioStudioOpen(true); setAudioStudioPhase("storyboard"); }
                          }}>
                          <span>第{issue.segment.index}段 · {issue.labelZh}<span className="mt-1 block text-white/50">剧本时间 {typeof issue.segment.sourceStartSec === "number" ? issue.segment.sourceStartSec.toFixed(1) : "未标"}–{typeof issue.segment.sourceEndSec === "number" ? issue.segment.sourceEndSec.toFixed(1) : "未标"} 秒</span></span>
                          <span className="shrink-0 text-cyan-100">去处理 →</span>
                        </button>)}
                      </div>
                    </div>
                  ) : null}
                </div>
              </section> : null}
            <section data-manhua-final-section="quality" className="min-w-0 rounded-xl border border-white/15 bg-white/[0.03] p-3 lg:order-2"><div className="mb-2 flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">质检结果</h2><strong className={finalReviewChecklist.failCount ? "text-rose-600" : "text-emerald-700"}>{finalReviewChecklist.items.filter(item => item.state === "pass").length}/{finalReviewChecklist.items.length} 项通过</strong></div>
        <div
          data-manhua-final-checklist
          data-manhua-final-ready={finalReviewChecklist.readyForFinal ? "1" : "0"}
          className="shrink-0 border-b border-white/10 bg-white/[0.03] px-3 py-2"
        >
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[12px] font-bold text-white/90">终审检查</span>
            <span
              data-manhua-final-summary
              className={`text-[11px] ${finalReviewChecklist.failCount ? "text-rose-100" : "text-white/55"}`}
            >
              {finalReviewChecklist.summaryZh}
            </span>
            {finalReviewChecklist.blockingZh ? (
              <span className="text-[11px] font-semibold text-rose-100">{finalReviewChecklist.blockingZh}</span>
            ) : null}
          </div>
          <ul className="mt-3 space-y-2">
            {finalReviewChecklist.items.map((item) => (
              <li
                key={item.id}
                data-manhua-final-check={item.id}
                data-manhua-final-check-state={item.state}
                className={`rounded-lg border px-3 py-2 text-sm leading-6 ${
                  item.state === "fail"
                    ? "border-rose-300/40 bg-rose-500/10 text-rose-50"
                    : item.state === "pass"
                      ? "border-emerald-300/25 bg-emerald-500/[0.08] text-emerald-50/90"
                      : "border-white/12 bg-white/[0.03] text-white/55"
                }`}
              >
                <span className="mr-1 font-semibold">
                  {item.state === "pass" ? "通过" : item.state === "fail" ? "不通过" : item.state === "not_required" ? "不适用" : "未检"}
                </span>
                {item.labelZh}
                <span className="block text-xs text-white/55">{item.detailZh}</span>
              </li>
            ))}
          </ul>
        </div>

              <button type="button" onClick={() => selectPhase("edit")} className="mt-3 min-h-11 rounded border border-white/20 px-3 text-xs">查看质检详情与修复</button>
            </section>
            <section data-manhua-final-section="delivery" className="min-w-0 rounded-xl border border-white/15 bg-white/[0.03] p-3 lg:order-3"><h2 className="mb-2 text-sm font-semibold">导出交付</h2><div id="manhua-final-delivery-host" /></section>
            <section data-manhua-final-section="timeline" className="min-w-0 rounded-xl border border-white/15 bg-white/[0.03] p-3 lg:order-1">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">时间线 · 第{focusEpisode}集</h2><button type="button" className="min-h-11 rounded border border-white/20 px-3 text-xs" onClick={() => selectPhase("edit")}>查看与调整剪辑</button></div>
              <p data-manhua-final-media-shots={`${reviewMediaShotCount}/${reviewClipTimelineSegments.length}`} className="mt-1 text-xs text-white/55">{reviewClipTimelineSegments.length ? `${reviewMediaShotCount ? "当前裁切与排序" : "计划时间线"} · ${reviewTimeline.totalSec}s · ${reviewMediaShotCount}/${reviewClipTimelineSegments.length} 镜有成片` : "暂无剪辑计划 · 0镜"} · {finalCutStale ? "旧成片已失效，请重新合成" : finalCutVerified ? "当前成片来源已核对" : "最终成片尚未核验"}</p>
              <div data-manhua-final-timeline-steps className="mt-4 flex items-start justify-between">
                {["素材上传", "初版生成", "质检完成", "待终审", "导出交付"].map((label, index) => (
                  <div key={label} data-manhua-final-timeline-state={finalProgressStates[index] ? "complete" : index === finalCurrentProgressIndex ? "current" : "pending"} className="relative flex flex-1 flex-col items-center gap-1 text-center text-[10px] text-white/45">
                    {index < 4 ? <span className="absolute left-1/2 top-3 h-px w-full bg-white/15" /> : null}
                    <span className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border font-bold ${finalProgressStates[index] ? "border-emerald-500 bg-emerald-500 text-white" : index === finalCurrentProgressIndex ? "border-amber-400 bg-amber-50 text-amber-800" : "border-white/25 bg-slate-950/80 text-white/60"}`}>{finalProgressStates[index] ? "✓" : index + 1}</span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              {finalVideoUrl ? <video controls preload="metadata" src={finalVideoUrl} className="mx-auto my-3 max-h-40 w-full rounded-lg bg-black" /> : <p className="py-3 text-xs text-white/50">尚无整集成片，请先处理上方缺口。</p>}
              <details data-manhua-review-timeline className="mt-3"><summary className="min-h-11 cursor-pointer py-3 text-sm text-white/70">查看逐镜剪辑计划 · {shots.length} 镜</summary><div className="mt-2 flex gap-2 overflow-x-auto pb-2">{reviewClipTimelineSegments.map(segment => <button type="button" key={segment.shotIndex} data-manhua-review-shot={segment.shotIndex} data-review-duration={segment.durationSec} onClick={() => { const index = shots.findIndex(shot => shot.index === segment.shotIndex); if (index >= 0) setShotIndex(index); selectPhase("edit"); }} className="min-h-16 min-w-32 shrink-0 rounded-lg border border-white/20 bg-white/[0.04] p-3 text-left text-xs"><strong>第{segment.shotIndex}镜 · {segment.durationSec.toFixed(1)}s</strong><span className="mt-1 block text-white/50">入{segment.inSec.toFixed(1)}s / 出{segment.outSec.toFixed(1)}s · {segment.hasMedia ? "已有片段" : "待生成"}</span></button>)}</div></details>
            </section>
          </div>
        </div>
      ) : null}
      {/* 阻断卡集中显示：不藏提示、不替用户点按钮，只把「卡着几条、先解哪条、点哪跳去修」说清 */}
      {mainTask.blocked && activePhase !== "final" ? (
        <details
          key={`blockers-${activePhase}`}
          open={activePhase !== "storyboard" && activePhase !== "edit" && activePhase !== "assets"}
          data-manhua-blocker-card
          data-manhua-blocker-count={mainTask.blockers.length}
          className="shrink-0 border-b border-white/15 bg-white/[0.04] px-3 py-2"
        >
          <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[12px] font-semibold text-white/80">{mainTask.headlineZh}</span>
            <span className="mh-hint text-[10px] text-white/60">{mainTask.hintZh}</span>
          </summary>
          <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
            {mainTask.blockers.map((issue) => (
              <li key={issue.id}>
                <button
                  type="button"
                  data-manhua-blocker={issue.id}
                  data-manhua-blocker-phase={issue.phase}
                  onClick={() => onOpenAdvisorIssue?.(issue.id)}
                  className={`w-full rounded border px-2 py-1 text-left text-[10px] leading-4 ${
                    issue.phase === activePhase
                      ? "border-white/20 bg-white/[0.06] text-white/80 hover:bg-white/[0.1]"
                      : "border-white/12 bg-white/[0.03] text-white/65 hover:bg-white/[0.07]"
                  }`}
                >
                  <span className="block font-semibold">{workflowPhases.find((p) => p.id === issue.phase)?.label || "制作"} · 未通过</span>
                  <span className="mt-1 block">{issue.text.replace(/^关键静帧被拦：/, "关键静帧：")}</span>
                  <span className="mt-1 block" data-manhua-resolution>处理办法：{manhuaIssueResolutionZh(issue)}</span>
                </button>
              </li>
            ))}
          </ul>
          {mainTask.advisories.length ? (
            <p
              data-manhua-advisory-count={mainTask.advisories.length}
              className="mh-hint mt-1.5 text-[10px] leading-4 text-white/45"
            >
              另有 {mainTask.advisories.length} 条提醒（不挡出片）：{mainTask.advisories[0]!.text}
            </p>
          ) : null}
        </details>
      ) : null}

      {/* 0917 线上实测：3D 模型面板的「绑骨」在任何阶段都可点，弹层却只在资产阶段挂载 → 分镜阶段点了静默无反应。挪到阶段分支外，与阶段无关。 */}
      {autoRigAsset && autoRigEligibility?.eligible && autoRigEligibility.currentModel3d?.status === "succeeded" && onApplyRiggedModel ? (
        <div data-manhua-model-overlay className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-4">
          <ManhuaAutoRigEditor
            key={`${autoRigAsset.id}:${autoRigEligibility.sourceVersion}`}
            onAdvisorControl={onAdvisorRigControl}
            assetRef={autoRigAsset.id}
            label={autoRigAsset.labelZh || "当前人物"}
            sourceJobId={autoRigEligibility.currentModel3d.taskId}
            sourceVersion={autoRigEligibility.sourceVersion}
            modelHeightM={autoRigEligibility.currentModel3d.glbHeightM}
            disabled={Boolean(factoryBusy) || asset3dBusyIds.includes(autoRigAsset.id)}
            onApply={onApplyRiggedModel}
            onClose={() => setAutoRigAssetId(null)}
          />
        </div>
      ) : null}
      {/* 同上：3D 模型面板「预览」在任何阶段可点，弹层只在资产阶段挂载 → 一并挪出阶段分支 */}
      {model3dPreview ? (
        <div
          data-manhua-model-overlay
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 px-4 py-6"
          onClick={() => setModel3dPreview(null)}
        >
          <div
            className="w-full max-w-3xl space-y-3 rounded-2xl border border-cyan-300/20 bg-[#101417] p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-white/90">
                  {model3dPreview.labelZh}
                </div>
                <div className="text-[10px] text-white/45">
                  可旋转检查造型与比例；跛行等动作仍由分镜运动规格控制
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModel3dPreview(null)}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/65 hover:bg-white/[0.06]"
              >
                关闭
              </button>
            </div>
            <ModelViewer glbUrl={model3dPreview.url} height={520} />
          </div>
        </div>
      ) : null}
      {activePhase === "outline" ? (
        <div
          data-manhua-phase-panel="outline"
          className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6"
        >
          <div className="mx-auto w-full" data-manhua-outline-surface>
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-[15px] font-semibold text-white/95">系列梗概</div>
                <p className="mh-hint mt-1 text-[11px] leading-5 text-white/45">
                  聚焦故事核心；选择分集后，从顶部主按钮进入下一阶段。
                </p>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] text-white/45">
                当前第 {focusEpisode} 集 / 共 {Math.max(episodeCount, outlineEpisodes.length, 1)} 集
              </span>
            </div>
            <div data-manhua-series-summary-card className="relative mt-4 rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-cyan-500/[0.08] to-white/[0.025] p-5 shadow-[0_18px_50px_rgba(0,0,0,0.18)]">
              <div className="text-[15px] font-semibold text-white/95">
                {seriesTitle || topic || "未命名系列"}
              </div>
              {(logline || topic) && (
                <p className="mt-2 text-[12px] leading-6 text-white/65">
                  {logline || topic}
                </p>
              )}
              {projectBibleSummary ? (
                <p className="mh-hint mt-2 text-[11px] text-white/40">{projectBibleSummary}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-white/45">
                <span>共 {Math.max(episodeCount, outlineEpisodes.length, 1)} 集</span>
                <span aria-hidden>·</span>
                <span>当前第 {focusEpisode} 集</span>
                {artStyleLabelZh ? (
                  <>
                    <span aria-hidden>·</span>
                    <span>{artStyleLabelZh}</span>
                  </>
                ) : null}
              </div>
              {onOpenAdvisorTemplates || rewriteWorkspace ? (
                <div className="mt-4 flex flex-wrap items-start gap-2">
                  {onOpenAdvisorTemplates ? <button
                    type="button"
                    data-manhua-outline-ai-optimize
                    onClick={onOpenAdvisorTemplates}
                    className="shrink-0 rounded-xl border border-cyan-300/45 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/20"
                  >
                    AI 优化梗概
                  </button> : null}
                  {rewriteWorkspace ? <button
                    type="button"
                    data-manhua-outline-template-entry
                    aria-expanded={outlineTemplateOpen}
                    aria-controls="manhua-outline-template-panel"
                    onClick={() => setOutlineTemplateOpen(value => !value)}
                    className="min-h-10 rounded-xl border border-violet-300/50 bg-violet-500/15 px-4 py-2 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/25"
                  >剧情增强模板 · 自选付费改写</button> : null}
                </div>
              ) : null}
              {rewriteWorkspace ? <div id="manhua-outline-template-panel" data-manhua-outline-template-panel hidden={!outlineTemplateOpen} className="mt-3">{rewriteWorkspace}</div> : null}
            </div>
            {outlineEpisodes.length ? (
              <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3" aria-label="分集卡片" data-manhua-episode-grid>
                {outlineEpisodes.map((ep) => (
                  <button
                    key={ep.index}
                    type="button"
                    onClick={() => onFocusEpisode(ep.index)}
                    data-manhua-episode-card={ep.index}
                    aria-pressed={focusEpisode === ep.index}
                    className={`min-h-[132px] rounded-2xl border px-4 py-3.5 text-left transition ${
                      focusEpisode === ep.index
                        ? "border-cyan-300/55 bg-cyan-500/12 text-cyan-50 shadow-[0_12px_28px_rgba(34,211,238,0.08)]"
                        : "border-white/10 bg-white/[0.025] text-white/70 hover:border-white/20 hover:bg-white/[0.055]"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-white/55"><span>第 {ep.index} 集</span>{focusEpisode === ep.index ? <span>当前</span> : null}</div>
                    <div className="truncate text-[12px] font-medium">
                      {ep.title || `第${ep.index}集`}
                    </div>
                    <p className="mt-2 line-clamp-3 text-xs leading-5 text-white/60">{ep.body?.trim() || "本集尚无剧情正文"}</p>
                  </button>
                ))}
              </div>
            ) : null}
            {episodeEditor ? <div className="mt-4" data-manhua-episode-editor>{episodeEditor}</div> : null}
            <details className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-3" data-manhua-outline-details>
              <summary className="cursor-pointer text-xs font-medium text-white/70">当前集详情与修复工具</summary>
              {!episodeEditor && outlineEpisodes.find((ep) => ep.index === focusEpisode)?.body ? (
                <div className="mt-3" data-manhua-episode-story>
                  <p className="whitespace-pre-wrap text-sm leading-6 text-white/70">{outlineEpisodes.find((ep) => ep.index === focusEpisode)?.body}</p>
                  {outlineEpisodes.find((ep) => ep.index === focusEpisode)?.endHook ? <p className="mt-3 text-xs text-amber-100/80">片尾悬念：{outlineEpisodes.find((ep) => ep.index === focusEpisode)?.endHook}</p> : null}
                </div>
              ) : null}
              <ManhuaTimingRecovery body={outlineEpisodes.find(ep => ep.index === focusEpisode)?.body || ""}
                disabled={Boolean(factoryBusy)} onRepair={onUpdateShotTiming} />
              {onChangeStoryEmotion ? (
                <ManhuaStoryEmotionPanel
                  episode={focusEpisode}
                  segmentCount={segments.length || 1}
                  scriptVersionKey={String(storyEmotionScriptVersionKey || "")}
                  analysis={storyEmotion}
                  disabled={Boolean(factoryBusy)}
                  onChange={onChangeStoryEmotion}
                />
              ) : null}
            </details>
            {!outlineConfirmed && !writerPackReady ? (
              <p className="mt-4 text-[11px] text-amber-100/80">
                请先在「编剧」扩写或导入剧本，再回来确认大纲。
              </p>
            ) : null}
            <div className="mt-5 flex flex-wrap items-center justify-end gap-3" data-manhua-phase-footer-action="outline">
              {outlineComplete && dockCanvas ? (
                <button type="button" data-manhua-action="outline-open-canvas"
                  onClick={() => {
                    enterCanvasAfterPhaseRef.current = true;
                    setNarrowWorkbenchColumn("preview");
                    setActivePhase("storyboard");
                  }}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-cyan-400/35 px-5 text-sm font-semibold text-cyan-900">
                  <LayoutGrid className="h-4 w-4" /> 进入漫剧画布
                </button>
              ) : null}
              {!outlineConfirmed && onRestoreOutlineConfirmation ? (
                <button
                  type="button"
                  data-manhua-action="restore-outline-confirmation"
                  disabled={Boolean(factoryBusy)}
                  onClick={onRestoreOutlineConfirmation}
                  className="inline-flex min-h-12 items-center rounded-xl border border-violet-300/50 px-5 text-sm font-semibold text-violet-900 disabled:opacity-40"
                >
                  只恢复确认（不重铺已有静帧与片段）
                </button>
              ) : null}
              <button
                type="button"
                data-manhua-action="ashuo-step-generate"
                disabled={factoryBusy || nextCta.kind === "idle_done"}
                onClick={runNextCta}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-violet-600 px-6 text-sm font-bold text-white shadow-[0_12px_28px_rgba(109,74,255,.28)] disabled:opacity-40"
              >
                {nextCta.labelZh}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {activePhase === "assets" ? (
        <div
          data-manhua-phase-panel="assets"
          data-manhua-assets-ready={assetsComplete ? "true" : "false"}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="mx-auto flex h-full min-h-0 w-full flex-col" data-manhua-assets-surface>
            <div data-manhua-assets-scroll className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6">
            {!outlineComplete ? <p className="mb-2 text-[11px] text-amber-100/80">参考图可先上传；确认剧本大纲后才能生成设定图或进入分镜。</p> : null}
            {outlineComplete && !outlineConfirmed ? (
              <p data-manhua-outline-unconfirmed className="mb-3 text-[11px] text-amber-100/80">
                编导区已解锁，当前剧本尚未确认；已有参考图不代表剧本资产已齐备。
              </p>
            ) : null}
            <div
              data-manhua-assets-secondary-tools
              className="flex flex-wrap items-start justify-between gap-3"
            >
              <div>
                <div className={`text-[15px] font-bold tracking-wide text-white/95 ${compactUi ? "hidden" : ""}`}>
                  生成本集角色设定卡
                </div>
                <p className="mh-hint mt-1 text-[11px] leading-5 text-white/45">
                  {assetCanon?.characters.length
                    ? "以剧本人物表与系列场景池为准；使用页底主按钮生成定妆与场景空镜。"
                    : "人物、场景、服装、道具分栏上传或生成，上传时先选分类，不设未归类池。"}
                  {customSummaryZh ? ` 已归类：${customSummaryZh}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {/* 入口去重（0901 用户令）：「选角色」此前有三个入口——这里的「库角色（可选）」、
                    下方「当前出演人物·去选人物」、底部准入区「尚未选角色·点此更换」。
                    正宗入口收敛为「当前出演人物」区（能看到已选谁再换）；底部那个是准入
                    检查的就地修复口，各司其职。此处的远端重复按钮删除。 */}
                <button
                  type="button"
                  onClick={() => onOpenAssetWall?.()}
                  className="rounded-lg border border-white/12 px-2.5 py-1.5 text-[11px] text-white/70 hover:bg-white/[0.06]"
                >
                  库场景·道具（可选）
                </button>
                {onRegenerateAssetsFromScript ? (
                  <button
                    type="button"
                    data-manhua-action="regen-assets-from-script"
                    disabled={Boolean(factoryBusy)}
                    onClick={() => {
                      if (!outlineComplete) {
                        toast.error("还差一步", { description: "请先确认剧本大纲" });
                        return;
                      }
                      if (!assetGate.castLocked || !assetGate.sceneLocked) {
                        toast.error("还差一步", {
                          description: !assetGate.castLocked
                            ? "请先锁定人物（剧本人物表或勾选人物参考）"
                            : "请先锁定场景（剧本场景表或勾选场景参考）",
                        });
                        return;
                      }
                      void onRegenerateAssetsFromScript();
                    }}
                    className="rounded-lg border border-amber-300/45 bg-amber-500/20 px-3 py-1.5 text-[12px] font-semibold text-amber-50 disabled:opacity-45"
                    title="清掉与现稿不符的旧人物/场景设定图，再按剧本重出（会扣积分）"
                  >
                    按剧本重出设定图
                  </button>
                ) : null}
                {assetStashCount > 0 && onRestoreAssetStash ? (
                  <button
                    type="button"
                    data-manhua-action="restore-asset-stash"
                    onClick={onRestoreAssetStash}
                    className="rounded-lg border border-emerald-300/50 bg-emerald-500/20 px-3 py-1.5 text-[12px] font-semibold text-emerald-50 hover:bg-emerald-500/30"
                    title="重出/误删前存下的旧设定图都在暂存区，点此把被清掉的救回画布"
                  >
                    暂存区救回 {assetStashCount} 张
                  </button>
                ) : null}
                {unadoptedSheetCount > 0 && onAdoptEpisodeSheets ? (
                  <button
                    type="button"
                    data-manhua-action="adopt-episode-sheets"
                    disabled={Boolean(factoryBusy)}
                    onClick={onAdoptEpisodeSheets}
                    className="rounded-lg border border-cyan-300/50 bg-cyan-500/20 px-3 py-1.5 text-[12px] font-semibold text-cyan-50 hover:bg-cyan-500/30 disabled:opacity-45"
                    title="这些设定图已经出好了，但还没挂上 @ 号，静帧锁不到它们的脸与场景。点此挂回，不重画、不扣积分"
                  >
                    认领 {unadoptedSheetCount} 张设定图（不扣积分）
                  </button>
                ) : null}
              </div>
            </div>

            <details
              data-manhua-asset-status-overview
              aria-label="资产锚点与状态"
              className="mt-2 rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2"
            >
              <summary className="cursor-pointer text-[11px] font-semibold text-white/75">
                资产清单与进度
                <span className="ml-2 font-normal text-white/55">有图 {assetOverviewCounts.ready}/{assetOverviewCounts.total}</span>
                {assetOverviewCounts.running ? <span className="ml-2 text-sky-200">生成中 {assetOverviewCounts.running}</span> : null}
                {assetOverviewCounts.failed ? <span className="ml-2 text-rose-200">失败 {assetOverviewCounts.failed}</span> : null}
                <span className="ml-2 font-normal text-white/45">展开按名称定位</span>
              </summary>
              <div className="mt-2 grid grid-cols-1 gap-2 xl:grid-cols-4">
              {assetOverview.map((section) => {
                const counts = section.rows.reduce<Record<ManhuaAssetOverviewStatus, number>>(
                  (summary, row) => ({ ...summary, [row.status]: summary[row.status] + 1 }),
                  { ready: 0, pending: 0, running: 0, failed: 0 },
                );
                const statusLabel: Record<string, string> = {
                  ready: "有图", pending: "待补", running: "生成中", failed: "失败",
                };
                const statusClass: Record<string, string> = {
                  ready: "border-emerald-300/25 bg-emerald-400/10 text-emerald-100/85",
                  pending: "border-white/10 bg-white/[0.035] text-white/55",
                  running: "border-sky-300/30 bg-sky-400/10 text-sky-100",
                  failed: "border-rose-300/30 bg-rose-400/10 text-rose-100",
                };
                const selected = activeAssetRole === section.role;
                return (
                  <div key={section.role} className="min-w-0 rounded-lg border border-white/10 bg-black/20 px-2.5 py-2">
                    <button
                      type="button"
                      data-manhua-asset-overview-category={section.role}
                      aria-pressed={selected}
                      onClick={() => {
                        setActiveAssetRole(section.role);
                        setOpenCustomRefRoles((prev) => ({ ...prev, [section.role]: true }));
                        window.requestAnimationFrame(() => {
                          document.querySelector(`[data-manhua-custom-refs-role="${section.role}"]`)?.scrollIntoView({ block: "nearest" });
                        });
                      }}
                      className={`flex w-full items-center justify-between gap-2 text-left text-[11px] font-semibold ${selected ? "text-cyan-100" : "text-white/85"}`}
                    >
                      <span>{section.titleZh} · {section.rows.length}</span>
                      <span className="text-[9px] font-normal text-white/45">
                        有图 {counts.ready} · 待补 {counts.pending}{counts.running ? ` · 生成中 ${counts.running}` : ""}{counts.failed ? ` · 失败 ${counts.failed}` : ""}
                      </span>
                    </button>
                    <div className="mt-1.5 flex max-h-16 flex-wrap gap-1 overflow-y-auto" data-manhua-asset-overview-anchors={section.role}>
                      {section.rows.length ? section.rows.map((row) => (
                        <button
                          key={row.id}
                          type="button"
                          data-manhua-asset-overview-anchor={row.id}
                          data-manhua-asset-overview-status={row.status}
                          title={`${row.label} · ${statusLabel[row.status]}`}
                          onClick={() => {
                            setActiveAssetRole(section.role);
                            setOpenCustomRefRoles((prev) => ({ ...prev, [section.role]: true }));
                            window.requestAnimationFrame(() => {
                              const target = section.role === "wardrobe"
                                ? document.querySelector("[data-manhua-look-sets]")
                                : Array.from(document.querySelectorAll("[data-manhua-asset-entity]")).find(
                                    (element) => element.getAttribute("data-manhua-asset-entity") === row.id,
                                  ) || document.querySelector(`[data-manhua-custom-refs-role="${section.role}"]`);
                              target?.scrollIntoView({ block: "nearest" });
                            });
                          }}
                          className={`max-w-full truncate rounded border px-1.5 py-0.5 text-[9px] ${statusClass[row.status] || statusClass.pending}`}
                        >
                          {row.label} · {statusLabel[row.status] || "待补"}
                        </button>
                      )) : <span className="text-[9px] text-white/35">暂无剧本锚点或已保存造型</span>}
                    </div>
                  </div>
                );
              })}
              </div>
            </details>

            {canonWriterDriftHintZh ? (
              <div
                data-manhua-canon-drift-banner
                className="mt-3 rounded-xl border border-rose-400/50 bg-rose-500/15 px-3 py-2.5"
              >
                <p className="text-[12px] font-semibold text-rose-50">⚠ 角色对不上：设定图还是旧剧本的人</p>
                <p className="mt-1 text-[11px] leading-5 text-rose-50/85">{canonWriterDriftHintZh}</p>
              </div>
            ) : null}

            {assetScriptStaleHintZh ? (
              <div
                data-manhua-asset-stale-banner
                className="mt-3 rounded-xl border border-amber-300/40 bg-amber-500/15 px-3 py-2.5"
              >
                <p className="text-[12px] font-semibold text-amber-50">{assetScriptStaleHintZh}</p>
                <p className="mh-hint mt-1 text-[10px] leading-4 text-amber-50/70">
                  重写剧本后旧人物图不会自动继续用。点右上「按剧本重出设定图」清掉旧生成图并按现稿重出；你手动上传的参考会保留。
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {onPurgeStaleAssets ? (
                    <button
                      type="button"
                      disabled={factoryBusy}
                      onClick={() => onPurgeStaleAssets()}
                      className="rounded-lg border border-white/25 bg-white/[0.08] px-3 py-1.5 text-[11px] font-bold text-white/85 disabled:opacity-45"
                    >
                      只清掉旧图（不出图 · 不扣费）
                    </button>
                  ) : null}
                  {onRegenerateAssetsFromScript ? (
                    <button
                      type="button"
                      disabled={factoryBusy}
                      onClick={() => void onRegenerateAssetsFromScript()}
                      className="rounded-lg border border-amber-200/50 bg-amber-400/25 px-3 py-1.5 text-[11px] font-bold text-amber-50 disabled:opacity-45"
                    >
                      清掉并按剧本重出（将扣费）
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {segmentCastMismatchHintZh ? (
              <div
                data-manhua-cast-mismatch
                className="mt-3 rounded-xl border border-rose-400/45 bg-rose-500/[0.12] p-3"
              >
                <div className="text-[11px] font-semibold text-rose-50">
                  资产对不上剧本，已暂停出片
                </div>
                <p className="mt-1 text-[10px] leading-4 text-rose-50/80">
                  {segmentCastMismatchHintZh}
                </p>
                <button
                  type="button"
                  data-manhua-action="regenerate-assets-from-script"
                  disabled={factoryBusy || !onRegenerateAssetsFromScript}
                  onClick={() => void onRegenerateAssetsFromScript?.()}
                  className="mt-2 rounded-lg border border-rose-300/50 bg-rose-500/25 px-2.5 py-1 text-[11px] font-semibold text-rose-50 hover:bg-rose-500/40 disabled:opacity-45"
                >
                  按剧本重出角色图
                </button>
              </div>
            ) : null}

            {/* 与上面那条分开：那是「图对不上名字」要重出，这是「还没出图」要生成 */}
            {segmentNoFaceLockHintZh ? (
              <div
                data-manhua-no-face-lock
                className="mt-3 rounded-xl border border-amber-400/45 bg-amber-500/[0.12] p-3"
              >
                <div className="text-[11px] font-semibold text-amber-50">
                  还没锁脸，已暂停出片
                </div>
                <p className="mt-1 text-[10px] leading-4 text-amber-50/80">
                  {segmentNoFaceLockHintZh}
                </p>
                <button
                  type="button"
                  data-manhua-action="prepare-images-for-face-lock"
                  disabled={factoryBusy || !onConfirmAssetsAndPrepareImages}
                  onClick={() => void onConfirmAssetsAndPrepareImages?.()}
                  className="mt-2 rounded-lg border border-amber-300/50 bg-amber-500/25 px-2.5 py-1 text-[11px] font-semibold text-amber-50 hover:bg-amber-500/40 disabled:opacity-45"
                >
                  出齐定妆图
                </button>
              </div>
            ) : null}

            <div data-manhua-custom-refs className="mt-3 space-y-2">
              {(
                [
                  {
                    role: "character" as const,
                    titleZh: "我的角色",
                    hintZh: "上传人物参考，或基于库生成新人物。只进人物垫图/融图。",
                    border: "border-violet-400/30 bg-violet-500/[0.07]",
                    titleCls: "text-violet-50/90",
                    btnCls:
                      "border-violet-300/40 bg-violet-500/15 text-violet-50 hover:bg-violet-500/25",
                    seedReady: Boolean(characterIds[0] || ancientArchetypeIds[0]),
                    seedId: characterIds[0] || ancientArchetypeIds[0] || "",
                    genLabelZh: "基于库生成新人物",
                  },
                  {
                    role: "scene" as const,
                    titleZh: "我的场景",
                    hintZh: "上传场景空镜参考，或基于库生成新场景。与人物分栏，不混排。",
                    border: "border-emerald-400/30 bg-emerald-500/[0.07]",
                    titleCls: "text-emerald-50/90",
                    btnCls:
                      "border-emerald-300/40 bg-emerald-500/15 text-emerald-50 hover:bg-emerald-500/25",
                    seedReady: Boolean(sceneId),
                    seedId: sceneId || "",
                    genLabelZh: "基于库生成新场景",
                  },
                  {
                    role: "wardrobe" as const,
                    titleZh: "我的服装（造型子类）",
                    hintZh:
                      "上传换装/妆造参考，编入造型套后按段手选启用。每人最多 3 套；换装不改脸号。",
                    border: "border-rose-400/30 bg-rose-500/[0.07]",
                    titleCls: "text-rose-50/90",
                    btnCls:
                      "border-rose-300/40 bg-rose-500/15 text-rose-50 hover:bg-rose-500/25",
                    seedReady: Boolean(characterIds[0] || ancientArchetypeIds[0]),
                    seedId: characterIds[0] || ancientArchetypeIds[0] || "",
                    genLabelZh: "基于库生成新服装",
                  },
                  {
                    role: "prop" as const,
                    titleZh: "我的道具",
                    hintZh:
                      "上传独立道具参考（每行 3 张）。可挂进造型套搭配；定妆卡特写格另有 @道具 子号。",
                    border: "border-amber-400/30 bg-amber-500/[0.07]",
                    titleCls: "text-amber-50/90",
                    btnCls:
                      "border-amber-300/40 bg-amber-500/15 text-amber-50 hover:bg-amber-500/25",
                    seedReady: Boolean(propIds[0]),
                    seedId: propIds[0] || "",
                    genLabelZh: "基于库生成新道具",
                  },
                ] as const
              ).filter((sec) => sec.role === activeAssetRole).map((sec) => {
                const refs = customAssetRefs.filter((r) => r.role === sec.role);
                // 同名多版本按剧本实体收成一组：组头写当前采用的是哪张，缺当前版本的实体排前面
                const roleGroups = buildManhuaAssetRoleGroups({
                  refs: customAssetRefs,
                  assetCanon,
                  role: sec.role,
                });
                // 传过参考图的栏默认展开（用户正在用），空栏默认收起
                const expanded = compactUi ? true : (openCustomRefRoles[sec.role] ?? refs.length > 0);
                const toggle = () => {
                  // 收起该栏时必须清掉该栏的勾：卡片连同勾选框一起被摘掉，
                  // 而底部批量条是四栏共用的——留着勾等于让用户对看不见的图执行删除
                  // / 改分类（审查 P1 实锤）。
                  if (expanded) {
                    setSelectedAssetIds((prev) => {
                      const next = new Set(prev);
                      for (const r of refs) next.delete(r.id);
                      return next;
                    });
                  }
                  setOpenCustomRefRoles((prev) => ({ ...prev, [sec.role]: !expanded }));
                };
                return (
                  <div
                    key={sec.role}
                    data-manhua-custom-refs-role={sec.role}
                    data-manhua-custom-refs-expanded={expanded ? "1" : "0"}
                    className={`rounded-xl border p-3 ${sec.border}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={toggle}
                          aria-expanded={expanded}
                          className={`flex items-center gap-1 text-[11px] font-semibold ${sec.titleCls}`}
                        >
                          <span aria-hidden className="text-white/40">{expanded ? "▾" : "▸"}</span>
                          {sec.titleZh}
                          <span className="ml-1 font-normal text-white/40">· {roleGroups.headerCountZh}</span>
                        </button>
                        {expanded ? (
                          <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/45">{sec.hintZh}</p>
                        ) : (
                          <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/35">
                            {refs.length ? "点标题展开管理" : "点标题展开：上传参考图 / 基于库生成"}
                          </p>
                        )}
                      </div>
                      <div className={`flex flex-wrap gap-1.5 ${expanded ? "" : "hidden"}`}>
                        {sec.role === "prop" && onImportPropSheetFile ? (
                          <label
                            className={`inline-flex cursor-pointer items-center rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${sec.btnCls}`}
                            title="一张图里挤了多件道具？上传整张拼板，自动切成单件图分别进本栏"
                          >
                            拼板拆分
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void onImportPropSheetFile(file);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        ) : null}
                        {sec.role === "scene" && onAdoptStockSceneReference ? (
                          <button
                            type="button"
                            data-manhua-action="stock-scene-reference"
                            aria-expanded={stockSceneOpen}
                            onClick={() => setStockSceneOpen((v) => !v)}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${sec.btnCls}`}
                            title="从图库挑一张照片作本集场景的空间/画风参考；不入片、不进角色"
                          >
                            图库场景参考
                          </button>
                        ) : null}
                        {onGenerateCustomAssetFromLibrary ? (
                          <button
                            type="button"
                            data-manhua-action="generate-asset-from-library"
                            disabled={!outlineComplete || factoryBusy || !sec.seedReady}
                            onClick={() =>
                              void onGenerateCustomAssetFromLibrary({
                                role: sec.role,
                                seedLibraryId: sec.seedId,
                              })
                            }
                            className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-white/70 hover:bg-white/[0.06] disabled:opacity-40"
                          >
                            {sec.genLabelZh}
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {expanded && sec.role === "scene" && stockSceneOpen && onAdoptStockSceneReference ? (
                      <p className="mt-2 text-[10px] text-white/45" data-manhua-stock-scene-panel>图库照片只作场景参考（空间/画风），不直接入片、不能当人物或角色卡。</p>
                    ) : null}
                    {sec.role === "scene" && onAdoptStockSceneReference ? (
                      <StockFootageDrawer
                        open={expanded && stockSceneOpen}
                        onClose={() => setStockSceneOpen(false)}
                        title="为本集场景找参考图"
                        purpose="manhua"
                        usage="reference"
                        kind="photo"
                        context={{ projectId: stockProjectId, note: "漫剧场景参考图" }}
                        confirmLabel="采用为场景参考"
                        onPick={async ({ asset }) => {
                          // 挂参考图失败时抛错由抽屉提示并保持打开；只有成功才关抽屉
                          await onAdoptStockSceneReference(asset);
                          setStockSceneOpen(false);
                        }}
                      />
                    ) : null}
                    {expanded && refs.length ? (
                      <div
                        className="mt-2 grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3"
                        data-manhua-asset-entity-grid
                      >
                        {roleGroups.groups.map((group) => (
                        <div
                          key={group.key}
                          data-manhua-asset-entity={group.key}
                          data-manhua-asset-entity-current={group.hasCurrent ? "1" : "0"}
                          className={
                            group.kind === "flat"
                              ? ""
                              : `rounded-lg border px-2 py-2 ${
                                  group.kind === "unclaimed"
                                    ? "border-white/10 bg-white/[0.02]"
                                    : group.hasCurrent
                                      ? "border-white/10 bg-white/[0.03]"
                                      : "border-amber-300/30 bg-amber-500/[0.06]"
                                }`
                          }
                        >
                          {group.kind === "flat" ? null : (
                            <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold text-white/85">{group.titleZh}</span>
                              <span
                                data-manhua-asset-entity-current-zh
                                className={`text-xs ${
                                  group.hasCurrent ? "text-white/45" : "text-amber-100/85"
                                }`}
                              >
                                {group.currentZh}
                              </span>
                              <span className="text-xs text-white/45">· {group.refs.length} 张</span>
                            </div>
                          )}
                          {group.sharedNoteZh ? (
                            <p className="mh-hint text-[10px] leading-4 text-white/40">{group.sharedNoteZh}</p>
                          ) : null}
                          <div data-manhua-asset-card-media className={group.kind === "entity" && compactUi ? "grid grid-cols-[minmax(0,1fr)_3.5rem] gap-2" : ""}>
                          <div
                            className={
                              group.kind === "entity"
                                ? compactUi
                                  ? "grid grid-cols-1 gap-2"
                                  : "flex gap-2 overflow-x-auto pb-2 [&>div]:w-72 [&>div]:shrink-0"
                                : "grid grid-cols-2 gap-2 sm:grid-cols-3"
                            }
                          >
                        {group.refs.map((ref) => {
                          const groupUseZh = group.useZhByRefId[ref.id] || "";
                          const groupAlsoInZh = group.alsoInZhByRefId[ref.id] || "";
                          const lockTag =
                            assetLockRegistry.slots.find((s) => s.path === ref.url)?.tag ||
                            assetLockRegistry.byRole[sec.role].find((s) => s.id === ref.id)?.tag;
                          // 卡片名永远优先真人名：labelZh 空时回查认领锚点名，别让 @角色N 独占卡面
                          const displayNameZh =
                            ref.labelZh || (ref.claimedAnchorNamesZh || [])[0] || "";
                          const claimOptions: ManhuaWriterAssetAnchor[] =
                            ref.role === "character"
                              ? assetCanon?.characters || []
                              : ref.role === "scene"
                                ? assetCanon?.locations || []
                                : ref.role === "prop"
                                  ? assetCanon?.props || []
                                  : [];
                          const claimedCharacterAnchors =
                            ref.role === "character"
                              ? claimOptions.filter((anchor) =>
                                  customAssetRefClaimsAnchor(ref, anchor),
                                )
                              : [];
                          const primaryDuty: ManhuaCharacterPrimaryDuty | null =
                            ref.refDuty === "identity" || ref.refDuty === "look"
                              ? ref.refDuty
                              : null;
                          const primaryAnchor =
                            claimedCharacterAnchors.length === 1
                              ? claimedCharacterAnchors[0]!
                              : null;
                          const claimEntry = resolveManhuaAssetClaimEntry({
                            role: ref.role,
                            primaryDuty,
                            canonCharacterCount: assetCanon?.characters.length || 0,
                            claimedCharacterCount: claimedCharacterAnchors.length,
                          });
                          const primaryRefId =
                            primaryAnchor && primaryDuty
                              ? findManhuaCharacterPrimaryRefId(customAssetRefs, {
                                  anchorId: primaryAnchor.id,
                                  duty: primaryDuty,
                                })
                              : null;
                          const primaryGroupRefIds =
                            primaryAnchor && primaryDuty
                              ? customAssetRefs
                                  .filter(
                                    (candidate) =>
                                      candidate.role === "character" &&
                                      candidate.refDuty === primaryDuty &&
                                      customAssetRefClaimsAnchor(candidate, primaryAnchor),
                                  )
                                  .map((candidate) => candidate.id)
                              : [];
                          const isPrimaryRef = primaryRefId === ref.id;
                          const isAlternativeRef = Boolean(primaryRefId && !isPrimaryRef);
                          const needsReview = ref.reviewStatus === "needs_review";
                          const model3dEligibility = evaluateManhuaAsset3dEligibility(ref);
                          const currentModel3d = model3dEligibility.currentModel3d;
                          const cardExpanded = isManhuaAssetCardExpanded({
                            compactUi,
                            expandedIds: expandedAssetIds,
                            collapsedIds: collapsedAssetIds,
                            id: ref.id,
                            needsReview,
                          });
                          return (
                          <div
                            key={ref.id}
                            data-manhua-custom-ref-id={ref.id}
                            data-manhua-asset-lock-tag={lockTag || ""}
                            data-manhua-primary-ref={isPrimaryRef ? "true" : "false"}
                            style={{ display: compactUi && group.kind === "entity" && !needsReview && resolveManhuaAssetPreviewId(group.refs, assetPreviewByGroup[group.key]) !== ref.id ? "none" : undefined }}
                            className={`relative overflow-hidden rounded-lg border bg-black/35 transition-colors ${
                              isPrimaryRef
                                ? "border-cyan-300/65 ring-1 ring-cyan-300/25"
                                : isAlternativeRef
                                  ? "border-white/8"
                                  : "border-white/12"
                            }`}
                          >
                            {onRemoveCustomAsset ? (
                              <>
                                <input
                                  type="checkbox"
                                  checked={selectedAssetIds.has(ref.id)}
                                  onChange={() => toggleAssetSelected(ref.id)}
                                  title="勾选后底部可一键批量删除"
                                  aria-label={`选择${displayNameZh || "这张参考图"}`}
                                  className="absolute left-1.5 top-1.5 z-[2] h-5 w-5 cursor-pointer accent-rose-400"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    onRemoveCustomAsset(ref.id);
                                    setSelectedAssetIds((prev) => {
                                      if (!prev.has(ref.id)) return prev;
                                      const next = new Set(prev);
                                      next.delete(ref.id);
                                      return next;
                                    });
                                  }}
                                  title="删除这张参考图"
                                  aria-label={`删除${displayNameZh || "这张参考图"}`}
                                  className="absolute right-1.5 top-1.5 z-[2] flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-[15px] leading-none text-rose-100 hover:bg-rose-500/70 hover:text-white"
                                >
                                  ×
                                </button>
                              </>
                            ) : null}
                            {lockTag ? (
                              <span className="absolute left-7 top-1.5 z-[1] rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-100">
                                {lockTag}
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() =>
                                setSheetPreview({
                                  id: "",
                                  assetRefId: ref.id,
                                  url: ref.url,
                                  labelZh: ref.labelZh || "参考图",
                                })
                              }
                              aria-label={`放大查看${displayNameZh || "参考图"}`}
                              className="block w-full cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
                            >
                              <ManhuaAssetImage
                                src={ref.url}
                                alt={displayNameZh || "漫剧资产参考图"}
                                className={
                                  compactUi
                                    ? "h-44 w-full object-cover object-top"
                                    : "aspect-[3/4] w-full object-cover object-top"
                                }
                                loading="lazy"
                              />
                            </button>
                            <div data-manhua-asset-usage className="border-t border-white/10 px-2 py-1.5 text-[11px] leading-5 text-white/65">
                              {group.kind === "entity" ? <div className="font-semibold text-white/85">版本 {group.refs.findIndex(version => version.id === ref.id) + 1}{resolveManhuaAssetPreviewId(group.refs, assetPreviewByGroup[group.key]) === ref.id ? " · 正在查看" : ""}</div> : null}
                              {assetClipUsage.get(ref.id)?.size ? (
                                <>
                                  <div>本集编排引用：{Array.from(assetClipUsage.get(ref.id)!).sort((a, b) => a - b).map(index => `第${index}段`).join("、")}</div>
                                  <div className="text-[10px] text-white/45">已有成片不会自动更新</div>
                                </>
                              ) : <div>本集暂无已编排引用</div>}
                            </div>
                            {ref.role === "character" && primaryDuty && onSetCharacterPrimaryRef ? (
                              primaryAnchor ? (
                                <>
                                <button
                                  type="button"
                                  aria-pressed={isPrimaryRef}
                                  disabled={needsReview || isPrimaryRef}
                                  onClick={() =>
                                    onSetCharacterPrimaryRef(
                                      ref.id,
                                      primaryAnchor.id,
                                      primaryDuty,
                                      primaryGroupRefIds,
                                    )
                                  }
                                  className={`flex min-h-10 w-full items-center justify-center gap-1.5 border-y px-2 text-[10px] font-semibold transition-colors ${
                                    isPrimaryRef
                                      ? "border-cyan-300/25 bg-cyan-500/15 text-cyan-50"
                                      : "border-white/10 bg-white/[0.025] text-white/60 hover:bg-cyan-500/10 hover:text-cyan-100 disabled:cursor-not-allowed disabled:opacity-45"
                                  }`}
                                  title={
                                    isPrimaryRef
                                      ? `当前用于「${primaryAnchor.nameZh}」的${primaryDuty === "identity" ? "锁脸" : "妆造"}参考`
                                      : `设为「${primaryAnchor.nameZh}」的当前${primaryDuty === "identity" ? "锁脸" : "妆造"}图；其他版本仍保留`
                                  }
                                >
                                  <span aria-hidden>{isPrimaryRef ? "✓" : "○"}</span>
                                  {isPrimaryRef
                                    ? `当前${primaryDuty === "identity" ? "锁脸" : "妆造"}`
                                    : `设为当前${primaryDuty === "identity" ? "锁脸" : "妆造"}`}
                                  {!isPrimaryRef && isAlternativeRef ? (
                                    <span className="font-normal text-white/35">· 候选保留</span>
                                  ) : null}
                                </button>
                                {primaryAnchor.statesZh?.length ? (
                                  <div className="flex flex-col gap-1 border-b border-white/10 bg-black/30 px-2 py-1" data-manhua-state-variants>
                                    <label className="flex items-center gap-1 text-[9px] text-white/60">
                                      状态
                                      <select
                                        aria-label={`${primaryAnchor.nameZh} 状态变体`}
                                        className="flex-1 rounded border border-white/10 bg-black/45 px-1 py-0.5 text-[9px] text-white/80"
                                        disabled={needsReview}
                                        value={(ref.primaryBindings || []).find((b) => b.anchorId === primaryAnchor.id && b.duty === primaryDuty)?.stateId || ""}
                                        onChange={(e) => onSetCharacterPrimaryRef(ref.id, primaryAnchor.id, primaryDuty, primaryGroupRefIds, e.target.value || undefined)}
                                      >
                                        <option value="">常态（默认锁脸）</option>
                                        {primaryAnchor.statesZh.map((st) => (
                                          <option key={st.id} value={st.id}>{st.nameZh}{st.deltaZh ? `：${st.deltaZh.slice(0, 12)}` : ""}</option>
                                        ))}
                                      </select>
                                    </label>
                                    {onEditCustomAsset && isPrimaryRef ? (
                                      <div className="flex flex-wrap gap-1">
                                        {primaryAnchor.statesZh.map((st) => (
                                          <button
                                            key={st.id}
                                            type="button"
                                            disabled={!outlineComplete || assetStandardizeBusyId != null}
                                            title={`用这张常态图编辑派生「${st.nameZh}」状态图（只加差异，其余不动；扣改图积分）；出来后把新图的状态设为「${st.nameZh}」`}
                                            onClick={() => onEditCustomAsset(ref.id, buildManhuaStateDerivePromptZh({ nameZh: primaryAnchor.nameZh, stateZh: st.nameZh, deltaZh: st.deltaZh }))}
                                            className="rounded border border-violet-300/40 bg-violet-500/10 px-1.5 py-0.5 text-[9px] text-violet-100 hover:bg-violet-500/25 disabled:opacity-40"
                                          >
                                            派生：{st.nameZh}
                                          </button>
                                        ))}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                                </>
                              ) : claimEntry === "confirm_script" && onOpenWriterEditor ? (
                                <button
                                  type="button"
                                  onClick={onOpenWriterEditor}
                                  className="flex min-h-10 w-full items-center justify-center border-y border-cyan-300/20 bg-cyan-500/[0.07] px-2 text-[10px] font-semibold text-cyan-50 hover:bg-cyan-500/[0.13]"
                                  title="打开编剧室，补齐并重新导入含人物表的完整剧本"
                                >
                                  先补齐并确认剧本人物表
                                </button>
                              ) : (
                                <div className="flex min-h-10 items-center justify-center border-y border-amber-300/15 bg-amber-500/[0.05] px-2 text-[10px] text-amber-100/70">
                                  先认领一个剧本人物
                                </div>
                              )
                            ) : null}
                            <div className="space-y-1.5 p-2">
                              {ref.reviewStatus === "needs_review" ? (
                                <div className="rounded border border-amber-400/35 bg-amber-500/10 p-1.5 text-[9px] text-amber-100">
                                  <div>{(ref.qualityIssues || []).join("；") || "图片需人工确认"}</div>
                                  {onCustomAssetReviewAccept ? (
                                    <button
                                      type="button"
                                      onClick={() => onCustomAssetReviewAccept(ref.id)}
                                      className="mt-1 rounded bg-amber-300/20 px-1.5 py-0.5 font-medium hover:bg-amber-300/30"
                                    >
                                      确认原图可用
                                    </button>
                                  ) : null}
                                  {onStandardizeCustomAsset ? (
                                    <div className="mt-1 flex gap-1">
                                      <button
                                        type="button"
                                        disabled={!outlineComplete || assetStandardizeBusyId != null}
                                        onClick={() => void onStandardizeCustomAsset(ref.id, "medium")}
                                        className="rounded bg-cyan-300/15 px-1.5 py-0.5 font-medium text-cyan-100 disabled:opacity-40"
                                      >
                                        {assetStandardizeBusyId === ref.id ? "处理中…" : "AI 标准化·3分"}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!outlineComplete || assetStandardizeBusyId != null}
                                        onClick={() => void onStandardizeCustomAsset(ref.id, "high")}
                                        className="rounded bg-violet-300/15 px-1.5 py-0.5 font-medium text-violet-100 disabled:opacity-40"
                                      >
                                        高质·5分
                                      </button>
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                              {onCustomAssetLabelChange ? (
                                <div
                                  className="flex items-center gap-1"
                                  title={
                                    claimOptions.length
                                      ? "识别错了就改名：改成与剧本表一致的人物/场景名，这张图立即被认领"
                                      : "当前没有已确认的剧本资产表；改名只改显示名，不会凭空创建人物"
                                  }
                                >
                                  {lockTag ? (
                                    <span className="shrink-0 text-[10px] text-white/55">{lockTag} ·</span>
                                  ) : null}
                                  <input
                                    key={`${ref.id}:${displayNameZh}`}
                                    type="text"
                                    defaultValue={displayNameZh}
                                    placeholder={
                                      claimOptions.length
                                        ? "改名认领：填剧本表里的名字"
                                        : "当前仅修改显示名"
                                    }
                                    maxLength={40}
                                    onBlur={(e) => {
                                      // 与预填名（含认领回查名）相同就不写：零编辑失焦不落库
                                      const v = e.target.value.trim();
                                      if (v !== displayNameZh) onCustomAssetLabelChange(ref.id, v);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                                    }}
                                    className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-[10px] text-white/70 hover:border-white/15 focus:border-white/30 focus:bg-black/40 focus:outline-none"
                                  />
                                  <span className="shrink-0 text-[9px] text-white/35">
                                    {ref.source === "generated" ? "新生成" : "上传"}
                                  </span>
                                </div>
                              ) : (
                                <div className="truncate text-[10px] text-white/55">
                                  {lockTag ? `${lockTag} · ` : ""}
                                  {displayNameZh || "参考图"}
                                  {ref.source === "generated" ? " · 新生成" : " · 上传"}
                                </div>
                              )}
                              {cardExpanded && onCustomAssetClaimsChange && claimOptions.length ? (
                                <div className="space-y-1">
                                  <select
                                    value=""
                                    onChange={(e) => {
                                      const picked = e.target.value;
                                      if (!picked) return;
                                      const current = ref.claimedAnchorIds || [];
                                      const next =
                                        ref.role === "scene" || ref.role === "prop"
                                          ? current.includes(picked)
                                            ? current.filter((id) => id !== picked)
                                            : [...current, picked]
                                          : [picked];
                                      onCustomAssetClaimsChange(ref.id, next);
                                    }}
                                    className="w-full rounded border border-white/10 bg-black/45 px-1 py-0.5 text-[9px] text-white/65"
                                  >
                                    <option value="">认领剧本资产…</option>
                                    {claimOptions.map((anchor) => (
                                      <option key={anchor.id} value={anchor.id}>
                                        {(ref.claimedAnchorIds || []).includes(anchor.id) ? "✓ " : ""}{anchor.nameZh}
                                      </option>
                                    ))}
                                  </select>
                                  {(ref.claimedAnchorIds || []).length ? (
                                    <button
                                      type="button"
                                      onClick={() => onCustomAssetClaimsChange(ref.id, [])}
                                      title="清除后这张图不再自动挂任何剧本资产；要重新认领请在上方点选，或直接改名"
                                      className="text-[9px] text-white/40 hover:text-white/65"
                                    >
                                      清除明确认领
                                    </button>
                                  ) : null}
                                </div>
                              ) : null}
                              {cardExpanded && (onCropCustomAsset || onDetextCustomAsset || onEditCustomAsset) ? (
                                <div className="flex flex-wrap gap-1">
                                  {onCropCustomAsset ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCropTarget({ id: ref.id, url: ref.url, labelZh: ref.labelZh || "参考图" });
                                        setCropRect(null);
                                      }}
                                      title="画面边缘有烧字？拖框选要保留的部分，框外裁掉——免费"
                                      className="rounded border border-emerald-300/40 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-medium text-emerald-100 hover:bg-emerald-500/25"
                                    >
                                      裁字·免费
                                    </button>
                                  ) : null}
                                  {onDetextCustomAsset ? (
                                    <button
                                      type="button"
                                      disabled={!outlineComplete || assetStandardizeBusyId != null}
                                      onClick={() => void onDetextCustomAsset(ref.id)}
                                      title="文字在画面中间裁不掉？AI 精确擦除文字，其余像素保持原样"
                                      className="rounded border border-cyan-300/40 bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-medium text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-40"
                                    >
                                      {assetStandardizeBusyId === ref.id ? "去字中…" : "AI 去字·3分"}
                                    </button>
                                  ) : null}
                                  {onEditCustomAsset ? (
                                    <ManhuaAssetEditInput
                                      key={ref.id}
                                      labelZh={ref.labelZh || "参考图"}
                                      disabled={!outlineComplete || assetStandardizeBusyId != null}
                                      busy={assetStandardizeBusyId === ref.id}
                                      onSubmit={(instructionZh, quality) => onEditCustomAsset(ref.id, instructionZh, quality)}
                                    />
                                  ) : null}
                                </div>
                              ) : null}
                              {ref.role === "scene" && onCustomAssetSceneSpaceChange ? <ManhuaSceneSpacePanel asset={ref} actors={(assetCanon?.characters || []).map(c => ({ id: c.id, labelZh: c.nameZh }))} scopes={segments.flatMap(segment => [{ episode: focusEpisode, segmentIndex: segment.index, sourceRevision: buildManhuaAutoSegmentBinding(focusEpisode, segment, episodeVideoModel).revision, labelZh: `第${focusEpisode}集第${segment.index}段` }, ...segment.shots.map(shot => ({ episode: focusEpisode, segmentIndex: segment.index, sourceRevision: buildManhuaAutoSegmentBinding(focusEpisode, segment, episodeVideoModel).revision, shotId: String(shot.index), labelZh: `第${focusEpisode}集第${segment.index}段第${shot.index}镜` }))])} disabled={Boolean(factoryBusy)} onChange={space => onCustomAssetSceneSpaceChange(ref.id, space)} onOpenAdvisor={onOpenAdvisor3d ? () => { toggleSecondaryTool("world3d"); onOpenAdvisor3d(activeClip?.id, ref.id, "world"); } : undefined}/> : null}
                              {groupUseZh || groupAlsoInZh ? (
                                <div className="flex flex-wrap items-center gap-1">
                                  {groupUseZh ? (
                                    <span
                                      data-manhua-asset-use={ref.id}
                                      className="rounded bg-white/10 px-1 py-0.5 text-[9px] text-white/60"
                                    >
                                      {groupUseZh}
                                    </span>
                                  ) : null}
                                  {groupAlsoInZh ? (
                                    <span className="text-[9px] text-white/40">{groupAlsoInZh}</span>
                                  ) : null}
                                </div>
                              ) : null}
                              {shouldShowManhuaAssetRoleChip(cardExpanded) ? (
                                <div className="text-[9px] text-white/40">
                                  {MANHUA_CUSTOM_ASSET_ROLE_LABEL_ZH[ref.role]}
                                  {ref.refDuty
                                    ? ` · ${MANHUA_CUSTOM_ASSET_REF_DUTY_LABEL_ZH[ref.refDuty]}`
                                    : ""}
                                </div>
                              ) : null}
                              {cardExpanded ? (
                              <div className="flex flex-wrap gap-1">
                                {MANHUA_CUSTOM_ASSET_ROLES.map((role) => {
                                  const on = ref.role === role;
                                  return (
                                    <button
                                      key={role}
                                      type="button"
                                      aria-pressed={on}
                                      onClick={() => onCustomAssetRoleChange?.(ref.id, role)}
                                      className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
                                        on
                                          ? "bg-white/20 text-white"
                                          : "bg-white/5 text-white/45 hover:bg-white/10"
                                      }`}
                                    >
                                      {MANHUA_CUSTOM_ASSET_ROLE_LABEL_ZH[role]}
                                    </button>
                                  );
                                })}
                              </div>
                              ) : null}
                              {onCustomAssetDutyChange && cardExpanded ? (
                                <label
                                  className="flex flex-col gap-0.5 text-[9px] text-white/40"
                                  title="成片时这张垫图锁什么：人物默认锁脸、场景默认锁场；可手改"
                                >
                                  <span className="flex items-center gap-1">
                                    垫图用途
                                    <span className="rounded bg-white/10 px-1 text-[8px] text-white/45">
                                      自动+可改
                                    </span>
                                  </span>
                                  <select
                                    value={ref.refDuty || ""}
                                    onChange={(e) => {
                                      const v = e.target.value.trim();
                                      onCustomAssetDutyChange(
                                        ref.id,
                                        (MANHUA_REF_DUTIES as readonly string[]).includes(v)
                                          ? (v as ManhuaCustomAssetRefDuty)
                                          : null,
                                      );
                                    }}
                                    className="min-w-0 w-full rounded border border-white/12 bg-black/40 px-1 py-0.5 text-[9px] text-white/75"
                                  >
                                    <option value="">未标注</option>
                                    {MANHUA_REF_DUTIES.map((d) => (
                                      <option key={d} value={d}>
                                        {MANHUA_CUSTOM_ASSET_REF_DUTY_LABEL_ZH[d]}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ) : null}
                              {shouldShowManhuaAsset3dRow({
                                role: ref.role,
                                cardExpanded,
                                hasAction: Boolean(onGenerateAsset3d || onImportAsset3d),
                              }) ? (
                                <div
                                  data-manhua-asset-3d-row
                                  data-eligible={model3dEligibility.eligible ? "true" : "false"}
                                  className="space-y-1 rounded border border-white/10 bg-white/[0.025] p-1.5"
                                >
                                  {model3dEligibility.eligible && onGenerateAsset3d ? (
                                    <button
                                      type="button"
                                      disabled={
                                        asset3dBusyIds.includes(ref.id) ||
                                        currentModel3d?.status === "queued" ||
                                        currentModel3d?.status === "running"
                                      }
                                      onClick={() => {
                                        if (
                                          currentModel3d?.status === "succeeded" &&
                                          currentModel3d.glbUrl
                                        ) {
                                          setModel3dPreview({
                                            url: currentModel3d.glbUrl,
                                            labelZh: displayNameZh || "人物 3D 参考",
                                          });
                                          return;
                                        }
                                        void onGenerateAsset3d(ref.id);
                                      }}
                                      title={
                                        currentModel3d?.status === "failed"
                                          ? "明确失败后可重试；原人物图不会被替换"
                                          : "可选增强：建立可旋转的造型与比例参考，不影响默认出片"
                                      }
                                      className="w-full rounded border border-cyan-300/30 bg-cyan-500/10 px-1.5 py-1 text-[9px] font-medium text-cyan-100 hover:bg-cyan-500/20 disabled:opacity-40"
                                    >
                                      {currentModel3d?.status === "succeeded"
                                        ? currentModel3d.glbUrl
                                          ? "查看 3D 参考"
                                          : "重新获取 3D 预览"
                                        : currentModel3d?.status === "queued" ||
                                            currentModel3d?.status === "running"
                                          ? "3D 参考建立中…"
                                          : currentModel3d?.status === "failed"
                                            ? "重试建立 3D 参考"
                                            : currentModel3d?.status === "reconcile_manual"
                                              ? "刷新 3D 状态（不重新建模）"
                                              : "建立 3D 参考（可选）"}
                                    </button>
                                  ) : null}
                                  {model3dEligibility.eligible && onImportAsset3d ? (
                                    <label
                                      className="block w-full cursor-pointer rounded border border-white/15 bg-white/[0.04] px-1.5 py-1 text-center text-[9px] font-medium text-white/65 hover:bg-white/[0.08] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40"
                                      title="导入已有 GLB，不调用外部建模服务；人物原图仍是身份真源"
                                    >
                                      <input
                                        type="file"
                                        accept=".glb,model/gltf-binary"
                                        className="sr-only"
                                        disabled={
                                          asset3dBusyIds.includes(ref.id) ||
                                          currentModel3d?.status === "queued" ||
                                          currentModel3d?.status === "running" ||
                                          currentModel3d?.status === "reconcile_manual"
                                        }
                                        onChange={(event) => {
                                          const file = event.currentTarget.files?.[0];
                                          event.currentTarget.value = "";
                                          if (file) void onImportAsset3d(ref.id, file);
                                        }}
                                      />
                                      {asset3dBusyIds.includes(ref.id) ? "3D 参考处理中…" : "导入已有 GLB（免建模）"}
                                    </label>
                                  ) : null}
                                  {model3dEligibility.eligible && currentModel3d?.status === "succeeded" && onApplyRiggedModel ? (
                                    <button type="button" className="w-full rounded border border-cyan-300/30 bg-cyan-500/10 px-1.5 py-1 text-[9px] font-medium text-cyan-100 disabled:opacity-40"
                                      disabled={Boolean(factoryBusy) || asset3dBusyIds.includes(ref.id)}
                                      onClick={() => setAutoRigAssetId(ref.id)}>
                                      人体绑骨 · 校正与另存
                                    </button>
                                  ) : null}
                                  {model3dEligibility.eligible && currentModel3d?.status === "succeeded" ? (
                                    <Manhua3dAssetImportPanel
                                      sourceJobId={currentModel3d.taskId}
                                      assetRef={ref.id}
                                      disabled={Boolean(factoryBusy) || asset3dBusyIds.includes(ref.id)}
                                    />
                                  ) : null}
                                  {!model3dEligibility.eligible ? (
                                    <p className="text-[9px] leading-3 text-amber-100/75">
                                      3D 参考暂不可用：
                                      {model3dEligibility.reasonZh || "请先完成当前人物图确认"}
                                    </p>
                                  ) : currentModel3d?.errorZh ? (
                                    <p className="text-[9px] leading-3 text-rose-200/80">
                                      {maskMediaProviderDetails(currentModel3d.errorZh)}
                                    </p>
                                  ) : null}
                                </div>
                              ) : null}
                              {/* 折叠开关：90% 的时间只需要 图/名字/✕，其余点开再说。
                                  待人工确认的卡强制展开，不给收起（收起等于把问题藏了）。
                                  0830 修正：按钮不再门在 compactUi 上——旧写法下
                                  「显示说明」模式既强制展开又不给按钮，用户没有退路。*/}
                              {shouldShowManhuaAssetFoldToggle({ needsReview }) ? (
                                <button
                                  type="button"
                                  data-manhua-asset-card-toggle={ref.id}
                                  aria-expanded={cardExpanded}
                                  onClick={() => toggleAssetExpanded(ref.id)}
                                  title={
                                    cardExpanded
                                      ? "收起这张卡的分类、认领、裁字等设置"
                                      : "展开分类、垫图用途、认领、裁字/去字"
                                  }
                                  className="w-full rounded border border-white/10 bg-white/[0.03] py-0.5 text-[9px] text-white/40 hover:bg-white/10 hover:text-white/70"
                                >
                                  {cardExpanded ? "收起 ⌃" : "⋯ 更多设置"}
                                </button>
                              ) : null}
                            </div>
                          </div>
                          );
                        })}
                          </div>
                          {group.kind === "entity" && group.refs.length > 1 ? (
                            <div data-manhua-asset-version-rail className="flex max-h-60 flex-col gap-1 overflow-y-auto" aria-label={`${group.titleZh}版本缩略图`}>
                              {group.refs.map((version, versionIndex) => (
                                <button type="button" key={version.id}
                                  aria-pressed={resolveManhuaAssetPreviewId(group.refs, assetPreviewByGroup[group.key]) === version.id}
                                  className={`w-full shrink-0 rounded border p-1 text-[10px] ${resolveManhuaAssetPreviewId(group.refs, assetPreviewByGroup[group.key]) === version.id ? "border-cyan-300 bg-cyan-400/10" : "border-white/15"}`}
                                  title={`查看${version.labelZh || `版本${versionIndex + 1}`}，不改变采用版本`}
                                  onClick={event => {
                                    // 简洁模式一次只展示同一实体的一个版本。切换前同步清掉
                                    // 即将隐藏版本的勾选，避免底部批量操作误删用户看不见的图。
                                    const siblingIds = new Set(group.refs.map((candidate) => candidate.id));
                                    setSelectedAssetIds((previous) => {
                                      const next = new Set(
                                        Array.from(previous).filter(
                                          (id) => !siblingIds.has(id) || id === version.id,
                                        ),
                                      );
                                      return next.size === previous.size ? previous : next;
                                    });
                                    setAssetPreviewByGroup(previous => ({ ...previous, [group.key]: version.id }));
                                    if (compactUi) return;
                                    const entity = event.currentTarget.closest('[data-manhua-asset-entity]');
                                    const card = Array.from(entity?.querySelectorAll<HTMLElement>('[data-manhua-custom-ref-id]') ?? [])
                                      .find(node => node.dataset.manhuaCustomRefId === version.id);
                                    card?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
                                  }}>
                                  <img src={version.url} alt="" loading="lazy" className="mb-1 aspect-square w-full rounded object-cover" />
                                  版本 {versionIndex + 1}
                                  <span className="block truncate text-[10px] text-white/60">{group.useZhByRefId[version.id]}</span>
                                </button>
                              ))}
                            </div>
                          ) : null}

                          </div>
                        </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mh-hint mt-2 text-[10px] text-white/35">本栏尚无参考图。</p>
                    )}
                  </div>
                );
              })}
              {assetLockRegistry.slots.length ? (
                <div
                  data-manhua-asset-lock-tags
                  className="rounded-xl border border-cyan-400/30 bg-cyan-500/[0.08] px-3 py-2"
                >
                  <div className="text-[11px] font-semibold text-cyan-50/90">
                    本集出场对照
                  </div>
                  <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/45">
                    人名与场景会跟垫图一一对应。关键静帧请先挂上参考图，再出成片。
                  </p>
                  {compactUi
                    ? (() => {
                        const missing = assetLockRegistry.slots.filter(
                          (s) => !isBindableAssetPath(String(s.path || "")),
                        );
                        return (
                          <p className="mt-1 text-[10px] text-cyan-50/80">
                            已挂图 {assetLockRegistry.slots.length - missing.length}
                            {missing.length
                              ? ` · 缺图 ${missing.length}：${missing
                                  .slice(0, 4)
                                  .map((s) => s.labelZh || s.tag)
                                  .join("、")}${missing.length > 4 ? "…" : ""}`
                              : " · 已有引用均已挂图"}
                            （点顶栏「显示说明」看全表）
                          </p>
                        );
                      })()
                    : null}
                  <div className={`mt-1.5 flex flex-wrap gap-1.5 ${compactUi ? "hidden" : ""}`}>
                    {assetLockRegistry.slots.map((s) => {
                      /**
                       * 必须与成片侧同一判定。`buildManhuaSheetPropSubSlots` 在既无道具单件图
                       * 也无角色定妆输出时仍会兜底成 `logical://` 占位，path 永远非空，
                       * 于是 `Boolean(s.path)` 让「已挂图」恒亮——而出片链路用
                       * `isBindableAssetPath` 把这类地址全过滤掉，判成缺口拦下出片。
                       */
                      const hasPad = isBindableAssetPath(String(s.path || ""));
                      const kindZh =
                        s.role === "character"
                          ? "人物"
                          : s.role === "scene"
                            ? "场景"
                            : s.role === "prop"
                              ? "道具"
                              : "服装";
                      return (
                        <span
                          key={`${s.tag}:${s.id}`}
                          className="rounded-md border border-cyan-300/35 bg-black/35 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-50"
                          title={s.labelZh}
                        >
                          <span className="font-normal text-white/45">{kindZh}</span>
                          <span className="ml-1 font-normal text-white/85">{s.labelZh}</span>
                          <span
                            className={`ml-1 text-[9px] font-semibold ${
                              hasPad ? "text-emerald-200/90" : "text-red-200"
                            }`}
                          >
                            {hasPad ? "已挂图" : "缺图"}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                  {assetLockRegistry.sheetPropSlots.length ? (
                    <div className="mt-2 border-t border-cyan-400/20 pt-1.5">
                      <div className="text-[10px] font-semibold text-amber-50/90">
                        定妆特写·随身道具
                      </div>
                      <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/40">
                        特写道具会挂到对应人物定妆上，换集时请保持同一套。
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {assetLockRegistry.sheetPropSlots.map((sp) => (
                          <span
                            key={`${sp.subTag}:${sp.propId}`}
                            className="rounded border border-amber-300/35 bg-amber-500/10 px-1.5 py-0.5 text-[9px] text-amber-50/95"
                            title={`${sp.propNameZh} · ${sp.characterNameZh}`}
                          >
                            {sp.propNameZh}
                            <span className="ml-1 text-white/50">{sp.characterNameZh}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className={`mt-2 border-t border-cyan-400/20 pt-1.5 ${compactUi ? "hidden" : ""}`}>
                    <div className="text-[10px] font-semibold text-emerald-50/90">
                      角色声线参考（可选）
                    </div>
                    <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/40">
                      有参考音更稳，没有也能先出片。语音与配乐之后还能改；同框最多 3 人带声。
                    </p>
                    {characterVoiceLocks.length ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {characterVoiceLocks.map((v) => (
                          <span
                            key={v.id}
                            className="inline-flex items-center gap-1 rounded border border-emerald-300/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] text-emerald-50/95"
                          >
                            {v.characterTag}
                            {v.labelZh && v.labelZh !== v.characterTag ? (
                              <span className="font-sans text-white/50">{v.labelZh}</span>
                            ) : null}
                            {onRemoveCharacterVoice ? (
                              <button
                                type="button"
                                className="text-white/40 hover:text-white/80"
                                onClick={() => onRemoveCharacterVoice(v.id)}
                                aria-label={`移除 ${v.characterTag} 声线`}
                              >
                                ×
                              </button>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mh-hint mt-1 text-[10px] text-white/35">尚未挂声线</p>
                    )}
                    {onExtractCharacterVoice ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {blocks
                          .filter(
                            (b) =>
                              b.id.startsWith("clip-") &&
                              (getBlockEpisodeIndex(b) ?? 1) === focusEpisode &&
                              Boolean(b.outputUrl || b.outputUrls?.[0]),
                          )
                          .slice(0, 6)
                          .flatMap((clip) => {
                            const tags = collectManhuaCharacterTagsFromPrompt(clip.prompt);
                            const charTags =
                              tags.length > 0
                                ? tags
                                : assetLockRegistry.byRole.character
                                    .map((s) => s.tag)
                                    .slice(0, 2);
                            return charTags.map((tag) => {
                              const label =
                                assetLockRegistry.byRole.character.find((s) => s.tag === tag)
                                  ?.labelZh || "";
                              const win = resolveManhuaVoiceExtractWindow(clip.prompt, tag);
                              return (
                                <button
                                  key={`${clip.id}-${tag}`}
                                  type="button"
                                  title={win.labelZh}
                                  className="rounded border border-emerald-400/30 bg-black/30 px-1.5 py-0.5 text-[9px] text-emerald-50/90 hover:bg-emerald-500/15"
                                  onClick={() =>
                                    void onExtractCharacterVoice({
                                      clipId: clip.id,
                                      characterTag: tag,
                                      labelZh: label,
                                      startSec: win.startSec,
                                      durationSec: win.durationSec,
                                    })
                                  }
                                >
                                  段{resolveClipSegmentIndex(clip.id, clip.prompt)}·{tag}
                                  <span className="ml-1 text-white/40">
                                    {win.startSec}–{win.endSec}s
                                  </span>
                                </button>
                              );
                            });
                          })}
                      </div>
                    ) : null}
                  </div>
                  {!compactUi && onAudioReferenceLockChange ? (
                    <div className="mt-2 border-t border-cyan-400/20 pt-1.5">
                      <div className="text-[10px] font-semibold text-sky-50/90">
                        参考音频（BGM / 对白口音）· 可选
                      </div>
                      <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/40">
                        软参考，不硬锁、不挡出片：填背景音乐与对白口音基准，成片配乐/口音尽量对齐；后期还能改。角色专属音色仍用上方「角色声线参考」。
                      </p>
                      <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[9px] text-white/45">背景音乐参考（https 音频链接，可空）</span>
                          <input
                            type="password" autoComplete="off"
                            inputMode="url"
                            placeholder="粘贴音频链接（内容隐藏）"
                            defaultValue={audioReferenceLock?.bgmUrl || ""}
                            className="rounded border border-white/12 bg-black/40 px-1.5 py-1 font-mono text-[10px] text-white/85 outline-none focus:border-sky-400/50"
                            onBlur={(e) =>
                              onAudioReferenceLockChange({
                                ...(audioReferenceLock || {}),
                                bgmUrl: e.target.value.trim(),
                                updatedAt: Date.now(),
                              })
                            }
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[9px] text-white/45">BGM 风格说明（如「古风弦乐·紧张推进」）</span>
                          <input
                            type="text"
                            placeholder="古风弦乐·紧张推进"
                            defaultValue={audioReferenceLock?.bgmNoteZh || ""}
                            className="rounded border border-white/12 bg-black/40 px-1.5 py-1 text-[10px] text-white/85 outline-none focus:border-sky-400/50"
                            onBlur={(e) =>
                              onAudioReferenceLockChange({
                                ...(audioReferenceLock || {}),
                                bgmNoteZh: e.target.value.trim(),
                                updatedAt: Date.now(),
                              })
                            }
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[9px] text-white/45">对白口音基准（https 音频链接，可空）</span>
                          <input
                            type="password" autoComplete="off"
                            inputMode="url"
                            placeholder="粘贴音频链接（内容隐藏）"
                            defaultValue={audioReferenceLock?.accentUrl || ""}
                            className="rounded border border-white/12 bg-black/40 px-1.5 py-1 font-mono text-[10px] text-white/85 outline-none focus:border-sky-400/50"
                            onBlur={(e) =>
                              onAudioReferenceLockChange({
                                ...(audioReferenceLock || {}),
                                accentUrl: e.target.value.trim(),
                                updatedAt: Date.now(),
                              })
                            }
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[9px] text-white/45">口音说明（如「北方官话·沉稳」）</span>
                          <input
                            type="text"
                            placeholder="北方官话·沉稳"
                            defaultValue={audioReferenceLock?.accentNoteZh || ""}
                            className="rounded border border-white/12 bg-black/40 px-1.5 py-1 text-[10px] text-white/85 outline-none focus:border-sky-400/50"
                            onBlur={(e) =>
                              onAudioReferenceLockChange({
                                ...(audioReferenceLock || {}),
                                accentNoteZh: e.target.value.trim(),
                                updatedAt: Date.now(),
                              })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {onGenerateCustomAssetFromLibrary || onShareAssetToLibraryChange ? (
                <div
                  data-manhua-asset-share
                  className="rounded-xl border border-white/10 bg-black/25 px-3 py-2"
                >
                  {assetShareBilling?.giftedBlocksHalfPrice ? (
                    <p className="text-[10px] leading-4 text-amber-100/85">
                      {assetShareBilling.noticeZh}
                      {assetShareBilling.priceLabelZh
                        ? ` 本单约 ${assetShareBilling.priceLabelZh}。`
                        : ""}
                    </p>
                  ) : (
                    <>
                      <label className="flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={Boolean(shareAssetToLibrary)}
                          disabled={!onShareAssetToLibraryChange || factoryBusy}
                          onChange={(e) =>
                            onShareAssetToLibraryChange?.(e.target.checked)
                          }
                        />
                        <span className="text-[10px] leading-4 text-white/70">
                          授权进库半价
                          {assetShareBilling?.priceLabelZh
                            ? ` · ${assetShareBilling.priceLabelZh}`
                            : ""}
                        </span>
                      </label>
                      <p className="mh-hint mt-1 text-[10px] leading-4 text-white/40">
                        {assetShareBilling?.noticeZh ||
                          "勾选后本单半价并匿名进参考库；兑换码赠送积分不享半价，生成后仍无条件进库。成片与分镜静帧不享受半价。"}
                      </p>
                    </>
                  )}
                </div>
              ) : null}
              {onClearAllCustomAssets && customAssetRefs.length > 0 ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        !window.confirm(
                          `一键清空全部 ${customAssetRefs.length} 张参考图？清完可重新导入资产包，一次导干净。`,
                        )
                      )
                        return;
                      onClearAllCustomAssets();
                      setSelectedAssetIds(new Set());
                    }}
                    className="rounded-lg border border-rose-300/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/25"
                    title="清空我的角色/场景/服装/道具全部参考图；本机草稿会同步保存"
                  >
                    一键清空参考图（{customAssetRefs.length}）
                  </button>
                </div>
              ) : null}
              {selectedAssetIds.size > 0 && onRemoveCustomAsset ? (
                <div className="sticky bottom-2 z-[5] flex items-center gap-2 rounded-xl border border-rose-300/40 bg-[#150d13]/95 px-3 py-2 backdrop-blur">
                  <span className="text-[11px] font-semibold text-rose-100">
                    已选 {selectedAssetIds.size} 张
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const ids = Array.from(selectedAssetIds);
                      if (!window.confirm(`删除所选 ${ids.length} 张参考图？只删参考记录，可重新上传。`)) return;
                      ids.forEach((id) => onRemoveCustomAsset(id));
                      setSelectedAssetIds(new Set());
                    }}
                    className="rounded-lg border border-rose-300/50 bg-rose-500/20 px-3 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/35"
                  >
                    删除所选
                  </button>
                  {/* 能批量的原本只有「删除」和「重出」——而用户最需要批量的是**设置**：
                      4 角色 × 3 槽挂造型要点 12 次，逐张改垫图用途同理。 */}
                  {onCustomAssetRoleChange ? (
                    <select
                      value=""
                      title="把所选的图一次归到同一分类"
                      onChange={(e) => {
                        const role = e.target.value;
                        if (!role) return;
                        Array.from(selectedAssetIds).forEach((id) =>
                          onCustomAssetRoleChange(id, role as ManhuaCustomAssetRole),
                        );
                        e.currentTarget.value = "";
                      }}
                      className="rounded-lg border border-white/15 bg-black/45 px-2 py-1 text-[11px] text-white/70"
                    >
                      <option value="">批量改分类…</option>
                      {MANHUA_CUSTOM_ASSET_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {MANHUA_CUSTOM_ASSET_ROLE_LABEL_ZH[role]}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {onCustomAssetDutyChange ? (
                    <select
                      value=""
                      title="把所选的图一次设成同一种垫图用途"
                      onChange={(e) => {
                        const v = e.target.value;
                        if (!v) return;
                        const duty = v === "__clear__"
                          ? null
                          : (v as ManhuaCustomAssetRefDuty);
                        Array.from(selectedAssetIds).forEach((id) =>
                          onCustomAssetDutyChange(id, duty),
                        );
                        e.currentTarget.value = "";
                      }}
                      className="rounded-lg border border-white/15 bg-black/45 px-2 py-1 text-[11px] text-white/70"
                    >
                      <option value="">批量设垫图用途…</option>
                      {MANHUA_REF_DUTIES.map((d) => (
                        <option key={d} value={d}>
                          {MANHUA_CUSTOM_ASSET_REF_DUTY_LABEL_ZH[d]}
                        </option>
                      ))}
                      <option value="__clear__">清为未标注</option>
                    </select>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setSelectedAssetIds(new Set())}
                    className="rounded-lg border border-white/15 px-3 py-1 text-[11px] text-white/60 hover:bg-white/[0.06]"
                  >
                    取消勾选
                  </button>
                </div>
              ) : null}
              {customAssetRefs.some((r) => r.role === "unset") ? (
                <div
                  data-manhua-custom-refs-role="unset"
                  className="rounded-xl border border-white/15 bg-white/[0.03] p-3"
                >
                  <div className="text-[11px] font-semibold text-white/70">
                    待归类（老草稿迁移）
                  </div>
                  <p className="mh-hint mt-0.5 text-[10px] text-white/40">
                    上传入口已统一为先选分类，这里只是老草稿留下的未归类图；
                    请点人物 / 场景 / 服装 / 道具归入对应栏，或直接删除——未归类不进融图。
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                    {customAssetRefs
                      .filter((r) => r.role === "unset")
                      .map((ref) => (
                        <div
                          key={ref.id}
                          data-manhua-custom-ref-id={ref.id}
                          className="overflow-hidden rounded-lg border border-white/12 bg-black/35"
                        >
                          <ManhuaAssetImage
                            src={ref.url}
                            alt=""
                            onClick={() =>
                              setSheetPreview({
                                id: "",
                                assetRefId: ref.id,
                                url: ref.url,
                                labelZh: ref.labelZh || "参考图",
                              })
                            }
                            title="点开放大看"
                            className="aspect-[3/4] w-full cursor-zoom-in object-cover object-top"
                            loading="lazy"
                          />
                          <div className="space-y-1.5 p-2">
                            <div className="truncate text-[10px] text-white/55">
                              {ref.labelZh || "参考图"}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {MANHUA_CUSTOM_ASSET_ROLES.map((role) => (
                                <button
                                  key={role}
                                  type="button"
                                  onClick={() => onCustomAssetRoleChange?.(ref.id, role)}
                                  className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] text-white/55 hover:bg-white/10"
                                >
                                  {MANHUA_CUSTOM_ASSET_ROLE_LABEL_ZH[role]}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => onRemoveCustomAsset?.(ref.id)}
                                className="ml-auto rounded px-1.5 py-0.5 text-[9px] text-rose-200/70 hover:bg-rose-500/20"
                              >
                                删除
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div
              data-manhua-episode-sheets
              data-manhua-media-open={episodeSheetsRequired ? "true" : undefined}
              className="mt-3 space-y-2 rounded-xl border border-emerald-400/35 bg-emerald-500/[0.08] p-3"
            >
              <button type="button"
                aria-expanded={episodeSheetsVisible}
                onClick={() => setEpisodeSheetsOpen((open) => !open)}
                disabled={episodeSheetsRequired}
                className="text-left text-[12px] font-semibold text-emerald-50/95">
                {episodeSheetsVisible ? "▾" : "▸"} 本集设定图总览 · {episodeSheetGallery.length} 张
                {pendingSheetAnchors.length > 0 ? ` · 待生成 ${pendingSheetAnchors.length}` : " · 定位画布与批量处理"}
              </button>
              <div hidden={!episodeSheetsVisible}>
              <div>
                <div className="text-[11px] font-semibold text-emerald-50/95">
                  本集设定图 · {episodeSheetGallery.length} 张
                  {pendingSheetAnchors.length ? (
                    <span className="ml-1 font-normal text-amber-200/80">
                      · 待生成 {pendingSheetAnchors.length}（
                      {[
                        ["人物", "charsheet" as const],
                        ["场景", "sceneplate" as const],
                        ["道具", "propsheet" as const],
                      ]
                        .map(
                          ([zh, kind]) =>
                            `${zh} ${pendingSheetAnchors.filter((x) => x.kind === kind).length}`,
                        )
                        .join(" · ")}
                      ）
                    </span>
                  ) : null}
                </div>
                <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/45">
                  角色定妆、场景空镜、关键道具分栏；点缩略图定位画布，点虚线卡补这一张。生成后同步进下方「我的角色
                  / 我的场景 / 我的道具」。
                </p>
              </div>
              {cropTarget ? (
                <div
                  className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-2 bg-black/85 px-4 py-6"
                  onClick={() => setCropTarget(null)}
                >
                  <p data-manhua-media-controls className="text-[12px] font-semibold text-white/90">
                    裁字：在图上拖一个框，框内保留、框外裁掉（烧字通常在边缘）
                  </p>
                  <div
                    className="relative max-h-[70vh] max-w-full cursor-crosshair select-none"
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => {
                      const box = e.currentTarget.getBoundingClientRect();
                      const x = (e.clientX - box.left) / box.width;
                      const y = (e.clientY - box.top) / box.height;
                      cropDragRef.current = { startX: x, startY: y };
                      setCropRect({ x, y, w: 0, h: 0 });
                    }}
                    onMouseMove={(e) => {
                      if (!cropDragRef.current) return;
                      const box = e.currentTarget.getBoundingClientRect();
                      const cx = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
                      const cy = Math.min(1, Math.max(0, (e.clientY - box.top) / box.height));
                      const { startX, startY } = cropDragRef.current;
                      setCropRect({
                        x: Math.min(startX, cx),
                        y: Math.min(startY, cy),
                        w: Math.abs(cx - startX),
                        h: Math.abs(cy - startY),
                      });
                    }}
                    onMouseUp={() => {
                      cropDragRef.current = null;
                    }}
                    onMouseLeave={() => {
                      cropDragRef.current = null;
                    }}
                  >
                    <ManhuaAssetImage
                      src={resolveAssetImagePreviewUrl({ url: cropTarget.url, assetRefId: cropTarget.id }, customAssetRefs)}
                      alt={cropTarget.labelZh}
                      draggable={false}
                      className="max-h-[70vh] max-w-full rounded-lg border border-white/15 object-contain"
                    />
                    {cropRect && cropRect.w > 0.01 && cropRect.h > 0.01 ? (
                      <div
                        className="pointer-events-none absolute border-2 border-emerald-300 bg-emerald-400/10"
                        style={{
                          left: `${cropRect.x * 100}%`,
                          top: `${cropRect.y * 100}%`,
                          width: `${cropRect.w * 100}%`,
                          height: `${cropRect.h * 100}%`,
                        }}
                      />
                    ) : null}
                  </div>
                  <div data-manhua-media-controls className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={!cropRect || cropRect.w < 0.05 || cropRect.h < 0.05}
                      onClick={() => {
                        if (!cropRect || !onCropCustomAsset) return;
                        void onCropCustomAsset(cropTarget.id, cropRect);
                        setCropTarget(null);
                      }}
                      className="rounded-lg border border-emerald-300/50 bg-emerald-500/25 px-3 py-1.5 text-[12px] font-semibold text-emerald-50 hover:bg-emerald-500/40 disabled:opacity-40"
                    >
                      保留框内 · 裁掉框外（免费）
                    </button>
                    <button
                      type="button"
                      onClick={() => setCropRect(null)}
                      className="rounded-lg border border-white/15 px-3 py-1.5 text-[12px] text-white/70 hover:bg-white/[0.06]"
                    >
                      重画框
                    </button>
                    <button
                      type="button"
                      onClick={() => setCropTarget(null)}
                      className="rounded-lg border border-white/15 px-3 py-1.5 text-[12px] text-white/60 hover:bg-white/[0.06]"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : null}
              {sheetPreview ? (
                <div
                  className="fixed inset-0 z-[75] flex flex-col items-center justify-center gap-3 bg-black/85 px-4 py-6"
                  onClick={() => {
                    if (imageEditDraft?.busy) return;
                    setSheetPreview(null);
                  }}
                >
                  <ManhuaAssetImage
                    src={resolveAssetImagePreviewUrl(sheetPreview, customAssetRefs)}
                    alt={sheetPreview.labelZh}
                    onClick={(e) => e.stopPropagation()}
                    className="max-h-[78vh] max-w-full rounded-xl border border-white/15 object-contain"
                  />
                    <div
                      onClick={(e) => e.stopPropagation()}
                      data-manhua-media-controls
                      className="flex flex-wrap items-center gap-2 rounded-lg bg-black/70 px-3 py-1.5"
                    >
                    <span className="text-[12px] font-semibold text-white/90">
                      {sheetPreview.labelZh}
                    </span>
                    {sheetPreview.id ? (
                      <button
                        type="button"
                        disabled={Boolean(imageEditDraft?.busy)}
                        onClick={() => {
                          const id = sheetPreview.id;
                          setSheetPreview(null);
                          focusBlockAndOpenCanvas(id);
                        }}
                        className="rounded border border-white/20 px-2 py-0.5 text-[11px] text-white/80 hover:bg-white/[0.08] disabled:opacity-40"
                      >
                        在画布中定位
                      </button>
                    ) : null}
                    {sheetPreview.id && onEditImageBlock && !sheetPreview.id.includes("-custom-") ? (
                      <button
                        type="button"
                        disabled={Boolean(factoryBusy)}
                        title={factoryBusy ? "工厂任务进行中，先等它跑完再改图" : undefined}
                        onClick={() =>
                          setImageEditDraft({ blockId: sheetPreview.id, prompt: "", busy: false, errorZh: "" })
                        }
                        className="rounded border border-amber-300/40 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/20 disabled:opacity-40"
                      >
                        改图 · image-2
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={Boolean(imageEditDraft?.busy)}
                      onClick={() => setSheetPreview(null)}
                      className="rounded border border-white/15 px-2 py-0.5 text-[11px] text-white/60 hover:bg-white/[0.06] disabled:opacity-40"
                    >
                      关闭
                    </button>
                  </div>
                  {imageEditDraft && imageEditDraft.blockId === sheetPreview.id ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex w-full max-w-xl flex-col gap-2 rounded-xl border border-amber-300/30 bg-[#141210] px-3 py-2.5"
                    >
                      <div className="text-[11px] font-semibold text-amber-100">
                        image-2 改图（以当前图为底，只写要改什么）
                      </div>
                      <UrlMaskedTextarea
                        value={imageEditDraft.prompt}
                        disabled={imageEditDraft.busy}
                        onChange={(e) =>
                          setImageEditDraft((d) => (d ? { ...d, prompt: e.target.value, errorZh: "" } : d))
                        }
                        placeholder="例：表情改温柔一点；衣服换深蓝色；去掉背景杂物"
                        rows={2}
                        className="w-full resize-none rounded-lg border border-white/15 bg-black/45 px-2.5 py-1.5 text-[12px] text-white placeholder:text-white/30"
                      />
                      {imageEditDraft.errorZh ? (
                        <div className="text-[11px] text-rose-300">{maskMediaProviderDetails(imageEditDraft.errorZh)}</div>
                      ) : null}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={imageEditDraft.busy || !imageEditDraft.prompt.trim()}
                          onClick={() => {
                            const draft = imageEditDraft;
                            if (!draft || !onEditImageBlock) return;
                            // 红队修3：ref 互斥锁，双击/连点不产生第二次付费调用
                            if (imageEditSubmitLockRef.current) return;
                            // 红队修1：工厂批量任务在途时不发改图，避免陈旧快照覆盖互踩
                            if (factoryBusy) {
                              setImageEditDraft({ ...draft, errorZh: "工厂任务进行中，等它跑完再改图" });
                              return;
                            }
                            try {
                              assertOpenAiImagePromptWithinLimit(draft.prompt.trim());
                            } catch (limitErr) {
                              setImageEditDraft({
                                ...draft,
                                errorZh: limitErr instanceof Error ? maskMediaProviderDetails(limitErr.message) : "提示词过长",
                              });
                              return;
                            }
                            imageEditSubmitLockRef.current = true;
                            setImageEditDraft({ ...draft, busy: true, errorZh: "" });
                            void onEditImageBlock({ blockId: draft.blockId, prompt: draft.prompt.trim() })
                              .then((url) => {
                                imageEditSubmitLockRef.current = false;
                                // 审查修3：只更新仍属于本次编辑目标的草稿/预览，防止串卡
                                setImageEditDraft((d) => (d && d.blockId === draft.blockId ? null : d));
                                setSheetPreview((prev) =>
                                  prev && prev.id === draft.blockId ? { ...prev, url } : prev,
                                );
                              })
                              .catch((err) => {
                                imageEditSubmitLockRef.current = false;
                                setImageEditDraft((d) =>
                                  d && d.blockId === draft.blockId
                                    ? {
                                        ...d,
                                        busy: false,
                                        errorZh: err instanceof Error ? maskMediaProviderDetails(err.message) : "改图失败，请重试",
                                      }
                                    : d,
                                );
                              });
                          }}
                          className="rounded-lg border border-amber-300/40 bg-amber-400/15 px-3 py-1 text-[12px] font-semibold text-amber-100 hover:bg-amber-400/25 disabled:opacity-45"
                        >
                          {imageEditDraft.busy ? "生成中…（约1分钟）" : "跑一发改图"}
                        </button>
                        <button
                          type="button"
                          disabled={imageEditDraft.busy}
                          onClick={() => setImageEditDraft(null)}
                          className="rounded-lg border border-white/15 px-3 py-1 text-[12px] text-white/60 hover:bg-white/[0.06] disabled:opacity-45"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {regenDraft ? (
                // 居中浮层：卡片在页面下方时，内联面板会落在视野外，看着就像点了没反应
                <div
                  className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 px-4 py-6"
                  onClick={() => setRegenDraft(null)}
                >
                <div
                  data-manhua-regen-draft
                  onClick={(e) => e.stopPropagation()}
                  className="max-h-full w-full max-w-lg overflow-y-auto rounded-xl border border-amber-300/35 bg-[#12100c] px-3 py-2 shadow-2xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-amber-50">
                      重出「{regenDraft.titleZh}」
                      {regenTileCount > 1 ? ` · ${regenTileCount} 张` : ""}
                    </p>
                    <button
                      type="button"
                      onClick={() => setRegenDraft(null)}
                      className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-white/60 hover:bg-white/[0.06]"
                    >
                      取消
                    </button>
                  </div>
                  <UrlMaskedTextarea
                    data-manhua-regen-note
                    autoFocus
                    value={regenDraft.noteZh}
                    maxLength={MANHUA_ASSET_REGEN_NOTE_MAX}
                    onChange={(e) =>
                      setRegenDraft((prev) => (prev ? { ...prev, noteZh: e.target.value } : prev))
                    }
                    rows={2}
                    placeholder="想改哪里就写一句（可留空直接重出）。例：这件是长条扁平、略向内微弯的象牙板；或：这个角色是女性，脸要重画，服装不变。"
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-black/40 px-2 py-1.5 text-[11px] leading-4 text-white/85 placeholder:text-white/30"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-manhua-action="regen-redraw"
                      disabled={factoryBusy}
                      onClick={() => submitRegenDraft("redraw")}
                      className="rounded-lg border border-violet-300/50 bg-violet-500/25 px-2.5 py-1 text-[11px] font-semibold text-violet-50 hover:bg-violet-500/40 disabled:opacity-45"
                    >
                      {normalizeManhuaAssetRegenNoteZh(regenDraft.noteZh) ? "按描述重画" : "直接重出"}
                      （{manhuaAssetRegenPriceLabelZh(regenTileCount, "redraw")}）
                    </button>
                    <button
                      type="button"
                      data-manhua-action="regen-pick-library"
                      disabled={factoryBusy}
                      onClick={() => {
                        setRegenDraft((prev) =>
                          prev ? { ...prev, picking: !prev.picking } : prev,
                        );
                        onRequestLibraryPicker?.(regenDraft.role);
                      }}
                      className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-white/75 hover:bg-white/[0.06] disabled:opacity-45"
                    >
                      {regenDraft.picking ? "收起库里候选" : "从库里挑一张…"}
                    </button>
                    <span className="text-[10px] text-white/40">
                      两条路都另外扣积分；描述只影响这
                      {regenTileCount > 1 ? ` ${regenTileCount} ` : "一"}张，其他图不动。
                    </span>
                  </div>
                  {regenDraft.picking ? (
                    <div className="mt-2">
                      {(libraryPickerItems || []).filter((x) => x.role === regenDraft.role)
                        .length ? (
                        <div className="flex flex-wrap gap-2">
                          {(libraryPickerItems || [])
                            .filter((x) => x.role === regenDraft.role)
                            .map((lib) => (
                              <button
                                key={lib.publicId}
                                type="button"
                                data-manhua-regen-library-pick={lib.publicId}
                                disabled={factoryBusy || regenTileCount > 1}
                                onClick={() => submitRegenDraft("library", lib.imageUrl)}
                                className="w-[76px] overflow-hidden rounded-lg border border-white/15 bg-black/40 text-left hover:border-amber-200/60 disabled:opacity-40"
                                title={`换成这张（${manhuaAssetRegenPriceLabelZh(1, "library")}）`}
                              >
                                <img
                                  src={lib.imageUrl}
                                  alt=""
                                  className="aspect-[3/4] w-full object-cover object-top"
                                  loading="lazy"
                                />
                                <span className="block truncate px-1 py-0.5 text-[9px] text-white/70">
                                  {lib.labelZh}
                                </span>
                              </button>
                            ))}
                        </div>
                      ) : (
                        <p className="mh-hint text-[10px] text-white/40">
                          库里还没有同类可用的匿名资产，先用「按描述重画」。
                        </p>
                      )}
                      {regenTileCount > 1 ? (
                        <p className="mt-1 text-[10px] text-amber-100/70">
                          换库里那张一次只能换一个：请从缩略图右下角的「改这张」单张进入。
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                </div>
              ) : null}
              {episodeSheetGallery.length || pendingSheetAnchors.length ? (
                <>
                  {(
                    [
                      {
                        kind: "charsheet" as const,
                        titleZh: "角色定妆",
                        emptyZh: "本集尚无角色定妆",
                      },
                      {
                        kind: "sceneplate" as const,
                        titleZh: "场景空镜",
                        emptyZh: "本集尚无场景空镜",
                      },
                      {
                        kind: "propsheet" as const,
                        titleZh: "关键道具",
                        emptyZh: "本集尚无道具单件图",
                      },
                    ] as const
                  ).map((sec) => {
                    const items = episodeSheetGallery.filter((x) => x.kind === sec.kind);
                    const pending = pendingSheetAnchors.filter((x) => x.kind === sec.kind);
                    /**
                     * 本类「已出图」的剧本锚点：重出用这批。
                     * 不能拿 items.id 直接算——里面还混着用户自传的 custom 卡，重出只管剧本表里的。
                     */
                    const pendingIdSet = new Set(pending.map((a) => a.anchorId));
                    /**
                     * 道具要跟出图计划同一把尺（说明见 canonAnchorIdsByKind）——
                     * 这里与多选/批量重出共用同一份，免得两处各算一遍算出不同的数。
                     */
                    const canonAnchorIds = canonAnchorIdsByKind[sec.kind];
                    const doneAnchorIds = canonAnchorIds.filter((id) => !pendingIdSet.has(id));
                    /** 本区可勾选的画廊 id（待生成的虚线卡不算，那还没有图可批） */
                    const sectionIds = items.map((x) => x.id);
                    const sectionAllSelected = isManhuaSheetSectionAllSelected(
                      selectedSheetIds,
                      sectionIds,
                    );
                    const secRole: ManhuaCustomAssetRole =
                      sec.kind === "sceneplate"
                        ? "scene"
                        : sec.kind === "propsheet"
                          ? "prop"
                          : "character";
                    return (
                      <div
                        key={sec.kind}
                        data-manhua-episode-sheets-kind={sec.kind}
                        className="rounded-lg border border-white/10 bg-black/20 px-2.5 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-[10px] font-semibold text-emerald-50/80">
                            {sec.titleZh}
                            <span className="ml-1 font-normal text-white/40">· {items.length}</span>
                            {/* D10(UI 优化):缺图红点计数,别让人在 30 张「定位」里找那颗补图钮 */}
                            {pending.length ? (
                              <span className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-1.5 py-px font-semibold text-rose-100">
                                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                                缺 {pending.length} 项
                              </span>
                            ) : null}
                          </div>
                          {/* 全选本区：用户从不只操作一张，勾第一张之前就得能一把全要 */}
                          {sectionIds.length ? (
                            <button
                              type="button"
                              data-manhua-action={`select-all-${sec.kind}`}
                              aria-pressed={sectionAllSelected}
                              onClick={() =>
                                setSelectedSheetIds((prev) =>
                                  setManhuaSheetSectionSelection(
                                    prev,
                                    sectionIds,
                                    !sectionAllSelected,
                                  ),
                                )
                              }
                              className={`shrink-0 rounded border px-2 py-0.5 text-[9px] font-semibold ${
                                sectionAllSelected
                                  ? "border-sky-300/60 bg-sky-500/25 text-sky-50"
                                  : "border-white/15 bg-white/[0.04] text-white/55 hover:bg-white/10 hover:text-white/85"
                              }`}
                              title={
                                sectionAllSelected
                                  ? `取消本区这 ${sectionIds.length} 张的勾选`
                                  : `勾选本区全部 ${sectionIds.length} 张（别区的勾不受影响）`
                              }
                            >
                              {sectionAllSelected ? "取消本区" : `全选本区 ${sectionIds.length}`}
                            </button>
                          ) : null}
                          {/* 分类一键补齐：人物/场景/道具各自成批出，免得几十个逐张点 */}
                          {pending.length ? (
                            <button
                              type="button"
                              data-manhua-action={`fill-pending-${sec.kind}`}
                              disabled={
                                !outlineComplete ||
                                !assetGate.castLocked ||
                                !assetGate.sceneLocked ||
                                factoryBusy ||
                                !onFillPendingSheets
                              }
                              onClick={() => {
                                void onFillPendingSheets?.(pending.map((a) => a.anchorId));
                              }}
                              className="shrink-0 rounded border border-violet-300/45 bg-violet-500/20 px-2 py-0.5 text-[9px] font-semibold text-violet-50 hover:bg-violet-500/35 disabled:opacity-40"
                              title={`一键出这 ${pending.length} 张${sec.titleZh}（只补缺图，不动已出的）`}
                            >
                              一键出{sec.titleZh} {pending.length} 张
                            </button>
                          ) : null}
                          {/* 重出本类：提示词改好后（例：道具禁烧字）已出的旧图要能按新词重画 */}
                          {doneAnchorIds.length && onRegenerateSheets ? (
                            <button
                              type="button"
                              data-manhua-action={`regen-${sec.kind}`}
                              disabled={
                                !outlineComplete ||
                                !assetGate.castLocked ||
                                !assetGate.sceneLocked ||
                                factoryBusy
                              }
                              onClick={() => {
                                openRegenDraft({
                                  key: sec.kind,
                                  titleZh: sec.titleZh,
                                  role: secRole,
                                  anchorIds: doneAnchorIds,
                                });
                                onRequestLibraryPicker?.(secRole);
                              }}
                              className="shrink-0 rounded border border-amber-300/40 bg-amber-500/15 px-2 py-0.5 text-[9px] font-semibold text-amber-50 hover:bg-amber-500/30 disabled:opacity-40"
                              title={`说明哪里要改进后重画这 ${doneAnchorIds.length} 张${sec.titleZh}（只覆盖本类，不动其他类）`}
                            >
                              重出{sec.titleZh} {doneAnchorIds.length} 张…
                            </button>
                          ) : null}
                          {/* 清重复：批次被打断重试会同名双开（2026-08-12 双烧实锤），一键只留每名第一张。
                              v2：同主体不同后缀（阿咎/阿咎_半身/阿咎_全身）也算同组——导入图与重出图
                              并存的乱局一键收敛；组内优先保「无后缀」那张（剧本认领绑的就是它）。 */}
                          {(() => {
                            if (!onRemoveEpisodeSheet) return null;
                            const baseOf = (s: string) =>
                              String(s || "").trim().replace(/[_·\s]*(半身|全身|特写|侧身)$/g, "");
                            const groups = new Map<string, typeof items>();
                            for (const it of items) {
                              const k = baseOf(it.labelZh) || it.id;
                              const arr = groups.get(k) || [];
                              arr.push(it);
                              groups.set(k, arr);
                            }
                            const extras: string[] = [];
                            for (const arr of Array.from(groups.values())) {
                              if (arr.length <= 1) continue;
                              const keep =
                                arr.find(
                                  (x: (typeof items)[number]) =>
                                    baseOf(x.labelZh) === String(x.labelZh || "").trim(),
                                ) || arr[0]!;
                              for (const x of arr) if (x.id !== keep.id) extras.push(x.id);
                            }
                            if (!extras.length) return null;
                            return (
                              <button
                                type="button"
                                data-manhua-action={`dedupe-${sec.kind}`}
                                disabled={factoryBusy}
                                onClick={() => removeEpisodeGalleryItems(extras)}
                                className="shrink-0 rounded border border-rose-300/40 bg-rose-500/15 px-2 py-0.5 text-[9px] font-semibold text-rose-50 hover:bg-rose-500/30 disabled:opacity-40"
                                title={`同名多份只保留第一张，删除免费、可随时重出`}
                              >
                                清重复 {extras.length} 张
                              </button>
                            );
                          })()}
                        </div>
                        {items.length || pending.length ? (
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {items.map((item) => {
                              // 单个重出用剧本锚点，不用 block id：hero 的 charsheet-face-* 也要落回本人
                              const ownAnchorId =
                                canonAnchorIds.find((id) => item.id.includes(id)) || "";
                              // 用户自传的参考图不给重出——那是他自己的素材，不该被系统覆盖
                              const canRegenOne =
                                Boolean(ownAnchorId) &&
                                !item.id.includes("-custom-") &&
                                Boolean(onRegenerateSheets);
                              const oneKey = `${sec.kind}:${ownAnchorId}`;
                              const oneOpen = regenDraft?.key === oneKey;
                              const sheetSelected = selectedSheetIds.has(item.id);
                              return (
                                <div
                                  key={item.id}
                                  data-manhua-sheet-selected={sheetSelected ? "true" : "false"}
                                  className={`group relative w-[88px] overflow-hidden rounded-lg border bg-black/40 ${
                                    sheetSelected
                                      ? "border-sky-300/80 ring-2 ring-sky-300/70"
                                      : "border-emerald-300/35 hover:border-emerald-200/60"
                                  }`}
                                >
                                  {/* 勾选框：平时藏起来（一屏三十张全是框太吵），
                                      鼠标扫到才出；已勾的常驻，否则松开鼠标就看不出选了谁 */}
                                  <label
                                    data-manhua-sheet-select={item.id}
                                    onClick={(e) => e.stopPropagation()}
                                    title={
                                      sheetSelected
                                        ? `取消勾选「${item.labelZh}」`
                                        : `勾选「${item.labelZh}」，可批量删除 / 重出`
                                    }
                                    className={`absolute left-1 top-1 z-[3] flex h-5 w-5 cursor-pointer items-center justify-center rounded-md border backdrop-blur transition-opacity ${
                                      sheetSelected
                                        ? "border-sky-200/80 bg-sky-500/85 opacity-100"
                                        : "border-white/40 bg-black/60 opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={sheetSelected}
                                      onChange={() => toggleSheetSelected(item.id)}
                                      className="sr-only"
                                    />
                                    <span
                                      aria-hidden
                                      className={`text-[11px] font-bold leading-none ${
                                        sheetSelected ? "text-white" : "text-white/70"
                                      }`}
                                    >
                                      ✓
                                    </span>
                                  </label>
                                  {onRemoveEpisodeSheet ? (
                                    <button
                                      type="button"
                                      onClick={() => removeEpisodeGalleryItem(item.id)}
                                      title={`删除「${item.labelZh}」这张设定图（可随时重出，不扣费）`}
                                      className="absolute right-1 top-1 z-[2] flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-[13px] leading-none text-rose-200 hover:bg-rose-500/70 hover:text-white"
                                    >
                                      ×
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    data-manhua-sheet-id={item.id}
                                    onClick={(e) => {
                                      // 已经在勾选中（有选中项）→ 点卡片就是加/减选，
                                      // 不必去够 20px 的小勾框点三十次；没选中时照常放大看图。
                                      // 逃生口（审查 P2）：Shift/⌘/Ctrl 点击强制放大——
                                      // 勾了几张正要删、想先确认某张是不是这个角色时，
                                      // 不该逼用户清空全部重勾。
                                      const wantsPreview = e.shiftKey || e.metaKey || e.ctrlKey;
                                      if (selectedSheetIds.size && !wantsPreview) {
                                        toggleSheetSelected(item.id);
                                        return;
                                      }
                                      setSheetPreview({
                                        id: item.id,
                                        url: item.url,
                                        labelZh: item.labelZh,
                                      });
                                    }}
                                    className="flex w-full flex-col text-left"
                                    title={
                                      selectedSheetIds.size
                                        ? `点一下加选 / 取消「${item.labelZh}」；按住 Shift 或 ⌘/Ctrl 点击＝放大看图（Esc 退出勾选）`
                                        : `放大看「${item.labelZh}」`
                                    }
                                  >
                                    <ManhuaAssetImage
                                      src={item.url}
                                      alt=""
                                      className="aspect-[3/4] w-full object-cover object-top"
                                      loading="lazy"
                                    />
                                    <span className="truncate px-1.5 py-1 text-[10px] text-white/85">
                                      {item.labelZh}
                                    </span>
                                  </button>
                                  {canRegenOne ? (
                                    <button
                                      type="button"
                                      data-manhua-action="regen-one-sheet"
                                      data-manhua-regen-anchor={ownAnchorId}
                                      disabled={
                                        !outlineComplete ||
                                        !assetGate.castLocked ||
                                        !assetGate.sceneLocked ||
                                        factoryBusy
                                      }
                                      onClick={() => {
                                        openRegenDraft({
                                          key: oneKey,
                                          titleZh: item.labelZh,
                                          role: secRole,
                                          anchorIds: [ownAnchorId],
                                        });
                                        onRequestLibraryPicker?.(secRole);
                                      }}
                                      className={`absolute bottom-6 right-1 rounded border border-amber-300/50 bg-black/75 px-1 py-0.5 text-[9px] font-semibold text-amber-100 backdrop-blur hover:bg-amber-500/40 disabled:opacity-50 ${
                                        oneOpen ? "ring-1 ring-amber-200/70" : ""
                                      }`}
                                      title={`只改「${item.labelZh}」这一张：写一句哪里要改进，或从库里挑一张换`}
                                    >
                                      改这张
                                    </button>
                                  ) : null}
                                </div>
                              );
                            })}
                            {/* D10(UI 优化):缺图条与补图卡 order-first 置顶,先补缺再看已出的 */}
                            {pending.length ? (
                              <div className="order-first flex w-full flex-wrap items-center gap-2 rounded-lg border border-dashed border-amber-300/45 bg-amber-500/[0.07] px-2.5 py-1.5">
                                <span className="text-[10px] font-semibold text-amber-100/90">
                                  待生成 {pending.length}
                                </span>
                                <span className="min-w-0 flex-1 truncate text-[9px] text-amber-100/55">
                                  {pending.slice(0, 8).map((p) => p.nameZh).join("、")}
                                  {pending.length > 8 ? "…" : ""}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => togglePendingOpen(sec.kind)}
                                  className="rounded border border-amber-300/50 px-2 py-0.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/25"
                                >
                                  {pendingOpenKinds.has(sec.kind) ? "收起" : "展开补图"}
                                </button>
                              </div>
                            ) : null}
                            {(pendingOpenKinds.has(sec.kind) ? pending : []).map((p) => (
                              <button
                                key={p.anchorId}
                                type="button"
                                data-manhua-action="generate-canon-sheet"
                                data-manhua-pending-anchor={p.anchorId}
                                disabled={!outlineComplete || factoryBusy || !onGenerateCanonAssetSheet}
                                onClick={() => {
                                  void onGenerateCanonAssetSheet?.({
                                    anchorId: p.anchorId,
                                    nameZh: p.nameZh,
                                  });
                                }}
                                className="flex w-[88px] flex-col overflow-hidden rounded-lg border border-dashed border-amber-300/45 bg-amber-500/[0.07] text-left hover:border-amber-200/70 hover:bg-amber-500/15 disabled:opacity-40"
                                title={
                                  p.lookZh
                                    ? `补图：${p.nameZh}｜${p.lookZh.slice(0, 60)}`
                                    : `补图：${p.nameZh}`
                                }
                              >
                                <span className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 px-1 text-center text-amber-100/85">
                                  <span className="text-[16px] leading-none">＋</span>
                                  <span className="text-[9px] leading-3">待生成</span>
                                </span>
                                <span className="truncate px-1.5 py-1 text-[10px] font-semibold text-amber-50/90">
                                  {p.nameZh}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="mh-hint mt-1 text-[10px] text-white/35">{sec.emptyZh}</p>
                        )}
                      </div>
                    );
                  })}
                  {pendingSheetAnchors.length ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[10px] text-amber-100/70">
                        虚线卡是剧本点名、还没出图的，点一张补一张；也可一次补齐。
                      </p>
                      <button
                        type="button"
                        data-manhua-action="fill-pending-sheets"
                        disabled={
                          !outlineComplete ||
                          !assetGate.castLocked ||
                          !assetGate.sceneLocked ||
                          factoryBusy
                        }
                        onClick={() => {
                          // 只补这几张缺的、绝不清已出（名副其实：N=真实要出的张数）
                          const ids = pendingSheetAnchors.map((a) => a.anchorId);
                          if (onFillPendingSheets) void onFillPendingSheets(ids);
                          else enterStoryboard();
                        }}
                        className="shrink-0 rounded-lg border border-violet-300/50 bg-violet-500/25 px-2.5 py-1 text-[11px] font-semibold text-violet-50 hover:bg-violet-500/40 disabled:opacity-45"
                        title="只生成这几张还没出的图，不动已出的（不会清全量重出）"
                      >
                        补齐 {pendingSheetAnchors.length} 张
                      </button>
                    </div>
                  ) : null}
                  {/*
                    批量条：有勾选才浮出。只放**底层真有对应函数**的动作——
                    删除走 removeEpisodeGalleryItem、重出走 openRegenDraft/onRegenerateSheets、
                    改分类与垫图用途走 onCustomAssetRoleChange/onCustomAssetDutyChange。
                    条件不成立的动作直接不出现：放一个点了没反应的按钮比少一个更糟。
                  */}
                  {selectedSheetIds.size ? (
                    <div
                      data-manhua-sheet-batch-bar
                      data-manhua-sheet-selected-count={String(selectedSheetIds.size)}
                      className="sticky bottom-2 z-[6] flex flex-wrap items-center gap-2 rounded-xl border border-sky-300/45 bg-[#0b1016]/95 px-3 py-2 backdrop-blur"
                    >
                      <span className="text-[11px] font-semibold text-sky-50">
                        已选 {selectedSheetIds.size} 项
                      </span>
                      {/* 跨类时只报总数会让人不知道自己都选了些什么 */}
                      <span className="text-[10px] text-white/45">
                        {(
                          [
                            ["charsheet", "角色"],
                            ["sceneplate", "场景"],
                            ["propsheet", "道具"],
                          ] as const
                        )
                          .filter(([k]) => selectedSheetCountByKind[k])
                          .map(([k, labelZh]) => `${labelZh} ${selectedSheetCountByKind[k]}`)
                          .join(" · ")}
                      </span>
                      {deletableSelectedSheetIds.length ? (
                        <button
                          type="button"
                          data-manhua-action="batch-delete-sheets"
                          onClick={() => {
                            const ids = deletableSelectedSheetIds;
                            // 不可逆动作才拦一道：删掉的图恢复不了，只能花积分重出
                            if (
                              !window.confirm(
                                `删除所选 ${ids.length} 项设定图？删除后不可恢复——要再要这些图只能重新生成，会再次扣积分。`,
                              )
                            )
                              return;
                            removeEpisodeGalleryItems(ids);
                            clearSheetSelection();
                          }}
                          className="rounded-lg border border-rose-300/50 bg-rose-500/20 px-3 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/35"
                          title={`删除这 ${deletableSelectedSheetIds.length} 项（不可恢复，会再问一次）`}
                        >
                          删除 {deletableSelectedSheetIds.length} 项
                        </button>
                      ) : null}
                      {onRegenerateSheets && sheetBatchRegen.anchorIds.length ? (
                        <button
                          type="button"
                          data-manhua-action="batch-regen-sheets"
                          disabled={
                            !outlineComplete ||
                            !assetGate.castLocked ||
                            !assetGate.sceneLocked ||
                            factoryBusy
                          }
                          onClick={() => {
                            const kind = sheetBatchRegen.kind;
                            const role: ManhuaCustomAssetRole =
                              kind === "sceneplate"
                                ? "scene"
                                : kind === "propsheet"
                                  ? "prop"
                                  : "character";
                            openRegenDraft({
                              key: `batch:${kind}`,
                              titleZh: `所选 ${sheetBatchRegen.anchorIds.length} 张`,
                              role,
                              anchorIds: sheetBatchRegen.anchorIds,
                            });
                            onRequestLibraryPicker?.(role);
                            // 弹框已带走 anchorIds，勾就该松开——留着最容易接着误点删除
                            clearSheetSelection();
                          }}
                          className="rounded-lg border border-amber-300/50 bg-amber-500/20 px-3 py-1 text-[11px] font-semibold text-amber-50 hover:bg-amber-500/35 disabled:opacity-45"
                          title="下一步要写清哪里要改进，再确认才会扣费"
                        >
                          {/* 烧钱动作：单价只认 shared 的报价函数，绝不在这里写死数字 */}
                          重出所选（
                          {manhuaAssetRegenPriceLabelZh(
                            sheetBatchRegen.anchorIds.length,
                            "redraw",
                          )}
                          ）…
                        </button>
                      ) : sheetBatchRegen.blockedReasonZh &&
                        sheetBatchRegen.blockedReasonZh !== "尚未勾选" ? (
                        <span className="text-[10px] text-white/40">
                          不能批量重出：{sheetBatchRegen.blockedReasonZh}
                        </span>
                      ) : null}
                      {/* 改分类 / 垫图用途只存在于「我上传或生成的参考图」上，
                          画布出的设定图没有这两个字段——混选时这两项不出现 */}
                      {sheetBatchCustom.allCustom && onCustomAssetRoleChange ? (
                        <select
                          value=""
                          data-manhua-action="batch-role-sheets"
                          title="把所选的图一次归到同一分类（改完会挪到对应分区）"
                          onChange={(e) => {
                            const role = e.target.value;
                            if (!role) return;
                            sheetBatchCustom.refIds.forEach((refId) =>
                              onCustomAssetRoleChange(refId, role as ManhuaCustomAssetRole),
                            );
                            e.currentTarget.value = "";
                            clearSheetSelection();
                          }}
                          className="rounded-lg border border-white/15 bg-black/45 px-2 py-1 text-[11px] text-white/70"
                        >
                          <option value="">批量改分类…</option>
                          {MANHUA_CUSTOM_ASSET_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {MANHUA_CUSTOM_ASSET_ROLE_LABEL_ZH[role]}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {sheetBatchCustom.allCustom && onCustomAssetDutyChange ? (
                        <select
                          value=""
                          data-manhua-action="batch-duty-sheets"
                          title="把所选的图一次设成同一种垫图用途"
                          onChange={(e) => {
                            const v = e.target.value;
                            if (!v) return;
                            const duty =
                              v === "__clear__" ? null : (v as ManhuaCustomAssetRefDuty);
                            sheetBatchCustom.refIds.forEach((refId) =>
                              onCustomAssetDutyChange(refId, duty),
                            );
                            e.currentTarget.value = "";
                            // 三个批量动作统一在做完后清勾：留着旧勾最容易接着误点删除
                            clearSheetSelection();
                          }}
                          className="rounded-lg border border-white/15 bg-black/45 px-2 py-1 text-[11px] text-white/70"
                        >
                          <option value="">批量设垫图用途…</option>
                          {MANHUA_REF_DUTIES.map((d) => (
                            <option key={d} value={d}>
                              {MANHUA_CUSTOM_ASSET_REF_DUTY_LABEL_ZH[d]}
                            </option>
                          ))}
                          <option value="__clear__">清为未标注</option>
                        </select>
                      ) : null}
                      <button
                        type="button"
                        data-manhua-action="clear-sheet-selection"
                        onClick={clearSheetSelection}
                        className="ml-auto rounded-lg border border-white/15 px-3 py-1 text-[11px] text-white/60 hover:bg-white/[0.06]"
                        title="取消全部勾选（也可按 Esc）"
                      >
                        取消选择 · Esc
                      </button>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <p className="mh-hint text-[10px] text-white/40">
                    尚未出设定图。使用页底主按钮生成；也可在当前分类新增参考资产。
                  </p>
                </div>
              )}
              </div>
            </div>

            {onArtStyleChange ? (
              <div
                data-manhua-art-style-picker
                className="mt-3 rounded-xl border border-cyan-400/30 bg-cyan-500/[0.07] p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-cyan-50/95">成片画风 · 4 档</div>
                    <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/45">
                      决定角色卡与全部分镜的渲染语言。中途更换会让前后画风不一致，建议出图前定好。
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md border border-cyan-300/30 bg-cyan-400/10 px-1.5 py-0.5 text-[10px] text-cyan-100/85">
                    当前 · {getManhuaArtStylePreset(activeArtStyleId).labelZh}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {MANHUA_ART_STYLE_PRESETS.map((preset) => {
                    const selected = activeArtStyleId === preset.id;
                    const is3d = isManhua3dArtStyle(preset.id);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-manhua-art-style-id={preset.id}
                        aria-pressed={selected}
                        onClick={() => onArtStyleChange(preset.id)}
                        className={`rounded-lg border px-2.5 py-2 text-left transition ${
                          selected
                            ? "border-cyan-400/60 bg-cyan-500/20 shadow-[0_0_0_1px_rgba(34,211,238,0.35)]"
                            : "border-white/10 bg-white/[0.03] hover:border-white/25"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold text-white">{preset.labelZh}</span>
                          {is3d ? (
                            <span className="shrink-0 rounded border border-amber-300/40 bg-amber-400/15 px-1 text-[9px] font-bold text-amber-100">
                              3D
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-[10px] leading-4 text-white/45">{preset.shortZh}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div
              data-manhua-cast-selected
              className="mt-3 rounded-xl border border-violet-400/30 bg-violet-500/[0.08] p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-violet-50/95">当前出演人物</div>
                  <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/45">
                    默认以剧本人物表为准自动出设定图；库内点选仅为可选参考。古装线显示造型原型。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCharacterCard?.()}
                  className="rounded-lg border border-violet-300/40 bg-violet-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-violet-50 hover:bg-violet-500/30"
                >
                  {characters.length || archetypes.length ? "更换人物" : "去选人物"}
                </button>
              </div>
              {characters.length || archetypes.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {characters.map((c) => (
                    <button
                      key={c!.id}
                      type="button"
                      onClick={() => onOpenCharacterCard?.()}
                      className="flex w-[88px] flex-col overflow-hidden rounded-lg border border-white/15 bg-black/40 text-left hover:border-violet-300/50"
                    >
                      <img
                        src={getManhuaCharacterPreviewUrl(c!.id, {
                          artStyleId: activeArtStyleId,
                        })}
                        alt=""
                        className="aspect-[3/4] w-full object-cover object-top"
                        loading="lazy"
                      />
                      <span className="truncate px-1.5 py-1 text-[10px] text-white/85">
                        {getManhuaCharacterDisplayName(c!.id, {
                          artStyleId: activeArtStyleId,
                        }) || c!.nameZh}
                      </span>
                    </button>
                  ))}
                  {archetypes.map((a) => (
                    <button
                      key={a!.id}
                      type="button"
                      onClick={() => onOpenCharacterCard?.()}
                      className="flex min-w-[88px] flex-col justify-center rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-3 text-left text-[11px] font-semibold text-amber-50 hover:border-amber-300/55"
                    >
                      {a!.nameZh}
                      <span className="mt-0.5 text-[9px] font-normal text-amber-100/70">
                        古装造型
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mh-hint mt-2 rounded-lg border border-dashed border-white/15 px-3 py-4 text-center text-[11px] text-white/45">
                  尚未点选人物 · 请点「去选人物」打开角色库
                </p>
              )}
            </div>

            {onStylePackChange ? (
              // 风格包已填才常显；空包属可选进阶功能，简洁模式收进「显示说明」
              <div className={`mt-3 ${compactUi && !stylePack ? "hidden" : ""}`}>
                <ManhuaStylePackPanel
                  value={stylePack}
                  onChange={onStylePackChange}
                  artStyleLabelZh={artStyleLabelZh}
                />
              </div>
            ) : null}

            {onCharacterLookSetsChange ? (
              <div
                data-manhua-look-sets
                className="mt-3 rounded-xl border border-rose-400/25 bg-rose-500/[0.06] p-3"
              >
                <div className="text-[11px] font-semibold text-rose-50/90">
                  造型套（每人最多 {MANHUA_LOOK_SETS_PER_CHARACTER_MAX} 套）
                </div>
                <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/45">
                  为同一角色保存不同外观，再到分镜选择本段使用的造型。变身前、过程和变身后可分别挂图；不会创建新角色或覆盖原图。
                </p>
                {/* 空态收口（0901 用户令）：一张服装参考都没有、也没建过任何套时，
                    此前照样铺 4 人 × 3 槽的「@服装? · id=待建」阵列——12 个像坏数据的空槽
                    吓人且无一可操作。收成一句安静的空态，挂第一张服装图后才展开。 */}
                {customAssetRefs.every((r) => r.role !== "wardrobe")
                  && !resolvedLookSets.some((ls) => ls.id) ? (
                  <p className="mh-hint mt-2 rounded-lg border border-dashed border-white/15 px-3 py-4 text-center text-[11px] text-white/45">
                    「我的服装」栏还没有参考图；先在上方上传或基于库生成服装图，再回这里挂进造型套。
                  </p>
                ) : (
                <div className="mt-2 space-y-2">
                  {assetLockRegistry.byRole.character.slice(0, 4).map((ch) => {
                    const sets = listManhuaLookSetsForCharacter(resolvedLookSets, ch.id);
                    const lookRefs = listManhuaLookReferenceCandidates(customAssetRefs, ch.id);
                    return (
                      <div
                        key={ch.id}
                        className="rounded-lg border border-white/10 bg-black/25 px-2 py-1.5"
                      >
                        <div className="text-[10px] font-semibold text-cyan-50/90">
                          {ch.tag} · {ch.labelZh}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {Array.from({ length: MANHUA_LOOK_SETS_PER_CHARACTER_MAX }, (_, i) => {
                            const idx = i + 1;
                            const ls =
                              sets.find((s) => s.index === idx) ||
                              ({
                                id: "",
                                characterId: ch.id,
                                index: idx,
                                labelZh: `造型${idx}`,
                              } as ManhuaCharacterLookSet);
                            return (
                              <div
                                key={`${ch.id}-${idx}`}
                                className="min-w-[9rem] flex-1 rounded border border-rose-300/25 bg-rose-500/10 px-1.5 py-1"
                              >
                                {lookRefs.find((r) => r.id === (ls.wardrobeRefId || ls.lookRefId)) ? (
                                  <ManhuaAssetImage
                                    src={lookRefs.find((r) => r.id === (ls.wardrobeRefId || ls.lookRefId))!.url}
                                    alt={`${ch.labelZh} · ${ls.labelZh}`}
                                    loading="lazy"
                                    className="mb-1 aspect-[3/4] w-full rounded bg-black/25 object-contain"
                                  />
                                ) : null}
                                <input
                                  value={ls.labelZh}
                                  aria-label={`${ch.labelZh}造型${idx}名称`}
                                  onChange={(e) =>
                                    onCharacterLookSetsChange(
                                      upsertManhuaCharacterLookSet(resolvedLookSets, {
                                        ...ls,
                                        characterId: ch.id,
                                        index: idx,
                                        labelZh: e.target.value,
                                      }),
                                    )
                                  }
                                  className="w-full rounded border border-white/10 bg-black/40 px-1 py-0.5 text-[10px] text-rose-50 outline-none"
                                  placeholder={`造型${idx}`}
                                />
                                <select
                                  aria-label={`${ch.labelZh}造型${idx}参考图`}
                                  value={ls.wardrobeRefId || ls.lookRefId || ""}
                                  onChange={(e) => {
                                    const refId = e.target.value;
                                    onCharacterLookSetsChange(
                                      upsertManhuaCharacterLookSet(resolvedLookSets, {
                                        ...ls,
                                        characterId: ch.id,
                                        index: idx,
                                        wardrobeRefId: lookRefs.find((r) => r.id === refId)?.role === "wardrobe" ? refId : undefined,
                                        lookRefId: refId || undefined,
                                      }),
                                    );
                                  }}
                                  className="mt-1 w-full rounded border border-white/10 bg-black/40 px-1 py-0.5 text-[9px] text-white/70"
                                >
                                  <option value="">选择造型参考图…</option>
                                  {(ls.wardrobeRefId || ls.lookRefId) && !lookRefs.some((r) => r.id === (ls.wardrobeRefId || ls.lookRefId)) ? (
                                    <option value={ls.wardrobeRefId || ls.lookRefId}>原参考不可用，请重新选择</option>
                                  ) : null}
                                  {lookRefs.map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.labelZh || r.id.slice(0, 12)}
                                    </option>
                                  ))}
                                </select>
                                {ls.id ? (
                                  <div className="mt-0.5 text-[10px] text-white/45">
                                    {lookRefs.some((r) => r.id === (ls.wardrobeRefId || ls.lookRefId)) ? "参考已选择 · 分镜中按段使用" : "尚无可用参考图"}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            ) : null}

            {onArtStyleChange ? (
              <div
                data-manhua-art-style
                className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3"
              >
                <div className="text-[11px] font-semibold text-white/75">成片画风（自选，不硬套）</div>
                <p className="mh-hint mt-0.5 text-[10px] text-white/40">
                  仿真人 / CG 漫剧均可；影响静帧与成片，与角色库底栏同步。
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {MANHUA_ART_STYLE_PRESETS.map((p) => {
                    const on = activeArtStyleId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        data-manhua-art-style-id={p.id}
                        aria-pressed={on}
                        onClick={() => onArtStyleChange(p.id)}
                        className={`rounded-lg border px-3 py-2.5 text-left transition ${
                          on
                            ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-50"
                            : "border-white/12 bg-black/30 text-white/65 hover:border-white/25"
                        }`}
                      >
                        <div className="text-[12px] font-semibold">{p.labelZh}</div>
                        <div className="mt-0.5 text-[10px] text-white/45">{p.shortZh}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {assetCanon?.locations.length ||
            assetCanon?.characters.length ||
            assetCanon?.props.length ? (
              <div
                data-manhua-writer-canon
                className="mt-3 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] p-3"
              >
                <div className="text-[11px] font-semibold text-amber-50/95">剧本表 · 系列资产</div>
                <p className="mh-hint mt-0.5 text-[10px] leading-4 text-white/45">
                  人物 {assetCanon?.characters.length || 0} · 道具 {assetCanon?.props.length || 0} ·
                  场景池 {assetCanon?.locations.length || 0}
                  {episodeMainScene
                    ? ` · 本集主场景「${episodeMainScene.nameZh}」`
                    : ""}
                  。竖排每行 3 个；人物定妆卡已含部分服化道细节。
                </p>
                {assetCanon?.characters.length ? (
                  <div className="mt-2">
                    <div className="mb-1 text-[9px] font-semibold text-white/40">人物</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {assetCanon.characters.map((ch, i) => {
                        const isMain = i === 0 || /主/.test(String(ch.nameZh || ""));
                        return (
                          <span
                            key={ch.id}
                            className={`truncate rounded-md border px-2 py-1.5 text-[10px] ${
                              isMain
                                ? "border-amber-300/45 bg-amber-500/20 text-amber-50"
                                : "border-white/10 bg-white/[0.03] text-white/65"
                            }`}
                            title={ch.nameZh}
                          >
                            {isMain ? "主 · " : ""}
                            {ch.nameZh}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
                {assetCanon?.props.length ? (
                  <div className="mt-2">
                    <div className="mb-1 text-[9px] font-semibold text-white/40">
                      道具 · 服装（独立条目；角色卡内服化另见定妆）
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {assetCanon.props.map((it) => (
                        <span
                          key={it.id}
                          className="truncate rounded-md border border-white/10 bg-white/[0.03] px-2 py-1.5 text-[10px] text-white/60"
                          title={it.nameZh}
                        >
                          {it.nameZh}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {assetCanon?.locations.length ? (
                  <div className="mt-2">
                    <div className="mb-1 text-[9px] font-semibold text-white/40">场景池</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {assetCanon.locations.map((loc) => {
                        const isMain = episodeMainScene?.id === loc.id;
                        return (
                          <span
                            key={loc.id}
                            className={`truncate rounded-md border px-2 py-1.5 text-[10px] ${
                              isMain
                                ? "border-amber-300/45 bg-amber-500/20 text-amber-50"
                                : "border-white/10 bg-white/[0.03] text-white/55"
                            }`}
                            title={loc.nameZh}
                          >
                            {isMain ? "主 · " : ""}
                            {loc.nameZh}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div
              data-manhua-asset-ready
              className="mt-3 flex flex-wrap gap-1.5 text-[10px]"
            >
              <span
                className={`rounded-md border px-2 py-0.5 ${
                  assetGate.castLocked
                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-50"
                    : "border-white/10 bg-white/[0.03] text-white/40"
                }`}
              >
                角色{" "}
                {assetGate.viaCustomUpload
                  ? "自传已勾选"
                  : assetGate.viaWriterCanon
                    ? `剧本表 ${assetCanon?.characters.length || 0}`
                    : characters.length || archetypes.length
                      ? `库选 ${(characters.length || 0) + (archetypes.length || 0)}`
                      : "未齐"}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 ${
                  assetGate.sceneLocked
                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-50"
                    : "border-white/10 bg-white/[0.03] text-white/40"
                }`}
              >
                场景{" "}
                {assetGate.viaCustomUpload
                  ? "自传已勾选"
                  : assetGate.viaWriterCanon
                    ? episodeMainScene
                      ? `主场景「${episodeMainScene.nameZh}」`
                      : "场景池已锁"
                    : scene
                      ? "库选"
                      : "未齐"}
                {scene && !sceneDemos.length && !assetGate.viaCustomUpload && !assetGate.viaWriterCanon
                  ? " · 缺示意封面"
                  : ""}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 ${
                  props.length
                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-50"
                    : "border-white/10 bg-white/[0.03] text-white/40"
                }`}
              >
                道具 {props.length ? `已选 ${props.length}` : "可选"}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 ${
                  assetsComplete
                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-50"
                    : "border-rose-400/30 bg-rose-500/10 text-rose-50"
                }`}
              >
                {assetsComplete
                  ? "可进分镜"
                  : !assetGate.castImagesReady
                    ? "缺角色图"
                    : !assetGate.sceneImageReady
                      ? "缺场景图"
                      : "未齐"}
              </span>
            </div>

            <div data-manhua-assets-library-summary className="mt-4 grid gap-3 md:grid-cols-3">
              <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-white/70">
                  <span>角色 · {(characters.length || 0) + (archetypes.length || 0)}</span>
                  <button
                    type="button"
                    onClick={() => onOpenCharacterCard?.()}
                    className="text-[9px] font-normal text-cyan-200/80 hover:text-cyan-100"
                  >
                    更换
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {characters.map((c) => (
                    <button
                      key={c!.id}
                      type="button"
                      onClick={() => onOpenCharacterCard?.()}
                      className="overflow-hidden rounded-lg border border-white/12 bg-black/40 text-left hover:border-cyan-400/40"
                      title="点击更换角色"
                    >
                      <img
                        src={getManhuaCharacterPreviewUrl(c!.id, { artStyleId: activeArtStyleId })}
                        alt=""
                        className="aspect-square w-full object-cover object-top"
                        loading="lazy"
                      />
                      <div className="truncate px-1 py-0.5 text-[9px] text-white/80">
                        {getManhuaCharacterDisplayName(c!.id, {
                          artStyleId: activeArtStyleId,
                        }) || c!.nameZh}
                      </div>
                    </button>
                  ))}
                  {archetypes.map((a) => (
                    <button
                      key={a!.id}
                      type="button"
                      onClick={() => onOpenCharacterCard?.()}
                      className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-1.5 py-2 text-left text-[9px] text-amber-50 hover:border-amber-300/50"
                      title="点击更换造型"
                    >
                      {a!.nameZh}
                    </button>
                  ))}
                  {!characters.length && !archetypes.length ? (
                    <button
                      type="button"
                      onClick={() => onOpenCharacterCard?.()}
                      className="col-span-3 rounded-lg border border-dashed border-white/15 px-2 py-6 text-[10px] text-white/40"
                    >
                      尚未选角色 · 点此更换
                    </button>
                  ) : null}
                </div>
              </section>
              <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-white/70">
                  <span>场景</span>
                  <button
                    type="button"
                    onClick={() => onOpenAssetWall?.()}
                    className="text-[9px] font-normal text-cyan-200/80 hover:text-cyan-100"
                  >
                    更换
                  </button>
                </div>
                {scene ? (
                  <button
                    type="button"
                    onClick={() => onOpenAssetWall?.()}
                    className="w-full overflow-hidden rounded-lg border border-white/12 text-left hover:border-cyan-400/40"
                    title="点击更换场景"
                  >
                    {sceneDemos[0] ? (
                      <img
                        src={getManhuaDemoAssetPublicUrl(sceneDemos[0].id)}
                        alt=""
                        className="aspect-video w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex aspect-video items-center justify-center bg-black/40 text-[10px] text-white/35">
                        场景已选
                      </div>
                    )}
                    <div className="px-2 py-1.5 text-[11px] text-white/80">{scene.nameZh}</div>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenAssetWall?.()}
                    className="w-full rounded-lg border border-dashed border-white/15 px-2 py-8 text-[10px] text-white/40"
                  >
                    尚未选场景 · 点此更换
                  </button>
                )}
              </section>
              <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-white/70">
                  <span>道具·服装 · {props.length}</span>
                  <button
                    type="button"
                    onClick={() => onOpenAssetWall?.()}
                    className="text-[9px] font-normal text-cyan-200/80 hover:text-cyan-100"
                  >
                    更换
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {props.map((p) => (
                    <button
                      key={p!.id}
                      type="button"
                      onClick={() => onOpenAssetWall?.()}
                      className="overflow-hidden rounded-lg border border-white/12 bg-black/40 text-left hover:border-cyan-400/40"
                      title="点击更换道具或服装"
                    >
                      <img
                        src={getManhuaDemoAssetPublicUrl(p!.id)}
                        alt=""
                        className="aspect-square w-full object-cover"
                        loading="lazy"
                      />
                      <div className="truncate px-1 py-0.5 text-[9px] text-white/80">
                        {p!.nameZh}
                      </div>
                    </button>
                  ))}
                  {!props.length ? (
                    <button
                      type="button"
                      onClick={() => onOpenAssetWall?.()}
                      className="col-span-3 rounded-lg border border-dashed border-white/15 px-2 py-6 text-[10px] text-white/40"
                    >
                      道具·服装可选 · 点此添加或更换
                    </button>
                  ) : null}
                </div>
              </section>
            </div>
            </div>
            <div className="flex shrink-0 justify-end" data-manhua-phase-footer-action="assets">
              <button
                type="button"
                data-manhua-action="ashuo-step-generate"
                disabled={factoryBusy || nextCta.kind === "idle_done"}
                onClick={runNextCta}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-violet-600 px-6 text-sm font-bold text-white shadow-[0_12px_28px_rgba(109,74,255,.28)] disabled:opacity-40"
              >
                {nextCta.labelZh}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {activePhase === "edit" ? (
        <ManhuaFineCutSurface inCanvas={fineCutInCanvas}>
        <div
          data-manhua-phase-panel="edit"
          className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-white/5"
        >
          {fineCutInCanvas || (!compactUi && onOpenFineCutCanvas) ? <div data-manhua-edit-header className="flex items-center justify-between gap-3 border-b border-white/10 p-3 text-xs">
            <span>第{focusEpisode}集 · {fineCutInCanvas ? "自由画布精剪" : "工厂粗剪与质检"} · 沿用本集素材与采用版本</span>
            {fineCutInCanvas ? <button type="button" onClick={onReturnFineCutReview} className="rounded border px-3 py-1">返回工厂终审</button> : <button type="button" onClick={onOpenFineCutCanvas} className="rounded border px-3 py-1">到自由画布精剪</button>}
          </div> : null}
          <ManhuaEditMultitrackPanel
            effectsScopeKey={effectsScopeKey} onAdvisorEffectsControl={onAdvisorEffectsControl}
            compactLayout={immersive}
            onRegisterSegmentClip={onRegisterSegmentClip}
            onRegisterStockEmptyShot={onRegisterStockEmptyShot}
            stockEmptyShotCreditBySegment={stockEmptyShotCreditBySegment}
            stockProjectId={stockProjectId}
            registerClipBusy={segmentReferenceBusy}
            registerClipProgress={segmentReferenceProgress}
            segmentGroups={segments.map((segment) => ({
              index: segment.index,
              durationSec: segment.durationSec,
              shotIndexes: segment.shots.map((shot) => shot.index),
            }))}
            editTransition={manhuaEditTransitionOf(editTransitionByEpisode, focusEpisode)}
            onEditTransitionChange={onEditTransitionChange ? next => onEditTransitionChange(focusEpisode, next) : undefined}
            onGenerateCurrentVersion={onGenerateCurrentVersion ? () => onGenerateCurrentVersion(focusEpisode) : undefined}
            currentVersionCredits={currentVersionCredits}
            roughClips={roughClips}
            shots={shots}
            stillIndexes={stillIndexSet}
            clipIndexes={clipIndexSet}
            activeShotIndex={activeShotNo}
            fineCutByShot={fineCutByShot}
            onFineCutChange={handleFineCutChange}
            onSuggestAutoCuts={() => void handleSuggestAutoCuts()}
            suggestAutoCutsBusy={suggestAutoCutsBusy}
            subtitleEnabled={editSubtitleEnabled}
            onBurnSubtitle={finalVideoUrl ? onBurnSubtitle : undefined}
            finalSubtitleTimeline={finalSubtitleTimeline}
            burnSubtitleBusy={burnSubtitleBusy}
            burnSubtitleResultUrl={burnSubtitleResultUrl}
            burnSubtitleRecoveryError={burnSubtitleRecoveryError}
            finalVideoVersions={finalVideoVersions}
            onSelectFinalVideoVersion={onSelectFinalVideoVersion}
            onSubtitleEnabledChange={(next) => {
              setEditSubtitleEnabled(next);
              if (deliveryPackage && onDeliveryPackageChange) {
                onDeliveryPackageChange(syncDeliveryPackageSubtitleEnabled(deliveryPackage, next));
              }
            }}
            shotMedia={editShotMedia}
            factoryBusy={factoryBusy}
            dockSelectedIds={dockSelectedIds}
            deliveryPackage={deliveryPackage}
            onDeliveryPackageChange={(next) => {
              onDeliveryPackageChange?.(next);
              setEditSubtitleEnabled(Boolean(next.subtitle.needSubtitles));
            }}
            cineVocabLocale={cineVocabLocale}
            onCineVocabLocaleChange={onCineVocabLocaleChange}
            onRetakeClip={onRetakeClip}
            onVideoEditClip={onVideoEditClip}
            clipVersionsByBlockId={Object.fromEntries(
              episodeClips.map((episodeClip) => [
                episodeClip.id,
                {
                  activeUrl: episodeClip.outputUrl,
                  urls: mergeManhuaMediaVersions(
                    [episodeClip.outputUrl],
                    episodeClip.outputUrls || [],
                  ),
                },
              ]),
            )}
            onSelectClipVersion={onSelectClipVersion}
            onToggleDockClip={(clipBlockId, selected) => {
              if (!onDockSelectedIdsChange) return;
              const next = new Set(dockSelectedIds || []);
              if (selected) next.add(clipBlockId);
              else next.delete(clipBlockId);
              onDockSelectedIdsChange(next);
            }}
            onSelectExportableClips={(ids) => {
              if (!onDockSelectedIdsChange) return;
              const next = new Set(dockSelectedIds || []);
              for (const id of ids) next.add(id);
              onDockSelectedIdsChange(next);
            }}
            onReworkClip={(shotIndex) => {
              const segmentIndexes = resolveSegmentIndexesFromShotIndex(shotIndex, segments);
              if (segmentIndexes.length === 1) {
                onGenerateFragment?.({ shotIndex: segmentIndexes[0]! });
              } else if (segmentIndexes.length > 1) {
                onGenerateMissingFragments?.(segmentIndexes, segmentSelectionIdentity);
              }
            }}
            onReworkFailedClips={(indexes) => {
              onGenerateMissingFragments?.(
                Array.from(
                  new Set(indexes.flatMap((n) => resolveSegmentIndexesFromShotIndex(n, segments))),
                ),
                segmentSelectionIdentity,
              );
            }}
            onReworkStill={(shotIndex) => {
              const media = editShotMedia.find((m) => m.shotIndex === shotIndex);
              if (onGenerateKeyartShot) {
                onGenerateKeyartShot({ episodeIndex: focusEpisode, shotIndex, blockId: media?.keyartBlockId });
              } else if (media?.keyartBlockId && onRerunKeyartShot) {
                onRerunKeyartShot(media.keyartBlockId, shotIndex);
              }
            }}
            onAcceptDespiteQc={(clipBlockId) => {
              onAcceptClipDespiteQc?.(clipBlockId);
              if (onDockSelectedIdsChange) {
                const next = new Set(dockSelectedIds || []);
                next.add(clipBlockId);
                onDockSelectedIdsChange(next);
              }
            }}
            onOpenClipDock={() => {
              if (onOpenClipDock) {
                onOpenClipDock();
                return;
              }
              document.querySelector("#manhua-clip-dock-zone")?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            }}
            onSelectShot={(idx) => {
              const i = shots.findIndex((s) => s.index === idx);
              if (i >= 0) setShotIndex(i);
            }}
            onReorder={handleRoughShotReorder}
          />
          <div className="shrink-0 border-t border-white/10 px-3 py-2">
            <button
              type="button"
              onClick={() => selectPhase("storyboard")}
              className="text-[10px] text-cyan-200/80 underline-offset-2 hover:underline"
            >
              ← 返回分镜
            </button>
            {!storyboardReadyEnough ? (
              <span className="ml-3 text-[10px] text-amber-100/70">
                请先在分镜阶段准备镜头后再进入成片
              </span>
            ) : null}
          </div>
        </div>
        </ManhuaFineCutSurface>
      ) : null}

      {/* 分镜主任务：镜头清单、当前镜预览、参数编辑同屏。 */}
      <div
        data-manhua-phase-panel="storyboard"
        className={
          activePhase !== "storyboard"
            ? "hidden"
            : "flex min-h-0 flex-1 flex-col overflow-hidden"
        }
      >
        {activePhase === "storyboard" ? (
          <header data-manhua-storyboard-header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-1.5">
            <h1 className="min-w-0 truncate text-sm font-bold text-white/95">
              分镜 · 第 {focusEpisode} 集 · 当前选中镜 {activeShotNo || "—"}/{shots.length}
            </h1>
            <span className="shrink-0 text-[11px] text-white/70">
              已出静帧 {currentStillPresent}/{Math.max(currentStillTarget, 1)} · 成片 {episodeClips.filter((clip) => Boolean(clipOutputUrl(clip))).length}/{segments.length}
            </span>
          </header>
        ) : null}
        <nav aria-label="分镜工作区视图" className={`${showCanvasDock ? "hidden" : "flex"} shrink-0 gap-2 border-b border-white/10 p-2 md:hidden`}>
          {([['script', '镜头'], ['preview', '主预览'], ['assets', '参数与资产']] as const).map(([column, label]) => (
            <button key={column} type="button" data-manhua-narrow-column={column}
              aria-pressed={narrowWorkbenchColumn === column}
              onClick={() => setNarrowWorkbenchColumn(column)}
              className="flex-1 rounded border border-white/15 px-2 py-2 text-xs text-white/80 aria-pressed:bg-cyan-500/20">
              {label}
            </button>
          ))}
        </nav>
        <div
          className={
            immersive
              ? "min-h-0 flex-1 overflow-x-auto overflow-y-hidden"
              : "flex min-h-0 flex-1 overflow-hidden"
          }
        >
          <div
            data-manhua-storyboard-workspace
            data-manhua-canvas-expanded={showCanvasDock ? "true" : "false"}
            style={showCanvasDock ? { display: "flex", width: "100%", minWidth: 0 } : undefined}
            className={
              showCanvasDock
                ? "flex h-full min-h-0 w-full overflow-hidden"
                : "max-md:!grid max-md:!w-full max-md:!min-w-0 max-md:!grid-cols-1 " + (immersive
                  ? storyboardThreeColumn
                    ? "grid h-full min-h-0 min-w-[760px] grid-cols-[minmax(180px,0.65fr)_minmax(320px,1.2fr)_minmax(240px,0.8fr)] xl:min-w-0 xl:grid-cols-[minmax(220px,0.65fr)_minmax(400px,1.2fr)_minmax(280px,0.8fr)]"
                    : "grid h-full min-h-0 min-w-[760px] grid-cols-[minmax(128px,0.38fr)_minmax(280px,0.8fr)_minmax(350px,1.15fr)] xl:min-w-0 xl:grid-cols-[168px_minmax(300px,0.72fr)_minmax(420px,1.08fr)]"
                  : storyboardThreeColumn
                    ? "grid h-full min-h-0 w-full grid-cols-[minmax(180px,0.65fr)_minmax(280px,1.2fr)_minmax(240px,0.8fr)] overflow-x-auto"
                    : "flex h-full min-h-0 w-full overflow-hidden")
            }
          >
        {/* 左：镜头清单与当前镜 */}
        <section
          data-manhua-column="script"
          style={showCanvasDock ? { display: "none" } : undefined}
          className={
            `max-md:!w-full max-md:min-w-0 ${narrowWorkbenchColumn !== "script" ? "max-md:!hidden" : ""} ` + (storyboardThreeColumn
              ? "flex h-full min-h-0 min-w-0 flex-col overflow-hidden border-r border-white/10 p-2 md:p-2.5"
              : immersive
              ? "flex h-full min-h-0 flex-col overflow-hidden border-r border-white/10 p-2 md:p-2.5"
              : "flex min-h-0 w-[min(28vw,300px)] shrink-0 flex-col overflow-hidden border-r border-white/10 p-2 md:p-2.5")
          }
        >
          <div className="flex shrink-0 flex-col gap-1">
            <div className="min-w-0 flex-1">
              <div className={`text-[12px] font-semibold text-white/85 ${compactUi ? "truncate" : ""}`}>
                {compactUi ? `分镜（${shots.length}）· 第 ${String(activeSegNo).padStart(2, "0")} 段` : `第 ${String(activeSegNo).padStart(2, "0")} 段`}
                {compactUi ? ` · 镜 ${activeShot?.index ?? "—"}/${shots.length || 1}` : null}
                {!compactUi ? <>
                {story?.episodeTitle ? ` · ${story.episodeTitle}` : ""}
                <span className="ml-2 font-normal text-white/40">
                  {activeSegment?.durationSec ?? 15}s · 静帧 {activeShot?.index ?? "—"}/
                  {shots.length || 1} · {episodeVideoLabelZh}
                </span>
                <ManhuaShotSourceLabel isFallback={shotSourceIsFallback} />
                </> : null}
              </div>
            </div>
            <details data-manhua-shot-tools open={!compactUi} className="min-w-0 rounded-md border border-white/10 px-1.5 py-0.5">
              <summary className="cursor-pointer truncate text-[10px] font-medium text-white/60">
                本段设置 · 造型 / 粗剪{episodeKeyartReview.error || staleLookStillCount ? " · 有静帧待处理" : ""}
              </summary>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            {onSegmentLookBindingsChange && activeLookCharacterIds.length > 0 ? (
              <details className="my-2 rounded-lg border border-cyan-400/20 bg-cyan-500/[0.04] p-2" data-manhua-segment-looks>
                <summary className="cursor-pointer text-[11px] font-medium text-cyan-50">本段造型 · 保持角色身份</summary>
                {activeSegmentLookNeedsReview ? (
                  <div className="mt-2 rounded-md border border-amber-300/30 bg-amber-500/10 p-2 text-[10px] leading-4 text-amber-50">
                    <p>分段已变化，请核对本段造型；旧选择已保留，但确认前不会用于生成。</p>
                    <button
                      type="button"
                      data-manhua-confirm-segment-look-source={activeSegNo}
                      disabled={Boolean(factoryBusy) || !activeSegmentSourceRevision}
                      onClick={() => onSegmentLookBindingsChange(
                        confirmManhuaSegmentLookBindingSource(
                          segmentLookBindings,
                          focusEpisode,
                          activeSegNo,
                          activeSegmentSourceRevision,
                        ),
                      )}
                      className="mt-1 rounded border border-amber-200/35 bg-amber-400/15 px-2 py-1 font-semibold text-amber-50 disabled:opacity-40"
                    >
                      确认当前段造型
                    </button>
                  </div>
                ) : null}
                <div className="mt-2 grid gap-2">
                  {activeLookCharacterIds.map((characterId) => {
                    const character = assetLockRegistry.byRole.character.find((row) => row.id === characterId);
                    const sets = listManhuaLookSetsForCharacter(resolvedLookSets, characterId);
                    const selected = activeSegmentLookBinding[characterId] || "";
                    const selectableRefs = listManhuaLookReferenceCandidates(customAssetRefs, characterId);
                    return <label key={characterId} className="grid gap-1 text-[10px] text-white/65">
                      <span>{character?.labelZh || "角色"}</span>
                      <select
                        aria-label={`${character?.labelZh || "角色"}本段造型`}
                        value={selected}
                        disabled={Boolean(factoryBusy)}
                        onChange={(event) => onSegmentLookBindingsChange(setManhuaSegmentLookBinding({
                          bindings: segmentLookBindings,
                          episodeIndex: focusEpisode,
                          segmentIndex: activeSegNo,
                          characterId,
                          lookSetId: event.target.value,
                          sourceRevision: activeSegmentSourceRevision,
                        }))}
                        className="rounded-md border border-white/15 bg-black/40 px-2 py-1.5 text-[11px] text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                      >
                        <option value="">默认造型</option>
                        {selected && !sets.some((look) => look.id === selected) ? <option value={selected}>原造型已失效，请重新选择</option> : null}
                        {sets.map((look) => {
                          const ready = selectableRefs.some((ref) => ref.id === (look.wardrobeRefId || look.lookRefId));
                          return <option key={look.id} value={look.id} disabled={!ready}>{look.labelZh}{ready ? "" : " · 待挂图"}</option>;
                        })}
                      </select>
                    </label>;
                  })}
                </div>
              </details>
            ) : null}
            {episodeKeyartReview.error || staleLookStillCount ? (
              <p role="status" className="rounded-lg border border-amber-300/25 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-100">
                {episodeKeyartReview.error || manhuaKeyartVersionAdviceZh(staleLookStillCount)}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-1 rounded-lg border border-white/10 bg-black/30 p-0.5">
              {(
                [
                  ["shots", "分镜"],
                  ["edit", "粗剪"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-manhua-script-tab={id}
                  onClick={() => setScriptTab(id)}
                  className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                    scriptTab === id
                      ? id === "edit"
                        ? "bg-violet-500/25 text-violet-50"
                        : "bg-white/12 text-white"
                      : "text-white/40 hover:text-white/70"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
              </div>
            </details>
          </div>

          {scriptTab === "shots" ? (
            <>
              {!compactUi ? <div className="mt-2 shrink-0 text-[11px] font-semibold text-white/70">
                分镜（{shots.length}）· 当前第 {activeShot?.index ?? "—"} 镜
                <ManhuaShotSourceLabel isFallback={shotSourceIsFallback} />
              </div> : null}
              <ManhuaShotSearch query={shotSearchQuery}
                onQueryChange={query => setShotSearch({ episode: focusEpisode, query })}
                results={visibleShots} total={shots.length} selectedIndex={shotIndex}
                onSelect={selectShotAndFocusCanvas} />
              <div className="mt-1.5 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
                {visibleShots.map(({ shot, originalIndex: i }) => {
                  const on = i === Math.min(shotIndex, shots.length - 1);
                  // 严格按镜号对齐；禁止用列表下标顶替，避免有图/失败状态错位
                  const shotKey = episodeKeyarts.find(
                    (b) => resolveKeyartShotIndex(b.id, b.prompt) === shot.index,
                  );
                  // 入参推导只有一处：列表卡与当前镜面板共用 manhuaShotKeyartInputOf
                  const keyartInput = manhuaShotKeyartInputOf(shotKey);
                  const thumb = mediaUrl(shotKey);
                  const keyartFailed = keyartInput.failed;
                  const keyartRunning = keyartInput.running;
                  const keyartStale = manhuaShotKeyartState(keyartInput) === "stale";
                  const keyartUnlocked = keyartInput.hasImage && (!keyartInput.pixelLocked || keyartStale);
                  const referenceOnly = Boolean(thumb && !keyartOutputUrl(shotKey));
                  return (
                    <div
                      key={shot.index}
                      data-manhua-shot={shot.index}
                      data-manhua-active={on ? "true" : "false"}
                      data-manhua-keyart-url={thumb || ""}
                      data-manhua-keyart-status={manhuaShotKeyartState(keyartInput)}
                      className={`w-full overflow-hidden rounded-lg border text-left transition ${
                        on
                          ? "border-cyan-300/70 bg-cyan-500/15 ring-1 ring-cyan-300/50"
                          : "border-white/10 bg-white/[0.03] hover:border-white/25"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectShotAndFocusCanvas(i)}
                        className="block w-full text-left"
                        title="选中本镜并在画布高亮对应节点"
                      >
                        <div
                          className={`relative aspect-[3/4] w-full overflow-hidden bg-amber-500/10 ${
                            keyartFailed || keyartUnlocked
                              ? "ring-1 ring-inset ring-red-400/55"
                              : ""
                          }`}
                          title={
                            keyartStale
                              ? "版本回执待核对，旧图保留且可继续出片；是否更新图片由你决定"
                              : keyartUnlocked
                              ? "有图但未垫图改图（缺参考图或非改图模式），不能出成片；请重出该镜静帧"
                              : undefined
                          }
                        >
                          {thumb ? (
                            <>
                              <ManhuaAssetImage
                                key={thumb}
                                src={thumb}
                                localMediaBlockId={shotKey?.id}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                              {referenceOnly ? (
                                <span className={`absolute inset-x-0 bottom-0 px-1 py-0.5 text-center text-[9px] font-semibold ${keyartFailed ? "bg-red-900/85 text-red-50" : keyartRunning ? "bg-cyan-950/85 text-cyan-50" : "bg-amber-950/85 text-amber-50"}`}>
                                  {keyartFailed ? "出图失败 · 参考保留" : keyartRunning ? "出图中 · 参考保留" : "垫图参考 · 待生成"}
                                </span>
                              ) : keyartUnlocked ? (
                                <span className="absolute inset-x-0 bottom-0 bg-slate-950/80 px-1 py-0.5 text-center text-[9px] font-semibold text-slate-100">
                                  {keyartStale ? "版本待核对" : "参考图待锁定"}
                                </span>
                              ) : (
                                <span className="absolute left-1 top-1 rounded bg-emerald-600/90 px-1 py-px text-[8px] font-semibold text-white">
                                  已锁
                                </span>
                              )}
                            </>
                          ) : keyartFailed ? (
                            <div className="flex h-full items-center justify-center text-[11px] font-semibold text-red-100/90">
                              失败
                            </div>
                          ) : keyartRunning ? (
                            <div className="flex h-full items-center justify-center text-[11px] text-amber-100/80">
                              出图中…
                            </div>
                          ) : (
                            <div className="flex h-full flex-col items-center justify-center gap-1 text-amber-100/80">
                              <span className="text-[14px] font-semibold">
                                {String(shot.index).padStart(2, "0")}
                              </span>
                              <span className="text-[9px]">待出分镜图</span>
                            </div>
                          )}
                        </div>
                        <div className="space-y-0.5 px-1.5 py-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-white/90">
                              分镜 {String(shot.index).padStart(2, "0")}
                            </span>
                            {on ? (
                              <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-200" />
                            ) : null}
                          </div>
                          <div className="truncate text-[9px] text-cyan-100/65">
                            {(() => {
                              const ang = getManhuaCameraAngle(shotAngleByIndex[shot.index]);
                              return ang
                                ? `${ang.nameZh} · ${shot.cameraZh}`
                                : shot.cameraZh;
                            })()}
                          </div>
                          <div className="line-clamp-1 text-[10px] leading-snug text-white/60">
                            {shot.actionZh}
                          </div>
                          {on ? (
                            <div
                              className="mt-1 space-y-1"
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                            >
                              <label className="block text-[9px] text-rose-100/55">
                                成片台词（写入本段一轮表演剧本；静帧不用字面）
                                <input
                                  type="text"
                                  value={shot.dialogueZh || ""}
                                  placeholder="台词 · 只重出本段，勿整集重烧"
                                  maxLength={80}
                                  onChange={(e) => {
                                    const line = e.target.value.slice(0, 80);
                                    const next: Record<number, string> = {
                                      [shot.index]:
                                        line.trim() || MANHUA_DIALOGUE_SILENCE_TOKEN,
                                    };
                                    onUpsertShotDialogues?.(next, activeSegNo, activeSegment?.shots || [], activeSegment?.durationSec || 15);
                                  }}
                                  className="mt-0.5 w-full rounded border border-rose-400/25 bg-black/35 px-1.5 py-1 text-[10px] text-rose-50 outline-none placeholder:text-white/25 focus:border-rose-300/45"
                                />
                              </label>
                              <div className="text-[9px] leading-snug text-white/35">
                                静帧锁脸服场 · 成片本段一轮吃多镜表演 · 改台词只重本段
                              </div>
                            </div>
                          ) : shot.dialogueZh || shot.emotionZh || shot.microExpressionZh ? (
                            <div className="mt-0.5 line-clamp-1 text-[10px] text-rose-100/65">
                              {shot.dialogueZh ? `「${shot.dialogueZh}」` : ""}
                              {shot.dialogueZh && (shot.emotionZh || shot.microExpressionZh)
                                ? " · "
                                : ""}
                              {[shot.emotionZh, shot.microExpressionZh].filter(Boolean).join(" · ")}
                            </div>
                          ) : null}
                        </div>
                      </button>
                      {!onGenerateKeyartShot && shotKey?.id && onRerunKeyartShot ? (
                        <button
                          type="button"
                          data-manhua-action="rerun-shot"
                          disabled={Boolean(factoryBusy)}
                          onClick={() => {
                            if (refuseIfBlocked(keyartGateHint)) return;
                            onRerunKeyartShot(shotKey.id, shot.index);
                          }}
                          className="flex w-full items-center justify-center gap-1 border-t border-white/10 py-1 text-[9px] text-amber-100/75 hover:bg-amber-500/10 disabled:opacity-35"
                          title={`只重出第 ${shot.index} 镜，保留其他镜头`}
                        >
                          <RefreshCw className="h-3 w-3" />
                          单镜重出
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <details data-manhua-storyboard-preparation className="mt-2 shrink-0 rounded-lg border border-white/10 px-2 py-1">
                <summary className="cursor-pointer text-[10px] font-semibold text-white/60">视觉简报与生成准备</summary>
              {episodeStillCount === 0 ? (
                <div className="mt-1.5 flex max-w-xl flex-col gap-1.5">
                  {onSegmentIntentChange && activeSourceBeat ? (
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-medium text-cyan-100/70">
                        本段意图（观众应感到什么）
                      </span>
                      <input
                        data-manhua-segment-intent={activeSegNo}
                        value={String(
                          activeSegment?.shots.find((s) => s.intentZh)?.intentZh ||
                            activeShot?.intentZh ||
                            activeSourceBeat.intentZh ||
                            "",
                        )}
                        onChange={(e) => onSegmentIntentChange(activeSourceBeat.index, e.target.value)}
                        placeholder="例：压迫感逼近，旧盟从硬撑到松口"
                        className="w-full rounded-md border border-cyan-400/25 bg-black/40 px-2 py-1 text-[11px] text-white/85 placeholder:text-white/30"
                      />
                    </label>
                  ) : null}
                  {onSegmentCastChange && activeSourceBeat ? (
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-medium text-cyan-100/70">
                        本段出场（写真名，用顿号分开）
                      </span>
                      <input
                        data-manhua-segment-cast={activeSegNo}
                        value={String(
                          activeSourceBeat.castZh ||
                            inferManhuaCastZhFromDialogue(
                              "",
                              activeSourceBeat.dialogueZh || "",
                            ) ||
                            "",
                        )}
                        onChange={(e) => onSegmentCastChange(activeSourceBeat.index, e.target.value)}
                        placeholder="例：苏文谦、苏照雪"
                        className="w-full rounded-md border border-cyan-400/25 bg-black/40 px-2 py-1 text-[11px] text-white/85 placeholder:text-white/30"
                      />
                      <span className="text-[9px] leading-4 text-white/35">
                        写资产库真名，成片才锁对人脸；只写「黑衣剑客」容易对错。
                      </span>
                    </label>
                  ) : null}
                </div>
              ) : null}
              {/* 有静帧后收起文字墙，只留图卡 + 一行状态（阿硕 C2） */}
              {episodeStillCount > 0 ? (
                <div
                  data-manhua-visual-brief-gate
                  data-manhua-stills-ready={stillsReadyEnough ? "true" : "false"}
                  className="mt-1.5 flex shrink-0 flex-wrap items-center justify-between gap-1.5 rounded-md border border-cyan-400/25 bg-cyan-500/[0.06] px-2 py-1"
                >
                  <span className="text-[10px] text-cyan-50/85">
                    静帧 {currentStillPresent}/
                    {Math.max(expectedStillCount, 1)}
                    {stillsReadyEnough
                      ? " · 已垫图锁"
                      : keyartsPixelLocked
                        ? " · 垫图锁过·张数未齐"
                        : " · 待垫图改图"}
                    {episodeKeyarts.some((b) => b.status === "error")
                      ? ` · 失败 ${episodeKeyarts.filter((b) => b.status === "error").length}`
                      : ""}
                  </span>
                  <span className="text-[9px] text-white/35">点图卡 → 右栏居中</span>
                </div>
              ) : (
                <>
                  <p className="mh-hint mt-2 max-h-14 shrink-0 overflow-y-auto rounded-lg border border-white/8 bg-black/30 px-2.5 py-2 text-[11px] leading-relaxed text-white/55">
                    {(
                      story?.outputText ||
                      story?.prompt ||
                      topic ||
                      "铺板并跑过故事节点后，此处显示本集摘要。"
                    ).slice(0, 360)}
                  </p>

                  <div
                    data-manhua-visual-brief-gate
                    data-manhua-stills-ready="false"
                    className="mt-2 shrink-0 rounded-lg border border-cyan-400/30 bg-cyan-500/[0.07] px-2.5 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold text-cyan-50/90">视觉简报</div>
                      <span className="text-[9px] text-white/40">
                        {keyartsPixelLocked ? "垫图锁过·张数未齐" : "待垫图改图"} · 静帧 0/
                        {Math.max(expectedStillCount, 1)}
                      </span>
                    </div>
                    <div className="mt-1.5 grid max-h-28 gap-1 overflow-y-auto text-[10px] leading-4 text-white/65">
                      {visualBrief.pathLabelZh ? (
                        <div>运镜：{visualBrief.pathLabelZh}</div>
                      ) : null}
                      {visualBrief.actionLabelZh ? (
                        <div>动作轨：{visualBrief.actionLabelZh}</div>
                      ) : null}
                      {visualBrief.scenes[0] ? (
                        <div>场景：{visualBrief.scenes.slice(0, 2).join(" · ")}</div>
                      ) : null}
                      {visualBrief.cameras[0] ? (
                        <div>镜头：{visualBrief.cameras.slice(0, 2).join(" · ")}</div>
                      ) : null}
                      {(() => {
                        const ang = getManhuaCameraAngle(shotAngleByIndex[activeShotNo]);
                        return ang ? <div>机位：{ang.nameZh} · {ang.techHintZh}</div> : null;
                      })()}
                      {visualBrief.motions[0] ? (
                        <div>动作：{visualBrief.motions.slice(0, 2).join(" · ")}</div>
                      ) : null}
                      {visualBrief.events[0] ? (
                        <div>事件：{visualBrief.events.slice(0, 2).join(" · ")}</div>
                      ) : null}
                      {visualBrief.performanceLines?.[0] ? (
                        <div>表演：{visualBrief.performanceLines.slice(0, 2).join(" ｜ ")}</div>
                      ) : null}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {!onGenerateKeyartShot && onGenerateAllEpisodeKeyarts &&
                      manhuaKeyartEntryVisible("panel", keyartEntryState) ? (
                        <button
                          type="button"
                          data-manhua-keyart-entry="panel"
                          disabled={Boolean(factoryBusy)}
                          onClick={runGenerateAllKeyarts}
                          className="rounded-md border border-cyan-300/40 bg-cyan-500/15 px-2 py-1 text-[10px] font-semibold text-cyan-50 hover:bg-cyan-500/25 disabled:opacity-40"
                        >
                          生成关键静帧
                        </button>
                      ) : !onGenerateKeyartShot && onGenerateAllEpisodeKeyarts ? (
                        <p className="text-[9px] leading-4 text-white/40">
                          出静帧走底栏主操作「
                          {keyartEntryState.stageCtaIsKeyart ? "生成关键静帧" : "生成全部"}
                          」，这里不再放第二个按钮（同一个动作按张扣费）
                        </p>
                      ) : null}
                    </div>
                  </div>
                </>
              )}
              {onGenerateKeyartShot ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {!storyboardThreeColumn ? <>
                    <button type="button" data-manhua-action="generate-current-keyart" disabled={Boolean(factoryBusy) || !activeShot || shotSourceIsFallback} onClick={runCurrentKeyart} className="rounded-lg border border-cyan-300/40 bg-cyan-500/20 px-3 py-2 text-xs font-semibold text-cyan-50 disabled:opacity-40">{currentKeyartLabel}</button>
                    <span className="text-[10px] text-white/45">仅当前镜，按顶部档位生成；双档两张分别计费</span>
                  </> : null}
                  <details><summary className="cursor-pointer text-xs text-white/50">高级批量操作</summary>
                    <button type="button" disabled={Boolean(factoryBusy)} onClick={runGenerateAllKeyarts} className="p-2 text-xs text-amber-100">补齐本集缺失静帧（按张计费）</button>
                    {onRerunKeyartsFromReverse ? <button type="button" disabled={Boolean(factoryBusy)} onClick={() => { if (!refuseIfBlocked(keyartGateHint)) onRerunKeyartsFromReverse(); }} className="p-2 text-xs text-amber-100">从反推重出本集全部静帧（按张计费）</button> : null}
                  </details>
                </div>
              ) : null}
              </details>
              {/* 三栏模式下当前镜参数在右栏；非三栏（窄屏/非分镜阶段）留在清单下面 */}
              {storyboardThreeColumn ? null : shotParamsPanel}
              <p data-manhua-shot-list-hint className="mh-hint mt-2 text-[10px] leading-snug text-white/35">
                确认简报 → 静帧锁脸服场 → 审阅段成片提示词 → 本段一轮成片吃多镜表演；改台词只重出本段，勿整集重烧。
              </p>
            </>
          ) : (
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-0.5">
              <ManhuaRoughEditTimeline
                clips={roughClips}
                activeShotIndex={activeShotNo}
                onSelectShot={(idx) => {
                  const i = shots.findIndex((s) => s.index === idx);
                  if (i >= 0) setShotIndex(i);
                }}
                onReorder={handleRoughShotReorder}
              />
              <p className="mh-hint mt-2 text-[10px] leading-snug text-white/35">
                粗剪排序；剪辑阶段可细剪、字幕、质检返工，并勾选进成片坞。
              </p>
            </div>
          )}
        </section>

        {/* 中：当前镜主预览与画布 */}
        <aside
          data-manhua-column="preview"
          style={showCanvasDock ? { width: "100%", flex: "1 1 100%", minWidth: 0 } : undefined}
          data-manhua-preview-kind={
            showCanvasDock
              ? "canvas"
              : previewFinalVideoUrl || previewIsVideo
                ? "video"
                : previewUrl
                  ? "image"
                  : "empty"
          }
          data-manhua-preview-url={previewFinalVideoUrl || previewUrl || ""}
          data-manhua-preview-reference={previewIsReference ? "true" : "false"}
          className={
            `max-md:!w-full max-md:min-w-0 ${!showCanvasDock && narrowWorkbenchColumn !== "preview" ? "max-md:!hidden" : ""} ` + (storyboardThreeColumn
              ? "flex h-full min-h-0 min-w-0 flex-col p-2 md:p-2.5"
              : immersive
              ? "flex h-full min-h-0 flex-col p-1.5 md:p-2"
              : showCanvasDock
                ? "flex min-h-0 min-w-0 flex-1 flex-col p-2"
                : "flex min-h-0 w-[min(42vw,480px)] shrink-0 flex-col p-2 md:p-2.5")
          }
        >
          <div className="mb-1.5 flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="text-[12px] font-semibold text-white/90">
              {showCanvasDock ? "漫剧画布" : activePhase === "storyboard" ? (previewIsVideo ? `第 ${activeSegNo} 段成片 · 包含当前镜` : `${previewIsReference ? "垫图参考" : "当前镜预览"} · ${String(activeShotNo).padStart(2, "0")}`) : previewIsVideo || previewFinalVideoUrl ? "视频结果" : "预览"}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {activePhase === "storyboard" && !showCanvasDock && keyartOutputUrl(activeKeyart) && clipOutputUrl(activeClip) ? (
                <div className="inline-flex gap-1" aria-label="当前镜预览内容">
                  <button type="button" aria-pressed={shotPreviewMode === "still"} onClick={() => setShotPreviewMode("still")} className="rounded border border-white/15 px-2 py-1 text-xs text-white/80 aria-pressed:bg-cyan-500/20">本镜静帧</button>
                  <button type="button" aria-pressed={shotPreviewMode === "clip"} onClick={() => setShotPreviewMode("clip")} className="rounded border border-white/15 px-2 py-1 text-xs text-white/80 aria-pressed:bg-cyan-500/20">本段成片</button>
                </div>
              ) : null}
              {(() => {
                /**
                 * 下载与当前可见预览使用同一产物，分镜可切换本镜静帧与本段成片。
                 *
                 * 高级画布展开时仍保留当前镜/段的下载入口。
                 */
                const dlUrl = String(previewFinalVideoUrl || previewUrl || "").trim();
                if (/^https?:\/\//i.test(dlUrl)) {
                  const isVid = Boolean(previewFinalVideoUrl || previewIsVideo);
                  return (
                    <button
                      type="button"
                      data-manhua-action="download-preview"
                      disabled={downloadBusy}
                      onClick={async () => {
                        setDownloadBusy(true);
                        try {
                          const base = `${seriesTitle || topic || "漫剧"}-第${String(
                            focusEpisode,
                          ).padStart(2, "0")}集-第${String(activeSegNo).padStart(2, "0")}段`;
                          const r = await downloadRemoteFile(dlUrl, base);
                          if (r.via === "fallback") {
                            toast.message("已在新标签页打开", {
                              description: "直接下载被浏览器拦下，请在新页面右键另存。",
                            });
                          } else {
                            toast.success(isVid ? "开始下载成片" : previewIsReference ? "开始下载垫图参考" : "开始下载静帧");
                          }
                        } catch (e) {
                          toast.error(e instanceof Error ? maskMediaProviderDetails(e.message) : "下载失败");
                        } finally {
                          setDownloadBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-50 hover:bg-emerald-500/25 disabled:opacity-40"
                      title={isVid ? "下载本段成片" : previewIsReference ? "下载垫图参考" : "下载这张静帧"}
                    >
                      <Download className="h-3 w-3" />
                      {downloadBusy ? "下载中" : "下载"}
                    </button>
                  );
                }
                return null;
              })()}
              {dockCanvas ? (
                showCanvasDock ? (
                    <button
                      type="button"
                      data-manhua-action="close-canvas-dock"
                      onClick={closeCanvasDock}
                      className="inline-flex items-center gap-1 rounded-md border border-white/12 px-2 py-0.5 text-[10px] text-white/55 hover:bg-white/[0.06]"
                      title="收起画布，腾出空间检查成片"
                    >
                      <X className="h-3 w-3" />
                      返回分镜
                    </button>
                ) : (
                  <button
                    type="button"
                    data-manhua-action="open-canvas-dock"
                    onClick={openCanvasDock}
                    className="inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-50 hover:bg-cyan-500/25"
                    title="打开本集画布（多镜节点）"
                  >
                    <LayoutGrid className="h-3 w-3" />
                    漫剧画布
                  </button>
                )
              ) : null}
              {showCanvasDock ? previewCanvasToolbar : null}
              {factoryBusy ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[9px] font-semibold text-amber-50">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  生成／质检中
                </span>
              ) : clipQuality?.status === "failed" && clipQuality.userAcceptedDespiteQc ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[9px] font-semibold text-amber-50">
                  <AlertTriangle className="h-3 w-3" />
                  已采用（质检未过）
                </span>
              ) : clipQuality?.status === "failed" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[9px] font-semibold text-amber-50">
                  <AlertTriangle className="h-3 w-3" />
                  质检提醒
                </span>
              ) : clipQualityEffective === "unverified_waived" ? (
                // 未质检放行必须有明显标记：这段没被质检过就进了成片坞，画面要自查
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/45 bg-sky-500/15 px-2 py-0.5 text-[9px] font-semibold text-sky-100">
                  <AlertTriangle className="h-3 w-3" />
                  未质检·已放行
                </span>
              ) : clipQuality?.status === "unverified" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/12 px-2 py-0.5 text-[9px] font-semibold text-sky-100/90">
                  <AlertTriangle className="h-3 w-3" />
                  质检不可用·未质检
                </span>
              ) : previewFinalVideoUrl ? (
                <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[9px] font-semibold text-cyan-100">
                  长片已合成
                </span>
              ) : previewIsVideo && clipQuality?.status === "passed" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2 py-0.5 text-[9px] font-medium text-emerald-100/85">
                  <CheckCircle2 className="h-3 w-3" />
                  质检通过
                </span>
              ) : previewIsVideo ? (
                <span className="rounded-full border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[9px] font-medium text-amber-50">
                  成片可播
                </span>
              ) : previewIsReference ? (
                <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[9px] text-amber-100/80">
                  垫图参考 · {activeShotKeyartStateZh === "待出分镜图" ? "尚未生成" : activeShotKeyartStateZh || "尚未生成"}
                </span>
              ) : previewUrl ? (
                <span className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[9px] text-white/50">
                  静帧
                </span>
              ) : (
                <span className="rounded-full border border-white/10 px-2 py-0.5 text-[9px] text-white/35">
                  {dockCanvas ? "可调节点" : "待生成"}
                </span>
              )}
            </div>
          </div>
          {dockCanvas ? (
            <div
              id="freeform-canvas-zone"
              className={
                showCanvasDock
                  ? `relative min-h-0 w-full flex-1 overflow-hidden rounded-lg border bg-[#06080f] ${
                      factoryBusy ? "border-amber-400/35" : "border-white/12"
                    }`
                  : "hidden"
              }
              aria-hidden={!showCanvasDock}
            >
              {previewCanvas}
            </div>
          ) : null}
          {!showCanvasDock ? (
            <div
              data-manhua-shot-pair-preview
              className={`flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-lg border bg-black ${
                previewFinalVideoUrl || previewIsVideo
                  ? "border-cyan-400/45"
                  : factoryBusy
                    ? "border-amber-400/35"
                    : "border-white/12"
              }`}
            >
              {previewStillUrl && (previewIsVideo || previewFinalVideoUrl) ? (
                <div className="flex max-h-[28%] shrink-0 items-center gap-2 border-b border-white/10 bg-black/80 px-2 py-1.5">
                  <ManhuaAssetImage
                    src={previewStillUrl}
                    alt=""
                    className="h-16 w-12 shrink-0 rounded object-cover object-top"
                  />
                  <div className="min-w-0 text-[10px] text-white/55">
                    <div className="font-semibold text-white/75">
                      镜 {String(activeShotNo).padStart(2, "0")} · 静帧
                    </div>
                    <div className="truncate text-white/40">下方播放本段成片，可能包含多个镜头</div>
                  </div>
                </div>
              ) : null}
              <div className="flex min-h-0 flex-1 items-center justify-center p-3" data-manhua-media-frame style={activePhase === "storyboard" ? { aspectRatio: "9 / 16", maxHeight: "65vh", width: "100%", margin: "auto" } : undefined}>
                {previewFinalVideoUrl ? (
                  <video src={previewFinalVideoUrl} controls className="h-full max-h-full w-full object-contain" />
                ) : previewUrl ? (
                  previewIsVideo ? (
                    <video src={previewUrl} controls className="h-full max-h-full w-full object-contain" />
                  ) : (
                    <ManhuaAssetImage src={previewUrl} alt="" className="h-full max-h-full w-full object-contain" />
                  )
                ) : (
                  <div className="px-4 text-center text-[11px] leading-relaxed text-white/40">
                    {factoryBusy
                      ? "正在生成…"
                      : activePhase === "storyboard"
                        ? `镜 ${String(activeShotNo).padStart(2, "0")} 尚无可预览产物，请先生成本镜静帧`
                        : dockCanvas
                        ? "可打开漫剧画布，或生成片段后检查成片"
                        : "生成关键静帧后，静帧 / 成片在此预览"}
                  </div>
                )}
              </div>
            </div>
          ) : null}
          <details
            key={`${activePhase}-${clipQuality?.status || "idle"}`}
            open={activePhase !== "storyboard" || clipQuality?.status === "failed" || clipQuality?.status === "unverified"}
            data-manhua-clip-quality={clipQuality?.status || "idle"}
            className={`mt-2 shrink-0 rounded-lg border px-2.5 py-2 ${
              clipQuality?.status === "passed"
                ? "border-emerald-400/25 bg-emerald-500/[0.07]"
                : clipQuality?.status === "failed"
                  ? "border-amber-400/30 bg-amber-500/[0.08]"
                  : clipQuality?.status === "unverified"
                    ? "border-sky-400/30 bg-sky-500/[0.06]"
                    : "border-white/10 bg-white/[0.025]"
            }`}
          >
            <summary className="flex cursor-pointer items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-white/75">
                <ShieldCheck className="h-3.5 w-3.5 text-cyan-200/80" />
                智能质检
              </div>
              <span className="text-[9px] text-white/35">
                {clipQuality
                  ? `第 ${clipQuality.attempts} 次 · ${
                      clipQuality.status === "passed"
                        ? "可进入成片坞"
                        : clipQualityEffective === "unverified_waived"
                          ? "未质检·已放行（画面自查）"
                          : clipQuality.status === "unverified"
                            ? "质检不可用·未质检"
                            : clipQuality.userAcceptedDespiteQc
                              ? "已采用（质检未过）"
                              : "提醒·默认不进坞"
                    }`
                  : factoryBusy
                    ? "生成后自动检查"
                    : "等待成片"}
              </span>
            </summary>
            <div className="mt-1.5 grid grid-cols-3 gap-1">
              {CLIP_QUALITY_ROWS.map(([key, label]) => {
                const passed = clipQuality?.checks[key] === true;
                const failed = clipQuality?.status === "failed" && !passed;
                return (
                  <div
                    key={key}
                    className={`flex items-center gap-1 rounded px-1.5 py-1 text-[9px] ${
                      passed
                        ? "bg-emerald-500/12 text-emerald-100"
                        : failed
                          ? "bg-amber-500/12 text-amber-50"
                          : "bg-white/[0.035] text-white/35"
                    }`}
                  >
                    {passed ? (
                      <CheckCircle2 className="h-2.5 w-2.5" />
                    ) : failed ? (
                      <AlertTriangle className="h-2.5 w-2.5" />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full border border-white/20" />
                    )}
                    {label}
                  </div>
                );
              })}
            </div>
            {clipQuality?.status === "failed" ? (
              <div className="mt-1.5 space-y-1.5">
                <p className="line-clamp-3 text-[9px] leading-relaxed text-amber-50/85">
                  {clipQuality.summary}
                  {/文字|设定卡|姓名条|字幕|重出静帧/.test(clipQuality.summary || "")
                    ? " → 建议重出静帧后再采用。"
                    : " → 成片可预览；要不要进成片坞由你决定。"}
                </p>
                {clip?.id && onAcceptClipDespiteQc && !clipQuality.userAcceptedDespiteQc ? (
                  <button
                    type="button"
                    data-manhua-action="accept-clip-despite-qc"
                    onClick={() => onAcceptClipDespiteQc(clip.id)}
                    className="rounded-md border border-amber-400/45 bg-amber-500/20 px-2.5 py-1 text-[10px] font-semibold text-amber-50 hover:bg-amber-500/30"
                  >
                    仍采用此片
                  </button>
                ) : clipQuality.userAcceptedDespiteQc ? (
                  <p className="text-[9px] text-amber-100/70">已采用：可进成片坞勾选合成</p>
                ) : null}
              </div>
            ) : clipQuality?.status === "unverified" ? (
              <div className="mt-1.5 space-y-1.5">
                <p className="line-clamp-3 text-[9px] leading-relaxed text-sky-100/85">
                  {clipQuality.summary || "质检服务暂不可用，本段尚未质检"}
                  {" → 成片可预览；服务恢复后重跑可补质检，急用可手动放行。"}
                </p>
                {clip?.id && onAcceptClipDespiteQc && !clipQuality.userAcceptedDespiteQc ? (
                  <button
                    type="button"
                    data-manhua-action="waive-clip-unverified"
                    onClick={() => {
                      // 为什么要二次确认：放行=跳过质检直接进成片坞，
                      // 问题画面（错人/错景/带字）的把关责任从质检转到用户自查
                      if (
                        !window.confirm(
                          "质检服务不可用，本段跳过质检进入成片坞，问题画面需自查。确认放行？",
                        )
                      ) {
                        return;
                      }
                      onAcceptClipDespiteQc(clip.id);
                    }}
                    className="rounded-md border border-sky-400/45 bg-sky-500/20 px-2.5 py-1 text-[10px] font-semibold text-sky-50 hover:bg-sky-500/30"
                  >
                    未质检放行
                  </button>
                ) : clipQuality.userAcceptedDespiteQc ? (
                  <p className="text-[9px] text-sky-100/70">
                    已放行（未质检）：可进成片坞勾选合成，问题画面请自查
                  </p>
                ) : null}
              </div>
            ) : null}
          </details>
          {((previewUrl && !previewIsVideo) ||
            (clipQuality?.status === "failed" &&
              /文字|设定卡|姓名条|字幕|重出静帧/.test(clipQuality.summary || ""))) &&
          !onGenerateKeyartShot && onRerunKeyartsFromReverse ? (
            <p className="mh-hint mt-1.5 shrink-0 text-[10px] leading-snug text-white/40">
              静帧不对（穿错时代/没进场景/带字）→ 顶栏点
              <button
                type="button"
                disabled={Boolean(factoryBusy)}
                onClick={() => {
                  if (refuseIfBlocked(keyartGateHint)) return;
                  onRerunKeyartsFromReverse();
                }}
                className="mx-0.5 font-semibold text-amber-100/90 underline underline-offset-2 disabled:opacity-45"
              >
                重出静帧
              </button>
              （从反推重跑，覆盖旧图）。「续跑」不会重做已出图。
            </p>
          ) : null}
          <div className="mt-1.5 flex shrink-0 flex-wrap gap-1.5">
            {finalVideoUrl ? (
              <button
                type="button"
                className="text-[10px] text-cyan-100/75 underline underline-offset-2 hover:text-cyan-50"
                onClick={() => {
                  if (onOpenClipDock) {
                    onOpenClipDock();
                    return;
                  }
                  document.querySelector("#manhua-clip-dock-zone")?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                }}
              >
                打开成片坞
              </button>
            ) : null}
            {activeKeyart?.id ? (
              <button
                type="button"
                onClick={() => focusBlockAndOpenCanvas(activeKeyart.id)}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-0.5 text-[10px] text-white/65 hover:bg-white/5"
              >
                <Focus className="h-3 w-3" /> 静帧节点
              </button>
            ) : null}
            {clip?.id ? (
              <button
                type="button"
                onClick={() => focusBlockAndOpenCanvas(clip.id)}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-0.5 text-[10px] text-white/65 hover:bg-white/5"
              >
                <Focus className="h-3 w-3" /> 成片节点
              </button>
            ) : null}
          </div>
        </aside>
        {/* 右：当前镜参数与本段资产 */}
        <aside
          data-manhua-column={storyboardThreeColumn ? "params" : "assets"}
          style={showCanvasDock ? { display: "none" } : undefined}
          data-manhua-shot-mount={shotMount.mode}
          data-manhua-shot-mount-cast={String(mountedCastCount)}
          className={
            `max-md:!w-full max-md:min-w-0 ${narrowWorkbenchColumn !== "assets" ? "max-md:!hidden" : ""} ` + (storyboardThreeColumn
              ? "h-full min-h-0 min-w-0 overflow-y-auto border-r border-white/10 p-2"
              : immersive
              ? "h-full min-h-0 overflow-y-auto border-r border-white/10 p-2"
              : "min-h-0 w-[180px] shrink-0 overflow-y-auto border-r border-white/10 p-2")
          }
        >
          {/* 分镜阶段：这一栏是「当前镜参数」，本段挂载资产退成折叠（README：分镜阶段不再长驻资产墙） */}
          {storyboardThreeColumn ? shotParamsPanel : null}
          {/*
            剧本本人的定妆与场景。这一栏原先只列题材原型（「雨夜江湖刀客」之类），
            剧本里的角色一张都不在，看着满满当当其实一张脸都没锁——
            成片于是每段自己捏一张，十段十个人。缺图的留可点占位格，就地补。
          */}
          {episodeSheetGallery.length || pendingSheetAnchors.length ? (
            storyboardThreeColumn ? (
              // 分镜阶段这一栏让给当前镜参数，挂载资产退成折叠（README：分镜阶段不再长驻资产墙）；
              // 不是删掉——要核对锁脸/场景时点开就在原地，不用切回资产阶段。
              <details
                data-manhua-storyboard-assets-collapsed
                className="mb-2.5 rounded-lg border border-white/10 bg-white/[0.02] p-1.5"
              >
                <summary className="cursor-pointer text-[10px] text-white/55">
                  本段挂载资产（{episodeSheetEntityGroups.length + pendingSheetAnchors.length}）
                </summary>
                <div className="mt-1.5 space-y-2">{storyboardCanonAssets}</div>
              </details>
            ) : (
              <div data-manhua-storyboard-canon-assets className="mb-2.5 space-y-2">{storyboardCanonAssets}              </div>
            )
          ) : null}

          {showCustomAssetSummary ? <details data-manhua-current-asset-summary open={!compactUi || undefined} className="rounded-lg border border-white/10 bg-white/[0.02] p-1.5">
            <summary className="cursor-pointer text-[10px] text-white/65">
              本段资产 · 角色 {currentAssetSummary.find(group => group.role === "character")?.rows.length || 0}
              {' / '}场景 {currentAssetSummary.find(group => group.role === "scene")?.rows.length || 0}
              {' / '}道具 {currentAssetSummary.find(group => group.role === "prop")?.rows.length || 0}
            </summary>
            <div className="mt-2 space-y-3">
            <p className="text-[9px] text-white/50">当前段计划与节点编排；实际提交仍以生成前确认为准。</p>
            {currentAssetSummary.map(group => <section key={group.role} data-manhua-asset-role={group.role}>
              <div className="text-[10px] text-white/70">{group.labelZh} · 本段计划 {group.plannedCount} · 已编排引用 {group.compiledCount}</div>
              {group.role === "scene" && activePlannedAssets.sceneFallback ? <p className="text-[9px] text-amber-200/75">场景计划回落本集主场景，尚需核对本段地点。</p> : null}
              <div className="mt-1 grid grid-cols-2 gap-1">
                {group.rows.map(row => <button key={row.id} type="button" data-manhua-current-asset={row.id} data-asset-planned={row.planned ? "true" : "false"} data-asset-image={!row.path ? "missing" : summaryImageStates[`${row.id}:${row.path}`] || "loading"}
                  onClick={() => row.nodeId && onFocusBlock ? onFocusBlock(row.nodeId) : onOpenAssetWall?.()}
                  className="overflow-hidden rounded border border-white/15 bg-black/30 text-left">
                  {row.path && summaryImageStates[`${row.id}:${row.path}`] !== "failed" ? <img src={row.path} alt="" className="aspect-square w-full object-cover"
                    onLoad={() => setSummaryImageStates(previous => ({ ...previous, [`${row.id}:${row.path}`]: "loaded" }))}
                    onError={() => setSummaryImageStates(previous => ({ ...previous, [`${row.id}:${row.path}`]: "failed" }))} />
                    : <div className="p-3 text-[10px] text-amber-200">{row.path ? "参考图加载失败" : "缺参考图"}</div>}
                  <div className="p-1 text-[10px] text-white/80">{row.label}<span className="block text-[9px] text-white/50">{row.planned ? "本段计划" : "节点引用"} · {row.compiled ? "已编排引用" : "未编排引用"}</span></div>
                </button>)}
              </div>
              {!group.rows.length ? <p className="text-[10px] text-white/45">当前段未解析到{group.labelZh}计划或引用。</p> : null}
            </section>)}
            {activePlannedAssets.unmatchedCastNames.length ? <p className="text-[10px] text-amber-200">计划角色未匹配资产：{activePlannedAssets.unmatchedCastNames.join("、")}</p> : null}
            <button type="button" onClick={() => onOpenAssetWall?.()} className="text-[10px] text-cyan-200">打开资产墙核对</button>
            </div>
          </details> : <>
          <div className="text-[10px] font-semibold tracking-wide text-white/40">
            角色 · 上场 {mountedCastCount}/
            {(characters.length || 0) + (archetypes.length || 0)}
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {characters.map((c) => {
              const onShot = mountedCharacterIdSet.has(c!.id);
              return (
                <button
                  key={c!.id}
                  type="button"
                  data-manhua-mount-char={c!.id}
                  data-manhua-mount-on={onShot ? "true" : "false"}
                  onClick={() => onOpenCharacterCard?.()}
                  className={`overflow-hidden rounded-lg border text-left ${
                    onShot
                      ? "border-cyan-400/55 bg-cyan-500/10 ring-1 ring-cyan-400/30"
                      : "border-white/10 bg-black/40 opacity-45"
                  }`}
                  title={onShot ? "本片段上场" : "本集其他·本片段未挂"}
                >
                  <img
                    src={getManhuaCharacterPreviewUrl(c!.id)}
                    alt=""
                    className="aspect-square w-full object-cover object-top"
                    loading="lazy"
                  />
                  <div className="truncate px-1 py-0.5 text-[9px] text-white/80">
                    {onShot ? "● " : ""}
                    {c!.nameZh}
                  </div>
                </button>
              );
            })}
            {archetypes.map((a) => {
              const onShot = mountedArchetypeIdSet.has(a!.id);
              return (
                <button
                  key={a!.id}
                  type="button"
                  data-manhua-mount-arch={a!.id}
                  data-manhua-mount-on={onShot ? "true" : "false"}
                  onClick={() => onOpenCharacterCard?.()}
                  className={`overflow-hidden rounded-lg border text-left ${
                    onShot
                      ? "border-amber-400/55 bg-gradient-to-b from-amber-500/25 to-black/50 ring-1 ring-amber-400/30"
                      : "border-amber-400/20 bg-gradient-to-b from-amber-500/10 to-black/50 opacity-45"
                  }`}
                  title={
                    onShot
                      ? `${a!.nameZh} · 本片段上场`
                      : `${a!.nameZh} · 本集其他`
                  }
                >
                  <div className="flex aspect-square w-full flex-col justify-between p-1.5">
                    <span className="rounded bg-black/45 px-1 py-0.5 text-[8px] text-amber-100/80">
                      {onShot ? "上场" : "本集"}
                    </span>
                    <div>
                      <div className="line-clamp-2 text-[10px] font-semibold leading-tight text-amber-50">
                        {a!.nameZh}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[8px] leading-snug text-white/45">
                        {(a!.wardrobeLayers || []).slice(0, 2).join("·") || "古装层次"}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
            {!characters.length && !archetypes.length ? (
              <button
                type="button"
                onClick={() => onOpenCharacterCard?.()}
                className="col-span-3 rounded-lg border border-dashed border-white/15 px-2 py-5 text-center text-[10px] text-white/40"
              >
                尚未套用角色 · 打开角色卡
              </button>
            ) : null}
          </div>

          <div className="mt-3 flex items-center justify-between">
            <div className="text-[10px] font-semibold tracking-wide text-white/40">
              场景 · {sceneDemos.length || (scene ? 1 : 0)}
            </div>
            <button
              type="button"
              onClick={() => onOpenAssetWall?.()}
              className="text-[10px] text-cyan-200/80 underline-offset-2 hover:underline"
            >
              资产墙
            </button>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {sceneDemos.map((d) => {
              const url = getManhuaDemoAssetPublicUrl(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onOpenAssetWall?.()}
                  className="overflow-hidden rounded-lg border border-white/12 bg-black/40 text-left"
                  title={d.nameZh}
                >
                  {url ? (
                    <img src={url} alt="" className="aspect-video w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex aspect-video items-center justify-center text-[9px] text-white/30">
                      待生成
                    </div>
                  )}
                  <div className="truncate px-1 py-0.5 text-[9px] text-white/70">{d.nameZh}</div>
                </button>
              );
            })}
            {!sceneDemos.length ? (
              <div className="col-span-2 rounded-lg border border-white/10 bg-black/35 px-2 py-3 text-[11px] text-white/55">
                {scene ? scene.nameZh : "未选场景（铺板时按题材推荐）"}
              </div>
            ) : null}
          </div>

          </>}

          {/*
            题材库内的通用道具（传家玉佩、金步摇发簪之类）。剧本自己有道具表时
            这一栏得让位：上面「关键道具」列的才是本剧要锁的那几件，两栏并排都叫
            「道具」只会让人以为库内那三件已经锁上了——它们跟这部戏没关系。
          */}
          {assetCanon?.props?.length ? null : (
          <>
          <div className="mt-3 text-[10px] font-semibold tracking-wide text-white/40">
            道具 · 上场 {shotMount.propIds.length}/{props.length}
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {props.map((p) => {
              const onShot = mountedPropIdSet.has(p!.id);
              return (
                <button
                  key={p!.id}
                  type="button"
                  data-manhua-mount-prop={p!.id}
                  data-manhua-mount-on={onShot ? "true" : "false"}
                  onClick={() => onOpenAssetWall?.()}
                  className={`overflow-hidden rounded-md border text-left ${
                    onShot
                      ? "border-cyan-400/45 bg-black/40 ring-1 ring-cyan-400/25"
                      : "border-white/10 bg-black/40 opacity-45"
                  }`}
                  title={onShot ? `${p!.nameZh} · 本片段` : `${p!.nameZh} · 本集其他`}
                >
                  <img
                    src={getManhuaDemoAssetPublicUrl(p!.id)}
                    alt=""
                    className="aspect-square w-full object-cover"
                    loading="lazy"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.opacity = "0.2";
                    }}
                  />
                  <div className="truncate px-1 py-0.5 text-[9px] text-white/65">{p!.nameZh}</div>
                </button>
              );
            })}
            {!props.length ? (
              <button
                type="button"
                onClick={() => onOpenAssetWall?.()}
                className="col-span-3 rounded-lg border border-dashed border-white/15 px-2 py-4 text-center text-[10px] text-white/40"
              >
                未点选道具 · 打开资产墙
              </button>
            ) : null}
          </div>
          </>
          )}

        </aside>

          </div>
        </div>

      {/* 底胶片挂在分镜面板内，避免与三栏抢 shell 高度把画布压成 ~28px */}
      <div
        data-manhua-filmstrip
        data-manhua-keyart-ready={episodeStillCount}
        data-manhua-shot-count={Math.max(episodeKeyarts.length, shots.length, 1)}
        className="max-h-[132px] shrink-0 overflow-hidden border-t border-white/10 bg-[#080b12] px-2.5 py-1 md:px-3"
      >
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="text-[11px] font-semibold text-white/75">
              成片段
              <span className="ml-1 text-[9px] font-normal text-white/40">
                {filmstripSegments.length} 段 · 规划共 {totalSec}s · 一格一次出片
              </span>
              <ManhuaShotSourceLabel isFallback={shotSourceIsFallback} />
              {missingFragmentIndexes.length ? (
                <span className="ml-1.5 text-[9px] font-normal text-amber-100/70">
                  缺 {missingFragmentIndexes.length} 段
                </span>
              ) : (
                <span className="ml-1.5 text-[9px] font-normal text-emerald-100/60">齐</span>
              )}
              {selectedSegmentCount ? (
                <span className="ml-1.5 text-[9px] font-normal text-cyan-100/70">
                  已选 {selectedSegmentCount} 段
                </span>
              ) : null}
            </div>
            {onGenerateMissingFragments ? (
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  data-manhua-action="select-missing-fragments"
                  disabled={!missingFragmentIndexes.length}
                  onClick={() => setSelectedSegmentIndexes([...missingFragmentIndexes])}
                  className="rounded border border-white/12 px-1.5 py-0.5 text-[9px] text-white/55 hover:bg-white/[0.06] disabled:opacity-35"
                >
                  勾选缺段
                </button>
                <button
                  type="button"
                  data-manhua-action="clear-fragment-selection"
                  disabled={!selectedSorted.length}
                  onClick={() => setSelectedSegmentIndexes([])}
                  className="rounded border border-white/12 px-1.5 py-0.5 text-[9px] text-white/55 hover:bg-white/[0.06] disabled:opacity-35"
                >
                  清空勾选
                </button>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[9px] text-white/35">
              已出静帧 {currentStillPresent}/
              {Math.max(expectedStillCount, 1)}
              {episodeKeyarts.filter((b) => b.status === "error" && !keyartOutputUrl(b)).length
                ? ` · 失败 ${episodeKeyarts.filter((b) => b.status === "error" && !keyartOutputUrl(b)).length}`
                : ""}
            </span>
            <div className="flex gap-1 overflow-x-auto">
              {episodeIndexes.map((ep) => {
                const bound = bibleBoundEpisodes.includes(ep);
                const on = ep === focusEpisode;
                return (
                  <button
                    key={`ep-chip-${ep}`}
                    type="button"
                    onClick={() => onFocusEpisode(ep)}
                    className={`rounded-md border px-1.5 py-0.5 text-[9px] ${
                      on
                        ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-50"
                        : "border-white/10 text-white/40 hover:text-white/65"
                    }`}
                    title={bound ? "设定已绑定" : undefined}
                  >
                    第{ep}集{bound ? "·" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {filmstripSegments.map((seg) => {
            // 质检通过 / 仍采用 都是「已出片」判定，只能认真实产出，不能吃垫图
            const clipUrl = clipOutputUrl(seg.clip);
            const qc = seg.clip?.manhuaClipQuality;
            const clipPassed = seg.clip?.status === "done" && qc?.status === "passed" && Boolean(clipUrl);
            const clipAccepted =
              qc?.status === "failed" && qc.userAcceptedDespiteQc && Boolean(clipUrl);
            const clipFailed = qc?.status === "failed" && !clipAccepted;
            // 未质检（质检服务不可用）也要在胶片条一眼可辨：放行的段问题画面靠自查
            const clipWaived =
              qc?.status === "unverified" && Boolean(qc.userAcceptedDespiteQc) && Boolean(clipUrl);
            const clipUnverified = qc?.status === "unverified" && !clipWaived;
            const stillsShort = seg.stillReady < seg.shotCount;
            // 有图但未垫图改图 → 出片会跑偏，先重出该段静帧
            const hasUnlocked = seg.unlockedCount > 0;
            const on = seg.index === activeSegNo;
            const checked = selectedSegmentIndexes.includes(seg.index);
            const statusLabel = clipPassed
              ? "片✓"
              : clipAccepted
                ? "已采用"
                : clipWaived
                  ? "未检放行"
                  : clipUnverified
                    ? "未质检"
                    : clipFailed
                      ? "质检"
                      : hasUnlocked
                        ? "未锁"
                        : stillsShort
                          ? "缺静帧"
                          : "待出片";
            const statusTone = clipPassed
              ? "bg-emerald-500/90 text-white"
              : clipAccepted
                ? "bg-amber-500/85 text-black"
                : clipWaived
                  ? "bg-sky-500/85 text-black"
                  : clipUnverified
                    ? "bg-sky-800/85 text-sky-50"
                    : clipFailed
                      ? "bg-rose-500/90 text-white"
                      : hasUnlocked
                        ? "bg-red-800/85 text-red-50"
                        : "bg-amber-500/85 text-black";
            return (
              <div
                key={`seg-${seg.index}`}
                data-manhua-filmstrip-segment={seg.index}
                data-manhua-active={on ? "true" : "false"}
                data-manhua-fragment-checked={checked ? "true" : "false"}
                data-manhua-fragment-status={
                  clipPassed
                    ? "clip"
                    : clipWaived
                      ? "qc-unverified-waived"
                      : clipUnverified
                        ? "qc-unverified"
                        : clipFailed
                          ? "qc-failed"
                          : hasUnlocked
                            ? "keyart-unlocked"
                            : stillsShort
                              ? "idle"
                              : "keyart"
                }
                className={`relative w-[132px] shrink-0 overflow-hidden rounded-md border text-left ${
                  checked
                    ? "border-cyan-300/70 ring-1 ring-cyan-400/45"
                    : on
                      ? "border-white/70 ring-1 ring-white/40"
                      : clipPassed
                        ? "border-emerald-400/35"
                        : clipAccepted || clipFailed
                          ? "border-amber-400/40"
                          : "border-white/12"
                }`}
              >
                <label
                  className="absolute right-1 top-1 z-10 flex h-4 w-4 cursor-pointer items-center justify-center rounded border border-white/30 bg-black/65"
                  title="勾选整段，可批量「生成所选成片」"
                >
                  <input
                    type="checkbox"
                    data-manhua-fragment-check={seg.index}
                    checked={checked}
                    onChange={() => toggleSegmentSelected(seg.index)}
                    className="h-3 w-3 accent-cyan-400"
                  />
                </label>
                <button
                  type="button"
                  data-manhua-keyart-url={seg.thumb || ""}
                  onClick={() => selectSegmentAndFocusCanvas(seg.index, seg.shotIndexes)}
                  className="block w-full text-left"
                  title={
                    hasUnlocked
                      ? "本段有静帧未垫图改图，出成片会跑偏；请重出该段静帧"
                      : "选中本段并在画布高亮对应成片节点"
                  }
                >
                  <div
                    className={`relative aspect-video ${
                      seg.thumb
                        ? "bg-black/70"
                        : "border border-dashed border-amber-400/30 bg-amber-500/10"
                    }`}
                  >
                    {seg.thumb ? (
                      <ManhuaAssetImage src={seg.thumb} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-0.5 text-amber-100/85">
                        <span className="text-[11px] font-semibold">
                          第{String(seg.index).padStart(2, "0")}段
                        </span>
                        <span className="text-[8px]">待出静帧</span>
                      </div>
                    )}
                    <span
                      className={`absolute left-1 top-1 rounded px-1 py-0.5 text-[8px] font-semibold ${statusTone}`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-1 py-0.5 text-[9px] text-white/70">
                    <span className="font-semibold">
                      第{String(seg.index).padStart(2, "0")}段{seg.continuation ? " · 长镜续段" : ""}
                    </span>
                    <span className="text-white/45">{seg.durationSec}s</span>
                  </div>
                  {seg.sceneZh ? (
                    <div
                      className="truncate px-1 text-[8px] text-cyan-100/60"
                      title={seg.sceneZh}
                    >
                      {seg.sceneZh}
                    </div>
                  ) : null}
                  <div className="border-t border-white/8 px-1 py-0.5 text-[8px] text-white/45">
                    静帧 {seg.stillReady}/{Math.max(seg.shotCount, 1)}
                    {hasUnlocked ? ` · ${seg.unlockedCount} 未锁` : ""}
                    {Number.isFinite(seg.sourceStartSec) && Number.isFinite(seg.sourceEndSec)
                      ? ` · 原稿 ${seg.sourceStartSec}–${seg.sourceEndSec}s`
                      : ""}
                  </div>
                </button>
                {!clipPassed && onGenerateFragment ? (
                  <button
                    type="button"
                    data-manhua-action="retry-fragment"
                    data-manhua-retry-segment={seg.index}
                    disabled={
                      Boolean(factoryBusy)
                    }
                    onClick={() => {
                      if (refuseIfBlocked(clipGateHint)) return;
                      setActivePhase("storyboard");
                      selectSegmentAndFocusCanvas(seg.index, seg.shotIndexes);
                      onGenerateFragment({
                        shotIndex: seg.index,
                        keyartId: seg.firstKeyartId || undefined,
                        clipId: seg.clip?.id,
                      });
                    }}
                    className="w-full border-t border-white/10 bg-white/[0.04] py-0.5 text-[8px] font-semibold text-cyan-100/80 hover:bg-cyan-500/15 disabled:opacity-35"
                    title={`生成第 ${seg.index} 段成片（约 ${seg.durationSec}s）`}
                  >
                    {clipUrl ? "重出本段成片" : "生成本段成片"}
                  </button>
                ) : null}
                {onRegisterSegmentClip ? (
                  <button
                    type="button"
                    data-manhua-action="register-segment-clip"
                    data-manhua-register-segment={seg.index}
                    disabled={Boolean(factoryBusy) || segmentReferenceBusy}
                    onClick={() => {
                      const input = document.createElement("input");
                      input.type = "file";
                      input.accept = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm";
                      input.onchange = () => {
                        const file = input.files?.[0];
                        input.remove();
                        if (file) onRegisterSegmentClip(seg.index, file);
                      };
                      document.body.appendChild(input);
                      input.click();
                    }}
                    className="w-full border-t border-fuchsia-400/25 py-0.5 text-[8px] font-semibold text-fuchsia-100/80 hover:bg-fuchsia-500/15 disabled:opacity-35"
                    title={`把已有视频登记为第 ${seg.index} 段；登记后仍需质检放行`}
                  >
                    登记已有成片
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
        {/* 集缩略：沉浸分镜隐藏，避免再吃底栏高度；非沉浸宽屏仍显示 */}
        <div
          className={
            immersive
              ? "hidden"
              : "mt-2 hidden gap-1.5 overflow-x-auto border-t border-white/5 pt-2 sm:flex"
          }
        >
          {episodeIndexes.map((ep) => {
            const epKeys = keyartsForEpisode(blocks, ep);
            const epClips = blocks.filter(
              (b) => b.id.startsWith("clip-") && !b.archivedFromPreviousScript && (getBlockEpisodeIndex(b) ?? 1) === ep,
            );
            // 集级 ready 只认真实产出
            const epClipReady = epClips.find(
              (b) =>
                b.status === "done" &&
                b.manhuaClipQuality?.status === "passed" &&
                Boolean(clipOutputUrl(b)),
            );
            const clipReady = Boolean(epClipReady);
            const clipFailed = epClips.some((b) => b.manhuaClipQuality?.status === "failed");
            // 缩略图可以退静帧，但退的是静帧本身，不让垫图反过来参与上面的完成判定
            const thumb =
              (epClipReady ? clipOutputUrl(epClipReady) : undefined) ||
              epKeys.map(mediaUrl).find(Boolean);
            const stillReady = epKeys.some((b) => Boolean(keyartOutputUrl(b)));
            const bound = bibleBoundEpisodes.includes(ep);
            const on = ep === focusEpisode;
            return (
              <button
                key={ep}
                type="button"
                data-manhua-episode-thumbnail={ep}
                onClick={() => {
                  onFocusEpisode(ep);
                  setShotIndex(0);
                }}
                className={`w-[96px] shrink-0 overflow-hidden rounded-xl border text-left transition ${
                  on
                    ? "border-cyan-400/55 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.12)]"
                    : clipReady
                      ? "border-emerald-400/30 bg-emerald-500/8 hover:border-emerald-400/45"
                      : "border-white/10 bg-black/35 hover:border-white/25"
                }`}
              >
                <div className="relative aspect-[9/12] bg-black/60">
                  {thumb ? (
                    <ManhuaAssetImage src={thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-white/30">
                      待生成
                    </div>
                  )}
                  <span
                    className={`absolute right-1 top-1 rounded px-1 py-0.5 text-[9px] font-semibold ${
                      clipReady
                        ? "bg-emerald-500/90 text-white"
                        : clipFailed
                          ? "bg-rose-500/90 text-white"
                        : stillReady
                          ? "bg-amber-500/85 text-black"
                          : "bg-black/65 text-white/60"
                    }`}
                  >
                    {clipReady ? "通过" : clipFailed ? "质检失败" : stillReady ? "静帧" : "待跑"}
                  </span>
                  {bound ? (
                    <span
                      className="absolute left-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                      title="专案设定已绑定本集"
                    />
                  ) : null}
                </div>
                <div className="px-1.5 py-1 text-[10px] font-semibold text-white/80">
                  第{ep}集
                  {bound ? <span className="ml-1 font-normal text-emerald-200/70">绑</span> : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
}
