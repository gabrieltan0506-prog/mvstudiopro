import { manhuaSegmentClipCredits } from "@/lib/manhuaSegmentClipCredits";
import { canUseAdvisorPrevisFor, mvShotPrevisBridgeUnavailableZh } from "@/lib/mvShotPrevisAccess";
import { isSeedanceFiveModeVideoModel } from "@shared/manhuaSeedanceLayout";
import { ManhuaOverseasLibraryButton, ManhuaOverseasMethodReference } from "@/components/canvas/ManhuaOverseasLibrary";
import RemixProductionImport from "@/components/RemixProductionImport";
import { remixToNovelDraft } from "@/lib/remixProductionHandoff";
import VideoBreakdownCanvasImport, { VIDEO_BREAKDOWN_CANVAS_NEXT_STEP } from "@/components/canvas/VideoBreakdownCanvasImport";
import { manhuaVfxEnvironmentOptions } from "@shared/manhuaVfxEnvironment";
import { buildAdvisorPrevisShotSource } from "@shared/manhuaAdvisorPrevisShotSource";
import { formatPrevisMotionGuide } from "@shared/manhuaPrevis";
import { adoptStageAnimationAsClip, assertCurrentStageAnimationAudio } from "@/lib/manhuaStageAnimationAdoption";
import { resolveShotsForEpisodeKeyartsResult } from "@/lib/canvasDramaStudio";
import {requireCurrentStageAnimation} from "@/lib/manhuaStageAnimationBinding";
import { loadAdvisorReconfirmationEpisodeIndexes, saveSceneProductionBackup } from "@/lib/manhuaSceneProductionBackups";
import {creativeStudioAudioAssets} from "@/lib/creativeStudioAudio";
import type { AdvisorEffectsControl, AdvisorEffectsRegistration } from "@shared/manhuaAdvisorEffects";
import type { ManhuaAdvisorStudioContext } from "@shared/manhuaAdvisorStudioContext";
import { customAssetRefClaimsAnchor } from "@shared/manhuaAssetScriptSync";
import { advisorWorkflowRevision } from "@/lib/manhuaAdvisorWorkflowPlan";
import type { AdvisorEditControl, AdvisorModelControl, AdvisorModelRegistration, AdvisorWorldControl, AdvisorScoringControl, AdvisorScoringRegistration } from "@/lib/manhuaAdvisorWorkflowControl";
import type { CanvasAudioVoiceControl } from "@/lib/canvasAudioVoiceControl";
import { buildManhuaStoryAssetRefreshPrompt, parseManhuaStoryAssetRefresh } from "@/lib/manhuaStoryAssetRefresh";
import { runManhuaStoryAssetRefresh, readManhuaStoryAssetRefreshRun, ManhuaStoryAssetRefreshRunError, type ManhuaStoryAssetRefreshRunRecord } from "@/lib/manhuaStoryAssetRefreshRun";
import { formatManhuaWriterPackMarkdown } from "@shared/manhuaWriterRoom";
import { getJob } from "@/lib/jobs";
import ManhuaEpisodeTextEditor from "@/components/canvas/ManhuaEpisodeTextEditor";
import ManhuaStoryboardImportEditor from "@/components/canvas/ManhuaStoryboardImportEditor";
import { splitManhuaEpisodeStoryText } from "@shared/manhuaAdvisorRewrite";
import { readVoiceStoryboardRaw, saveVoiceStoryboardDurable, archiveVoiceStoryboardDurable } from "@/lib/creativeVoiceStoryboardStore";
import { voiceStoryboardResultState, normalizeVoiceStoryboardSource, requireVoiceStoryboardCandidate, voiceStoryboardSource, type VoiceStoryboardCandidate } from "@/lib/creativeVoiceStoryboard";
import { resolveAdvisorMediaReferenceUrl } from "@/lib/advisorMediaImageJob";
import { createAdvisorVideoEditHub } from "@/lib/advisorVideoEditControl";
import { CANVAS_IMAGE_CREDITS_PER_SHOT, CANVAS_IMAGE_CREDITS_BATCH } from "@shared/canvasGenerationPricing";
import { MANHUA_3D_DETAILED_BUILD_CREDITS, MANHUA_3D_STANDARD_BUILD_CREDITS } from "@shared/manhua3dPricing";
import { isAdvisorMediaSourceUrl, assertAdvisorMediaSource, type AdvisorMediaPlan, type AdvisorMediaSource } from "@shared/manhuaAdvisorMediaEdit";
import { useManhuaTemplateCatalogEvents } from "@/hooks/useManhuaTemplateCatalogEvents";
import { useManhuaAdvisorPreference } from "@/hooks/useManhuaAdvisorPreference";
import { ManhuaLocalRecovery } from "@/components/ManhuaLocalRecovery";
import { clearDraftBaseGeneration, isCloudDraftConflict, readDraftBaseGeneration, saveDraftBaseGeneration } from "@/lib/manhuaDraftRecovery";
import { currentManhuaProjectScope, parseManhuaProjectScope } from "@shared/manhuaProjectScope";
import { manhuaProjectStorage as localStorage } from "@shared/manhuaProjectScope";
import { ManhuaNovelSourcePanel } from "@/components/canvas/ManhuaNovelSourcePanel";
import { prepareNovelExcerpt, type ManhuaNovelDraft } from "@shared/manhuaNovelSource";
import { maskMediaProviderDetails } from "@/lib/maskMediaUrls";
import { normalizeManhuaPromptSeconds } from "@shared/manhuaPromptSeconds";
import ManhuaTemplatePicker from "@/components/canvas/ManhuaTemplatePicker";
import { buildTemplateAdviceQuestion } from "@/lib/manhuaTemplateAdvice";
import { MANHUA_SHOT_CORE_BANK } from "@shared/manhuaShotCoreBank";
import { advisorWorldSourceRevision, type AdvisorWorldCandidate, type AdvisorWorldTarget } from "@shared/manhuaAdvisorWorld";
import { classifyManhuaDirectionSceneType, resolveManhuaDirectionCard } from "@shared/manhuaDirectionCanon";
import { withRiggedModelSourceAssetRefs } from "@/lib/manhuaPrevisSubmit";
import { resolveManhuaRigSource } from "@shared/manhuaRigSource";
import { makeAdvisorPrevisTarget, prepareAdvisorPrevisTrial, adoptAdvisorPrevisTrial, type AdvisorPrevisCandidate, type AdvisorPrevisTrial, type AdvisorPrevisReceipt } from "@shared/manhuaAdvisorPrevisEdit";
import { saveManhuaShotTimingDraft } from "@/lib/manhuaShotTimingDraft";
import { applyManhuaAssetDirection } from "@shared/manhuaDirectionCanonLibrary";
import { normalizeManhuaEditTransitions, manhuaEditTransitionOf, manhuaAssembleTransitionOf } from "@shared/manhuaEditTransition";
import { CREDIT_COSTS } from "@shared/plans";
import { persistCanvasAudioBlock } from "@/lib/canvasAudioPersist";
import ManhuaFinalDeliverySurface from "@/components/ManhuaFinalDeliverySurface";
import "@/styles/manhuaCream.css";
import { capManhuaMediaHistory } from "@shared/manhuaMediaHistoryCap";
import { BGM_BRIEF_MODELS, BGM_BRIEF_MODEL_LABEL_ZH } from "@shared/manhuaBgmBrief";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import OpenAiImageVariantSwitch from "@/components/OpenAiImageVariantSwitch";
import { flushSync } from "react-dom";
import Navbar from "@/components/Navbar";
import { useManhuaAssetConfirmation } from "@/components/useManhuaAssetConfirmation";
import { CreativeStudioCanvasLayout } from "@/components/canvas/CreativeStudioCanvasLayout";
import FreeformCanvas from "@/components/canvas/FreeformCanvas";
import ManhuaClipDock from "@/components/canvas/ManhuaClipDock";
import ManhuaTemplateTrialCompare, {
  type ManhuaWriterTrialResult,
} from "@/components/canvas/ManhuaTemplateTrialCompare";
import PostProdWorkshopCard from "@/components/canvas/PostProdWorkshopCard";
import { ImageWorldStudio, type ImageWorldBlockUpdate } from "@/components/canvas/ImageWorldStudio";
import { creativeStudioRevision } from "@shared/creativeStudio";
import { imageWorldStateSchema } from "@shared/imageWorld";
import { ArtMotionStudio } from "@/components/canvas/ArtMotionStudio";
import { artMotionStateSchema, artMotionSpecSchema, defaultArtMotionSpec, normalizeArtMotionJobStatus, type ArtMotionSpec, type ArtMotionState } from "@shared/artMotion";
import { manhuaPostProdScopeKey } from "@/lib/postProdWorkshop";
import { buildManhuaPrevisAudio } from "@shared/manhuaPrevisAudio";
import { ManhuaAdvisorKnowledgePanel } from "@/components/canvas/ManhuaAdvisorKnowledgePanel";
import ManhuaCreativeAdvisorPanel from "@/components/canvas/ManhuaCreativeAdvisorPanel";
import { ManhuaPrevisAudioControls } from "@/components/canvas/ManhuaPrevisAudioControls";
import { checkManhuaAdvisorPrevisLaunch } from "@/lib/manhuaAdvisorPrevisLaunch";
import ManhuaOutlineTemplateRewrite from "@/components/canvas/ManhuaOutlineTemplateRewrite";
import { type AdvisorBackupEntry } from "@/lib/manhuaAdvisorBackups";
import { advisorRewriteHasActiveWork, prepareAdvisorRewriteAdoption, prepareAdvisorRewriteBatchAdoption, prepareManualEpisodeEditAdoption, type ManualEpisodeEdit, persistAdvisorRewriteAdoptionWithSnapshot } from "@/lib/manhuaAdvisorAdoption";
import type { AdvisorRewriteCandidate, AdvisorTemplatePlan } from "@/lib/manhuaAdvisorTemplates";
import { manhuaAdvisorMountKey, type AdvisorMountContinuation } from "@/lib/manhuaAdvisorSession";
import {
  buildManhuaAdvisorProject,
  claimManhuaAdvisorNudgeOnce,
  pickManhuaAdvisorPhaseNudge,
  pickManhuaAdvisorTopIssue,
  type AdvisorIssue,
  type AdvisorSelection,
} from "@/lib/manhuaAdvisorProject";
import type { ManhuaWorkbenchAdvisorSignals } from "@/components/ManhuaScriptWorkbench";
import { MANHUA_ADVISOR_STAGE_LABELS, publishManhuaAdvisorScope } from "@/lib/manhuaAdvisorEntry";
import type { CanvasBlock, CanvasEdge } from "@/lib/canvasTypes";
import {
  defaultCanvasBlock,
  isCanvasProductVideoModel,
  makeCanvasBlockId,
  normalizeCanvasBlock,
} from "@/lib/canvasTypes";
import {
  manhuaOutboundConfirmationFingerprint,
  previewCanvasBlockOutbound,
  runCanvasBlock,
  runGptImage2,
  type CanvasRunDeps,
  type ManhuaOutboundConfirmation,
  type CanvasOutboundConfirmationScope,
} from "@/lib/canvasRunBlock";
import { resolveOpenAiImageLaneForBlockId } from "@shared/openaiImageLane";
import {
  MANHUA_MULTIVIEW_VIEWS,
  MANHUA_MULTIVIEW_VIEW_LABEL_ZH,
  buildManhuaMultiviewPrompt,
  decideManhuaMultiviewFrontSource,
  evaluateManhuaMultiviewReadiness,
  gsUriFromSignedGcsUrl,
  manhuaMultiviewPaidTargets,
  manhuaSourceVersionIdentity,
  mergeManhuaMultiviewDraft,
  originalFrontDraftView,
  shouldTryReuseOriginalFront,
  type ManhuaMultiviewDraftView,
  type ManhuaMultiviewView,
} from "@shared/manhuaMultiview";
import { evaluateManhuaWorld3dEligibility, toManhuaWorld3dRef } from "@shared/manhuaWorld3d";
import { detectManhuaPlainWhiteBackground } from "@/lib/manhuaMultiviewFrontSource";
import { evaluateManhuaStateContinuity } from "@shared/manhuaCharacterStates";
import { relayoutManhuaSegmentPlanForEngine, replaceManhuaEpisodeSegmentPlanInMarkdown } from "@shared/manhuaEngineRelayout";
import type { ManhuaStageFrameBindingDraft, ManhuaWorldGenerateOptions, ManhuaWorldLayoutSubmitOptions } from "@/components/canvas/ManhuaWorldStudio";
import { formatManhuaStageFrameSourceZh, requireManhuaStageFramesForSegment, toggleManhuaStageFrameAdoption } from "@shared/manhuaStageFrameAdoption";
import { copyText } from "@/lib/copyText";
import { cropManhuaSheet2x2 } from "@/lib/manhuaSheetCropApi";
import type { ManhuaSceneTileSlot } from "@shared/manhuaSceneTilePick";
import {
  evaluateManhuaAssetImageGate,
  manhuaHeroFaceSheetId,
  planManhuaAssetImageSpawns,
  seedIdFromManhuaSheetBlockId,
} from "@shared/manhuaAssetImageGate";
import {
  applyManhuaRerunCompilePatch,
  type ManhuaRerunCompileResult,
  compileManhuaAssetSheetPromptForRerun,
  isManhuaAssetSheetBlockId,
  isManhuaClipBlockId,
  isManhuaKeyartBlockId,
  shouldRecompileManhuaBlockOnRerun,
} from "@shared/manhuaCanvasRerunCompile";
import {
  directorBoardHttpsByEpisode,
  directorBoardHttpsByEpisodeSegment,
  loadManhuaDirectorBoardBySegment,
  loadManhuaDirectorBoardMainByEpisode,
  loadManhuaDirectorBoardOverlayBySegment,
  markManhuaDirectorBoardOverlaysForReview,
  normalizeDirectorBoardBySegment,
  normalizeDirectorBoardMainByEpisode,
  normalizeDirectorBoardOverlayBySegment,
  saveManhuaDirectorBoardBySegment,
  saveManhuaDirectorBoardMainByEpisode,
  saveManhuaDirectorBoardOverlayBySegment,
  type ManhuaDirectorBoardBySegment,
  type ManhuaDirectorBoardMainByEpisode,
  type ManhuaDirectorBoardOverlayBySegment,
} from "@/lib/manhuaDirectorBoardStore";
import { MANHUA_PROP_SHAPE_LOOKUP_MAX } from "@shared/manhuaPropShapeHint";
import { recommendPublicManhuaViralTemplate } from "@shared/manhuaViralTemplateBank";
import {
  buildManhuaCustomAssetGenFromLibraryPrompt,
  countManhuaUnclassifiedCustomAssetRefs,
  defaultManhuaCustomAssetRefDuty,
  makeManhuaCustomAssetId,
  MANHUA_CUSTOM_ASSET_REFS_MAX,
  normalizeManhuaCustomAssetRole,
  normalizeManhuaCustomAssetRefs,
  selectManhuaCharacterPrimaryRef,
  upsertGeneratedManhuaCustomAssetRef,
  type ManhuaCustomAssetRef,
  type ManhuaCustomAssetRefDuty,
  type ManhuaCustomAssetRole,
  type ManhuaCharacterPrimaryDuty,
} from "@shared/manhuaCustomAssetRefs";
import {
  evaluateManhuaAsset3dEligibility,
  type ManhuaAsset3dRef,
  type ManhuaAsset3dStatus,
} from "@shared/manhuaAsset3d";
import {
  classifyManhuaScriptImportTransition,
  collectStaleAssetSheetBlockIds,
  consumableManhuaCustomAssetRefsForCanon,
  evaluateManhuaAssetScriptAlignment,
  fingerprintManhuaWriterAssetCanon,
  markManhuaCustomAssetRefsForCanonChanges,
  planManhuaSheetAdoptions,
  purgeStaleCustomAssetRefsForCanon,
} from "@shared/manhuaAssetScriptSync";
import { resolveManhuaCustomAssetSeed } from "@shared/manhuaCustomAssetSeed";
import { absolutizeManhuaAssetUrl } from "@shared/manhuaKeyartEditFusion";
import {
  buildManhuaAssetLockRegistry,
  buildManhuaAssetPathById,
  buildManhuaAssetTileUrlsById,
  type ManhuaMentionCandidate,
} from "@shared/manhuaAssetLockRegistry";
import {
  normalizeManhuaCharacterLookSets,
  normalizeManhuaSegmentLookBindings,
} from "@shared/manhuaCharacterLookSets";
import {
  formatManhuaFactoryUserError,
  manhuaFactoryStageLabelFromBlockId,
} from "@shared/manhuaFactoryUserErrors";
import {
  countManhuaKeyartProgress,
  formatManhuaKeyartProgressZh,
} from "@shared/manhuaKeyartProgress";
import {
  MANHUA_ASSET_SHARE_CONSENT_HINT_ZH,
  MANHUA_ASSET_STILL_FULL_CREDITS,
  MANHUA_ASSET_STILL_SHARE_HALF_CREDITS,
  manhuaAssetStillPriceLabelZh,
} from "@shared/manhuaAssetSharePricing";
import {
  anonymizeManhuaLibraryLabelZh,
  decideManhuaAssetRecycle,
  type ManhuaAssetRecycleRole,
} from "@shared/manhuaAssetRecycle";
import {
  MANHUA_ASSET_STASH_STORAGE_KEY,
  mergeManhuaAssetStash,
  parseManhuaAssetStash,
  type ManhuaAssetStashEntry,
  type ManhuaAssetStashRole,
} from "@shared/manhuaAssetStash";
import { inferCanvasAssetKind, uploadCanvasFilesParallel } from "@/lib/canvasUpload";
import {
  MANHUA_REGISTERED_CLIP_SUMMARY_ZH,
  manhuaSegmentReferenceKindError,
  probeMediaFileDurationSec,
  createManhuaRegisteredSegmentClip,
  registerManhuaExistingClip,
  registerManhuaStockEmptyShotClip,
} from "@/lib/manhuaSegmentRefs";
import {
  buildManhuaSceneReferenceFromStock,
  buildManhuaStockEmptyShotRegistration,
  manhuaStockEmptyShotMarkOf,
} from "@shared/manhuaStockFootage";
import type { StockFootageAssetView } from "@shared/stockFootage";
import type { ManhuaStockEmptyShotPick } from "@/components/manhua/ManhuaStockEmptyShotRegister";
import {
  MANHUA_SEGMENT_REFERENCE_LABEL_ZH,
  setManhuaSegmentReference,
  type ManhuaSegmentReferenceEntry,
  type ManhuaSegmentReferenceSlot,
} from "@shared/manhuaSegmentReference";
import { collectManhuaBackupImageSources } from "@/lib/manhuaBackupImageSources";
import { prepareManhuaBackupRestore } from "@/lib/manhuaBackupRestorePreflight";
import { assertManhuaBackupImage } from "@/lib/manhuaBackupImageValidation";
import { assetImageGcsUri, canKeepAssetImageDisplayUrl, prepareAssetImageEdit, readAssetImageDimensions, refreshAssetImageUrl } from "@/lib/manhuaAssetImageSource";
import {
  resolveCanvasMaterialUrl,
  uploadFileToSignedUrl,
} from "@/lib/omniCanvasApi";
import { assertValidManhuaGlbFile } from "@/lib/manhuaGlbImport";
import { applyManhua3dBinding, createManhua3dOperationGuard } from "@/lib/manhua3dBinding";
import {
  loadManhuaActionPlans,
  manhuaActionPlanForEpisode,
  normalizeManhuaActionPlans,
  saveManhuaActionPlans,
  type ManhuaActionPlansByEpisode,
} from "@/lib/manhuaActionPlanStore";
import { buildManhuaActionPlanBindingContext } from "@/lib/manhuaActionPlanAdapter";
import {
  MANHUA_FACTORY_STAGE_LABEL_ZH,
  prepareManhuaFactoryClipInput,
  MANHUA_FACTORY_STAGE_ORDER,
  MANHUA_SERIES_SPAWN_MAX,
  applyFactoryPrefsToBlocks,
  applyTopicToFactoryStory,
  filterBlocksByEpisode,
  getBlockEpisodeIndex,
  hasExplicitManhuaShotStructure,
  isTransientFactoryError,
  manhuaEpisodeHasFactoryChain,
  replaceManhuaEpisodeChain,
  resolveFactoryResumeStage,
  resolveManhuaEpisodeSpawnContinuity,
  ensureManhuaFragmentClips,
  layoutManhuaEpisodeReadableChain,
  collectManhuaCharacterSheetUrlById,
  collectManhuaPropImageUrlById,
  collectManhuaEpisodeSegmentPromptsForVoiceGate,
  countExpectedManhuaKeyartShots,
  queuedManhuaKeyartBlocks,
  queuedManhuaClipBlocks,
  resolveShotsForEpisodeKeyarts,
  selectCurrentManhuaSpatialContexts,
  resolveManhuaCanvasClipVideoModel,
  resolveManhuaEpisodeClipVideoModel,
  resolveManhuaClipRelatedAssetNodeIds,
  runManhuaDramaFactoryPipeline,
  runManhuaEpisodeStoryboard,
  importManhuaEpisodeStoryboard,
  prepareManhuaKeyartShotTarget,
  sanitizeManhuaClipBlocksPrompts,
  sanitizeManhuaRecapUpstreamLinks,
  spawnManhuaDramaStudio,
  spawnManhuaDramaStudioSeries,
  stageKeyFromBlockId,
  stripManhuaFactoryCanvasArtifacts,
  stripManhuaSeriesAssetsForNewProject,
  syncManhuaClipAssetEdges,
  type ManhuaFactoryStageKey,
  countManhuaRenderedClipsToArchiveOnResegment,
  isManhuaFactoryArtifactBlock,
  manhuaBlockHasPaidOutput,
} from "@/lib/canvasDramaStudio";
import { MANHUA_CANVAS_LAYOUT } from "@/lib/manhuaCanvasLayout";
import { applyManhuaShotTimingEdit, manhuaRestoreConfirmationBlocker } from "@/lib/manhuaShotTimingApply";
import {
  collectManhuaClipDockItems,
  collectManhuaAssembleClipsFromDock,
  episodeIndexesFromDockSelection,
} from "@/lib/manhuaProjectExport";
import {
  confirmManhuaSeriesSwitchWithBackup,
  downloadManhuaSeriesSwitchBackup,
  inspectManhuaSeriesSwitchRisk,
} from "@/lib/manhuaSeriesSwitchGate";
import { shouldAttachManhuaPreviouslyOn } from "@shared/manhuaEpisodeRecap";
import {
  groupShotsIntoSegments,
  resolveClipLocalSegmentIndex,
  resolveClipSegmentIndex,
  resolveKeyartShotIndex,
  resolveSegmentIndexFromShotIndex,
} from "@shared/manhuaScriptWorkbench";
import { buildManhuaAutoSegmentBinding, normalizeManhuaAutoSegmentBinding } from "@shared/manhuaAutoSegment";
import { upsertShotAngleSection } from "@shared/manhuaShotAnglePersist";
import { patchShotDialogueSection } from "@shared/manhuaShotDialoguePersist";
import { syncEditedShotDialoguesToAudio } from "@/lib/manhuaAudioScriptSource";
import { patchShotDescriptionSection } from "@shared/manhuaShotDescriptionPersist";
import {
  listScreenwriterGenres,
  MANHUA_SCENE_GENRE_LABEL_ZH,
  recommendManhuaSceneIdFromTopic,
} from "@shared/screenwriterGenreTemplates";
import { getManhuaSceneTemplate, listManhuaScenes } from "@shared/manhuaSceneAssetLibrary";
import {
  DEFAULT_MANHUA_ART_STYLE_ID,
  buildManhuaCharacterSheetGenPrompt,
  getManhuaArtStylePreset,
  recommendManhuaArtStyleFromTopic,
  type ManhuaArtStyleId,
  type ManhuaCharacterGender,
} from "@shared/manhuaCharacterAssetLibrary";
import { recommendManhuaCastBundle } from "@shared/manhuaCastBundle";
import { getManhuaDemoAsset } from "@shared/manhuaScenePropDemoCatalog";
import { buildManhuaAtReferenceIndex } from "@shared/manhuaAtReference";
import {
  buildManhuaProjectBible,
  summarizeManhuaProjectBible,
  type ManhuaProjectBible,
} from "@shared/manhuaProjectBible";
import { projectManhuaStoryEmotionForSegment,
  manhuaStoryEmotionIsStale,
} from "@shared/manhuaStoryEmotion";
import {
  buildManhuaDirectionCanonFromSelection,
  manhuaDirectionSelectionForRequest,
  type ManhuaDirectionSelection,
} from "@shared/manhuaDirectionCanonLibrary";
import {
  resolveManhuaDirectorStrategyContract,
  type ManhuaDirectorStrategyContract,
} from "@shared/manhuaDirectorStrategy";
import {
  detectManhuaCanonWriterDrift,
  evaluateWriterPackAssetAndDensity,
  formatWriterAssetCanonFactoryAddon,
  formatWriterAssetCanonIdentityLock,
  deriveWriterAssetTablesFromScript,
} from "@shared/manhuaWriterAssetCanon";
import {
  phaseAfterLeavingClipDock,
  resolveFinalVideoUrlFromBlocks,
  shouldOpenClipDockForPhase,
  workspaceViewForRestoredManhuaPhase,
} from "@shared/manhuaFinalPhaseRecovery";
import {
  applyManhuaFinalSubtitleBurnSuccess,
  beginManhuaFinalSubtitleBurn,
  findManhuaFinalVideoVersionIdentity,
  listManhuaFinalVideoVersions,
  normalizeManhuaFinalVersionIdentities,
  refreshManhuaFinalVersionIdentity,
  replaceManhuaFinalAssembleVersion,
  selectManhuaFinalVideoVersion,
  setManhuaFinalPostProdReadError,
  setManhuaFinalVersionReadError,
  updateManhuaFinalSubtitleBurnStatus,
} from "@shared/manhuaFinalPostProd";
import { manhuaFinalCutSourceKey, manhuaFinalCutStaleOf } from "@shared/manhuaFinalCutSource";
import {
  beginManhuaSubtitlePoll,
  beginManhuaSubtitleSubmit,
  createManhuaSubtitleTaskGate,
  finishManhuaSubtitlePoll,
  finishManhuaSubtitleSubmit,
  isManhuaSubtitleTaskBusy,
  toManhuaSubtitlePublicError,
} from "@/lib/manhuaSubtitleTaskGate";
import {
  buildManhuaWriterSession,
  serializeManhuaWriterSession,
  MANHUA_WRITER_SESSION_LS_KEY,
  healManhuaWriterSessionCanonDrift,
  loadManhuaWriterSessionFromStorage,
  migrateManhuaWriterTemplateId,
  parseManhuaWorkflowPhase,
  saveManhuaWriterSessionToStorage,
  type ManhuaWorkflowPhase,
} from "@shared/manhuaWriterSession";
import {
  getManhuaSegmentCapacityMode,
  normalizeManhuaSegmentCapacityModeByEpisode,
  type ManhuaSegmentCapacityMode,
} from "@shared/manhuaSegmentCapacity";
import {
  makeManhuaCharacterVoiceLockId,
  normalizeManhuaCharacterVoiceLocks,
  type ManhuaCharacterVoiceLock,
} from "@shared/manhuaCharacterVoiceLock";
import {
  normalizeManhuaAudioReferenceLock,
  type ManhuaAudioReferenceLock,
} from "@shared/manhuaAudioReferenceLock";
import { extractManhuaClipAudio } from "@/lib/manhuaCharacterVoiceApi";
import {
  applyManhuaVideoEditInstruction,
  clearManhuaVideoEditOperation,
  mergeManhuaMediaVersions,
  isManhuaVideoEditBlock,
} from "@/lib/manhuaMediaVersions";
import {
  hasFailedManhuaVideoEdit,
  isPreparedManhuaVideoEditRun,
  MANHUA_EDIT_RESUME_HINT_ZH,
} from "@/lib/manhuaFactoryRunIntent";
import { useManhuaPilotReview } from "@/lib/useManhuaPilotReview";
import {
  MANHUA_PILOT_DURATION_SEC,
  compileManhuaPilotPrompt,
} from "@shared/manhuaPilotGate";
import type { ManhuaCloudDraftPayload } from "@shared/manhuaCloudDraft";
import { manhuaVfxStateSchema, mergeManhuaVfxState, type ManhuaVfxState } from "@shared/manhuaVfx";
import {
  MANHUA_CLOUD_DRAFT_SYNC_DEBOUNCE_MS,
  buildLocalCloudDraftSnapshot,
  readLocalNovelOrigin,
  chooseManhuaDraftHydrate,
  cloudDraftBlocksToCanvas,
  mergeHydratedCanvasBlocks,
  persistManhuaDraftLocally,
  readLocalDraftPartsForHydrate,
  repairLocalFromCloudDraft,
  serializeCloudDraftForUpload,
  trySaveLocalCanvas,
  uploadManhuaCloudDraftViaGcsDirect,
} from "@/lib/manhuaCloudDraftSync";
import {
  cacheCanvasMediaToLocalStore,
  getLocalMediaRecord,
  getLocalMediaRecordBySource,
  isLocalMediaPointer,
  localMediaPointerId,
  importLocalMediaRecords,
  rehydrateBlocksFromLocalMedia,
  resolveUrlForLocalPersist,
  resolveUrlForCloudSync,
  scheduleCacheCanvasMediaToLocalStore,
} from "@/lib/manhuaLocalMediaStore";
import {
  MANHUA_CLIP_AUTO_DOWNLOAD_HINT_ZH,
  collectPendingClipAutoDownloads,
  runPendingClipAutoDownloads,
} from "@/lib/manhuaClipAutoDownload";
import {
  loadManhuaShotContinuityPrefs,
  saveManhuaShotContinuityPrefs,
  type ManhuaShotContinuityPrefs,
} from "@shared/manhuaShotContinuity";
import { buildManhuaAssemblePlan } from "@shared/manhuaFinalAssemble";
import { buildManhuaAssembleJobInput, hasManhuaAssembleCapabilities } from "@shared/manhuaAssembleJobInput";
import { canApplyManhuaAssembleResult, readManhuaAssembleReceipts, saveManhuaAssembleReceipt, type ManhuaAssembleReceipt } from "@/lib/manhuaAssembleResultGuard";
import { buildManhuaSubtitleBurnSrt } from "@shared/manhuaEditSubtitle";
import { normalizeManhuaRenderedSubtitle, type ManhuaRenderedSubtitle, type ManhuaSubtitleSource } from "@shared/manhuaRenderedSubtitle";
import { inspectManhuaAssembleCompleteness } from "@shared/manhuaAssembleCompleteness";
import ManhuaCharacterGallery from "@/components/ManhuaCharacterGallery";
import ManhuaGuidedPathRail from "@/components/ManhuaGuidedPathRail";
import ManhuaCastStrip from "@/components/ManhuaCastStrip";
import ManhuaLiveProgressBoard from "@/components/ManhuaLiveProgressBoard";
import ManhuaScriptWorkbench, { manhuaSegmentSelectionIdentity } from "@/components/ManhuaScriptWorkbench";
import ManhuaAssetWall from "@/components/ManhuaAssetWall";
import { anchoredPanelStyle, getLastPointerAnchor } from "@/lib/anchoredPanel";
import {
  diffManhuaWriterPacks,
  type WriterPackDiffResult,
} from "@shared/manhuaWriterPackDiff";
import { withLongJobsFlyDirect } from "@/lib/longJobsFlyOrigin";
import { createJobSameOrigin, pollJobUntilTerminal } from "@/lib/jobs";
import { readOpenAiImageVariantPref } from "@/lib/openaiImageVariantPref";
import { buildCanvasGptImage2JobInput } from "@shared/canvasGptImage2JobInput";
import {
  manhuaAssetStandardizeCredits,
  type ManhuaAssetStandardizeQuality,
} from "@shared/manhuaAssetStandardize";
import { buildManhuaAssetImageEditPrompt } from "@shared/manhuaAssetImageEdit";
import {
  CRAFT_SHOT_BANK,
  CRAFT_SHOT_CATEGORY_LABEL_ZH,
  getCraftShotById,
  recommendCraftShotFromTopic,
  type CraftShotCategory,
} from "@shared/craftShotBank";
import {
  getPathCameraRecipeById,
  recommendPathCameraFromTopic,
} from "@shared/manhuaPathCameraRecipeBank";
import {
  buildNarrativeLightingInjectBlock,
  getNarrativeLightingById,
  listNarrativeLighting,
  recommendNarrativeLightingFromTopic,
} from "@shared/manhuaNarrativeLightingBank";
import {
  buildMaleHairstyleInjectBlock,
  listMaleHairstylePresets,
} from "@shared/manhuaMaleHairstylePresetBank";
import {
  buildMaleMicroExpressionInjectBlock,
  listMaleMicroExpressions,
  recommendMaleMicroExpressionFromTopic,
} from "@shared/manhuaMaleMicroExpressionBank";
import { listPromoCoverLayouts } from "@shared/manhuaPromoCoverLayouts";
import {
  getActionCameraRecipeById,
  recommendActionCameraFromTopic,
} from "@shared/manhuaActionCameraRecipeBank";
import {
  MANHUA_CINE_VOCAB_BANK,
  MANHUA_CINE_VOCAB_LOCALE_LABEL_ZH,
  type ManhuaCineVocabLocale,
} from "@shared/manhuaCineVocabBank";
import {
  normalizeManhuaDeliveryPackage,
  type ManhuaDeliveryPackage,
} from "@shared/manhuaDeliveryPackage";
import {
  MANHUA_EPISODE_LENGTH_TIERS,
  MANHUA_EPISODE_LENGTH_TIER_DEFAULT,
  type ManhuaEpisodeLengthTierId,
  getManhuaEpisodeLengthTier,
  evaluateManhuaEpisodeSegmentPlanQuality,
  parseManhuaEpisodeSegmentPlanFromMarkdown,
  upsertManhuaSegmentCastInMarkdown,
  upsertManhuaSegmentIntentInMarkdown,
} from "@shared/manhuaEpisodeSegmentPlan";
import {
  patchPromptForRetakeVariable,
  type ManhuaRetakeVariable,
} from "@shared/manhuaDirectingWorkflow";
import { listWardrobePropContinuity } from "@shared/manhuaWardrobePropContinuity";
import ManhuaPathRecipePicker from "@/components/ManhuaPathRecipePicker";
import ManhuaFactoryDebugPanel, {
  type ManhuaFactoryDebugEntry,
  type ManhuaFactoryDebugLevel,
} from "@/components/canvas/ManhuaFactoryDebugPanel";
import type { VideoReverseOutputMode } from "@shared/videoReversePrompt";
import {
  MANHUA_WRITER_EPISODE_DEFAULT,
  MANHUA_WRITER_EPISODE_MAX,
  clampWriterEpisodeCount,
  composeWriterPackFactoryContext,
  deriveSeriesTitleFromTopic,
  applyManhuaWriterSeriesTitle,
  importManhuaWriterPackFromText,
  isPlaceholderSeriesTitle,
  spliceManhuaWriterPackFromEpisode,
  writerPackLooksReady,
  type ManhuaWriterPack,
} from "@shared/manhuaWriterRoom";
import {
  hasManhuaSeedanceLayoutChoice,
  MANHUA_SEEDANCE_LAYOUT_CHOICES,
  migrateRetiredManhuaLayoutVideoModel,
  manhuaClipMaxDurationSecForVideoModel,
  manhuaSeedanceLayoutPinsSegmentTable,
  resolveManhuaFactoryDefaultVideoModel,
  resolveManhuaSeedanceLayoutProfile,
  type ManhuaSeedanceLayoutVideoModel,
} from "@shared/manhuaSeedanceLayout";
import {
  resolveSeedance25Access,
  SEEDANCE_25_PAID_ONLY_LABEL_ZH,
} from "@shared/seedance25Access";
import { useAuth } from "@/_core/hooks/useAuth";
import { hasSupervisorAccess } from "@/lib/supervisorAccess";
import {
  MANHUA_WRITER_MODELS,
  MANHUA_WRITER_GENERATION_MIN,
  MANHUA_WRITER_MODEL_HINTS,
  manhuaWriterAuxModel,
  manhuaWriterEpisodeCredits,
  manhuaWriterExpansionQuote,
  manhuaWriterModelLabel,
  migrateManhuaWriterModel,
  type ManhuaWriterModel,
} from "@shared/manhuaWriterModels";
import { manhuaWriterCheapestModel, manhuaWriterSettleNote } from "@/lib/manhuaWriterCostLabel";
import {
  canvasVideoClipCredits,
} from "@shared/canvasGenerationPricing";
import { trpc } from "@/lib/trpc";
import { Clapperboard, FileUp, LayoutTemplate, Loader2, Play, Sparkles, Square, X } from "lucide-react";
import { toast } from "sonner";

const MANHUA_FACTORY_DEBUG_MAX = 80;

const LS_KEY = "mv-freeform-canvas-v1";
const LS_FACTORY_PREFS_KEY = "mv-manhua-factory-character-prefs-v1";
const LS_CANVAS_MODE_KEY = "mv-canvas-workspace-mode-v1";

type CanvasWorkspaceMode = "pick" | "manhua" | "freeform";

function loadCanvasWorkspaceMode(): CanvasWorkspaceMode {
  /**
   * 0903 用户令：/canvas 一律先落双入口选择页，漫剧工厂/自由画布由用户自己点，
   * 不再按历史记录或本机存档直达（作废 2026-08-11 的直达旧规）。
   */
  if (new URLSearchParams(window.location.search).get("workflow") === "mv" ||
      loadManhuaWriterSessionFromStorage()?.workspaceKind === "mv") return "freeform";
  return currentManhuaProjectScope() ? "manhua" : "pick";
}

type FactoryCharacterPrefs = {
  manhuaVfxByScope?: Record<string, ManhuaVfxState>;
  narrativeLightingId?: string;
  narrativeLightingManual?: boolean;
  topic?: string;
  femaleId?: string;
  maleId?: string;
  artStyleId?: ManhuaArtStyleId;
  femaleLeadManual?: boolean;
  maleLeadManual?: boolean;
  artStyleManual?: boolean;
};

function loadCanvasState(): { blocks: CanvasBlock[]; edges: CanvasEdge[] } {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { blocks: [], edges: [] };
    const parsed = JSON.parse(raw) as { blocks?: CanvasBlock[]; edges?: CanvasEdge[] };
    return {
      blocks: (parsed.blocks || []).map(normalizeCanvasBlock),
      edges: parsed.edges || [],
    };
  } catch {
    return { blocks: [], edges: [] };
  }
}

function saveCanvasState(blocks: CanvasBlock[], edges: CanvasEdge[]) {
  const saved = trySaveLocalCanvas(blocks, edges);
  if (!saved) {
    toast.error("当前画布未能保存，请勿关闭或刷新页面", {
      id: "manhua-canvas-save-failed",
      description: "已有文件不会删除。请先导出备份或释放浏览器空间后重试。",
    });
  } else {
    toast.dismiss("manhua-canvas-save-failed");
  }
  return saved;
}

/**
 * 1110 MV 镜头块：顾问试看经用户「应用」后，把该版白模写成本镜已采用白模参考（manhuaSegmentRefs.previs），
 * 供 MV 参考选择 usePrevis 取用；旧参考进 referenceHistory，不丢。只读已落盘的 previsStudio，不提交任务。
 */
export function adoptMvShotAdvisorPrevisReference(block: CanvasBlock): CanvasBlock {
  const studio = block.previsStudio;
  if (!block.musicMvShot || !studio) return block;
  const take = studio.history.find(h => h.jobId === studio.selectedJobId) ?? studio.history[studio.history.length - 1];
  if (!take?.url) throw new Error("试看回执缺少视频地址，未采用；原参考保留。");
  const old = block.manhuaSegmentRefs?.previs;
  const referenceHistory = [...studio.referenceHistory];
  if (old && !referenceHistory.some(r => (r.gcsUri || r.url) === (old.gcsUri || old.url))) referenceHistory.push(old);
  const reference: ManhuaSegmentReferenceEntry = {
    url: take.url, ...(take.gcsUri ? { gcsUri: take.gcsUri } : {}),
    fileName: `动作白模-${take.jobId}.mp4`, durationSec: take.durationSec,
    motionGuideZh: formatPrevisMotionGuide(take.spec), updatedAt: new Date().toISOString(),
  };
  return setManhuaSegmentReference({ ...block, previsStudio: { ...studio, selectedJobId: take.jobId, referenceHistory } }, "previs", reference);
}

function loadFactoryCharacterPrefs(): FactoryCharacterPrefs {
  try {
    const raw = localStorage.getItem(LS_FACTORY_PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as FactoryCharacterPrefs;
  } catch {
    return {};
  }
}

function saveFactoryCharacterPrefs(prefs: FactoryCharacterPrefs) {
  try {
    localStorage.setItem(LS_FACTORY_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore quota */
  }
}

/** 本机编剧会话（剧情包 / 确认态 / Bible）；硬刷新恢复，避免线上重扩 */
function bootWriterSession() {
  const session = loadManhuaWriterSessionFromStorage();
  let clearedLegacyPrivateTemplate = false;
  try {
    const raw = localStorage.getItem("mv-manhua-writer-session-v1");
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    clearedLegacyPrivateTemplate = parsed
      ? migrateManhuaWriterTemplateId(parsed).clearedLegacyPrivateTemplate
      : false;
  } catch {
    /* 迁移提示失败不阻断草稿恢复；实际会话仍由严格解析器清理。 */
  }
  return { session, clearedLegacyPrivateTemplate };
}


/** 已确认会跨专案复活的三件都市演示道具；未知 id 视为用户自有资产，不误删。 */
const LEGACY_GHOST_DEMO_PROP_IDS = new Set([
  "demo_prop_romance_ring_box",
  "demo_prop_romance_lipstick",
  "demo_prop_romance_handkerchief",
]);

/**
 * 古风专案里过滤掉「现代演示道具」残留（丝绒戒指盒 romance/同款口红 romance/
 * 绣帕信物 intrigue——用户点名的幽灵三件套均在此列）。
 * 只过滤已确认的演示 id；查不到目录的 id（用户自有资产）一律保留，不误伤。
 */
function stripUrbanDemoPropIds(ids: string[]): string[] {
  return (ids || []).filter((id) => !LEGACY_GHOST_DEMO_PROP_IDS.has(id));
}

/**
 * 同一批幽灵的出演位版本：沈清辞/傅临渊两个都市种子会借「恢复/推荐」写回
 * 女主/男主位。穿越剧（如雁门：现代修复馆开场）会被赛道检测判成 urban，
 * 挂 lane 的守卫全体失效——所以这两个 id 在任何自动路径一律清空，
 * 只允许用户在角色库里显式点选。
 */
const LEGACY_GHOST_URBAN_LEAD_IDS = new Set(["char_f_01", "char_m_02"]);
function stripGhostUrbanLeadId(id: string | undefined | null): string {
  const v = String(id || "").trim();
  return LEGACY_GHOST_URBAN_LEAD_IDS.has(v) ? "" : v;
}

function manhuaAssetSelectionScopeKey(
  topic: string,
  canon: Parameters<typeof fingerprintManhuaWriterAssetCanon>[0],
): string {
  return `${String(topic || "").trim().slice(0, 80)}::${fingerprintManhuaWriterAssetCanon(canon)}`;
}

type Manhua3dTaskViewLike = {
  taskId: string;
  assetRef: string;
  sourceVersion: string;
  sourceImageUrl: string;
  status: ManhuaAsset3dStatus;
  predictionId?: string | null;
  glbGcsUri?: string | null;
  glbUrl?: string | null;
  glbHeightM?: number | null;
  errorZh?: string | null;
  updatedAt: string;
};

function toManhuaAsset3dRef(task: Manhua3dTaskViewLike): ManhuaAsset3dRef {
  return {
    status: task.status,
    taskId: task.taskId,
    sourceImageUrl: task.sourceImageUrl,
    sourceVersion: task.sourceVersion,
    predictionId: task.predictionId || undefined,
    glbGcsUri: task.glbGcsUri || undefined,
    glbUrl: task.glbUrl || undefined,
    ...(typeof task.glbHeightM === "number" ? { glbHeightM: task.glbHeightM } : {}),
    errorZh: task.errorZh || undefined,
    updatedAt: Number.isFinite(Date.parse(task.updatedAt)) ? Date.parse(task.updatedAt) : Date.now(),
  };
}

export default function OmniCanvas() {
  const { user, loading } = useAuth({ redirectOnUnauthenticated: false });
  let scope;
  try { scope = parseManhuaProjectScope(window.location.search); } catch (error) {
    return <main className="p-8">{String(error)} <a href="/novel-adaptation">返回小说改编</a></main>;
  }
  if (scope && loading) return <main className="p-8">正在读取作品账号…</main>;
  if (scope && String(user?.id) !== scope.ownerId) return <main className="p-8">请使用创建此作品的账号登录。<a href="/login">登录</a></main>;
  if (JSON.stringify(scope) !== JSON.stringify(currentManhuaProjectScope())) {
    // A full navigation gives pending writes their old namespace and the new page its own.
    window.location.replace(window.location.href);
    return <main className="p-8">正在切换作品…</main>;
  }
  const mvEntry = new URLSearchParams(window.location.search).get("workflow") === "mv";
  return <><div className="flex justify-end bg-[#0e171e] px-5 py-2 text-white">{!mvEntry && <a href="/manhua-projects">我的漫剧 · 切换作品</a>}</div>{scope ? <ManhuaProjectLock key={`${scope.ownerId}:${scope.projectId}`} name={`mv-manhua-project:${scope.ownerId}:${scope.projectId}`}><OmniCanvasWorkspace /></ManhuaProjectLock> : <OmniCanvasWorkspace />}</>;
}
function ManhuaProjectLock({name,children}:{name:string;children:React.ReactNode}) {
  const [status,setStatus]=useState<"waiting"|"ready"|"blocked">("waiting");
  useEffect(()=>{let stopped=false;let release:()=>void=()=>{};
    if(!navigator.locks){setStatus("blocked");return;}
    void navigator.locks.request(name,{ifAvailable:true},async lock=>{
      if(stopped)return;if(!lock){setStatus("blocked");return;}
      setStatus("ready");await new Promise<void>(resolve=>{release=resolve});
    }).catch(()=>{if(!stopped)setStatus("blocked")});
    const leave = () => {
      stopped = true;
      // 历史缓存不会卸载 React；先停止旧工作区，再释放作品编辑锁。
      flushSync(() => setStatus("waiting"));
      release();
    };
    const restore = (event: PageTransitionEvent) => {
      // 回到缓存页时重新读取本机和云端，不能让旧内存覆盖后来保存的稿件。
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", restore);
    return()=>{
      stopped=true;release();
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", restore);
    };
  },[name]);
  if(status!=="ready")return <main className="p-8">{status==="waiting"?"正在打开作品…":"此作品可能已在另一页面中编辑，或浏览器无法取得编辑锁。请先保存并关闭该作品的其他页面，再重新打开。"}</main>;
  return children;
}
function OmniCanvasWorkspace() {
  const projectScope = currentManhuaProjectScope();
  const cloudProjectInput = projectScope ? { projectId: projectScope.projectId } : undefined;
  const { user } = useAuth({ redirectOnUnauthenticated: false });
  const [supervisorAccess] = useState(() => hasSupervisorAccess());
  const canShowCanvasDebug =
    supervisorAccess || user?.role === "admin" || user?.role === "supervisor";
  const canUseManhua3d = user?.role === "admin" || user?.role === "supervisor";
  /**
   * 2026-12-21 站长裁定：3D 人物建模（单图 / 多视角 / 导入 GLB）对所有登录用户开放并扣积分（价见 @shared/manhua3dPricing）。
   * 场景世界、绑骨、白模等其余 3D 能力服务端仍只对管理员 / 监管开放，继续按 canUseManhua3d。
   */
  const canBuildManhua3d = Boolean(user?.id);
  /** 成片·加长门禁：与服务端 resolveSeedance25Access 同口径，工厂批量段成片也要吃到 plan+role */
  const subscriptionQuery = trpc.stripe.getSubscription.useQuery(undefined, { retry: false });
  const userPlan = (subscriptionQuery.data?.plan || "free") as string;
  const userRole = user?.role ?? null;
  const seedance25Gate = resolveSeedance25Access({ plan: userPlan, role: userRole });
  const canUseSeedance25 = seedance25Gate.allowed;
  const factoryDefaultVideoModel = resolveManhuaFactoryDefaultVideoModel({
    plan: userPlan,
    role: userRole,
  });
  const writerLayoutChoices = MANHUA_SEEDANCE_LAYOUT_CHOICES.filter(
    (c) => !isSeedanceFiveModeVideoModel(c.videoModel) || canUseSeedance25,
  );
  /** toast/title 用：动态拼引擎档名，新增档位自动带上，不用再手改文案 */
  const writerLayoutChoiceLabelsZh = writerLayoutChoices
    .map((c) => c.labelZh.replace("成片·", ""))
    .join(" / ");
  const [debugMode, setDebugMode] = useState(false);
  const [debugLog, setDebugLog] = useState<ManhuaFactoryDebugEntry[]>([]);
  const stageStartedAtRef = useRef<number | null>(null);

  const pushDebug = useCallback(
    (
      op: string,
      opts?: {
        level?: ManhuaFactoryDebugLevel;
        detail?: string;
        ms?: number;
        request?: string;
        response?: string;
      },
    ) => {
      if (!canShowCanvasDebug) return;
      const entry: ManhuaFactoryDebugEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: Date.now(),
        level: opts?.level || "info",
        op,
        detail: opts?.detail,
        ms: opts?.ms,
        request: opts?.request,
        response: opts?.response,
      };
      setDebugLog((prev) => [entry, ...prev].slice(0, MANHUA_FACTORY_DEBUG_MAX));
    },
    [canShowCanvasDebug],
  );

  useEffect(() => {
    if (!canShowCanvasDebug && debugMode) setDebugMode(false);
  }, [canShowCanvasDebug, debugMode]);

  const initial = useMemo(() => loadCanvasState(), []);
  const initialFactoryPrefs = useMemo(() => loadFactoryCharacterPrefs(), []);
  const [manhuaVfxByScope, setManhuaVfxByScope] = useState<Record<string, ManhuaVfxState>>(() => initialFactoryPrefs.manhuaVfxByScope || {});
  const manhuaVfxByScopeRef = useRef(manhuaVfxByScope);
  manhuaVfxByScopeRef.current = manhuaVfxByScope;
  const initialWriterBoot = useMemo(() => bootWriterSession(), []);
  const initialWriterSession = initialWriterBoot.session;
  const isMvProject = new URLSearchParams(window.location.search).get("workflow") === "mv" || initialWriterSession?.workspaceKind === "mv";
  const initialNovelOrigin = useMemo(() => initialWriterSession?.novelOrigin || readLocalNovelOrigin(), [initialWriterSession]);
  const novelOriginRef = useRef(initialNovelOrigin);

  useEffect(() => {
    if (!initialWriterBoot.clearedLegacyPrivateTemplate) return;
    toast.message("剧情增强方案已更新，请重新选择");
  }, [initialWriterBoot.clearedLegacyPrivateTemplate]);

  useEffect(() => {
    if (!initialWriterSession?.writerPack && !initialWriterSession?.projectBible) return;
    pushDebug("writerSession:restore", {
      level: "ok",
      detail: [
        initialWriterSession.writerPack
          ? `${initialWriterSession.writerPack.seriesTitle}·${initialWriterSession.writerPack.episodes.length}ep`
          : "noPack",
        `confirmed=${Boolean(initialWriterSession.writerConfirmed)}`,
        `bible=${summarizeManhuaProjectBible(initialWriterSession.projectBible)}`,
      ].join(" · "),
    });
  }, [initialWriterSession, pushDebug]);

  const bootBible = initialWriterSession?.projectBible ?? null;
  const bootCast = bootBible?.cast;
  const bootManual = bootBible?.manualOverrides;
  const [blocks, setBlocks] = useState<CanvasBlock[]>(initial.blocks);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;

  /**
   * 生成前确认的存放处。**整块提前到这里**，因为画布被整份换掉的地方
   * （载入云草稿、重铺集、清剧、导入备份、删节点）分散在文件各处，
   * 都要能调到 bumpManhuaOutboundEpoch；放在后面会撞上 TDZ。
   *
   * 一律用 ref 而不是 state：工厂编排是长跑异步，读 state 会拿到闭包里的旧值——
   * 这正是 0914 审查指出的「currentScope 只是形参独立，生产时未保证最新」。
   */
  const outboundConfirmationsRef = useRef<Record<string, ManhuaOutboundConfirmation>>({});
  const [outboundConfirmedAtByBlock, setOutboundConfirmedAtByBlock] = useState<
    Record<string, number>
  >({});
  /**
   * 上下文世代。画布被**整份换掉**时自增，让在途的预览／确认一并失效：
   * await 期间用户切走了，迟到的回执不能写回，旧快照也不能拿来批准新内容。
   * 节点内容的普通改动不需要靠它——内容变了请求体就变，指纹自然对不上。
   */
  const manhuaOutboundEpochRef = useRef(1);
  const bumpManhuaOutboundEpoch = useCallback(() => {
    manhuaOutboundEpochRef.current += 1;
    // 世代变了，旧确认一律作废：宁可让用户重看一次，也不能放旧确认过去。
    outboundConfirmationsRef.current = {};
    // Also refresh callbacks bound to this epoch when there were no confirmations.
    // The project-identity effect can bump the epoch just after a render.
    setOutboundConfirmedAtByBlock({});
  }, []);
  const [edges, setEdges] = useState<CanvasEdge[]>(initial.edges);
  const [factoryBusy, setFactoryBusy] = useState(false);
  /** 剧本工作台优先；已确认编剧时强制工作台（旧 session 若停在表单会像「UI 没改」） */
  const [manhuaUiMode, setManhuaUiMode] = useState<"workbench" | "form">(() => {
    if (initialWriterSession?.writerConfirmed) return "workbench";
    return initialWriterSession?.manhuaUiMode || "workbench";
  });
  /** 沉浸工作台的顶层视图。编剧室与成片坞互斥，避免两个长页同时挂载后互相抢滚动。 */
  const [immersiveWorkspaceView, setImmersiveWorkspaceView] = useState<
    "workbench" | "topic" | "clip_dock"
  >("workbench");
  const immersiveExtrasOpen = immersiveWorkspaceView !== "workbench";
  /** 角色库 / 资产墙改抽屉，避免长期占主流程 */
  const [manhuaAssetDrawer, setManhuaAssetDrawer] = useState<null | "characters" | "assets">(null);
  /** 抽屉打开瞬间记录点击位置，面板锚到点击处旁（零位移铁律） */
  const [manhuaAssetDrawerAnchor, setManhuaAssetDrawerAnchor] = useState<
    { x: number; y: number } | null
  >(null);
  useEffect(() => {
    if (manhuaAssetDrawer) setManhuaAssetDrawerAnchor(getLastPointerAnchor());
  }, [manhuaAssetDrawer]);
  /** 资产暂存区条数（清图/重出前存的，可救回）；boot 时从本地读 */
  const [assetStashCount, setAssetStashCount] = useState<number>(() => {
    if (typeof window === "undefined") return 0;
    try {
      return parseManhuaAssetStash(
        localStorage.getItem(MANHUA_ASSET_STASH_STORAGE_KEY),
      ).length;
    } catch {
      return 0;
    }
  });
  /** 确认编剧后的专案 Bible（系列级真相；≠ 工厂节点 bible-*） */
  const [projectBible, setProjectBible] = useState<ManhuaProjectBible | null>(() => bootBible);
  const [directorStrategyContract, setDirectorStrategyContract] =
    useState<ManhuaDirectorStrategyContract | null>(
      () =>
        bootBible
          ? bootBible.directorStrategyContract ?? null
          : initialWriterSession?.directorStrategyContract || null,
    );
  /** 导演包选卡：确认后以 Bible.directionCanon 为真源，确认前存会话草稿 */
  const [directionSelection, setDirectionSelection] = useState<ManhuaDirectionSelection | null>(() =>
    bootBible?.directionCanon
      ? { mainCardId: bootBible.directionCanon.mainCardId, sceneOverrides: bootBible.directionCanon.sceneOverrides, scopedOverrides: bootBible.directionCanon.scopedOverrides }
      : initialWriterSession?.directionSelection || null,
  );
  const activeDirectionCanon = useMemo(
    () => projectBible?.directionCanon ?? buildManhuaDirectionCanonFromSelection(directionSelection),
    [projectBible?.directionCanon, directionSelection],
  );
  /** 集号 → 导演板裁后主画面（长期 gcsUri + 现签 url） */
  const [directorBoardMainByEpisode, setDirectorBoardMainByEpisode] =
    useState<ManhuaDirectorBoardMainByEpisode>(loadManhuaDirectorBoardMainByEpisode);
  const resignedBoardGcsUriRef = useRef<Set<string>>(new Set());
  /** 段列头卡已落块过的 id；云恢复/换剧必须 clear，否则误判「用户删卡」清真源 */
  const materializedBoardIdsRef = useRef<Set<string>>(new Set());
  /** 出片/ensure 用的 HTTPS map（由 gcsUri 现签或缓存 url） */
  const directorBoardUrlByEpisode = useMemo(
    () => directorBoardHttpsByEpisode(directorBoardMainByEpisode),
    [directorBoardMainByEpisode],
  );
  /** 段级导演板（段级为主、集级兜底）：集号 → 本集段号 → 裁后主画面 */
  const [directorBoardBySegment, setDirectorBoardBySegment] =
    useState<ManhuaDirectorBoardBySegment>(loadManhuaDirectorBoardBySegment);
  const [directorBoardMotionOverlayBySegment, setDirectorBoardMotionOverlayBySegment] =
    useState<ManhuaDirectorBoardOverlayBySegment>(loadManhuaDirectorBoardOverlayBySegment);
  /** 0915 动作计划（PR-2）：集号 → 计划；唯一状态源在这里，修改自动让旧审批失效（planRevision 变） */
  const [manhuaActionPlans, setManhuaActionPlans] = useState<ManhuaActionPlansByEpisode>(() => loadManhuaActionPlans().plans);
  const setManhuaActionPlanForEpisode = useCallback((episodeIndex: number, plan: import("@shared/manhuaActionPlan").ManhuaActionPlan | null) => {
    const key = String(Math.max(1, Math.floor(episodeIndex) || 1));
    setManhuaActionPlans((prev) => {
      const next = { ...prev };
      if (plan) next[key] = plan;
      else delete next[key];
      saveManhuaActionPlans(next);
      return next;
    });
  }, []);
  const directorBoardUrlByEpisodeSegment = useMemo(
    () => directorBoardHttpsByEpisodeSegment(directorBoardBySegment),
    [directorBoardBySegment],
  );
  /**
   * 0919 本段戏核：把 Bible 里的剧情情绪投影成「集 → 段 → 一行中文」。
   * 只传投影结果给段编译，不传整份分析——提示词里塞完整节拍表会把秒轴挤掉。
   * 没做分析时整张表为空，段编译一个字都不注入。
   */
  const [factoryTopic, setFactoryTopic] = useState(
    () => initialWriterSession?.topic || initialFactoryPrefs.topic || "",
  );
  const [factoryGenreId, setFactoryGenreId] = useState("");
  const [factorySceneId, setFactorySceneId] = useState(() => bootCast?.sceneId || "");
  /** 资产墙点选的道具示范（最多 4） */
  const [factoryPropIds, setFactoryPropIds] = useState<string[]>(() =>
    // 本机会话启动是幽灵三件套的最后一条活路：被污染的 LS 直接进 state，
    // 且实测古风专案 cast.lane 可能错存 urban，挂 lane 的守卫全被绕过——无条件清
    stripUrbanDemoPropIds(bootCast?.propIds || []),
  );
  /** 古风原型 arch_*（最多 2） */
  const [factoryAncientArchetypeIds, setFactoryAncientArchetypeIds] = useState<string[]>(
    () => bootCast?.ancientArchetypeIds || [],
  );
  /** 剧本跟随身份锁（CastBundle） */
  const [factoryIdentityLockZh, setFactoryIdentityLockZh] = useState(
    () => bootCast?.identityLockZh || "",
  );
  /** 手选场景后不再被题材自动覆盖（⑤D） */
  const [sceneManual, setSceneManual] = useState(() =>
    Boolean(bootManual?.scene || (bootCast?.sceneId && initialWriterSession?.writerConfirmed)),
  );
  const bootUrbanIds = bootCast?.lane === "urban" ? bootCast.characterIds : [];
  const [factoryFemaleId, setFactoryFemaleId] = useState(() =>
    stripGhostUrbanLeadId(bootUrbanIds[0] || initialFactoryPrefs.femaleId),
  );
  const [factoryMaleId, setFactoryMaleId] = useState(() =>
    stripGhostUrbanLeadId(bootUrbanIds[1] || initialFactoryPrefs.maleId),
  );
  /** 用户手选后不再被题材自动覆盖（4.B） */
  const [femaleLeadManual, setFemaleLeadManual] = useState(() =>
    Boolean(
      bootManual?.femaleLead ||
        initialFactoryPrefs.femaleLeadManual ||
        (bootUrbanIds[0] && initialWriterSession?.writerConfirmed),
    ),
  );
  const [maleLeadManual, setMaleLeadManual] = useState(() =>
    Boolean(
      bootManual?.maleLead ||
        initialFactoryPrefs.maleLeadManual ||
        (bootUrbanIds[1] && initialWriterSession?.writerConfirmed),
    ),
  );
  const [ancientManual, setAncientManual] = useState(() =>
    Boolean(
      bootManual?.ancient ||
        (bootCast?.lane === "ancient" &&
          bootCast.ancientArchetypeIds.length &&
          initialWriterSession?.writerConfirmed),
    ),
  );
  const [wardrobeManual, setWardrobeManual] = useState(() =>
    Boolean(
      bootManual?.wardrobe ||
        (bootCast?.wardrobePropContinuityIds.length && initialWriterSession?.writerConfirmed),
    ),
  );
  const [propManual, setPropManual] = useState(() =>
    Boolean(
      bootManual?.props || (bootCast?.propIds.length && initialWriterSession?.writerConfirmed),
    ),
  );
  const [factoryArtStyleId, setFactoryArtStyleId] = useState<ManhuaArtStyleId>(
    () =>
      (bootCast?.artStyleId as ManhuaArtStyleId | undefined) ||
      initialFactoryPrefs.artStyleId ||
      DEFAULT_MANHUA_ART_STYLE_ID,
  );
  const [artStyleManual, setArtStyleManual] = useState(() =>
    Boolean(
      bootManual?.artStyle ||
        initialFactoryPrefs.artStyleManual ||
        (bootCast?.artStyleId && initialWriterSession?.writerConfirmed),
    ),
  );
  const [factoryCraftShotId, setFactoryCraftShotId] = useState("");
  /** 手选手法后不再被题材自动覆盖 */
  const [craftShotManual, setCraftShotManual] = useState(false);
  const [factoryPathRecipeId, setFactoryPathRecipeId] = useState("");
  const [pathRecipeManual, setPathRecipeManual] = useState(false);
  const [factoryNarrativeLightingId, setFactoryNarrativeLightingId] = useState(() => getNarrativeLightingById(initialFactoryPrefs.narrativeLightingId)?.id || "");
  const [narrativeLightingManual, setNarrativeLightingManual] = useState(Boolean(initialFactoryPrefs.narrativeLightingManual));
  const [factoryMaleHairstyleId, setFactoryMaleHairstyleId] = useState("");
  const [factoryMaleMicroId, setFactoryMaleMicroId] = useState("");
  const [maleMicroManual, setMaleMicroManual] = useState(false);
  const [factoryPromoLayoutId, setFactoryPromoLayoutId] = useState("");
  const [factoryActionRecipeId, setFactoryActionRecipeId] = useState("");
  const [actionRecipeManual, setActionRecipeManual] = useState(false);
  const [factoryCineVocabId, setFactoryCineVocabId] = useState("");
  const [factoryCineVocabLocale, setFactoryCineVocabLocale] = useState<ManhuaCineVocabLocale>(
    () => initialWriterSession?.cineVocabLocale || "zh",
  );
  const [deliveryPackage, setDeliveryPackage] = useState<ManhuaDeliveryPackage>(() =>
    normalizeManhuaDeliveryPackage(initialWriterSession?.deliveryPackage, {
      seriesTitle: initialWriterSession?.writerPack?.seriesTitle,
      locale: initialWriterSession?.cineVocabLocale || "zh",
    }),
  );
  /** 链式深度：重锚后忽略该场景此前已完成成片数（按场景开链） */
  const [chainIgnoreByScene, setChainIgnoreByScene] = useState<Record<string, number>>(
    () => initialWriterSession?.chainIgnoreByScene || {},
  );
  const [factoryWardrobeId, setFactoryWardrobeId] = useState(
    () => bootCast?.wardrobePropContinuityIds[0] || "",
  );
  const [factoryReverseMode, setFactoryReverseMode] = useState<VideoReverseOutputMode>("zh");
  /** 侧栏进阶下拉默认折叠，降低信息密度 */
  const [factoryAdvancedOpen, setFactoryAdvancedOpen] = useState(false);
  const [factoryProgress, setFactoryProgress] = useState<string>("");
  /** 可拍表点名的角色在资产库找不到：成片会喂错脸，出片门禁据此拦下 */
  const [segmentCastMismatch, setSegmentCastMismatch] = useState<{
    segmentIndexes: number[];
    castNames: string[];
  } | null>(null);
  /** 有人在场却一张角色垫图都没绑上：成片不锁脸，每段一张新面孔 */
  const [segmentNoFaceLock, setSegmentNoFaceLock] = useState<{
    segmentIndexes: number[];
    castNames: string[];
  } | null>(null);
  const [writerBrief, setWriterBrief] = useState(() => initialWriterSession?.brief || "");
  const [novelSaveError, setNovelSaveError] = useState(false);
  const [novelDraft, setNovelDraft] = useState<ManhuaNovelDraft | null>(() => initialWriterSession?.novelDraft || null);
  const [publicTemplateId, setPublicTemplateId] = useState(
    () => String(initialWriterSession?.publicTemplateId || "").trim(),
  );
  // 0902：/canvas?tpl=mt_xxx 预选剧情增强方案（平台页「去画布用模板试写」带码跳转）
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tpl = String(params.get("tpl") || "").trim().toLowerCase();
      if (/^mt_[a-z0-9]{4,16}$/.test(tpl)) {
        setPublicTemplateId(tpl);
        toast.success("已预选剧情增强方案，可直接试写或扩写");
        params.delete("tpl");
        const rest = params.toString();
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${rest ? `?${rest}` : ""}`,
        );
      }
    } catch {
      /* URL 解析失败不影响画布 */
    }
    // 只在首挂载消费一次 URL 参数
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [writerEpisodeCount, setWriterEpisodeCount] = useState(() =>
    Math.max(MANHUA_WRITER_GENERATION_MIN, initialWriterSession?.writerPack?.episodes.length || 0, clampWriterEpisodeCount(initialWriterSession?.episodeCount ?? MANHUA_WRITER_EPISODE_DEFAULT)),
  );
  /** 扩写模型：GLM / DeepSeek，界面不展示版本。 */
  // 缺省线路一（2026-12-20 换线路后为 glm54，取 shared 清单首项，不在前端另写一份）
  const [writerModel, setWriterModel] = useState<ManhuaWriterModel>(MANHUA_WRITER_MODELS[0].id);
  /** 失败/丢响应后同参数重试复用请求键；成功后清空，下一次主动扩写重新计费。 */
  const writerExpandRetryRef = useRef<{ signature: string; requestId: string } | null>(null);
  /** 单集时长档位：段长恒定 15s，切档只改一集几段（2.5 时由成片引擎覆盖） */
  const [writerLengthTierId, setWriterLengthTierId] = useState<ManhuaEpisodeLengthTierId>(
    MANHUA_EPISODE_LENGTH_TIER_DEFAULT,
  );
  /** 开场成片引擎：决定扩写段数与铺板 clip.videoModel；无会话时按权限预选默认档 */
  const [writerVideoModel, setWriterVideoModel] = useState<ManhuaSeedanceLayoutVideoModel | "">(
    // 已下线引擎（Happy Horse）迁到等价档，不认得的留空等用户选
    () => migrateRetiredManhuaLayoutVideoModel(initialWriterSession?.videoModel),
  );
  /**
   * 这个选型是「用户/会话真选的」还是「界面自动预选的默认档」。
   *
   * 下游 `ensureManhuaFragmentClips` 把显式选型当成「盖过存量段节点」的授权，
   * 而无会话选型时界面会自动预选 mini——若把自动值也当显式，打开一张历史 2.5 画布
   * 就会被静默改档：段表 4→6、上游换成 mini、扣费口径跟着变。自动预选不算数，
   * 那时让存量节点上盖着的引擎说话。
   */
  const [writerVideoModelPicked, setWriterVideoModelPicked] = useState(() =>
    Boolean(migrateRetiredManhuaLayoutVideoModel(initialWriterSession?.videoModel)),
  );
  /** 只有真选过才向下游透传；否则交给存量节点的既有引擎 */
  const explicitWriterVideoModel = writerVideoModelPicked ? writerVideoModel : "";
  // 订阅/角色到位后：无会话选型时预选权限许可的默认档；会话里若是无权限的 2.5 则降级
  useEffect(() => {
    if (subscriptionQuery.isLoading) return;
    setWriterVideoModel((prev) => {
      if (!prev) return factoryDefaultVideoModel;
      if (isSeedanceFiveModeVideoModel(prev) && !canUseSeedance25) {
        return factoryDefaultVideoModel;
      }
      return prev;
    });
  }, [subscriptionQuery.isLoading, factoryDefaultVideoModel, canUseSeedance25]);
  const writerLayoutProfile = resolveManhuaSeedanceLayoutProfile(
    // 界面口径跟着界面上高亮的那一档走，与「是否算显式选型」无关
    writerVideoModel || undefined,
    writerLengthTierId,
  );
  /**
   * 改写起点：0 = 全部重写；否则只重写第 N 集起（可再指定集内第几段）。
   * 已出片的段落按付费资产处理——起点之前一律不动，起点之后归档不删除。
   */
  const [writerFromEpisode, setWriterFromEpisode] = useState(0);
  const [writerFromSegment, setWriterFromSegment] = useState(1);
  const [writerBusy, setWriterBusy] = useState(false);
  const writerConfirmationBusyRef = useRef(false);
  /** 确认编剧失败时的门禁原因（页面常驻，不只 toast） */
  const [writerConfirmBlockers, setWriterConfirmBlockers] = useState<string[]>([]);
  /** 门禁失败且人物表为空：横幅给「从剧本提取资产表」而不是死路 */
  const [writerConfirmAssetTablesEmpty, setWriterConfirmAssetTablesEmpty] = useState(false);
  /** 门禁一键补密度：扩写成功落盘后自动重跑一次「编剧确认」（A2 闭环） */
  const gateRecheckPendingRef = useRef(false);
  /**
   * 门禁红字里点到名的集号。注意红字有 slice(0,6) 截断：列举可能不全，
   * 但扩写从最小集号重写到末集，报价与修复范围只依赖最小集号，不受截断影响。
   */
  const writerGateFailEpisodes = useMemo(() => {
    const found = new Set<number>();
    for (const err of writerConfirmBlockers) {
      for (const m of Array.from(String(err).matchAll(/第(\d+)集/g))) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n >= 1) found.add(n);
      }
    }
    return Array.from(found).sort((a, b) => a - b);
  }, [writerConfirmBlockers]);
  /** 次要入口：粘贴 / 上传已有剧本 */
  const [writerImportDraft, setWriterImportDraft] = useState("");
  const writerImportFileRef = useRef<HTMLInputElement | null>(null);
  const writerImportEditorRef = useRef<HTMLDetailsElement | null>(null);
  const writerImportTextRef = useRef<HTMLTextAreaElement | null>(null);
  const [writerPack, setWriterPack] = useState<ManhuaWriterPack | null>(
    () => initialWriterSession?.writerPack ?? null,
  );
  /** 0902：扩写前后逐行对比（高亮）——「全部扩写也没列出对比」用户拍板 */
  const advisorMountContinuation = useRef<AdvisorMountContinuation | null>(null);
  const advisorComponentKey = manhuaAdvisorMountKey(user?.id != null ? String(user.id) : undefined, projectBible?.confirmedAt, writerPack, advisorMountContinuation.current);
  const [writerPackDiff, setWriterPackDiff] = useState<WriterPackDiffResult | null>(null);
  /**
   * 剧本版本标识：拿当集正文算，换稿即变 → 旧分析自动标失效。
   *
   * 0919 探针实锤：原先用「长度 + 前 24 字」，把第 37 字「银镯」改成「玉佩」时 key 不变，
   * 旧分析被静默沿用 —— 同长度改字在润色阶段是常事。改成逐字符滚动哈希（FNV-1a，
   * 全文都进去），仍然只存指纹不存正文。
   */
  const storyEmotionScriptVersionKey = useMemo(() => {
    const fingerprint = (bodyZh: string) => {
      let h = 0x811c9dc5;
      for (let i = 0; i < bodyZh.length; i += 1) {
        h ^= bodyZh.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
      }
      return h.toString(36);
    };
    const eps = writerPack?.episodes || [];
    return eps
      .map((e) => {
        const bodyZh = String(e.body || "");
        return `${e.index}:${bodyZh.length}:${fingerprint(bodyZh)}`;
      })
      .join("|");
  }, [writerPack]);
  /**
   * 下游唯一可消费的那份分析：**换过剧本的旧稿在这里就被挡掉**（返回 null）。
   * 面板横幅写的「下游不会采用」在接线之前只是句话，接上之后必须真的成立（0919 探针点名）。
   * 段提示词与配乐都从这一处取，不各自判一次失效。
   */
  const storyEmotionForDownstream = useMemo(() => {
    const analysis = projectBible?.storyEmotion;
    if (!analysis) return null;
    return manhuaStoryEmotionIsStale(analysis, storyEmotionScriptVersionKey) ? null : analysis;
  }, [projectBible?.storyEmotion, storyEmotionScriptVersionKey]);
  const storyEmotionLineByEpisodeSegment = useMemo(() => {
    const analysis = storyEmotionForDownstream;
    if (!analysis) return {};
    const out: Record<number, Record<number, string>> = {};
    for (const point of analysis.curve) {
      const line = projectManhuaStoryEmotionForSegment(analysis, point.episode, point.segmentIndex);
      if (!line) continue;
      (out[point.episode] ||= {})[point.segmentIndex] = line;
    }
    // 只有节拍、没有情绪点的段也要给出戏核
    for (const beat of analysis.beats) {
      if (out[beat.episode]?.[beat.segmentIndex]) continue;
      const line = projectManhuaStoryEmotionForSegment(analysis, beat.episode, beat.segmentIndex);
      if (line) (out[beat.episode] ||= {})[beat.segmentIndex] = line;
    }
    return out;
  }, [storyEmotionForDownstream]);
  const [writerPackDiffOpen, setWriterPackDiffOpen] = useState(false);
  const [writerConfirmed, setWriterConfirmed] = useState(
    () => Boolean(initialWriterSession?.writerConfirmed),
  );
  // 一键清空面板：备份下载默认勾选，避免用户手滑清空却没留备份
  const [showClearSeriesConfirm, setShowClearSeriesConfirm] = useState(false);
  const [clearSeriesWithBackup, setClearSeriesWithBackup] = useState(true);
  const [writerFocusEpisode, setWriterFocusEpisode] = useState(() =>
    Math.max(1, Math.floor(Number(initialWriterSession?.focusEpisode) || 1)),
  );
  const postProdScopeKey = useMemo(() => writerConfirmed ? manhuaPostProdScopeKey(
    writerPack?.seriesTitle || "",
    writerFocusEpisode,
    writerPack?.episodes.find(episode => episode.index === writerFocusEpisode)?.body || "",
  ) : "", [writerPack, writerFocusEpisode, writerConfirmed]);
  const vfxScopeKey = postProdScopeKey
    ? manhuaPostProdScopeKey(projectScope?.projectId || "legacy-workspace", writerFocusEpisode, postProdScopeKey) : "";
  const currentVfxScopeRef = useRef("");
  currentVfxScopeRef.current = `${user?.id || ""}:${projectScope?.projectId || ""}:${vfxScopeKey}`;
  const parsedVfxState = manhuaVfxStateSchema.safeParse(manhuaVfxByScope[vfxScopeKey]);
  const currentVfxState = parsedVfxState.success ? parsedVfxState.data : undefined;
  /**
   * 动作计划绑定上下文：只从本集导演板 overlay 解析（屏幕点如实给 screen；相机路径无秒数 → 未解析）。
   * previs 相机与 ShotIR 相机的登记待接（PR-2 断点，见知识库）。
   */
  const manhuaActionPlanBindingContext = useMemo(
    () =>
      buildManhuaActionPlanBindingContext({
        overlays: Object.values(directorBoardMotionOverlayBySegment[writerFocusEpisode] || {}),
      }),
    [directorBoardMotionOverlayBySegment, writerFocusEpisode],
  );
  const activePilotVideoModel = useMemo(
    () => resolveManhuaEpisodeClipVideoModel(
      blocks,
      writerFocusEpisode,
      explicitWriterVideoModel || undefined,
    ),
    [blocks, writerFocusEpisode, explicitWriterVideoModel],
  );
  const pilotReview = useManhuaPilotReview({
    userId: user?.id != null ? String(user.id) : "",
    confirmedAt: projectBible?.confirmedAt,
    pack: writerPack,
    episodeIndex: writerFocusEpisode,
    videoModel: activePilotVideoModel,
  });
  const activePilotGateEntry = pilotReview.review;
  const [selectedPilotDurationSec, setSelectedPilotDurationSec] = useState<5 | 10>(10);
  const pilotDurationSec = activePilotGateEntry && ["submitting", "generated", "approved", "reconcile_manual"].includes(activePilotGateEntry.status)
    ? activePilotGateEntry.durationSec ?? 10 : isSeedanceFiveModeVideoModel(activePilotVideoModel) ? selectedPilotDurationSec : 10;
  const [directorUnlocked, setDirectorUnlocked] = useState(
    () => Boolean(initialWriterSession?.directorUnlocked),
  );
  const [assetsSkipped, setAssetsSkipped] = useState(
    () => Boolean(initialWriterSession?.assetsSkipped),
  );
  const [customAssetRefs, setCustomAssetRefs] = useState<ManhuaCustomAssetRef[]>(() =>
    normalizeManhuaCustomAssetRefs(initialWriterSession?.customAssetRefs),
  );
  const latestCustomAssetRefs = useRef(customAssetRefs);
  latestCustomAssetRefs.current = customAssetRefs;
  /**
   * 长期资产的签名 url 会过期（如道具拼板切图，7 天）。旧图缺 gcsUri 时从同一存储地址恢复，
   * 草稿加载/变动时只刷新无有效签名的地址，不能把新产物的七天签名降为一小时。
   * 同页后续过期由图片的有界显示回退处理；生成预检仍独立鉴权续签。
   * 按 gcsUri 去重，避免刚刷完又把自己刷一遍死循环。
   */
  const resignedPropGcsUriRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const stale = customAssetRefs.filter(
      (r) => {
        const gcsUri = r.gcsUri || assetImageGcsUri(r.url);
        return gcsUri && !resignedPropGcsUriRef.current.has(gcsUri) && !canKeepAssetImageDisplayUrl({ ...r, gcsUri });
      },
    );
    if (!stale.length) return;
    let cancelled = false;
    void (async () => {
      const resolved = await Promise.all(
        stale.map(async (r) => {
          try {
            const gcsUri = r.gcsUri || assetImageGcsUri(r.url)!;
            const url = await resolveCanvasMaterialUrl(gcsUri);
            if (!/^https:\/\//i.test(url)) return null;
            return { id: r.id, gcsUri, url, sourceUrl: r.url };
          } catch {
            return null;
          }
        }),
      );
      if (cancelled) return;
      const byId = new Map<string, { gcsUri: string; url: string; sourceUrl: string }>();
      for (const r of resolved) {
        if (!r) continue;
        resignedPropGcsUriRef.current.add(r.gcsUri);
        byId.set(r.id, r);
      }
      if (!byId.size) return;
      setCustomAssetRefs((prev) =>
        prev.map((r) => {
          const fresh = byId.get(r.id);
          // 异步续签不能覆盖期间更换的同 ID 图片。
          return fresh && r.url === fresh.sourceUrl ? { ...r, gcsUri: fresh.gcsUri, url: fresh.url } : r;
        }),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [customAssetRefs]);
  /** 导演板签名 url 过期：有 gcsUri 则现签刷新 */
  useEffect(() => {
    const stale = Object.entries(directorBoardMainByEpisode).filter(
      ([, e]) => e?.gcsUri && !resignedBoardGcsUriRef.current.has(e.gcsUri),
    );
    if (!stale.length) return;
    let cancelled = false;
    void (async () => {
      const resolved: Array<{ ep: number; gcsUri: string; url: string }> = [];
      for (const [k, e] of stale) {
        const ep = Number(k);
        const gcsUri = String(e?.gcsUri || "").trim();
        if (!Number.isFinite(ep) || !gcsUri) continue;
        try {
          const url = await resolveCanvasMaterialUrl(gcsUri);
          resolved.push({ ep, gcsUri, url });
        } catch {
          /* 保持旧 url，下次再试 */
        }
      }
      if (cancelled || !resolved.length) return;
      setDirectorBoardMainByEpisode((prev) => {
        const next = { ...prev };
        for (const r of resolved) {
          resignedBoardGcsUriRef.current.add(r.gcsUri);
          next[r.ep] = { gcsUri: r.gcsUri, url: r.url };
        }
        saveManhuaDirectorBoardMainByEpisode(next);
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [directorBoardMainByEpisode]);
  /** 段级导演板签名 url 过期：有 gcsUri 则现签刷新（与集级同口径，共用已签集合） */
  useEffect(() => {
    const stale: Array<{ ep: number; seg: number; gcsUri: string }> = [];
    for (const [epKey, segMap] of Object.entries(directorBoardBySegment)) {
      const ep = Number(epKey);
      if (!Number.isFinite(ep)) continue;
      for (const [segKey, e] of Object.entries(segMap || {})) {
        const seg = Number(segKey);
        const gcsUri = String(e?.gcsUri || "").trim();
        if (!Number.isFinite(seg) || !gcsUri) continue;
        if (resignedBoardGcsUriRef.current.has(gcsUri)) continue;
        stale.push({ ep, seg, gcsUri });
      }
    }
    if (!stale.length) return;
    let cancelled = false;
    void (async () => {
      const resolved: Array<{ ep: number; seg: number; gcsUri: string; url: string }> = [];
      for (const s of stale) {
        try {
          resolved.push({ ...s, url: await resolveCanvasMaterialUrl(s.gcsUri) });
        } catch {
          /* 保持旧 url，下次再试 */
        }
      }
      if (cancelled || !resolved.length) return;
      setDirectorBoardBySegment((prev) => {
        const next = { ...prev };
        for (const r of resolved) {
          resignedBoardGcsUriRef.current.add(r.gcsUri);
          next[r.ep] = { ...(next[r.ep] || {}), [r.seg]: { gcsUri: r.gcsUri, url: r.url } };
        }
        saveManhuaDirectorBoardBySegment(next);
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [directorBoardBySegment]);
  /**
   * 上传入口已统一（唯一入口 uploadCustomAssetFiles 强制先选分类），新上传
   * 不会再产生 role="unset"；但老草稿可能存着历史未归类图，不能静默丢弃——
   * 打开草稿时提一句，剩下的分类/删除仍走「待归类」栏位里的按钮。
   */
  const unclassifiedMigrationToastedRef = useRef(false);
  useEffect(() => {
    if (unclassifiedMigrationToastedRef.current) return;
    const n = countManhuaUnclassifiedCustomAssetRefs(customAssetRefs);
    if (n <= 0) return;
    unclassifiedMigrationToastedRef.current = true;
    toast.message(`有 ${n} 张未归类图，请归类或删除`, {
      description: "在「我的资产」的「待归类」栏位里点人物/场景/服装/道具归类，或直接删除。",
    });
  }, [customAssetRefs]);
  const [characterVoiceLocks, setCharacterVoiceLocks] = useState<ManhuaCharacterVoiceLock[]>(() =>
    normalizeManhuaCharacterVoiceLocks(initialWriterSession?.characterVoiceLocks),
  );
  const [audioReferenceLock, setAudioReferenceLock] = useState<ManhuaAudioReferenceLock | null>(
    () => normalizeManhuaAudioReferenceLock(initialWriterSession?.audioReferenceLock),
  );
  const [characterLookSets, setCharacterLookSets] = useState(() =>
    normalizeManhuaCharacterLookSets(initialWriterSession?.characterLookSets),
  );
  const [segmentLookBindings, setSegmentLookBindings] = useState(() =>
    normalizeManhuaSegmentLookBindings(initialWriterSession?.segmentLookBindings),
  );
  /** 每集「分镜→成片容量」模式；缺省 block_when_over（超容量拦下、不静默丢镜） */
  const [editTransitionByEpisode, setEditTransitionByEpisode] = useState(() => normalizeManhuaEditTransitions(initialWriterSession?.editTransitionByEpisode));
  const [segmentCapacityModeByEpisode, setSegmentCapacityModeByEpisode] = useState(() =>
    normalizeManhuaSegmentCapacityModeByEpisode(
      initialWriterSession?.segmentCapacityModeByEpisode,
    ),
  );
  const setSegmentCapacityModeForEpisode = useCallback(
    (episodeIndex: number, mode: ManhuaSegmentCapacityMode) => {
      setSegmentCapacityModeByEpisode((prev) =>
        normalizeManhuaSegmentCapacityModeByEpisode({
          ...prev,
          [String(Math.max(1, Math.floor(episodeIndex)))]: mode,
        }),
      );
    },
    [],
  );
  const [stylePack, setStylePack] = useState(() => initialWriterSession?.stylePack ?? null);
  const [shareAssetToLibrary, setShareAssetToLibrary] = useState(
    () => Boolean(initialWriterSession?.shareAssetToLibrary),
  );
  const [workflowPhase, setWorkflowPhase] = useState<ManhuaWorkflowPhase>(() =>
    parseManhuaWorkflowPhase(
      initialWriterSession?.workflowPhase,
      Boolean(initialWriterSession?.writerConfirmed),
    ),
  );
  const { open: advisorOpen, setOpen: setAdvisorOpen, enabled: advisorEnabled, choose: chooseAdvisorVisibility } = useManhuaAdvisorPreference(user?.id != null ? String(user.id) : undefined);
  const advisor3dOpenVersion = useRef(0);
  const [advisor3dContext, setAdvisor3dContext] = useState<{ directionCardId?: string; directionCardVersion?: string; worldTarget?: AdvisorWorldTarget } | undefined>();
  const [advisorPreviewHost, setAdvisorPreviewHost] = useState<HTMLDivElement | null>(null);
  const [advisorDockHost, setAdvisorDockHost] = useState<HTMLDivElement | null>(null);
  const [vfxAdvisorDockHost, setVfxAdvisorDockHost] = useState<HTMLDivElement | null>(null);
  const effectiveAdvisorDockHost = vfxAdvisorDockHost ?? advisorDockHost;
  const [advisorPrevisClipId, setAdvisorPrevisClipId] = useState<string | null>(null);
  const [advisorPrevisRequest,setAdvisorPrevisRequest] = useState<{id:string;clipId:string;episode:number;segment:number;tool?:"scene"|"generative"}|null>(null);
  const voicePrevisReceipt = useRef<{id:string;finish:(opened:boolean,reason?:string)=>void}|null>(null);
  const [advisorAudioRequest, setAdvisorAudioRequest] = useState<{ id: string; clipId: string; scopeId: string } | null>(null);
  const [advisorPreviewSelection, setAdvisorPreviewSelection] = useState<{ clipId: string; requestId?: string } | null>(null);
  const [advisorFocusSection, setAdvisorFocusSection] = useState<"templates" | null>(null);
  const [optimizationComparisonHost, setOptimizationComparisonHost] = useState<HTMLDivElement | null>(null);
  const [advisorQuestionSeed, setAdvisorQuestionSeed] = useState<{ id: string; question: string; projectKey: string; submit?: boolean } | null>(null);
  const [canvasMode, setCanvasMode] = useState<CanvasWorkspaceMode>(() => loadCanvasWorkspaceMode());
  const [workbenchAdvisorStudio, setWorkbenchAdvisorStudio] = useState<ManhuaAdvisorStudioContext | null>(null);
  const [postprodAdvisorStudio, setPostprodAdvisorStudio] = useState<ManhuaAdvisorStudioContext | null>(null);
  const [lastAdvisorSurface, setLastAdvisorSurface] = useState<"workbench" | "postprod">("workbench");
  const reportWorkbenchStudio = useCallback((context: ManhuaAdvisorStudioContext | null) => {
    setWorkbenchAdvisorStudio(context); setLastAdvisorSurface("workbench");
  }, []);
  const reportPostprodStudio = useCallback((context: ManhuaAdvisorStudioContext) => {
    setPostprodAdvisorStudio(context); setLastAdvisorSurface("postprod");
  }, []);
  const advisorStudio = canvasMode === "manhua" && manhuaUiMode === "workbench"
    ? immersiveWorkspaceView === "topic" ? null : immersiveWorkspaceView === "clip_dock"
      ? postprodAdvisorStudio || { tool: "postprod" as const, task: "bgm" as const, episodeIndex: writerFocusEpisode }
      : workbenchAdvisorStudio
    : lastAdvisorSurface === "postprod" ? postprodAdvisorStudio : workbenchAdvisorStudio;
  const [advisorSelection, setAdvisorSelection] = useState<AdvisorSelection | null>(null);
  useEffect(() => {
    if (advisorStudio?.tool !== "previs" && advisorStudio?.tool !== "actionTimeline") setAdvisorPrevisClipId(null);
    setAdvisor3dContext(current => {
      if (advisorStudio?.tool === "world3d") return current?.worldTarget && current.worldTarget.sceneRefId !== advisorStudio.assetId ? undefined : current;
      if (advisorStudio?.tool === "model3d") return current?.worldTarget ? undefined : current;
      return undefined;
    });
  }, [advisorStudio?.tool, advisorStudio?.assetId]);
  /** 工作台上报的缺口／关键帧／3D 状态；工作台未挂载时为 null，顾问按未知处理 */
  const [advisorSignals, setAdvisorSignals] = useState<ManhuaWorkbenchAdvisorSignals | null>(null);
  /** 进阶段主动一条建议；关掉即消失，同阶段本机只弹一次 */
  const [advisorNudge, setAdvisorNudge] = useState<string | null>(null);
  /** 引导终审在工作台内；经典模式继续使用原成片坞。 */
  useEffect(() => {
    if (shouldOpenClipDockForPhase(workflowPhase)) {
      setImmersiveWorkspaceView(manhuaUiMode === "workbench" ? "workbench" : "clip_dock");
    }
  }, [workflowPhase, manhuaUiMode]);

  /**
   * 回到工作台的唯一收口：只有从成片态返回时才把 final 收回 edit；
   * 从题材页返回应保留用户原来的资产/分镜阶段。
   */
  const closeClipDockToWorkbench = useCallback(() => {
    setWorkflowPhase((current) => phaseAfterLeavingClipDock(current));
    setImmersiveWorkspaceView("workbench");
  }, []);

  /** 工厂运行范围：焦点集（默认）或成片坞已勾选集 */
  const [factoryRunScope, setFactoryRunScope] = useState<"focus" | "dock">("focus");
  const [dockSelectedIds, setDockSelectedIds] = useState<Set<string>>(() => new Set());
  const [focusBlockId, setFocusBlockId] = useState<string | null>(() => isMvProject ? initial.blocks.find(b => b.kind === "music")?.id || null : null);
  /** 漫剧工厂画布：默认只看本集静帧/成片，避免文本节点墙 */
  const [manhuaCanvasPresentation, setManhuaCanvasPresentation] = useState<"media" | "image" | "video" | "all">(
    "media",
  );
  const [shotContinuity, setShotContinuity] = useState<ManhuaShotContinuityPrefs>(() =>
    loadManhuaShotContinuityPrefs(),
  );

  const openManhuaFactoryCanvas = useCallback(
    (blockId?: string) => {
      if (blockId) {
        const block = blocks.find((b) => b.id === blockId);
        const presentMedia =
          String(blockId).startsWith("clip-") ||
          String(blockId).startsWith("keyart-") ||
          block?.kind === "image" ||
          block?.kind === "video";
        setManhuaCanvasPresentation(presentMedia ? "media" : "all");
        // 同 id 再点也要重新触发 FreeformCanvas focus effect
        setFocusBlockId(null);
        window.setTimeout(() => setFocusBlockId(blockId), 0);
      }
      // 工作台右栏画布若已收起，点节点时自动展开
      window.setTimeout(() => {
        const openBtn = document.querySelector(
          '[data-manhua-action="open-canvas-dock"]',
        ) as HTMLButtonElement | null;
        openBtn?.click();
      }, 0);
      window.setTimeout(() => {
        const zone = document.getElementById("freeform-canvas-zone");
        // 右栏已挂画布时只聚焦，不展开下方折叠区、不跳出三栏
        if (zone && zone.getClientRects().length > 0) {
          zone.scrollIntoView({ behavior: "smooth", block: "nearest" });
          return;
        }
        const details = document.getElementById(
          "manhua-factory-canvas-details",
        ) as HTMLDetailsElement | null;
        if (details) details.open = true;
        document
          .getElementById("freeform-canvas-zone")
          ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 80);
    },
    [blocks],
  );
  useEffect(() => {
    publishManhuaAdvisorScope(canvasMode === "manhua");
    return () => publishManhuaAdvisorScope(false);
  }, [canvasMode]);
  const [assembleBusy, setAssembleBusy] = useState(false);
  /** 顾问门禁口径与「确认剧本」同一把尺：密度门禁全稿 + 本集可拍表质量 */
  const advisorGate = useMemo(() => {
    if (!writerPack) return { errors: [] as string[], segments: [] as Array<{ intentZh: string; dialogueZh: string; castZh: string }> };
    const density = evaluateWriterPackAssetAndDensity({
      preserveFullSpecs: true, previousCanon: projectBible?.assetCanon,
      charactersMd: writerPack.charactersMd,
      propsMd: writerPack.propsMd,
      locationsMd: writerPack.locationsMd,
      episodes: writerPack.episodes,
      targetSec: writerLayoutProfile.targetSec,
      segmentCount: writerLayoutProfile.segmentCount,
      durationSecPerSegment: writerLayoutProfile.durationSecPerSegment,
      segmentMin: writerLayoutProfile.segmentMin,
      segmentMax: writerLayoutProfile.segmentMax,
    });
    const episode = writerPack.episodes.find((ep) => ep.index === writerFocusEpisode);
    const body = episode?.storyboardNeedsReview ? "" : episode?.body || "";
    const plan = parseManhuaEpisodeSegmentPlanFromMarkdown(body);
    const quality = plan.segments.length ? evaluateManhuaEpisodeSegmentPlanQuality(plan, { mode: "actual" }) : null;
    // 0916 状态变体连续性：受伤后回常态没写恢复 / 请求了人物表没定义的状态 → 进顾问门禁
    const stateIssues = plan.segments.length ? evaluateManhuaStateContinuity(plan.segments, projectBible?.assetCanon?.characters || []).map((i) => i.messageZh) : [];
    return {
      errors: [...density.errors, ...(quality?.issues || []), ...stateIssues],
      segments: plan.segments.map((seg) => ({ intentZh: seg.intentZh, dialogueZh: seg.dialogueZh, castZh: seg.castZh })),
    };
  }, [writerPack, writerLayoutProfile, writerFocusEpisode, projectBible?.assetCanon?.characters]);
  const advisorProject = useMemo(() => buildManhuaAdvisorProject({
    projectId: projectScope?.projectId,
    pack: writerPack,
    bible: projectBible,
    episodeIndex: writerFocusEpisode,
    phase: workflowPhase,
    videoModel: explicitWriterVideoModel,
    writerConfirmed,
    refs: customAssetRefs,
    blocks,
    selection: advisorSelection,
    vfx: currentVfxState ? { scopeKey: vfxScopeKey, episodeIndex: writerFocusEpisode, state: currentVfxState } : undefined,
    activeStudio: advisorStudio,
    gate: advisorGate.errors,
    segments: advisorGate.segments,
    workbenchPlan: advisorSignals ? { episodeIndex: advisorSignals.episodeIndex, segments: advisorSignals.plannedSegments } : undefined,
    assetGap: advisorSignals?.assetGap,
    keyframeBlock: advisorSignals?.keyframeBlock,
    pipeline3d: advisorSignals?.pipeline3d,
    lockedCharacterNames: advisorSignals?.lockedCharacterNames,
    queue: assembleBusy ? "生成中：长片合成与配乐" : factoryBusy ? "生成中：工厂出片" : writerBusy ? "生成中：编剧扩写" : "空闲",
    // 页面没有积分余额查询；不为顾问新增请求
    credits: "未知",
    writerBusy,
    factoryBusy,
    assembleBusy,
  }), [projectScope?.projectId, writerPack, projectBible, writerFocusEpisode, workflowPhase, explicitWriterVideoModel, writerConfirmed, customAssetRefs, blocks, manhuaVfxByScope, vfxScopeKey, advisorSelection, advisorStudio, advisorGate, advisorSignals, assembleBusy, factoryBusy, writerBusy]);
  const advisorPrevisEditing = useMemo(() => {
    if (!advisorPrevisClipId) return {};
    const clip = blocks.find(b => b.id === advisorPrevisClipId && !b.archivedFromPreviousScript);
    try {
      if (!clip?.previsStudio) throw new Error("本段人物基线尚未保存，请从二级工具的动作白模标签打开顾问。");
      if (clip.previsStudio.pending) throw new Error("本段正在渲染，结束后再调整。");
      // 1110 MV 镜头块不属于漫剧分集，不套分集导演卡
      const direction = clip.musicMvShot ? undefined : resolveManhuaDirectionCard(activeDirectionCanon, "storyboard", classifyManhuaDirectionSceneType(clip.prompt || ""), { episodeIndex: writerFocusEpisode, segmentIndex: resolveClipLocalSegmentIndex(clip.id, clip.prompt, writerFocusEpisode) });
      return { target: { ...makeAdvisorPrevisTarget(clip.id, advisorPrevisCurrentStudio(clip, blocks), advisorPreviewSelection?.clipId === clip.id ? advisorPreviewSelection.requestId : undefined), ...(direction ? { directionCardId: direction.card.id, directionCardVersion: direction.card.version } : {}) } };
    } catch (e) { return { issue: e instanceof Error ? maskMediaProviderDetails(e.message) : "本段白模暂不能调整" }; }
  }, [blocks, advisorPrevisClipId, advisorPreviewSelection, activeDirectionCanon, writerFocusEpisode, activePilotVideoModel, explicitWriterVideoModel, customAssetRefs]);
  function advisorPrevisCurrentStudio(clip: CanvasBlock, currentBlocks: CanvasBlock[] = blocksRef.current): import("@shared/manhuaPrevis").ManhuaPrevisStudio {
    const studio = clip.previsStudio;
    if (!studio) throw new Error("本段白模不存在，请重新打开顾问");
    let advisorShotSource = studio.advisorShotSource;
    // 1110 MV 镜头块：分镜来源即 MV 端写在块上的逐窗节拍（buildMvShotPrevisShotSource），不按漫剧分集重解析
    if (clip.musicMvShot && !advisorShotSource) throw new Error("本镜尚无逐窗节拍来源，请回 MV 镜头重新生成白模参考");
    if (advisorShotSource && !clip.musicMvShot) {
      const episode = getBlockEpisodeIndex(clip) ?? writerFocusEpisode;
      const videoModel = resolveManhuaEpisodeClipVideoModel(currentBlocks, episode, explicitWriterVideoModel || undefined);
      const segmentIndex = resolveClipLocalSegmentIndex(clip.id, clip.prompt, episode);
      const source = resolveShotsForEpisodeKeyartsResult(currentBlocks, episode);
      if (source.isFallback || source.sourceErrors.length) throw new Error(source.sourceErrors.join("；") || "当前原稿尚无真实分镜，未使用默认示例");
      const segment = groupShotsIntoSegments(source.shots, { videoModel }).find(row => row.index === segmentIndex);
      if (!segment) throw new Error("当前原稿已找不到本段分镜，请重新选择；未使用旧来源");
      advisorShotSource = buildAdvisorPrevisShotSource(clip.id, segment.shots.map(shot => ({ index: shot.index,
        durationSec: shot.durationSec, actionZh: shot.actionZh, cameraZh: shot.cameraZh,
        dialogueZh: shot.dialogueSuppressed ? "无对白" : shot.dialogueZh, soundZh: shot.soundZh })));
    }
    return { ...studio, ...(advisorShotSource ? { advisorShotSource } : {}),
      spec: withRiggedModelSourceAssetRefs(studio.spec, customAssetRefs.map(ref => {
        const source = resolveManhuaRigSource(ref, customAssetRefs).source;
        return { id: ref.id, model: source ? { taskId: source.model.taskId, assetRef: source.refId } : undefined };
      })),
    };
  }
  const advisorPrevisClip = blocks.find(b => b.id === advisorPrevisClipId && !b.archivedFromPreviousScript);
  const checkAdvisorPrevisReady = (candidate?: AdvisorPrevisCandidate) => {
    const clip = blocksRef.current.find(b => b.id === (candidate?.target.clipId || advisorPrevisClipId));
    // 1110：MV 镜头块白模对普通登录用户开放；其他白模/3D 仍按 canUseManhua3d
    if (!canUseAdvisorPrevisFor({ canUseManhua3d, userId: user?.id, clip }) || factoryBusy) return "当前不能生成白模，请等待正在进行的制作结束。";
    try { return checkManhuaAdvisorPrevisLaunch(clip?.previsStudio ? { ...clip, previsStudio: advisorPrevisCurrentStudio(clip) } : clip, candidate); }
    catch (e) { return e instanceof Error ? e.message : "当前分镜无法读取，未使用旧来源"; }
  };
  const prepareAdvisorPrevis = (candidate: AdvisorPrevisCandidate): AdvisorPrevisTrial => {
    const clip = blocksRef.current.find(b => b.id === candidate.target.clipId && !b.archivedFromPreviousScript);
    if (!canUseAdvisorPrevisFor({ canUseManhua3d, userId: user?.id, clip }) || factoryBusy) throw new Error("当前不能提交白模试看。");
    if (!clip?.previsStudio) throw new Error("本段白模不存在，未提交。");
    if (clip.status === "running" || clip.videoTaskStatus === "queued") throw new Error("本段仍在制作，请等待结束。");
    const trial = prepareAdvisorPrevisTrial(clip.id, advisorPrevisCurrentStudio(clip), candidate);
    trial.request.quality = "draft";
    if (clip.previsStudio.audioEnabled === true) trial.request.audio = buildManhuaPrevisAudio(clip.audioStudio, trial.request.spec, clip.previsStudio.audioStartSec ?? 0, clip.previsStudio.loopBgm ?? false);
    return trial;
  };
  const applyAdvisorPrevis = (trial: AdvisorPrevisTrial, receipt: AdvisorPrevisReceipt): boolean => {
    const candidate = trial.candidate;
    try {
      const current = blocksRef.current;
      const clip = current.find(b => b.id === candidate.target.clipId && !b.archivedFromPreviousScript);
      if (!canUseAdvisorPrevisFor({ canUseManhua3d, userId: user?.id, clip }) || factoryBusy) throw new Error("当前无法修改白模，请等待正在进行的制作结束。");
      if (!clip?.previsStudio) throw new Error("本段白模已不存在，未应用。");
      if (clip.status === "running" || clip.videoTaskStatus === "queued") throw new Error("本段视频正在处理，暂不能修改。");
      const currentAudio = clip.previsStudio.audioEnabled === true
        ? buildManhuaPrevisAudio(clip.audioStudio, trial.request.spec, clip.previsStudio.audioStartSec ?? 0, clip.previsStudio.loopBgm ?? false) : undefined;
      if (JSON.stringify(currentAudio) !== JSON.stringify(trial.request.audio)) throw new Error("音轨或秒窗已变化，请按当前声音重新试看后再应用；旧视频保留。");
      const previsStudio = adoptAdvisorPrevisTrial(clip.id, advisorPrevisCurrentStudio(clip), trial, receipt);
      const next = current.map(b => b === clip ? (clip.musicMvShot ? adoptMvShotAdvisorPrevisReference({ ...b, previsStudio }) : { ...b, previsStudio }) : b);
      if (!saveCanvasState(next, edges)) throw new Error("配置保存失败，原白模未改动。");
      blocksRef.current = next;
      setBlocks(next);
      toast.success(clip.musicMvShot ? "已按你的确认采用这版白模为本镜动作参考，原参考已保留在历史中。" : "已按你的确认应用这版试看，原配置已保留；可回白模工作台继续审片。");
      return true;
    } catch (e) { toast.error(e instanceof Error ? maskMediaProviderDetails(e.message) : "未能应用建议"); return false; }
  };
  const advisorTopIssue = useMemo(() => pickManhuaAdvisorTopIssue(advisorProject.issues, workflowPhase), [advisorProject.issues, workflowPhase]);
  const advisorNeedsAttention = useMemo(() => new Set([
    ...advisorProject.issues.map(issue => issue.id),
    ...(advisorProject.generationSteps || []).flatMap(step => step.problems.map(problem => problem.id)),
  ]).size, [advisorProject]);
  const locateAdvisorIssue = useCallback((issue: AdvisorIssue) => {
    setWorkflowPhase(issue.phase);
    setManhuaUiMode("workbench");
    setImmersiveWorkspaceView(issue.phase === "outline" ? "topic" : "workbench");
    window.setTimeout(() => {
      document.querySelector(issue.phase === "outline" ? "#manhua-factory-zone" : "#manhua-workbench-zone")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }, []);
  /** 进入新阶段：面板没开就弹一条；只读本地状态，不发起付费问答 */
  useEffect(() => {
    if (canvasMode !== "manhua" || advisorOpen) return;
    const text = pickManhuaAdvisorPhaseNudge({ phase: workflowPhase, issues: advisorProject.issues, recommend3d: advisorProject.recommend3d });
    if (!text) return;
    if (!claimManhuaAdvisorNudgeOnce(() => window.sessionStorage, workflowPhase)) return;
    setAdvisorNudge(text);
    // 只在阶段切换那一刻取一次快照；issues 后续变化不重复弹
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowPhase, canvasMode]);
  /**
   * 成片地址从**画布节点**派生，不再只活在 React state 里。
   *
   * 原来是 useState：刷新后恒为 null，已经合成好的成片会被第五格判成「未完成」。
   * 成片节点本来就落在画布上（final-eXX），照着真实产物读才是可信口径。
   */
  const finalAssembleVideoUrl = useMemo(
    () => resolveFinalVideoUrlFromBlocks(blocks, writerFocusEpisode),
    [blocks, writerFocusEpisode],
  );
  const finalAssembleBlock = useMemo(() => {
    const finalId = `final-e${String(writerFocusEpisode).padStart(2, "0")}`;
    return blocks.find((block) => block.id === finalId) || null;
  }, [blocks, writerFocusEpisode]);
  /**
   * 终审亮着的这条长片，是不是当前这批段成片合的（对照图 08：避免未验即完成）。
   * 判不出来时如实说「无法核对」，不谎报通过也不谎报失效；旧片一律不删。
   */
  /** 画布上此刻选中的节点（对照图 02：侧栏显示所选镜头）。只读身份，不接管选中。 */
  const [canvasSelectedBlockId, setCanvasSelectedBlockId] = useState<string | null>(null);
  const finalCutStale = useMemo(() => {
    if (!finalAssembleBlock?.outputUrl || !finalAssembleVideoUrl) {
      return { stale: false, reasonZh: "", verified: false };
    }
    const identity = findManhuaFinalVideoVersionIdentity(finalAssembleBlock, finalAssembleVideoUrl);
    const pieces = queuedManhuaClipBlocks(
      blocks,
      writerFocusEpisode,
      resolveManhuaEpisodeClipVideoModel(blocks, writerFocusEpisode, explicitWriterVideoModel || undefined),
    )
      .filter((block) => (getBlockEpisodeIndex(block) ?? 1) === writerFocusEpisode)
      .map((block) => ({
        blockId: block.id,
        episodeIndex: writerFocusEpisode,
        segmentIndex: resolveClipLocalSegmentIndex(block.id, block.prompt, writerFocusEpisode),
        clipUrl: String(block.outputUrl || "").trim(),
        trimInSec: block.manhuaEditTrim?.inSec,
        trimOutSec: block.manhuaEditTrim?.outSec,
        shotPieces: block.manhuaEditTrim?.shotPieces,
      }));
    const currentSourceKey = manhuaFinalCutSourceKey(pieces, manhuaEditTransitionOf(editTransitionByEpisode, writerFocusEpisode));
    return { ...manhuaFinalCutStaleOf({
      versionSourceKey: identity?.sourceKey,
      currentSourceKey,
      currentCount: pieces.filter((piece) => piece.clipUrl).length,
    }), verified: Boolean(identity?.sourceKey && currentSourceKey && identity.sourceKey === currentSourceKey) };
  }, [
    blocks,
    writerFocusEpisode,
    explicitWriterVideoModel,
    finalAssembleBlock,
    finalAssembleVideoUrl,
    editTransitionByEpisode,
  ]);
  const finalVideoVersions = useMemo(
    () => ({
      activeUrl: finalAssembleBlock?.outputUrl,
      urls: listManhuaFinalVideoVersions(finalAssembleBlock),
    }),
    [finalAssembleBlock],
  );
  const abortRef = useRef<AbortController | null>(null);
  const finalSubtitleTimeline = normalizeManhuaRenderedSubtitle(
    findManhuaFinalVideoVersionIdentity(finalAssembleBlock, finalAssembleVideoUrl)?.subtitleTimeline,
  );
  const chargeWorkflowStepMutation = trpc.workflow.chargeStep.useMutation();
  /** 0902 烧字总装：剪辑台字幕轨 → queuePostProd burn_subtitle → 轮询取新片 */
  const refreshAdvisorKnowledgeMutation = trpc.mvAnalysis.refreshAdvisorKnowledge.useMutation();
  const queueBurnSubtitleMutation = trpc.mvAnalysis.queuePostProd.useMutation();
  const trpcUtils = trpc.useUtils();
  const burnSubtitleTaskGateRef = useRef(createManhuaSubtitleTaskGate());
  const burnSubtitleRefreshDoneRef = useRef<Set<string>>(new Set());
  const getSignedUrlMutation = trpc.mvAnalysis.getVideoUploadSignedUrl.useMutation();
  const submitManhua3dMutation = trpc.manhua3d.submit.useMutation();
  const retryManhua3dMutation = trpc.manhua3d.retry.useMutation();
  const importExistingManhua3dMutation = trpc.manhua3d.importExisting.useMutation();
  const manhua3dPollInFlightRef = useRef<Set<string>>(new Set());
  const manhua3dReadyRefreshRef = useRef<Set<string>>(new Set());
  const manhua3dOperationGuard = useRef(createManhua3dOperationGuard());
  const [asset3dBusyIds, setAsset3dBusyIds] = useState<string[]>([]);
  const applyManhua3dTaskView = useCallback((
    task: Manhua3dTaskViewLike,
    expectedTaskId: string | null = task.taskId,
  ) => {
    setCustomAssetRefs((prev) =>
      normalizeManhuaCustomAssetRefs(
        applyManhua3dBinding(prev, task.assetRef, toManhuaAsset3dRef(task), expectedTaskId),
      ),
    );
  }, []);
  const pollManhua3dTask = useCallback(
    async (taskId: string) => {
      if (manhua3dPollInFlightRef.current.has(taskId)) return;
      manhua3dPollInFlightRef.current.add(taskId);
      try {
        for (let attempt = 0; attempt < 225; attempt += 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 8_000));
          const task = await trpcUtils.manhua3d.getStatus.fetch({ taskId });
          applyManhua3dTaskView(task);
          if (task.status === "succeeded") {
            toast.success("3D 参考已建立，可在人物卡中旋转查看");
            return;
          }
          if (task.status === "failed" || task.status === "reconcile_manual") {
            toast.error(maskMediaProviderDetails(task.errorZh) || "3D 参考未能完成，请查看人物卡状态");
            return;
          }
        }
        toast.message("3D 参考仍在建立，可稍后回到人物卡继续查看");
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "3D 参考状态读取失败");
      } finally {
        manhua3dPollInFlightRef.current.delete(taskId);
      }
    },
    [applyManhua3dTaskView, trpcUtils],
  );
  const generateManhua3dAsset = useCallback(
    async (assetRefId: string, onReceipt?: (value: {taskId:string;status:string}) => void) => {
      const ref = customAssetRefs.find((item) => item.id === assetRefId);
      if (!ref) {
        toast.error("人物参考图不存在");
        return;
      }
      const eligibility = evaluateManhuaAsset3dEligibility(ref);
      if (!eligibility.eligible) {
        toast.error(eligibility.reasonZh || "当前人物参考图不能建立 3D 参考");
        return;
      }
      const currentModel3d = eligibility.currentModel3d;
      if (currentModel3d?.status === "succeeded") {
        // 预览地址失效只续签已保存模型，不能再次进入建模计费链。
        try {
          const task = await trpcUtils.manhua3d.getStatus.fetch({ taskId: currentModel3d.taskId });
          applyManhua3dTaskView(task); onReceipt?.(task);
          if (!task.glbUrl) toast.message("3D 文件已保存，预览地址暂不可用，请稍后重新获取");
        } catch {
          toast.error("3D 预览读取失败，已保存的模型不会重新生成");
        }
        return;
      }
      if (currentModel3d?.status === "queued" || currentModel3d?.status === "running") {
        onReceipt?.(currentModel3d); void pollManhua3dTask(currentModel3d.taskId);
        return;
      }
      if (currentModel3d?.status === "reconcile_manual") {
        // Reconcile can be the persisted pre-POST guard. Read the original task;
        // never retry creation just because the draft still contains that guard.
        try {
          const task = await trpcUtils.manhua3d.getStatus.fetch({ taskId: currentModel3d.taskId });
          applyManhua3dTaskView(task); onReceipt?.(task);
          if (task.status === "queued" || task.status === "running") void pollManhua3dTask(task.taskId);
          else if (task.status === "reconcile_manual") toast.message("任务结果仍待核对，为避免重复计费不会再次提交");
        } catch {
          toast.error("3D 状态读取失败，原任务保留，不会重新建模");
        }
        return;
      }
      const isRetry = currentModel3d?.status === "failed";
      // 重试价按原任务实际模式（单图 / 多视角·精细几何）由服务端报价，确认框只显示这一个数（真源 shared/manhua3dPricing）
      let retryCredits = 0;
      if (isRetry) {
        try {
          retryCredits = (await trpcUtils.manhua3d.retryQuote.fetch({ taskId: currentModel3d.taskId })).credits;
        } catch {
          toast.error("本次重试所需积分读取失败，未提交建模，请稍后再试");
          return;
        }
      }
      if (
        !window.confirm(
          isRetry
            ? `将重新建立当前人物的 3D 参考。重试会调用外部生成服务并产生实际调用成本，本次扣 ${retryCredits} 积分（管理者免扣），明确失败自动退回；原人物图不会被替换。确认继续？`
            : `将以当前人物正面图建立可旋转的 3D 参考。此操作会调用外部生成服务并产生实际调用成本，本次扣 ${MANHUA_3D_STANDARD_BUILD_CREDITS} 积分（管理者免扣），明确失败自动退回；3D 不会成为默认出片门禁。确认继续？`,
        )
      ) {
        return;
      }
      const operationToken = manhua3dOperationGuard.current.begin(assetRefId);
      if (!operationToken) return;
      setAsset3dBusyIds(manhua3dOperationGuard.current.assetIds());
      try {
        const task = isRetry
          ? await retryManhua3dMutation.mutateAsync({ taskId: currentModel3d.taskId })
          : await submitManhua3dMutation.mutateAsync({
              assetRef: ref.id,
              sourceVersion: eligibility.sourceVersion,
              sourceImageUrl: ref.url,
            });
        applyManhua3dTaskView(task, ref.model3d?.taskId || null); onReceipt?.(task);
        if (task.status === "queued" || task.status === "running") {
          toast.message("3D 参考已开始建立，完成后会回到当前人物卡");
          void pollManhua3dTask(task.taskId);
        } else if (task.status === "succeeded") {
          toast.success("3D 参考已建立");
        } else {
          toast.error(maskMediaProviderDetails(task.errorZh) || "3D 参考任务未能启动");
        }
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "3D 参考任务提交失败");
      } finally {
        manhua3dOperationGuard.current.end(assetRefId, operationToken);
        setAsset3dBusyIds(manhua3dOperationGuard.current.assetIds());
      }
    },
    [
      applyManhua3dTaskView,
      customAssetRefs,
      pollManhua3dTask,
      retryManhua3dMutation,
      submitManhua3dMutation,
      trpcUtils,
    ],
  );
  const importExistingManhua3dAsset = useCallback(
    async (assetRefId: string, file: File) => {
      const ref = customAssetRefs.find(item => item.id === assetRefId);
      if (!ref) {
        toast.error("人物参考图不存在");
        return;
      }
      const eligibility = evaluateManhuaAsset3dEligibility(ref);
      if (!eligibility.eligible) {
        toast.error(eligibility.reasonZh || "当前人物参考图不能导入 3D 参考");
        return;
      }
      if (
        eligibility.currentModel3d?.status === "queued" ||
        eligibility.currentModel3d?.status === "running" ||
        eligibility.currentModel3d?.status === "reconcile_manual"
      ) {
        toast.error("当前 3D 任务尚未结束，不能覆盖导入");
        return;
      }
      if (
        eligibility.currentModel3d?.status === "succeeded" &&
        !window.confirm("将替换当前人物的 3D 辅助参考；原人物图和原 GLB 文件不会删除。确认继续？")
      ) {
        return;
      }
      const operationToken = manhua3dOperationGuard.current.begin(assetRefId);
      if (!operationToken) return;
      setAsset3dBusyIds(manhua3dOperationGuard.current.assetIds());
      try {
        await assertValidManhuaGlbFile(file);
        const signed = await getSignedUrlMutation.mutateAsync({
          fileName: file.name,
          mimeType: "model/gltf-binary",
        });
        await uploadFileToSignedUrl({
          file,
          uploadUrl: signed.uploadUrl,
          contentType: "model/gltf-binary",
          headers: signed.requiredHeaders,
        });
        const task = await importExistingManhua3dMutation.mutateAsync({
          assetRef: ref.id,
          sourceVersion: eligibility.sourceVersion,
          sourceImageUrl: ref.url,
          glbGcsUri: signed.gcsUri,
        });
        applyManhua3dTaskView(task, ref.model3d?.taskId || null);
        toast.success("已有 GLB 已绑定到当前人物，可旋转查看");
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "GLB 导入失败");
      } finally {
        manhua3dOperationGuard.current.end(assetRefId, operationToken);
        setAsset3dBusyIds(manhua3dOperationGuard.current.assetIds());
      }
    },
    [
      applyManhua3dTaskView,
      customAssetRefs,
      getSignedUrlMutation,
      importExistingManhua3dMutation,
    ],
  );
  const submitManhua3dMultiviewMutation = trpc.manhua3d.submitMultiview.useMutation();
  /**
   * 0916 PR-7 多视角：用当前定妆图改出前/左/后/右白底视角图（走既有 canvas_gpt_image2 付费管线，
   * 每张一单、瞬时错误重试一次），逐张落进 ref.multiviewDraft，刷新不丢；不提交建模。
   */
  const generateManhua3dMultiviewViews = useCallback(
    async (assetRefId: string, views?: ManhuaMultiviewView[]) => {
      const ref = customAssetRefs.find((item) => item.id === assetRefId);
      if (!ref) {
        toast.error("人物参考图不存在");
        return;
      }
      const eligibility = evaluateManhuaAsset3dEligibility(ref);
      if (!eligibility.eligible) {
        toast.error(eligibility.reasonZh || "当前人物参考图不能出四视角");
        return;
      }
      if (!user?.id) {
        toast.error("请先登录后再出图");
        return;
      }
      const targets = views?.length ? views : [...MANHUA_MULTIVIEW_VIEWS];
      // 2026-12-21：原定妆图已是干净白底 → 正面直接沿用原图（不改图、不计费）；检测不了或不是白底 → 照旧改出正面。
      // 对已有正面单独点「重出这张」时不检测，按用户意思付费重出。
      const draft = ref.multiviewDraft;
      const hasCurrentFront = Boolean(
        draft &&
          manhuaSourceVersionIdentity(draft.sourceVersion) === manhuaSourceVersionIdentity(eligibility.sourceVersion) &&
          draft.views.some((v) => v.view === "front"),
      );
      const frontSource = shouldTryReuseOriginalFront({ targets, explicitViews: Boolean(views?.length), hasCurrentFront })
        ? decideManhuaMultiviewFrontSource(await detectManhuaPlainWhiteBackground(ref.url))
        : "generate";
      const paidTargets = manhuaMultiviewPaidTargets(targets, frontSource);
      const reuseFront = frontSource === "reuse_original" && targets.includes("front");
      const labels = paidTargets.map((v) => MANHUA_MULTIVIEW_VIEW_LABEL_ZH[v]).join("、");
      if (
        paidTargets.length &&
        !window.confirm(
          `将用「${ref.labelZh || "这张人物图"}」当前定妆图改出 ${paidTargets.length} 张白底视角图（${labels}），每张按改图计费，共 ${paidTargets.length} 次改图${reuseFront ? "；原图已是白底，正面直接沿用原图，不另改图、不计费" : ""}；原图不变，出完先过目再决定是否建模。确认继续？`,
        )
      ) {
        return;
      }
      const operationToken = manhua3dOperationGuard.current.begin(assetRefId);
      if (!operationToken) return;
      setAsset3dBusyIds(manhua3dOperationGuard.current.assetIds());
      const failed: string[] = [];
      let produced = 0;
      try {
        if (reuseFront) {
          const item = originalFrontDraftView({ url: ref.url, gcsUri: ref.gcsUri });
          produced += 1;
          setCustomAssetRefs((prev) =>
            normalizeManhuaCustomAssetRefs(
              prev.map((r) =>
                r.id === assetRefId
                  ? { ...r, multiviewDraft: mergeManhuaMultiviewDraft(r.multiviewDraft, eligibility.sourceVersion, item) }
                  : r,
              ),
            ),
          );
        }
        for (const view of paidTargets) {
          const prompt = buildManhuaMultiviewPrompt(view, ref.labelZh);
          let url = "";
          for (let attempt = 0; attempt < 2 && !url; attempt += 1) {
            try {
              url = await runGptImage2(prompt, "9:16", {
                refImageUrl: ref.url,
                imageLane: "asset",
                userId: String(user.id),
              });
            } catch (error) {
              // 0916 探针：官方改图偶发 520，同一视角只重试一次；两次都失败留给用户按「补出这张」。
              // 1472 R3：建单/轮询的网络类错误（job 可能已建成并计费）不自动重试，否则可能二次扣费；只对上游明确失败重试。
              const message = error instanceof Error ? error.message : "出图失败";
              // 1472 R4：只拦「轮询超时 / Timeout / Abort」这类任务多半还在 worker 里跑的情形；
              // 520 与普通网络错误（建单未成、无计费）仍按原口径重试一次。
              const uncertain = /轮询已等待|timeout|timed out|超时|abort/i.test(message);
              if (uncertain) {
                failed.push(`${MANHUA_MULTIVIEW_VIEW_LABEL_ZH[view]}（${message}；结果不确定，可能已计费，请先核对积分再「补出这张」）`);
                break;
              }
              if (attempt === 1) failed.push(`${MANHUA_MULTIVIEW_VIEW_LABEL_ZH[view]}（${message}）`);
            }
          }
          if (!url) continue;
          const item: ManhuaMultiviewDraftView = {
            view,
            url,
            ...(gsUriFromSignedGcsUrl(url) ? { gcsUri: gsUriFromSignedGcsUrl(url) } : {}),
            createdAt: Date.now(),
          };
          produced += 1;
          setCustomAssetRefs((prev) =>
            normalizeManhuaCustomAssetRefs(
              prev.map((r) =>
                r.id === assetRefId
                  ? { ...r, multiviewDraft: mergeManhuaMultiviewDraft(r.multiviewDraft, eligibility.sourceVersion, item) }
                  : r,
              ),
            ),
          );
        }
        if (failed.length) toast.error(`${failed.length} 张视角图未出：${failed.join("；")}；其余已保存，可单张补出`);
        else if (produced) toast.success(`已出 ${produced} 张视角图${reuseFront ? "（正面沿用原图）" : ""}，过目后再提交多视角建模`);
      } finally {
        manhua3dOperationGuard.current.end(assetRefId, operationToken);
        setAsset3dBusyIds(manhua3dOperationGuard.current.assetIds());
      }
    },
    [customAssetRefs, user?.id],
  );
  /** 0916 PR-7：四视角草稿 → Tripo H3.5 multiview-to-3d（2026-12-21 起；服务端按 gs:// 重签；幂等按视角版本） */
  const submitManhua3dMultiview = useCallback(
    async (assetRefId: string, onReceipt?: (value:{taskId:string;status:string})=>void) => {
      const ref = customAssetRefs.find((item) => item.id === assetRefId);
      if (!ref) {
        toast.error("人物参考图不存在");
        return;
      }
      const eligibility = evaluateManhuaAsset3dEligibility(ref);
      if (!eligibility.eligible) {
        toast.error(eligibility.reasonZh || "当前人物参考图不能建立 3D 参考");
        return;
      }
      const currentModel3d = eligibility.currentModel3d;
      if (currentModel3d?.status === "queued" || currentModel3d?.status === "running") {
        void pollManhua3dTask(currentModel3d.taskId);
        return;
      }
      if (currentModel3d?.status === "reconcile_manual") {
        toast.message("任务结果仍待核对，为避免重复计费不会再次提交");
        return;
      }
      const readiness = evaluateManhuaMultiviewReadiness(ref.multiviewDraft, eligibility.sourceVersion);
      if (!readiness.ready) {
        toast.error(readiness.reasonZh);
        return;
      }
      if (
        !window.confirm(
          `将用 ${readiness.views.length} 张视角图提交多视角建模（精细档，通常需数分钟）。此操作会调用外部生成服务并产生实际调用成本：视角图已在出图时按改图另行扣积分，本次建模再扣 ${MANHUA_3D_DETAILED_BUILD_CREDITS} 积分（管理者免扣），明确失败自动退回；${currentModel3d?.status === "succeeded" ? "人物卡将改用新模型；旧模型文件与其任务记录原样保留、不会被覆盖；已按旧模型做的绑骨/白模配置需按新模型重绑。" : "原人物图不会被替换。"}确认继续？`,
        )
      ) {
        return;
      }
      const operationToken = manhua3dOperationGuard.current.begin(assetRefId);
      if (!operationToken) return;
      setAsset3dBusyIds(manhua3dOperationGuard.current.assetIds());
      try {
        const allHaveGs = readiness.views.every((v) => Boolean(v.gcsUri));
        const task = await submitManhua3dMultiviewMutation.mutateAsync({
          assetRef: ref.id,
          sourceVersion: eligibility.sourceVersion,
          sourceImageUrl: ref.url,
          multiviewImageUrls: readiness.views.map((v) => v.url),
          ...(allHaveGs ? { multiviewImageGcsUris: readiness.views.map((v) => v.gcsUri as string) } : {}),
          multiviewVersion: readiness.version,
          // 2026-12-21 探针（runId 20261221082539-1c56f2cc）：detailed 贴图回来是 3 张 4096²（约 5030 万像素），
          // 超过白模预演总像素上限 3355 万会被拒；改用 detailed 几何 + standard 贴图（3 张 2048²）。新提交 taskId 随之改变（B2：选项不同即不同任务）。
          options: { geometryQuality: "detailed", textureQuality: "standard" },
        });
        applyManhua3dTaskView(task, ref.model3d?.taskId || null);onReceipt?.(task);
        if (task.status === "queued" || task.status === "running") {
          toast.message("多视角 3D 参考已开始建立，完成后回到人物卡查看");
          void pollManhua3dTask(task.taskId);
        } else if (task.status === "succeeded") {
          toast.success("多视角 3D 参考已建立");
        } else {
          toast.error(maskMediaProviderDetails(task.errorZh) || "多视角 3D 任务未能启动");
        }
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "多视角 3D 任务提交失败");
      } finally {
        manhua3dOperationGuard.current.end(assetRefId, operationToken);
        setAsset3dBusyIds(manhua3dOperationGuard.current.assetIds());
      }
    },
    [applyManhua3dTaskView, customAssetRefs, pollManhua3dTask, submitManhua3dMultiviewMutation],
  );
  /* ---------------- 0916 PR-8 场景 3D 世界（Marble）：与人物 3D 同一套守卫/轮询纪律 ---------------- */
  const submitManhuaWorldMutation = trpc.manhuaWorld.submit.useMutation();
  const retryManhuaWorldMutation = trpc.manhuaWorld.retry.useMutation();
  const removeManhuaWorldMutation = trpc.manhuaWorld.remove.useMutation();
  const manhuaWorldPollInFlightRef = useRef<Set<string>>(new Set());
  const manhuaWorldOperationGuard = useRef(createManhua3dOperationGuard());
  const [sceneWorldBusyIds, setSceneWorldBusyIds] = useState<string[]>([]);
  const applyManhuaWorldTaskView = useCallback(
    (task: Parameters<typeof toManhuaWorld3dRef>[0], expectedTaskId: string | null) => {
      setCustomAssetRefs((prev) =>
        normalizeManhuaCustomAssetRefs(
          prev.map((r) => {
            if (r.id !== task.sceneRef) return r;
            // 只在仍指向预期任务（或尚无任务且这是首次提交）时写入，避免换图/删除后旧轮询把结果盖回来。
            // 1472 R1：轮询回写（expectedTaskId === task.taskId）时若节点已没有 world3d（用户已删除），不得把旧任务写回去。
            if (expectedTaskId && !r.world3d && expectedTaskId === task.taskId) return r;
            if (expectedTaskId && r.world3d?.taskId && r.world3d.taskId !== expectedTaskId && r.world3d.taskId !== task.taskId) return r;
            return { ...r, world3d: toManhuaWorld3dRef(task) };
          }),
        ),
      );
    },
    [],
  );
  const pollManhuaWorldTask = useCallback(
    async (taskId: string) => {
      if (manhuaWorldPollInFlightRef.current.has(taskId)) return;
      manhuaWorldPollInFlightRef.current.add(taskId);
      try {
        for (let attempt = 0; attempt < 240; attempt += 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 10_000));
          const task = await trpcUtils.manhuaWorld.getStatus.fetch({ taskId });
          applyManhuaWorldTaskView(task, taskId);
          if (task.status === "succeeded") {
            toast.success(`「${task.displayName}」3D 世界已就绪，可在 3D 场景工作台预览`);
            return;
          }
          if (task.status === "failed" || task.status === "reconcile_manual") {
            toast.error(maskMediaProviderDetails(task.errorZh) || "3D 世界未能完成，请查看 3D 场景工作台");
            return;
          }
        }
        toast.message("已等待 40 分钟仍未完成；服务端会把超时任务转为人工核对，请回 3D 场景工作台查看最终状态");
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "3D 世界状态读取失败");
      } finally {
        manhuaWorldPollInFlightRef.current.delete(taskId);
      }
    },
    [applyManhuaWorldTaskView, trpcUtils],
  );
  const generateSceneWorld = useCallback(
    async (sceneRefId: string, options: ManhuaWorldGenerateOptions, onReceipt?: (value: {taskId:string;status:string}) => void) => {
      const ref = customAssetRefs.find((item) => item.id === sceneRefId);
      if (!ref) {
        toast.error("场景参考图不存在");
        return;
      }
      const eligibility = evaluateManhuaWorld3dEligibility(ref);
      if (!eligibility.eligible) {
        toast.error(eligibility.reasonZh || "当前场景参考图不能生成 3D 世界");
        return;
      }
      const current = eligibility.currentWorld3d;
      if (current?.status === "queued" || current?.status === "running") {
        onReceipt?.({taskId:current.taskId,status:current.status});
        void pollManhuaWorldTask(current.taskId);
        return;
      }
      if (current?.status === "reconcile_manual") {
        toast.message("任务结果仍待核对，为避免重复计费不会再次提交");
        return;
      }
      if (
        !window.confirm(
          `将用「${ref.labelZh || "这张场景图"}」生成可旋转的 3D 场景，预计数分钟至半小时（视空间品质而定）。此操作会产生实际生成费用；原场景图会保留。确认继续？`,
        )
      ) {
        return;
      }
      const token = manhuaWorldOperationGuard.current.begin(sceneRefId);
      if (!token) return;
      setSceneWorldBusyIds(manhuaWorldOperationGuard.current.assetIds());
      try {
        const textPrompt = options.textPrompt.trim();
        const task = await submitManhuaWorldMutation.mutateAsync({
          sceneRef: ref.id,
          sourceVersion: eligibility.sourceVersion,
          sourceImageUrl: ref.url,
          ...(ref.gcsUri ? { sourceImageGcsUri: ref.gcsUri } : {}),
          displayName: ref.labelZh || ref.id,
          model: options.model,
          prompt: { type: "image", isPano: "auto", ...(textPrompt ? { textPrompt } : {}) },
        });
        applyManhuaWorldTaskView(task, ref.world3d?.taskId || null);
        onReceipt?.({taskId:task.taskId,status:task.status});
        if (task.status === "queued" || task.status === "running") {
          toast.message("3D 世界已开始生成，完成后回到 3D 场景工作台查看");
          void pollManhuaWorldTask(task.taskId);
        } else if (task.status === "succeeded") {
          toast.success("3D 世界已就绪");
        } else {
          toast.error(maskMediaProviderDetails(task.errorZh) || "3D 世界任务未能启动");
        }
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "3D 世界任务提交失败");
        throw error;
      } finally {
        manhuaWorldOperationGuard.current.end(sceneRefId, token);
        setSceneWorldBusyIds(manhuaWorldOperationGuard.current.assetIds());
      }
    },
    [applyManhuaWorldTaskView, customAssetRefs, pollManhuaWorldTask, submitManhuaWorldMutation],
  );
  const retrySceneWorld = useCallback(
    async (sceneRefId: string, onReceipt?: (value: {taskId:string;status:string}) => void) => {
      const ref = customAssetRefs.find((item) => item.id === sceneRefId);
      const current = ref ? evaluateManhuaWorld3dEligibility(ref).currentWorld3d : undefined;
      if (!ref || current?.status !== "failed") {
        toast.error("只有明确失败的 3D 世界任务可以重试");
        return;
      }
      if (!window.confirm("将重新生成这个场景的 3D 世界，会再次产生外部调用成本。确认继续？")) return;
      const token = manhuaWorldOperationGuard.current.begin(sceneRefId);
      if (!token) return;
      setSceneWorldBusyIds(manhuaWorldOperationGuard.current.assetIds());
      try {
        const task = await retryManhuaWorldMutation.mutateAsync({ taskId: current.taskId });
        applyManhuaWorldTaskView(task, current.taskId);
        onReceipt?.({taskId:task.taskId,status:task.status});
        if (task.status === "queued" || task.status === "running") void pollManhuaWorldTask(task.taskId);
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "3D 世界重试失败");
      } finally {
        manhuaWorldOperationGuard.current.end(sceneRefId, token);
        setSceneWorldBusyIds(manhuaWorldOperationGuard.current.assetIds());
      }
    },
    [applyManhuaWorldTaskView, customAssetRefs, pollManhuaWorldTask, retryManhuaWorldMutation],
  );
  const removeSceneWorld = useCallback(
    async (sceneRefId: string) => {
      const ref = customAssetRefs.find((item) => item.id === sceneRefId);
      const current = ref?.world3d;
      if (!ref || !current) return;
      if (!window.confirm("将从当前项目移除这个 3D 场景。已导出的图片会保留，但镜头中已采用的视角可能需要重新确认。确认继续？")) return;
      const token = manhuaWorldOperationGuard.current.begin(sceneRefId);
      if (!token) return;
      setSceneWorldBusyIds(manhuaWorldOperationGuard.current.assetIds());
      try {
        await removeManhuaWorldMutation.mutateAsync({ taskId: current.taskId });
        setCustomAssetRefs((prev) => normalizeManhuaCustomAssetRefs(prev.map((r) => (r.id === sceneRefId ? { ...r, world3d: undefined } : r))));
        toast.success("3D 场景已移除；已导出的图片仍保留");
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "3D 世界删除失败");
      } finally {
        manhuaWorldOperationGuard.current.end(sceneRefId, token);
        setSceneWorldBusyIds(manhuaWorldOperationGuard.current.assetIds());
      }
    },
    [customAssetRefs, removeManhuaWorldMutation],
  );
  /** PR-10：3D 世界视角 PNG → 签名上传 → 该场景的候选参考图（不带 seedLibraryId，避免顶掉挂着 world3d 的原场景图） */
  const uploadPngForManhuaWorld = useCallback(
    async (blob: Blob, fileName: string): Promise<{ url: string; gcsUri: string }> => {
      const file = new File([blob], fileName, { type: "image/png" });
      const signed = await getSignedUrlMutation.mutateAsync({ fileName, mimeType: "image/png" });
      await uploadFileToSignedUrl({ file, uploadUrl: signed.uploadUrl, contentType: "image/png", headers: signed.requiredHeaders });
      const url = await resolveCanvasMaterialUrl(signed.gcsUri);
      return { url, gcsUri: signed.gcsUri };
    },
    [getSignedUrlMutation],
  );
  const exportSceneStageFrame = useCallback(
    async (sceneRefId: string, blob: Blob, frame: ManhuaStageFrameBindingDraft & { episode?: number; segmentIndex?: number }) => {
      const ref = customAssetRefs.find((item) => item.id === sceneRefId);
      if (!ref) {
        throw new Error("场景参考图不存在");
      }
      // 来源绑定必须齐：世界身份 + 机位；缺任一就不入库（不靠标签猜）
      if (!frame.worldTaskId || !frame.worldSourceVersion || !frame.cameraKind) {
        throw new Error("视角图缺少世界/机位来源，未保存");
      }
      const originalScope=currentVoiceStoryboardScope.current;
      try {
        const viewLabelZh = frame.viewLabelZh || "视角";
        const safeView = String(viewLabelZh).replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, "-").slice(0, 24);
        const { url, gcsUri } = await uploadPngForManhuaWorld(blob, `world-stage-${safeView}-${Date.now()}.png`);
        const latest=latestCustomAssetRefs.current.find(item=>item.id===sceneRefId);
        if(currentVoiceStoryboardScope.current!==originalScope || !latest || evaluateManhuaWorld3dEligibility(latest).currentWorld3d?.taskId!==frame.worldTaskId)throw new Error("作品或世界版本已变化，视角上传回执保留，未写入当前作品");
        const shotZh = frame.episode && frame.segmentIndex ? `第${frame.episode}集段${String(frame.segmentIndex).padStart(2, "0")}·` : "";
        const labelZh = `${ref.labelZh || "场景"}·${shotZh}${viewLabelZh}机位`;
        const stageFrame = {
          worldTaskId: frame.worldTaskId,
          ...(frame.worldId ? { worldId: frame.worldId } : {}),
          worldSourceVersion: frame.worldSourceVersion,
          cameraKind: frame.cameraKind,
          viewLabelZh,
          actorIds: frame.actorIds,
          revision: frame.revision,
          camera: frame.camera,
          actors: frame.actors,
          timeSec: frame.timeSec,
          ...(frame.episode ? { episode: frame.episode } : {}),
          ...(frame.segmentIndex ? { segmentIndex: frame.segmentIndex } : {}),
          exportedAt: Date.now(),
        };
        setCustomAssetRefs((prev) => {
          const next = upsertGeneratedManhuaCustomAssetRef(prev, { url, role: "scene", labelZh, refDuty: "space" });
          // 长期引用要留 gs://（签名 url 会过期）；来源绑定同源写进 ref
          return normalizeManhuaCustomAssetRefs(next.map((r) => (r.url === url ? { ...r, gcsUri, stageFrame } : r)));
        });
        toast.success(`已把「${labelZh}」存为该场景的候选参考图（已绑定世界与 ${frame.actorIds.length} 个人物）`);
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "视角图上传失败");
        throw error;
      }
    },
    [customAssetRefs, uploadPngForManhuaWorld],
  );
  /** PR-11：深度全景上传后以 layout 提示提交（两步：Marble 上色 → is_pano 建世界，服务端串） */
  const submitLayoutSceneWorld = useCallback(
    async (sceneRefId: string, options: ManhuaWorldLayoutSubmitOptions) => {
      const ref = customAssetRefs.find((item) => item.id === sceneRefId);
      if (!ref) {
        toast.error("场景参考图不存在");
        return;
      }
      const eligibility = evaluateManhuaWorld3dEligibility(ref);
      if (!eligibility.eligible) {
        toast.error(eligibility.reasonZh || "当前场景参考图不能生成 3D 世界");
        return;
      }
      const current = eligibility.currentWorld3d;
      if (current?.status === "queued" || current?.status === "running" || current?.status === "reconcile_manual") {
        toast.message("这个场景已有进行中或待核对的世界任务，不会重复提交");
        return;
      }
      const textPrompt = options.textPrompt.trim();
      if (textPrompt.length < 2) {
        toast.error("布局提示词必填：描述材质/时间/氛围");
        return;
      }
      if (
        !window.confirm(
          `将按本段白模布局生成「${ref.labelZh || "这张场景图"}」的可旋转 3D 场景，预计约 2–8 分钟。此操作会产生实际生成费用。确认继续？`,
        )
      ) {
        return;
      }
      const token = manhuaWorldOperationGuard.current.begin(sceneRefId);
      if (!token) return;
      setSceneWorldBusyIds(manhuaWorldOperationGuard.current.assetIds());
      try {
        const { meta } = options;
        const { url: depthPanoUrl, gcsUri: depthPanoGcsUri } = await uploadPngForManhuaWorld(options.depthPng, `depth-pano-${meta.width}x${meta.height}-${meta.encoding}.png`);
        // WL-D01：z_min/z_max/编码/尺寸是 API 字段，结构化随单走（文件名只是给人看的）
        const depthMeta = { width: meta.width, height: meta.height, zMin: meta.zMin, zMax: meta.zMax, encoding: meta.encoding };
        const task = await submitManhuaWorldMutation.mutateAsync({
          sceneRef: ref.id,
          sourceVersion: eligibility.sourceVersion,
          sourceImageUrl: ref.url,
          ...(ref.gcsUri ? { sourceImageGcsUri: ref.gcsUri } : {}),
          displayName: `${ref.labelZh || ref.id}·布局`,
          model: options.model,
          prompt: { type: "layout", depthPanoUrl, depthPanoGcsUri, depthMeta, textPrompt },
        });
        applyManhuaWorldTaskView(task, ref.world3d?.taskId || null);
        if (task.status === "queued" || task.status === "running") {
          toast.message("布局可控世界已开始生成（先上色再建世界），完成后回到 3D 场景工作台查看");
          void pollManhuaWorldTask(task.taskId);
        } else if (task.status === "succeeded") {
          toast.success("3D 世界已就绪");
        } else {
          toast.error(maskMediaProviderDetails(task.errorZh) || "3D 世界任务未能启动");
        }
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "布局世界提交失败");
      } finally {
        manhuaWorldOperationGuard.current.end(sceneRefId, token);
        setSceneWorldBusyIds(manhuaWorldOperationGuard.current.assetIds());
      }
    },
    [applyManhuaWorldTaskView, customAssetRefs, pollManhuaWorldTask, submitManhuaWorldMutation, uploadPngForManhuaWorld],
  );
  useEffect(() => {
    if (!canUseManhua3d) return;
    for (const ref of customAssetRefs) {
      const world = evaluateManhuaWorld3dEligibility(ref).currentWorld3d;
      if (world?.status === "queued" || world?.status === "running") void pollManhuaWorldTask(world.taskId);
    }
  }, [canUseManhua3d, customAssetRefs, pollManhuaWorldTask]);
  useEffect(() => {
    if (!canUseManhua3d) return;
    for (const ref of customAssetRefs) {
      const model3d = evaluateManhuaAsset3dEligibility(ref).currentModel3d;
      if (model3d?.status === "queued" || model3d?.status === "running") {
        void pollManhua3dTask(model3d.taskId);
      } else if (
        (model3d?.status === "succeeded" || model3d?.status === "reconcile_manual") &&
        !manhua3dReadyRefreshRef.current.has(model3d.taskId)
      ) {
        // Restore signed previews and stale pre-submission guards by reading once.
        // A confirmed unknown submission remains manual; no creation is retried.
        manhua3dReadyRefreshRef.current.add(model3d.taskId);
        void trpcUtils.manhua3d.getStatus
          .fetch({ taskId: model3d.taskId })
          .then(applyManhua3dTaskView)
          .catch(() => manhua3dReadyRefreshRef.current.delete(model3d.taskId));
      }
    }
  }, [
    applyManhua3dTaskView,
    canUseManhua3d,
    customAssetRefs,
    pollManhua3dTask,
    trpcUtils,
  ]);
  const [burnSubtitleBusy, setBurnSubtitleBusy] = useState(false);
  const syncBurnSubtitleBusy = useCallback(() => {
    setBurnSubtitleBusy(isManhuaSubtitleTaskBusy(burnSubtitleTaskGateRef.current));
  }, []);
  const burnSubtitleResultUrl =
    finalAssembleBlock?.manhuaFinalPostProd?.status === "succeeded"
      ? finalAssembleBlock.manhuaFinalPostProd.resultUrl || null
      : null;
  const burnSubtitleRecoveryError =
    finalAssembleBlock?.manhuaFinalPostProd?.errorZh ||
    normalizeManhuaFinalVersionIdentities(finalAssembleBlock?.manhuaFinalVersions).find(
      (version) => version.errorZh,
    )?.errorZh ||
    null;

  const updateFinalBlock = useCallback(
    (finalId: string, update: (block: CanvasBlock) => CanvasBlock) => {
      setBlocks((previous) => {
        let changed = false;
        const next = previous.map((block) => {
          if (block.id !== finalId) return block;
          const updated = update(block);
          if (updated !== block) changed = true;
          return updated;
        });
        if (!changed) return previous;
        setEdges((currentEdges) => {
          saveCanvasState(next, currentEdges);
          return currentEdges;
        });
        return next;
      });
    },
    [],
  );

  const pollBurnSubtitleTask = useCallback(
    async (
      finalId: string,
      jobId: string,
      opts: { maxAttempts: number; notify: boolean; waitBeforeFirst?: boolean },
    ) => {
      const started = beginManhuaSubtitlePoll(burnSubtitleTaskGateRef.current, jobId);
      burnSubtitleTaskGateRef.current = started.state;
      if (!started.acquired) return;
      syncBurnSubtitleBusy();
      let lastError = "";
      try {
        for (let attempt = 0; attempt < opts.maxAttempts; attempt += 1) {
          if (attempt > 0 || opts.waitBeforeFirst) {
            await new Promise((resolve) => setTimeout(resolve, 5000));
          }
          try {
            const job = await trpcUtils.mvAnalysis.getPostProdJob.fetch({ jobId });
            if (job?.status === "succeeded") {
              const output = (job.output ?? {}) as { url?: unknown; gcsUri?: unknown };
              const url = String(output.url || "").trim();
              const gcsUri = String(output.gcsUri || "").trim();
              if (!/^https:\/\//i.test(url) || !/^gs:\/\//i.test(gcsUri)) {
                throw new Error("烧字任务已完成，但长期成片身份缺失，请在后期任务列表取件");
              }
              burnSubtitleRefreshDoneRef.current.add(jobId);
              const before = blocksRef.current.find((block) => block.id === finalId);
              const preview = before
                ? applyManhuaFinalSubtitleBurnSuccess(before, {
                    jobId,
                    resultUrl: url,
                    resultGcsUri: gcsUri,
                  })
                : null;
              const accepted = Boolean(before && preview && preview !== before);
              const promoted = accepted && preview?.outputUrl === url;
              updateFinalBlock(finalId, (block) =>
                applyManhuaFinalSubtitleBurnSuccess(block, {
                  jobId,
                  resultUrl: url,
                  resultGcsUri: gcsUri,
                }),
              );
              if (opts.notify) {
                if (!accepted) {
                  toast.message("烧字任务已完成，但原成片已被替换", {
                    description: "结果仍保留在后期任务记录，可从任务列表取件。",
                  });
                } else if (promoted) {
                  toast.success("烧字完成，新版已写回本集成片（原片仍可切回）");
                } else {
                  toast.success("烧字完成，已存入版本历史（当前选择未改变）");
                }
              }
              return;
            }
            if (job?.status === "failed") {
              const message = toManhuaSubtitlePublicError(job.error, "job");
              updateFinalBlock(finalId, (block) =>
                updateManhuaFinalSubtitleBurnStatus(block, {
                  jobId,
                  status: "failed",
                  errorZh: message,
                }),
              );
              if (opts.notify) toast.error(message);
              return;
            }
            updateFinalBlock(finalId, (block) =>
              updateManhuaFinalSubtitleBurnStatus(block, { jobId, status: "running" }),
            );
          } catch (error) {
            lastError = toManhuaSubtitlePublicError(error, "poll");
            if (attempt + 1 >= opts.maxAttempts) break;
          }
        }
        const message =
          lastError || "烧字仍在处理中；已保留任务，可刷新后继续取件";
        updateFinalBlock(finalId, (block) =>
          setManhuaFinalPostProdReadError(block, { jobId, errorZh: message }),
        );
        if (opts.notify) toast.message(message);
      } finally {
        burnSubtitleTaskGateRef.current = finishManhuaSubtitlePoll(
          burnSubtitleTaskGateRef.current,
          jobId,
        );
        syncBurnSubtitleBusy();
      }
    },
    [syncBurnSubtitleBusy, trpcUtils, updateFinalBlock],
  );

  const handleBurnSubtitle = useCallback(
    async (subtitleSrt: string) => {
      const started = beginManhuaSubtitleSubmit(burnSubtitleTaskGateRef.current);
      burnSubtitleTaskGateRef.current = started.state;
      if (!started.acquired) {
        toast.message("已有字幕烧录任务正在提交，请勿重复点击");
        return;
      }
      syncBurnSubtitleBusy();
      const videoUri = String(finalAssembleVideoUrl || "").trim();
      const finalId = `final-e${String(writerFocusEpisode).padStart(2, "0")}`;
      if (!videoUri) {
        toast.error("先在成片坞合成本集长片，再回来烧字");
        burnSubtitleTaskGateRef.current = finishManhuaSubtitleSubmit(
          burnSubtitleTaskGateRef.current,
        );
        syncBurnSubtitleBusy();
        return;
      }
      try {
        const timeline = normalizeManhuaRenderedSubtitle(
          findManhuaFinalVideoVersionIdentity(finalAssembleBlock, videoUri)?.subtitleTimeline,
        );
        if (!timeline) throw new Error("这版成片没有可核对的字幕时间表，请重新合成后再烧字；原片仍保留");
        const boundSrt = buildManhuaSubtitleBurnSrt(timeline.cues);
        if (subtitleSrt !== boundSrt) throw new Error("成片版本已变化，请核对当前版本字幕后再提交");
        const { jobId } = await queueBurnSubtitleMutation.mutateAsync({
          action: "burn_subtitle",
          params: { videoUri, subtitleSrt: boundSrt },
        });
        const sourceGcsUri = findManhuaFinalVideoVersionIdentity(
          finalAssembleBlock,
          videoUri,
        )?.gcsUri;
        updateFinalBlock(finalId, (block) =>
          beginManhuaFinalSubtitleBurn(block, {
            jobId,
            sourceUrl: videoUri,
            sourceGcsUri,
          }),
        );
        await pollBurnSubtitleTask(finalId, jobId, {
          maxAttempts: 120,
          notify: true,
          waitBeforeFirst: true,
        });
      } catch (error) {
        toast.error(toManhuaSubtitlePublicError(error, "submit"));
      } finally {
        burnSubtitleTaskGateRef.current = finishManhuaSubtitleSubmit(
          burnSubtitleTaskGateRef.current,
        );
        syncBurnSubtitleBusy();
      }
    },
    [
      finalAssembleBlock,
      finalAssembleVideoUrl,
      pollBurnSubtitleTask,
      queueBurnSubtitleMutation,
      syncBurnSubtitleBusy,
      updateFinalBlock,
      writerFocusEpisode,
    ],
  );

  useEffect(() => {
    if (!user?.id) return;
    const binding = finalAssembleBlock?.manhuaFinalPostProd;
    if (!finalAssembleBlock || !binding?.jobId) return;
    if (binding.status === "queued" || binding.status === "running") {
      void pollBurnSubtitleTask(finalAssembleBlock.id, binding.jobId, {
        maxAttempts: 120,
        notify: false,
      });
      return;
    }
    if (
      binding.status === "succeeded" &&
      binding.resultGcsUri &&
      !burnSubtitleRefreshDoneRef.current.has(binding.jobId)
    ) {
      burnSubtitleRefreshDoneRef.current.add(binding.jobId);
      void pollBurnSubtitleTask(finalAssembleBlock.id, binding.jobId, {
        maxAttempts: 1,
        notify: false,
      });
    }
  }, [
    finalAssembleBlock?.id,
    finalAssembleBlock?.manhuaFinalPostProd?.jobId,
    finalAssembleBlock?.manhuaFinalPostProd?.resultGcsUri,
    finalAssembleBlock?.manhuaFinalPostProd?.status,
    pollBurnSubtitleTask,
    user?.id,
  ]);

  useEffect(() => {
    if (!user?.id || !finalAssembleBlock) return;
    for (const version of normalizeManhuaFinalVersionIdentities(
      finalAssembleBlock.manhuaFinalVersions,
    )) {
      if (
        version.origin !== "burn_subtitle" ||
        !version.jobId ||
        !version.gcsUri ||
        burnSubtitleRefreshDoneRef.current.has(version.jobId)
      ) {
        continue;
      }
      burnSubtitleRefreshDoneRef.current.add(version.jobId);
      void trpcUtils.mvAnalysis.getPostProdJob
        .fetch({ jobId: version.jobId })
        .then((job) => {
          const output = (job?.output ?? {}) as { url?: unknown; gcsUri?: unknown };
          const resultUrl = String(output.url || "").trim();
          const resultGcsUri = String(output.gcsUri || "").trim();
          if (
            job?.status !== "succeeded" ||
            !/^https:\/\//i.test(resultUrl) ||
            resultGcsUri !== version.gcsUri
          ) {
            throw new Error("历史成片链接刷新失败，长期版本身份仍已保留");
          }
          updateFinalBlock(finalAssembleBlock.id, (block) =>
            refreshManhuaFinalVersionIdentity(block, {
              jobId: version.jobId!,
              resultUrl,
              resultGcsUri,
            }),
          );
        })
        .catch((error) => {
          const errorZh = toManhuaSubtitlePublicError(error, "refresh");
          updateFinalBlock(finalAssembleBlock.id, (block) =>
            setManhuaFinalVersionReadError(block, {
              jobId: version.jobId!,
              errorZh,
            }),
          );
        });
    }
  }, [
    finalAssembleBlock?.id,
    finalAssembleBlock?.manhuaFinalVersions,
    trpcUtils,
    updateFinalBlock,
    user?.id,
  ]);
  /** 登录后云端草稿：与本机双通路，互不放弃 */
  const [cloudSyncReady, setCloudSyncReady] = useState(false);
  const cloudHydrateDoneRef = useRef(false);
  const [localRecoveryViewed, setLocalRecoveryViewed] = useState(false);
  const [allowViewedDraftReplacement, setAllowViewedDraftReplacement] = useState(false);
  const cloudGenerationRef = useRef<string | undefined>(undefined);
  const cloudConflictRef = useRef(false);
  const [cloudConflict, setCloudConflict] = useState(false);
  const pauseConflictedDraft = useCallback(() => {
    cloudConflictRef.current = true;
    setCloudConflict(true);
  }, []);
  const acceptCloudGeneration = useCallback((generation?: string, persist = true) => {
    if (!projectScope) return;
    if (!generation || !/^\d+$/.test(generation)) throw new Error("云端版本回执缺失，已保留本机内容，请重新读取");
    cloudGenerationRef.current = generation;
    if (persist) saveDraftBaseGeneration(generation);
  }, []);
  const cloudDraftQuery = trpc.manhuaCloudDraft.get.useQuery(cloudProjectInput, {
    enabled: Boolean(user?.id),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const generateAssetStillMutation = trpc.manhuaAssetShare.generateAssetStill.useMutation();
  /** 重出 / 换库图的扣费（按库档 15/20）；生图仍走画布长任务，别用同步接口撞网关 120s */
  const chargeAssetRegenMutation = trpc.manhuaAssetShare.chargeAssetRegen.useMutation();
  /** 道具实物形制联网核对：出图前问一句该器物长什么样（查不到就不写，绝不猜） */
  const lookupPropShapesMutation = trpc.manhuaAssetShare.lookupPropShapes.useMutation();
  /** 重出弹框里「从库里挑一张」的候选；按类拉取 */
  const [libraryPickerRole, setLibraryPickerRole] =
    useState<ManhuaCustomAssetRole | null>(null);
  const libraryPickerQuery = trpc.manhuaAssetShare.listCommunity.useQuery(
    {
      role:
        libraryPickerRole === "scene"
          ? "scene"
          : libraryPickerRole === "character"
            ? "character"
            : "prop",
      limit: 24,
    },
    { enabled: Boolean(libraryPickerRole), staleTime: 30_000 },
  );
  const contributeToLibraryMutation =
    trpc.manhuaAssetShare.contributeToLibrary.useMutation();
  const contributeToLibraryRef = useRef(contributeToLibraryMutation.mutateAsync);
  useEffect(() => {
    contributeToLibraryRef.current = contributeToLibraryMutation.mutateAsync;
  }, [contributeToLibraryMutation.mutateAsync]);
  const assetShareQuote = trpc.manhuaAssetShare.quote.useQuery(
    { shareToLibrary: shareAssetToLibrary },
    {
      enabled: Boolean(user?.id) && canvasMode === "manhua",
      staleTime: 30_000,
      refetchOnWindowFocus: true,
    },
  );
  const assetShareBillingUi = useMemo(() => {
    const q = assetShareQuote.data;
    const remainingGifted = Number(q?.remainingGiftedCredits) || 0;
    const priceLabelZh = manhuaAssetStillPriceLabelZh({
      shareToLibrary: shareAssetToLibrary,
      remainingGiftedCredits: remainingGifted,
    });
    if (q) {
      return {
        credits: q.credits,
        halfPriceApplied: q.halfPriceApplied,
        giftedBlocksHalfPrice: q.giftedBlocksHalfPrice,
        noticeZh: q.noticeZh,
        priceLabelZh,
      };
    }
    return {
      credits: shareAssetToLibrary
        ? MANHUA_ASSET_STILL_SHARE_HALF_CREDITS
        : MANHUA_ASSET_STILL_FULL_CREDITS,
      halfPriceApplied: Boolean(shareAssetToLibrary),
      giftedBlocksHalfPrice: false,
      noticeZh: MANHUA_ASSET_SHARE_CONSENT_HINT_ZH,
      priceLabelZh,
    };
  }, [assetShareQuote.data, shareAssetToLibrary]);
  const cloudDraftFailAtRef = useRef(0);
  /** 确认编剧后立刻自动出设定图（避免闭包旧 state） */
  const confirmAssetsAutoRef = useRef<
    (opts?: {
      assetCanonOverride?: NonNullable<typeof projectBible>["assetCanon"];
      episodeIndexOverride?: number;
      topicOverride?: string;
      forceRegenerate?: boolean;
    }) => Promise<void>
  >(async () => {});
  const cloudDraftUpsert = trpc.manhuaCloudDraft.upsert.useMutation({
    onError: (err) => {
      const raw = String(maskMediaProviderDetails(err.message) || err);
      const now = Date.now();
      // HTML/非 JSON 时多为反代回了网页；勿刷屏
      if (now - cloudDraftFailAtRef.current < 60_000) return;
      cloudDraftFailAtRef.current = now;
      const detail = /<!DOCTYPE|Unexpected token\s*['"]?</i.test(raw)
        ? "云端草稿接口返回了网页而非数据（已改打长任务 API；请刷新后重试）"
        : raw.slice(0, 160);
      pushDebug("cloudDraft:upsert-fail", { level: "warn", detail });
    },
  });
  const cloudDraftPrepareUpload = trpc.manhuaCloudDraft.prepareDirectUpload.useMutation();
  const cloudDraftCommitUpload = trpc.manhuaCloudDraft.commitDirectUpload.useMutation();
  /** 避免 mutation 对象换引用时把防抖同步打成死循环狂刷 */
  const cloudDraftPrepareMutateRef = useRef(cloudDraftPrepareUpload.mutateAsync);
  const cloudDraftCommitMutateRef = useRef(cloudDraftCommitUpload.mutateAsync);
  const cloudDraftUpsertMutateRef = useRef(cloudDraftUpsert.mutate);
  const cloudDraftUpsertAsyncRef=useRef(cloudDraftUpsert.mutateAsync);
  cloudDraftUpsertAsyncRef.current=cloudDraftUpsert.mutateAsync;
  const cloudDraftSyncInFlightRef = useRef(false);
  cloudDraftPrepareMutateRef.current = cloudDraftPrepareUpload.mutateAsync;
  cloudDraftCommitMutateRef.current = cloudDraftCommitUpload.mutateAsync;
  cloudDraftUpsertMutateRef.current = cloudDraftUpsert.mutate;
  /** @returns true=确认已落云（GCS 直传成功）；false=跳过或走 fire-and-forget 兜底，成败未知——调用方别把 false 当已备份 */
  const syncCloudDraftPayload = useCallback(
    async (payload: ManhuaCloudDraftPayload): Promise<boolean> => {
      if (!user?.id) return false;
      if (projectScope && (cloudConflictRef.current || !cloudGenerationRef.current)) return false;
      if (cloudDraftSyncInFlightRef.current) {
        pushDebug("cloudDraft:skip-in-flight", { level: "warn", detail: "上一笔云草稿仍在传" });
        return false;
      }
      const payloadJson = serializeCloudDraftForUpload(payload);
      if (!payloadJson) {
        pushDebug("cloudDraft:skip-too-large", { level: "warn" });
        throw new Error("备份超过容量限制，尚未上传；请先导出工程备份，已有视频和版本不会被删减");
      }
      cloudDraftSyncInFlightRef.current = true;
      const writeInput = projectScope ? { ...cloudProjectInput, expectedGeneration: cloudGenerationRef.current } : cloudProjectInput;
      try {
        const direct = await uploadManhuaCloudDraftViaGcsDirect({
          userId: user.id,
          payload,
          prepare: () => cloudDraftPrepareMutateRef.current(writeInput),
          commit: uploadId => cloudDraftCommitMutateRef.current({ ...writeInput, uploadId }),
        });
        if (direct.ok) {
          acceptCloudGeneration(direct.generation);
          // 云上传成功不代表本机各键已保存，不能替本机推进修订时间。
          pushDebug("cloudDraft:gcs-direct-ok", { level: "ok" });
          return true;
        }
        if (direct.conflict) { pauseConflictedDraft(); return false; }
        pushDebug("cloudDraft:gcs-direct-fail", {
          level: "warn",
          detail: direct.error.slice(0, 120),
        });
        if (projectScope) {
          const receipt = await cloudDraftUpsertAsyncRef.current({ payloadJson, ...writeInput });
          acceptCloudGeneration(receipt.generation);
          return true;
        }
        cloudDraftUpsertMutateRef.current(
          { payloadJson, ...cloudProjectInput },
          {
            onSuccess: () => {
              pushDebug("cloudDraft:upsert-fallback-ok", { level: "ok" });
            },
          },
        );
        return false;
      } catch (error) {
        if (isCloudDraftConflict(error)) { pauseConflictedDraft(); return false; }
        throw error;
      } finally {
        cloudDraftSyncInFlightRef.current = false;
      }
    },
    [user?.id, pushDebug, acceptCloudGeneration, pauseConflictedDraft],
  );

  const selectCanvasMode = useCallback((mode: CanvasWorkspaceMode) => {
    setCanvasMode(mode);
    try {
      localStorage.setItem(LS_CANVAS_MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, []);
  const genreOptions = useMemo(() => listScreenwriterGenres({ onlyReady: true }), []);
  const factoryGenreLabel = useMemo(() => {
    const g = genreOptions.find((x) => x.id === factoryGenreId);
    return String(g?.labelZh || g?.id || "").trim();
  }, [factoryGenreId, genreOptions]);
  const sceneOptions = useMemo(() => {
    const g = genreOptions.find((x) => x.id === factoryGenreId);
    if (g?.sceneGenre) return listManhuaScenes({ genre: g.sceneGenre });
    return listManhuaScenes();
  }, [factoryGenreId, genreOptions]);
  const recommendedSceneRec = useMemo(
    () =>
      recommendManhuaSceneIdFromTopic({
        genreId: factoryGenreId || undefined,
        topic: factoryTopic,
      }),
    [factoryGenreId, factoryTopic],
  );
  const recommendedScene = useMemo(
    () => (recommendedSceneRec.sceneId ? getManhuaSceneTemplate(recommendedSceneRec.sceneId) : null),
    [recommendedSceneRec.sceneId],
  );
  const sceneAutoApplied =
    !sceneManual &&
    Boolean(factorySceneId) &&
    factorySceneId === recommendedSceneRec.sceneId;

  useEffect(() => {
    if (!sceneManual && recommendedSceneRec.sceneId) {
      setFactorySceneId(recommendedSceneRec.sceneId);
    }
  }, [recommendedSceneRec.sceneId, sceneManual]);

  const castBundle = useMemo(
    () =>
      recommendManhuaCastBundle({
        topic: factoryTopic,
        genreId: factoryGenreId || undefined,
        charactersMd: writerPack?.charactersMd,
      }),
    [factoryTopic, factoryGenreId, writerPack?.charactersMd],
  );
  /** 1423：编剧确认 / 跳过进编导后才硬套 Cast；此前仅软预览 */
  const castHardApplyReady = writerConfirmed || directorUnlocked;
  const femaleAutoApplied =
    castHardApplyReady &&
    !femaleLeadManual &&
    castBundle.lane === "urban" &&
    Boolean(factoryFemaleId) &&
    factoryFemaleId === castBundle.femaleId;
  const maleAutoApplied =
    castHardApplyReady &&
    !maleLeadManual &&
    castBundle.lane === "urban" &&
    Boolean(factoryMaleId) &&
    factoryMaleId === castBundle.maleId;
  const recommendedArtStyle = useMemo(
    () => recommendManhuaArtStyleFromTopic(factoryTopic),
    [factoryTopic],
  );
  const artStyleAutoApplied =
    !artStyleManual && factoryArtStyleId === recommendedArtStyle.artStyleId;

  useEffect(() => {
    setFactoryIdentityLockZh(castBundle.identityLockZh);

    // 古风题材：确认前也清掉残留都市角色卡（防 localStorage/prefs 污染）。
    // 道具同理——propManual 豁免只该保护「本专案手选」，不该保护跨专案的
    // 都市演示道具残留（幽灵三件套），按 demo 目录 lane 精准过滤、不误伤自有资产
    // 幽灵三件套无条件清：实测（2026-08-11 线上）古风专案 cast.lane 可能
    // 错存 urban，挂在 lane 上的守卫会被整体绕过——不再信 lane
    setFactoryPropIds((prev) => {
      const kept = stripUrbanDemoPropIds(prev);
      return kept.length === prev.length ? prev : kept;
    });
    if (castBundle.lane === "ancient") {
      setFactoryFemaleId("");
      setFactoryMaleId("");
      setFemaleLeadManual(false);
      setMaleLeadManual(false);
    }

    if (!castHardApplyReady) {
      // 软预览：不写入原型/都市脸/服/道具，等编剧确认
      if (!ancientManual) setFactoryAncientArchetypeIds([]);
      if (!wardrobeManual) setFactoryWardrobeId("");
      if (!propManual) setFactoryPropIds([]);
      if (castBundle.lane === "urban") {
        if (!femaleLeadManual) setFactoryFemaleId("");
        if (!maleLeadManual) setFactoryMaleId("");
        if (!ancientManual) setFactoryAncientArchetypeIds([]);
      }
      return;
    }

    if (castBundle.lane === "ancient") {
      if (!ancientManual) setFactoryAncientArchetypeIds(castBundle.ancientArchetypeIds);
    } else {
      const recFemale = stripGhostUrbanLeadId(castBundle.femaleId);
      const recMale = stripGhostUrbanLeadId(castBundle.maleId);
      if (!femaleLeadManual && recFemale) setFactoryFemaleId(recFemale);
      if (!maleLeadManual && recMale) setFactoryMaleId(recMale);
      if (!ancientManual) setFactoryAncientArchetypeIds([]);
    }
    if (!wardrobeManual) {
      setFactoryWardrobeId(castBundle.wardrobePropContinuityIds[0] || "");
    }
    if (!propManual) {
      setFactoryPropIds(stripUrbanDemoPropIds(castBundle.propIds));
    }
  }, [
    castBundle,
    castHardApplyReady,
    femaleLeadManual,
    maleLeadManual,
    ancientManual,
    wardrobeManual,
    propManual,
  ]);

  useEffect(() => {
    if (!artStyleManual) {
      setFactoryArtStyleId(recommendedArtStyle.artStyleId);
    }
  }, [recommendedArtStyle.artStyleId, artStyleManual]);

  /** 确认/铺板瞬间同步硬套 Cast（避免 setState 尚未生效就 spawn） */
  const resolveHardCastForSpawn = useCallback(
    (opts?: { topicOverride?: string; charactersMd?: string | null }) => {
      const topic = String(opts?.topicOverride || factoryTopic || "").trim();
      const bundle = recommendManhuaCastBundle({
        topic,
        genreId: factoryGenreId || undefined,
        charactersMd: opts?.charactersMd ?? writerPack?.charactersMd,
      });
      setFactoryIdentityLockZh(bundle.identityLockZh);
      if (bundle.lane === "ancient") {
        const ancientIds = ancientManual
          ? factoryAncientArchetypeIds
          : bundle.ancientArchetypeIds;
        // manual 豁免不保护跨专案都市演示道具残留（幽灵三件套）；推荐值同样过
        const propIds = stripUrbanDemoPropIds(propManual ? factoryPropIds : bundle.propIds);
        const wardrobeId = wardrobeManual
          ? factoryWardrobeId
          : bundle.wardrobePropContinuityIds[0] || "";
        setFactoryFemaleId("");
        setFactoryMaleId("");
        setFemaleLeadManual(false);
        setMaleLeadManual(false);
        if (!ancientManual) setFactoryAncientArchetypeIds(ancientIds);
        if (!propManual) setFactoryPropIds(propIds);
        if (!wardrobeManual) setFactoryWardrobeId(wardrobeId);
        return {
          characterIds: [] as string[],
          ancientArchetypeIds: ancientIds,
          propIds,
          wardrobePropContinuityIds: wardrobeId ? [wardrobeId] : [],
          identityLockZh: bundle.identityLockZh,
          lane: "ancient" as const,
        };
      }
      const femaleId = stripGhostUrbanLeadId(femaleLeadManual ? factoryFemaleId : bundle.femaleId);
      const maleId = stripGhostUrbanLeadId(maleLeadManual ? factoryMaleId : bundle.maleId);
      const propIds = stripUrbanDemoPropIds(propManual ? factoryPropIds : bundle.propIds);
      const wardrobeId = wardrobeManual
        ? factoryWardrobeId
        : bundle.wardrobePropContinuityIds[0] || "";
      if (!femaleLeadManual && femaleId) setFactoryFemaleId(femaleId);
      if (!maleLeadManual && maleId) setFactoryMaleId(maleId);
      if (!ancientManual) setFactoryAncientArchetypeIds([]);
      if (!propManual) setFactoryPropIds(propIds);
      if (!wardrobeManual) setFactoryWardrobeId(wardrobeId);
      return {
        characterIds: [femaleId, maleId].map((id) => String(id || "").trim()).filter(Boolean),
        ancientArchetypeIds: [] as string[],
        propIds,
        wardrobePropContinuityIds: wardrobeId ? [wardrobeId] : [],
        identityLockZh: bundle.identityLockZh,
        lane: "urban" as const,
      };
    },
    [
      factoryTopic,
      factoryGenreId,
      writerPack?.charactersMd,
      ancientManual,
      factoryAncientArchetypeIds,
      propManual,
      factoryPropIds,
      wardrobeManual,
      factoryWardrobeId,
      femaleLeadManual,
      factoryFemaleId,
      maleLeadManual,
      factoryMaleId,
    ],
  );

  useEffect(() => {
    // 独立作品先判定恢复来源，避免默认值提前覆盖损坏记录、掩盖读取失败。
    if (projectScope && !cloudSyncReady) return;
    saveFactoryCharacterPrefs({
      manhuaVfxByScope,
      narrativeLightingId: factoryNarrativeLightingId,
      narrativeLightingManual,
      topic: factoryTopic,
      femaleId: factoryFemaleId,
      maleId: factoryMaleId,
      artStyleId: factoryArtStyleId,
      femaleLeadManual,
      maleLeadManual,
      artStyleManual,
    });
  }, [
    manhuaVfxByScope,
    cloudSyncReady,
    factoryTopic,
    factoryFemaleId,
    factoryMaleId,
    factoryArtStyleId,
    femaleLeadManual,
    maleLeadManual,
    artStyleManual,
    factoryNarrativeLightingId,
    narrativeLightingManual,
  ]);

  const spawnSameLayoutSheet = useCallback(
    (gender: ManhuaCharacterGender) => {
      const seedId = gender === "female" ? factoryFemaleId : factoryMaleId;
      const style = getManhuaArtStylePreset(factoryArtStyleId);
      const prompt = buildManhuaCharacterSheetGenPrompt({
        characterId: seedId || undefined,
        gender,
        artStyleId: factoryArtStyleId,
      });
      // 同版式设定卡也落左上角色带，勿贴画布最右
      const charCount = blocks.filter((b) => b.id.startsWith("charsheet-")).length;
      const sheet = defaultCanvasBlock("image", 60 + charCount * 380, 80);
      sheet.id = makeCanvasBlockId("charsheet");
      sheet.prompt = applyManhuaAssetDirection(prompt, activeDirectionCanon);
      sheet.aspectRatio = "9:16";
      sheet.imageModel = "gpt-image-2";
      // 仅预填 prompt；不挂本地 /manhua-characters 相对路径（云端生图拉不到）
      sheet.imageMode = "generate";
      sheet.refImageUrl = undefined;
      sheet.width = 380;
      sheet.height = 420;
      const nextBlocks = [...blocks, sheet];
      setBlocks(nextBlocks);
      saveCanvasState(nextBlocks, edges);
      toast.success(
        `已铺「同版式设定卡·${gender === "female" ? "女主" : "男主"}」节点（${style.labelZh}）`,
        { description: "节点已预填，打开即可核对 prompt。点运行才会扣费——验收阶段请勿点运行。" },
      );
    },
    [blocks, edges, factoryFemaleId, factoryMaleId, factoryArtStyleId, activeDirectionCanon],
  );

  const recommendedCraft = useMemo(
    () => recommendCraftShotFromTopic(factoryTopic),
    [factoryTopic],
  );
  const selectedCraftShot = useMemo(
    () => (factoryCraftShotId ? getCraftShotById(factoryCraftShotId) : null),
    [factoryCraftShotId],
  );
  const craftAutoApplied =
    !craftShotManual &&
    Boolean(factoryCraftShotId) &&
    factoryCraftShotId === recommendedCraft.craftShotId;

  useEffect(() => {
    if (!craftShotManual && recommendedCraft.craftShotId) {
      setFactoryCraftShotId(recommendedCraft.craftShotId);
    }
  }, [recommendedCraft.craftShotId, craftShotManual]);

  /** 运镜/动作推荐：题材 + 本集剧本（打斗/比赛/多人/肢体移位等） */
  const craftHintBlob = useMemo(() => {
    const parts = [factoryTopic.trim()];
    if (writerPack) {
      const ep =
        writerPack.episodes.find((e) => e.index === writerFocusEpisode) || writerPack.episodes[0];
      parts.push(
        writerPack.seriesTitle || "",
        writerPack.logline || "",
        ep?.title || "",
        ep?.body || "",
        ep?.endHook || "",
      );
    }
    return parts.filter(Boolean).join("\n");
  }, [factoryTopic, writerPack, writerFocusEpisode]);

  const recommendedPath = useMemo(
    () => recommendPathCameraFromTopic(craftHintBlob),
    [craftHintBlob],
  );
  const recommendedNarrativeLighting = useMemo(
    () => recommendNarrativeLightingFromTopic(factoryTopic),
    [factoryTopic],
  );
  const recommendedMaleMicro = useMemo(
    () => recommendMaleMicroExpressionFromTopic(factoryTopic),
    [factoryTopic],
  );
  const recommendedAction = useMemo(
    () => recommendActionCameraFromTopic(craftHintBlob),
    [craftHintBlob],
  );

  useEffect(() => {
    if (!pathRecipeManual && recommendedPath.recipeId) {
      setFactoryPathRecipeId(recommendedPath.recipeId);
    }
  }, [recommendedPath.recipeId, pathRecipeManual]);

  useEffect(() => {
    if (!actionRecipeManual && recommendedAction.recipeId) {
      setFactoryActionRecipeId(recommendedAction.recipeId);
    }
  }, [recommendedAction.recipeId, actionRecipeManual]);

  useEffect(() => {
    if (!narrativeLightingManual && recommendedNarrativeLighting.lightingId) {
      setFactoryNarrativeLightingId(recommendedNarrativeLighting.lightingId);
    }
  }, [recommendedNarrativeLighting.lightingId, narrativeLightingManual]);

  useEffect(() => {
    if (!maleMicroManual && recommendedMaleMicro.expressionId) {
      setFactoryMaleMicroId(recommendedMaleMicro.expressionId);
    }
  }, [recommendedMaleMicro.expressionId, maleMicroManual]);

  const selectedCharacterIds = useMemo(
    () => [factoryFemaleId, factoryMaleId].map((id) => id.trim()).filter(Boolean),
    [factoryFemaleId, factoryMaleId],
  );

  /** 编剧包 / Bible / 确认态持久化：硬刷新后继续三集流程，无需重扩 */
  useEffect(() => {
    // 与偏好保存共用恢复门禁，保留原始本机状态供云/本机版本判定。
    if (projectScope && !cloudSyncReady) return;
    try {
      saveManhuaWriterSessionToStorage({
        ...(projectScope && isMvProject && (!initialWriterSession || initialWriterSession.workspaceKind === "mv") ? { workspaceKind: "mv" as const } : {}),
        topic: factoryTopic,
        brief: writerBrief,
        novelDraft,
        novelOrigin: novelOriginRef.current,
        episodeCount: writerEpisodeCount,
        focusEpisode: writerFocusEpisode,
        writerPack,
        writerConfirmed,
        directorUnlocked,
        projectBible,
        manhuaUiMode,
        assetsSkipped,
        workflowPhase,
        editTransitionByEpisode,
        customAssetRefs,
        characterVoiceLocks,
        audioReferenceLock,
        characterLookSets,
        segmentLookBindings,
        segmentCapacityModeByEpisode,
        shareAssetToLibrary,
        publicTemplateId,
        stylePack,
        directorStrategyContract,
        directionSelection,
      });
    } catch {
      /* 本机权限/配额失败：不阻断云端通路 */
    }
  }, [
    cloudSyncReady,
    factoryTopic,
    writerBrief,
    novelDraft,
    writerEpisodeCount,
    writerFocusEpisode,
    writerPack,
    writerConfirmed,
    directorUnlocked,
    projectBible,
    manhuaUiMode,
    assetsSkipped,
    workflowPhase,
    editTransitionByEpisode,
    customAssetRefs,
    characterVoiceLocks,
    audioReferenceLock,
    characterLookSets,
    segmentLookBindings,
    segmentCapacityModeByEpisode,
    shareAssetToLibrary,
    publicTemplateId,
    stylePack,
    directorStrategyContract,
    // 审查 P2：只改导演卡时也要重存，否则刷新后选择丢失
    directionSelection,
  ]);

  const applyCloudDraftToUi = useCallback((draft: ManhuaCloudDraftPayload) => {
    novelOriginRef.current = draft.writerSession.novelOrigin;
    // 云草稿常把一周前的旧 bible 回灌，盖掉本地已换角的新剧本 → 换角漂移时弃用旧 bible。
    const healed = healManhuaWriterSessionCanonDrift(draft.writerSession);
    const session = healed.session ?? draft.writerSession;
    if (healed.healed) {
      toast.warning("检测到剧本已换角，旧角色设定图不再沿用；请重新「确认并进入资产设定」按现稿重建角色");
    }
    // 引擎从会话带进节点：云端 block 不落 videoModel，不传就一律退成 fast（改价改段长）
    const nextBlocks = cloudDraftBlocksToCanvas(draft.canvas.blocks, {
      videoModel: migrateRetiredManhuaLayoutVideoModel(session.videoModel),
    });
    const nextEdges = draft.canvas.edges as CanvasEdge[];
    setBlocks(nextBlocks);
    setEdges(nextEdges);
    if (session.workspaceKind === "mv") {
      setCanvasMode("freeform");
      setFocusBlockId(nextBlocks.find(block => block.kind === "music")?.id || null);
    }
    // 画布被整份换掉：旧的生成前确认一律作废，在途的预览／确认也一并失效。
    bumpManhuaOutboundEpoch();
    // 云端仍是 https：旁路写入本机库，并尽量立刻用本机 blob 回灌显示
    scheduleCacheCanvasMediaToLocalStore(nextBlocks);
    void (async () => {
      await cacheCanvasMediaToLocalStore(nextBlocks);
      const hydrated = await rehydrateBlocksFromLocalMedia(nextBlocks);
      setBlocks((cur) => mergeHydratedCanvasBlocks(cur, nextBlocks, hydrated));
    })();
    setFactoryTopic(session.topic || "");
    setWriterBrief(session.brief || "");
    setNovelDraft(session.novelDraft || null);
    setWriterEpisodeCount(Math.max(MANHUA_WRITER_GENERATION_MIN, session.writerPack?.episodes.length || 0,clampWriterEpisodeCount(session.episodeCount)));
    setWriterFocusEpisode(Math.max(1, Math.floor(Number(session.focusEpisode) || 1)));
    setWriterPack(session.writerPack);
    setWriterConfirmed(Boolean(session.writerConfirmed));
    setDirectorUnlocked(Boolean(session.directorUnlocked));
    setProjectBible(session.projectBible);
    setDirectorStrategyContract(
      session.projectBible
        ? session.projectBible.directorStrategyContract ?? null
        : session.directorStrategyContract || null,
    );
    setDirectionSelection(
      session.projectBible?.directionCanon
        ? { mainCardId: session.projectBible.directionCanon.mainCardId, sceneOverrides: session.projectBible.directionCanon.sceneOverrides, scopedOverrides: session.projectBible.directionCanon.scopedOverrides }
        : session.directionSelection || null,
    );
    // 已确认项目刷新后必须回到主工作台；旧云草稿里的 form 只能作为未确认剧本的编辑选择，
    // 不能覆盖启动规则并把整套分镜／轨迹／3D 界面静默藏掉。
    setManhuaUiMode(
      session.writerConfirmed
        ? "workbench"
        : session.manhuaUiMode === "form"
          ? "form"
          : "workbench",
    );
    setAssetsSkipped(Boolean(session.assetsSkipped));
    setEditTransitionByEpisode(normalizeManhuaEditTransitions(session.editTransitionByEpisode));
    setCustomAssetRefs(normalizeManhuaCustomAssetRefs(session.customAssetRefs));
    setCharacterVoiceLocks(
      normalizeManhuaCharacterVoiceLocks(session.characterVoiceLocks),
    );
    setAudioReferenceLock(
      normalizeManhuaAudioReferenceLock(session.audioReferenceLock),
    );
    setCharacterLookSets(normalizeManhuaCharacterLookSets(session.characterLookSets));
    setSegmentLookBindings(
      normalizeManhuaSegmentLookBindings(session.segmentLookBindings),
    );
    setSegmentCapacityModeByEpisode(
      normalizeManhuaSegmentCapacityModeByEpisode(session.segmentCapacityModeByEpisode),
    );
    setStylePack(session.stylePack ?? null);
    setShareAssetToLibrary(Boolean(session.shareAssetToLibrary));
    if (draft.migration?.clearedLegacyPrivateTemplate) {
      toast.message("剧情增强方案已更新，请重新选择");
    }
    setPublicTemplateId(String(session.publicTemplateId || "").trim());
    {
      // 已下线引擎先迁到等价档（Happy Horse → 2.0-fast），别让它经由「不认得」滑到 2.5
      const v = migrateRetiredManhuaLayoutVideoModel(session.videoModel);
      setWriterVideoModel(
        v
          ? isSeedanceFiveModeVideoModel(v) && !canUseSeedance25
            ? factoryDefaultVideoModel
            : v
          : factoryDefaultVideoModel,
      );
      // 会话里存过选型才算数；没有就是界面自动预选，不能拿去盖存量段节点
      setWriterVideoModelPicked(Boolean(v));
    }
    // 旧稿没有交付要求时恢复本剧默认值，不沿用上一剧的配音或字幕要求。
    setDeliveryPackage(
      normalizeManhuaDeliveryPackage(session.deliveryPackage, {
        seriesTitle: session.writerPack?.seriesTitle,
      }),
    );
    if (session.cineVocabLocale) setFactoryCineVocabLocale(session.cineVocabLocale);
    if (session.chainIgnoreByScene) setChainIgnoreByScene(session.chainIgnoreByScene);
    const restoredPhase = parseManhuaWorkflowPhase(session.workflowPhase, Boolean(session.writerConfirmed));
    setWorkflowPhase(restoredPhase);
    setImmersiveWorkspaceView(restoredPhase === "final" && manhuaUiMode === "workbench" ? "workbench" : workspaceViewForRestoredManhuaPhase(restoredPhase, Boolean(session.writerConfirmed)));
    const prefs = draft.factoryPrefs || {};
    const restoredVfx = prefs.manhuaVfxByScope && typeof prefs.manhuaVfxByScope === "object" && !Array.isArray(prefs.manhuaVfxByScope)
      ? prefs.manhuaVfxByScope as Record<string, ManhuaVfxState> : {};
    manhuaVfxByScopeRef.current = restoredVfx;
    setManhuaVfxByScope(restoredVfx);
    setFactoryNarrativeLightingId(getNarrativeLightingById(String(prefs.narrativeLightingId || ""))?.id || "");
    setNarrativeLightingManual(prefs.narrativeLightingManual === true);
    const restoredScope = String(prefs.assetSelectionScopeKey || "").trim();
    const sessionScope = manhuaAssetSelectionScopeKey(
      session.topic || "",
      session.projectBible?.assetCanon,
    );
    const sameAssetSelectionScope = Boolean(restoredScope && restoredScope === sessionScope);
    if (Array.isArray(prefs.customAssetRefs)) {
      setCustomAssetRefs(normalizeManhuaCustomAssetRefs(prefs.customAssetRefs));
    }
    // 云恢复整体替换画布：清「已落块」记忆，避免旧快照无 board 卡被误判用户删卡而清真源
    materializedBoardIdsRef.current.clear();
    resignedPropGcsUriRef.current.clear();
    resignedBoardGcsUriRef.current.clear();
    // 恢复是整体替换：旧稿缺字段也清空前一工作区板图，并同步独立存储防刷新复活。
    const restoredBoardMain = normalizeDirectorBoardMainByEpisode(prefs.directorBoardMainByEpisode);
    const restoredBoardSegments = normalizeDirectorBoardBySegment(prefs.directorBoardBySegment);
    const restoredBoardOverlays = normalizeDirectorBoardOverlayBySegment(prefs.directorBoardMotionOverlayBySegment);
    setDirectorBoardMainByEpisode(restoredBoardMain);
    setDirectorBoardBySegment(restoredBoardSegments);
    setDirectorBoardMotionOverlayBySegment(restoredBoardOverlays);
    saveManhuaDirectorBoardMainByEpisode(restoredBoardMain);
    saveManhuaDirectorBoardBySegment(restoredBoardSegments);
    saveManhuaDirectorBoardOverlayBySegment(restoredBoardOverlays);
    // 动作计划随云稿整体替换；不合合同的条目不静默删，提示集号
    const restoredActionPlans = normalizeManhuaActionPlans(draft.manhuaActionPlans);
    setManhuaActionPlans(restoredActionPlans.plans);
    saveManhuaActionPlans(restoredActionPlans.plans);
    if (restoredActionPlans.warnings.length) {
      toast.warning(`有 ${restoredActionPlans.warnings.length} 集动作计划不合当前合同，已保留原稿未载入：${restoredActionPlans.warnings.map((w) => `第 ${w.episodeKey} 集`).join("、")}`);
    }
    // 跨专案幽灵防线（用户实测「清都清不掉」的根）：恢复数据里旧都市专案的
    // 库选角/道具/manual 标志，会在每次登录云同步时无条件写回，把种子库 CP
    //（沈清辞/傅临渊）与都市演示道具复活到古风专案。守卫口径：会话 cast 已是
    // ancient 时，都市选角与其 manual 豁免一律不恢复；道具按 demo 目录 lane 过滤。
    const restoredCastLane = session.projectBible?.cast?.lane;
    const restoreUrbanLeads = restoredCastLane !== "ancient";
    if (restoreUrbanLeads) {
      if (typeof prefs.femaleId === "string") setFactoryFemaleId(stripGhostUrbanLeadId(prefs.femaleId));
      if (typeof prefs.maleId === "string") setFactoryMaleId(stripGhostUrbanLeadId(prefs.maleId));
    } else {
      // 不能只“跳过恢复”：当前 React state 可能仍是启动时从旧 LS 读出的都市种子。
      setFactoryFemaleId("");
      setFactoryMaleId("");
      setFemaleLeadManual(false);
      setMaleLeadManual(false);
    }
    if (typeof prefs.artStyleId === "string") {
      setFactoryArtStyleId(prefs.artStyleId as ManhuaArtStyleId);
    }
    if (restoreUrbanLeads && prefs.femaleLeadManual != null) {
      setFemaleLeadManual(Boolean(prefs.femaleLeadManual));
    }
    if (restoreUrbanLeads && prefs.maleLeadManual != null) {
      setMaleLeadManual(Boolean(prefs.maleLeadManual));
    }
    if (prefs.artStyleManual != null) setArtStyleManual(Boolean(prefs.artStyleManual));
    const cast = session.projectBible?.cast;
    const restoredPropIds = cast?.propIds?.length
      ? cast.lane === "ancient" && !sameAssetSelectionScope
        ? cast.propIds.filter((id) => !getManhuaDemoAsset(id))
        : // 幽灵三件套无条件清：lane 可能错存 urban（2026-08-11 线上实测），不再信 lane
          stripUrbanDemoPropIds(cast.propIds)
      : [];
    if (cast) {
      if (cast.sceneId) setFactorySceneId(cast.sceneId);
      setFactoryPropIds(restoredPropIds);
      if (cast.ancientArchetypeIds?.length) setFactoryAncientArchetypeIds(cast.ancientArchetypeIds);
      if (cast.identityLockZh) setFactoryIdentityLockZh(cast.identityLockZh);
      if (cast.wardrobePropContinuityIds?.[0]) {
        setFactoryWardrobeId(cast.wardrobePropContinuityIds[0]);
      }
      if (cast.lane === "urban" && cast.characterIds?.length) {
        const restoredFemale = stripGhostUrbanLeadId(cast.characterIds[0]);
        const restoredMale = stripGhostUrbanLeadId(cast.characterIds[1]);
        if (restoredFemale) setFactoryFemaleId(restoredFemale);
        if (restoredMale) setFactoryMaleId(restoredMale);
      }
      if (cast.artStyleId) setFactoryArtStyleId(cast.artStyleId as ManhuaArtStyleId);
    }
    // 胜出草稿补写本机时也必须用同一份清洗结果；写回原始 draft 会在下一次
    // 刷新时把刚从 UI 清掉的都市选角/manual/道具再次复活。
    const repairedWriterSession =
      cast && session.projectBible
        ? {
            ...session,
            projectBible: {
              ...session.projectBible,
              cast: { ...cast, propIds: restoredPropIds },
            },
          }
        : session;
    const repairedFactoryPrefs = restoreUrbanLeads
      ? prefs
      : {
          ...prefs,
          femaleId: "",
          maleId: "",
          femaleLeadManual: false,
          maleLeadManual: false,
        };
    return repairLocalFromCloudDraft({
      ...draft,
      writerSession: repairedWriterSession,
      factoryPrefs: repairedFactoryPrefs,
    });
  }, [canUseSeedance25, factoryDefaultVideoModel, manhuaUiMode]);


  /** 手动备份（用户拍板：只有用户点上传才存云） */
  const latestDraftSnapshotRef = useRef<Parameters<typeof buildLocalCloudDraftSnapshot>[0] | null>(null);
  // Bind each save callback to its render's account/project/restore generation.
  // A late render receipt must not adopt the current project's identity on entry.
  const vfxPersistenceScope = currentVfxScopeRef.current;
  const vfxPersistenceEpoch = manhuaOutboundEpochRef.current;
  const currentVfxSaveReady = useRef(false);
  currentVfxSaveReady.current = Boolean(user?.id && vfxScopeKey && cloudSyncReady && !factoryBusy && !writerBusy);
  const persistManhuaVfxState = useCallback(async (raw: ManhuaVfxState) => {
    const scope = vfxPersistenceScope;
    const epoch = vfxPersistenceEpoch;
    if (currentVfxScopeRef.current !== scope || manhuaOutboundEpochRef.current !== epoch)
      throw new Error("作品或备份状态已变化，未将旧特效回执写入当前作品；请回到原作品查询原任务");
    if (!currentVfxSaveReady.current || raw.scopeKey !== vfxScopeKey || backupOperationRef.current || cloudConflictRef.current)
      throw new Error("当前作品未就绪或正在制作，请稍后保存特效配置");
    const previous = manhuaVfxByScopeRef.current[vfxScopeKey];
    if (previous && !manhuaVfxStateSchema.safeParse(previous).success)
      throw new Error("已保存的特效记录需要恢复，未覆盖原记录，请先导出备份");
    const next = mergeManhuaVfxState(previous, raw);
    const snapshot = latestDraftSnapshotRef.current;
    if (!snapshot) throw new Error("当前作品快照尚未就绪，请稍后重试");
    const states = { ...manhuaVfxByScopeRef.current, [vfxScopeKey]: next };
    const updated = { ...snapshot, blocks: blocksRef.current, factoryPrefs: { ...snapshot.factoryPrefs, manhuaVfxByScope: states }, clientUpdatedAt: new Date().toISOString() };
    const local = persistManhuaDraftLocally({ ...updated, blocks: blocksRef.current as CanvasBlock[], edges: snapshot.edges as CanvasEdge[] });
    if (!local.writerOk || !local.canvasOk || !local.prefsOk || !local.atOk)
      throw new Error("特效配置尚未完整保存，未提交渲染，请保留页面重试");
    // Retain the exact request intent locally even when the subsequent cloud write is uncertain.
    manhuaVfxByScopeRef.current = states;
    setManhuaVfxByScope(states);
    latestDraftSnapshotRef.current = updated;
    const saved = await syncCloudDraftPayload(buildLocalCloudDraftSnapshot(updated));
    if (!saved) throw new Error("云端尚未确认特效配置，未提交新渲染，请保留原请求记录重试");
    if (currentVfxScopeRef.current !== scope || manhuaOutboundEpochRef.current !== epoch || backupOperationRef.current || cloudConflictRef.current)
      throw new Error("作品或备份状态已变化，原配置已保存，未继续提交渲染");
    return next;
  }, [vfxScopeKey, vfxPersistenceScope, vfxPersistenceEpoch, syncCloudDraftPayload]);

  const artMotionScopeKey = `art:${user?.id || ""}:${projectScope?.projectId || "legacy-workspace"}`;
  const persistArtMotionBlock = useCallback(async (id: string, state: ArtMotionState, expected: ArtMotionState | null, adopt?: {url:string;gcsUri:string;useAsSegment?:boolean}) => {
    const scope=vfxPersistenceScope,epoch=vfxPersistenceEpoch;
    const check=()=>{
      if(currentVfxScopeRef.current!==scope||manhuaOutboundEpochRef.current!==epoch||backupOperationRef.current||cloudConflictRef.current||!user?.id||!cloudSyncReady)
        throw new Error("作品或备份状态已变化，请回到原作品继续动画任务");
    };
    check();const parsed=artMotionStateSchema.parse(state),current=blocksRef.current;
    const old=current.find(b=>b.id===id);
    if(expected===null?!!old:!old||JSON.stringify(old.artMotion)!==JSON.stringify(expected))throw new Error("动画记录已变化，未覆盖较新的方案");
    const source=parsed.spec.stageAnimation;
    const sourceClip=source ? current.find(b=>b.id===source.clipId) : undefined;
    if(source && (adopt || parsed.request?.status==="submitting"))requireCurrentStageAnimation(current,latestCustomAssetRefs.current,source);
    if(sourceClip && (adopt || parsed.request?.status==="submitting"))assertCurrentStageAnimationAudio(sourceClip,parsed.spec);
    const block=old??{...defaultCanvasBlock("video",80,80),id,...(sourceClip && getBlockEpisodeIndex(sourceClip) ? {episodeIndex:getBlockEpisodeIndex(sourceClip)!} : {})};
    const updated:CanvasBlock={...block,artMotion:parsed,prompt:parsed.spec.title||"艺术动画",...(adopt?{
      outputUrl:adopt.url,outputUrls:[adopt.url],status:"done" as const,
      uploadedAssets:[...block.uploadedAssets.filter(a=>a.id!==`art-output-${parsed.request?.id}`),{id:`art-output-${parsed.request?.id}`,url:adopt.url,previewUrl:adopt.url,gcsUri:adopt.gcsUri,fileName:parsed.spec.title||"艺术动画",kind:"video" as const,mimeType:parsed.request?.spec.alpha?"video/quicktime":"video/mp4"}],
    }:{})};
    let next=old?current.map(b=>b.id===id?updated:b):[...current,updated];
    if(adopt?.useAsSegment){
      if(!source || !sourceClip)throw new Error("缺少当前分段来源，未采用到剪辑");
      const episode=getBlockEpisodeIndex(sourceClip)??1;
      if(!queuedManhuaClipBlocks(current,episode,resolveManhuaEpisodeClipVideoModel(current,episode)).some(b=>b.id===sourceClip.id))
        throw new Error("动画来源不属于当前分段计划，未替换剪辑版本");
      const adoptedClip=adoptStageAnimationAsClip(sourceClip,parsed,adopt);
      next=next.map(b=>b.id===sourceClip.id?adoptedClip:b);
    }
    const snap=latestDraftSnapshotRef.current;if(!snap)throw new Error("作品快照尚未就绪，请稍后保存");
    const draft={...snap,blocks:next,clientUpdatedAt:new Date().toISOString()};
    const local=persistManhuaDraftLocally({...draft,blocks:next,edges:snap.edges as CanvasEdge[]});
    if(!local.canvasOk||!local.writerOk||!local.prefsOk||!local.atOk)throw new Error("动画尚未完整保存，未提交新任务");
    blocksRef.current=next;setBlocks(next);latestDraftSnapshotRef.current=draft;
    if(!await syncCloudDraftPayload(buildLocalCloudDraftSnapshot(draft)))throw new Error("云端尚未确认动画方案，原请求编号已保留，请续查");
    check();
  },[vfxPersistenceScope,vfxPersistenceEpoch,user?.id,cloudSyncReady,syncCloudDraftPayload]);
  const renderStageAnimation=useCallback(async (raw:ArtMotionSpec)=>{
    const spec=artMotionSpecSchema.parse(raw),source=spec.stageAnimation;
    if(!source)throw new Error("缺少场景动画原工程");
    requireCurrentStageAnimation(blocksRef.current,latestCustomAssetRefs.current,source);
    const prior=blocksRef.current.find(b=>b.artMotion?.request && ["submitting","queued","running"].includes(b.artMotion.request.status)
      && JSON.stringify(b.artMotion.request.spec.stageAnimation)===JSON.stringify(source));
    if(prior?.artMotion && JSON.stringify(prior.artMotion.spec)!==JSON.stringify(spec))throw Error("本段已有不同配乐或配置的在途动画，请先续查原任务");
    const id=prior?.id??`art-motion-${crypto.randomUUID()}`;
    const state:ArtMotionState=prior?.artMotion??{version:1,spec,history:[],request:{id:crypto.randomUUID(),spec,status:"submitting"}};
    if(!prior)await persistArtMotionBlock(id,state,null);
    const receipt=await queueBurnSubtitleMutation.mutateAsync({action:"art_motion",scopeKey:artMotionScopeKey,requestId:state.request!.id,params:state.request!.spec});
    await persistArtMotionBlock(id,{...state,request:{...state.request!,jobId:receipt.jobId,status:normalizeArtMotionJobStatus(receipt.status)}},state);
    window.dispatchEvent(new CustomEvent("art-motion-open",{detail:{blockId:id}}));
  },[persistArtMotionBlock,artMotionScopeKey,queueBurnSubtitleMutation]);
  const createArtMotionBlock=useCallback(async()=>{
    const id=`art-motion-${crypto.randomUUID()}`;
    await persistArtMotionBlock(id,{version:1,spec:defaultArtMotionSpec(),history:[]},null);
    return id;
  },[persistArtMotionBlock]);

  const persistImageWorldBlocks = useCallback(async (updates: ImageWorldBlockUpdate[], asset?: ManhuaCustomAssetRef) => {
    const scope=vfxPersistenceScope, epoch=vfxPersistenceEpoch;
    const check=()=>{if(currentVfxScopeRef.current!==scope||manhuaOutboundEpochRef.current!==epoch||backupOperationRef.current||cloudConflictRef.current||!user?.id||!cloudSyncReady)throw new Error("作品或备份状态已变化，未写入旧拆景回执");};
    check();const current=blocksRef.current;
    for(const u of updates){const old=current.find(b=>b.id===u.next.id);if(u.expected===null?!!old:!old||JSON.stringify(old)!==JSON.stringify(u.expected))throw new Error("节点已有较新的内容，未覆盖原记录");if(u.next.imageWorld)imageWorldStateSchema.parse(u.next.imageWorld);}
    const map=new Map(updates.map(u=>[u.next.id,u.next]));
    const next=[...current.map(b=>map.get(b.id)||b),...updates.filter(u=>u.expected===null).map(u=>u.next)];
    const snapshot=latestDraftSnapshotRef.current;if(!snapshot)throw new Error("作品快照尚未就绪");
    const refs=asset?normalizeManhuaCustomAssetRefs([...latestCustomAssetRefs.current.filter(r=>r.id!==asset.id),asset]):latestCustomAssetRefs.current;
    if(asset&&!refs.some(r=>r.id===asset.id))throw new Error("素材库未接受此候选，原记录保留");
    const draft={...snapshot,blocks:next,writerSession:{...snapshot.writerSession,customAssetRefs:refs},factoryPrefs:{...snapshot.factoryPrefs,customAssetRefs:refs},clientUpdatedAt:new Date().toISOString()};
    const local=persistManhuaDraftLocally({...draft,blocks:next,edges:snapshot.edges as CanvasEdge[]});
    if(!local.canvasOk||!local.writerOk||!local.prefsOk||!local.atOk)throw new Error("拆景记录尚未完整保存，未继续提交");
    blocksRef.current=next;setBlocks(next);latestDraftSnapshotRef.current=draft;if(asset){latestCustomAssetRefs.current=refs;setCustomAssetRefs(refs);}
    if(!await syncCloudDraftPayload(buildLocalCloudDraftSnapshot(draft)))throw new Error("云端尚未确认保存，原请求记录已保留，请勿重复生成");
    check();
  },[vfxPersistenceScope,vfxPersistenceEpoch,user?.id,cloudSyncReady,syncCloudDraftPayload]);

  const backupOperationRef = useRef<null | "upload" | "restore" | "export" | "import">(null);
  const [cloudBackupBusy, setCloudBackupBusy] = useState<typeof backupOperationRef.current>(null);
  const [backupExportProgress, setBackupExportProgress] = useState<string | null>(null);
  const projectCloudTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const projectCloudLast = useRef("");
  const projectCloudPending = useRef("");
  useEffect(() => {
    if (!projectScope || !cloudSyncReady || !user?.id) return;
    const tick = () => {
      const snap = latestDraftSnapshotRef.current;
      if (!snap || cloudConflictRef.current || backupOperationRef.current || autoBackupInFlightRef.current || cloudDraftSyncInFlightRef.current) return;
      const fingerprint = JSON.stringify({...snap, clientUpdatedAt:undefined});
      if (fingerprint === projectCloudLast.current || fingerprint === projectCloudPending.current) return;
      projectCloudPending.current = fingerprint;
      void syncCloudDraftPayload(buildLocalCloudDraftSnapshot(snap)).then(ok => {
        if (ok) projectCloudLast.current = fingerprint;
      }).catch(() => { toast.error("作品尚未同步到云端，本机内容保留，将继续重试。"); }).finally(() => {projectCloudPending.current="";});
    };
    projectCloudTimer.current = setInterval(tick, 5000);
    tick();
    return () => {if(projectCloudTimer.current)clearInterval(projectCloudTimer.current);};
  }, [cloudSyncReady, user?.id, syncCloudDraftPayload]);

  /** 自动备份去重标记：上次自动上云的快照序列化；手动上传后清空，让下个周期重新校准 */
  const lastAutoBackupSerializedRef = useRef("");
  const autoBackupInFlightRef = useRef(false);
  /** 快照体检:节点数/图片数,备份收据与回填对比都用它(0820 用户拍板:凭证防争执) */
  const countDraftPayloadStats = useCallback((payload: { canvas?: { blocks?: unknown[] } }) => {
    const blocks = (payload?.canvas?.blocks || []) as Array<Record<string, unknown>>;
    const images = collectManhuaBackupImageSources(payload as Parameters<typeof collectManhuaBackupImageSources>[0]).length;
    return { nodes: blocks.length, images };
  }, []);
  /**
   * 倒出(0820 用户拍板:必须连图片二进制一起打包):
   * zip = snapshot.json + assets/*.png + assets-manifest.json。
   * 图优先取本机媒体库(零网络零过期),没有再拉线上;打包失败的逐张记进收据,不静默。
   * 包含图片字节及工作区引用；视频、音轨、3D 文件仍需单独备份。
   */
  const exportBackupFile = useCallback(async () => {
    if (backupOperationRef.current) return;
    if (autoBackupInFlightRef.current) {
      toast.message("自动备份正在进行，请稍后再试");
      return;
    }
    const snap = latestDraftSnapshotRef.current;
    if (!snap) {
      toast.error("当前没有可导出的工作区内容");
      return;
    }
    backupOperationRef.current = "export";
    setCloudBackupBusy("export");
    setBackupExportProgress("正在准备备份…");
    try {
      const payload = buildLocalCloudDraftSnapshot(snap);
      const stats = countDraftPayloadStats(payload);
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      zip.file("snapshot.json", JSON.stringify(payload));
      const imageSources = collectManhuaBackupImageSources(payload);
      const urls = new Set(imageSources.map((item) => item.sourceUrl));
      const manifest: Array<{ file: string; sourceUrl: string; mime: string }> = [];
      const failed: string[] = [];
      let idx = 0;
      let processed = 0;
      for (const { sourceUrl: url, gcsUri } of imageSources) {
        setBackupExportProgress(`正在收集图片 ${++processed}/${imageSources.length}…`);
        let blob: Blob | null = null;
        let mime = "image/png";
        // 本机媒体库优先
        const localPtr = resolveUrlForLocalPersist(url);
        if (localPtr && isLocalMediaPointer(localPtr)) {
          const rec = await getLocalMediaRecord(localMediaPointerId(localPtr));
          if (rec?.blob?.size) {
            blob = rec.blob;
            mime = rec.mime || mime;
          }
        }
        if (!blob) {
          const storageUri = gcsUri || assetImageGcsUri(url);
          const rec = await getLocalMediaRecordBySource(url) || (storageUri ? await getLocalMediaRecordBySource(storageUri) : null);
          if (rec?.blob?.size) {
            blob = rec.blob;
            mime = rec.mime || mime;
          }
        }
        if (!blob) {
          try {
            const storageUri = gcsUri || assetImageGcsUri(url);
            const readUrl = storageUri ? await resolveCanvasMaterialUrl(storageUri) : url;
            const res = await fetch(readUrl, { credentials: readUrl.startsWith("/") ? "include" : "omit", signal: AbortSignal.timeout(30_000) });
            if (res.ok) {
              const b = await res.blob();
              if (b.size > 0) {
                blob = b;
                mime = b.type || mime;
              }
            }
          } catch {
            /* 记入 failed */
          }
        }
        if (!blob) {
          failed.push(url.slice(0, 120));
          continue;
        }
        try {
          await assertManhuaBackupImage(blob, mime);
        } catch {
          failed.push(url.slice(0, 120));
          continue;
        }
        idx += 1;
        const ext = mime.includes("jpeg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
        const file = `assets/${String(idx).padStart(3, "0")}.${ext}`;
        zip.file(file, blob);
        manifest.push({ file, sourceUrl: url, mime });
      }
      zip.file("assets-manifest.json", JSON.stringify(manifest));
      setBackupExportProgress("图片收集结束，正在打包备份文件…");
      const out = await zip.generateAsync({ type: "blob", compression: "STORE" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(out);
      a.download = `漫剧工作区备份-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      if (failed.length) {
        toast.warning(`备份包已导出:节点 ${stats.nodes}、图打包 ${manifest.length}/${urls.size} 张;${failed.length} 张未取得可用图片（链接失效或内容损坏），快照仍保留其地址；请勿作为完整图片备份`);
      } else {
        toast.success(`备份包已导出:节点 ${stats.nodes} 个、图片 ${manifest.length} 张随包；视频、音轨及 3D 文件请另行备份`);
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? maskMediaProviderDetails(e.message) : "导出失败");
    } finally {
      backupOperationRef.current = null;
      setCloudBackupBusy(null);
      setBackupExportProgress(null);
    }
  }, [countDraftPayloadStats]);
  /** 从本机备份导入:zip(带图回灌本机媒体库)或旧版纯 JSON;与云端回填同一条恢复通道 */
  const importBackupFile = useCallback(async (file: File) => {
    if (backupOperationRef.current) return;
    if (autoBackupInFlightRef.current) {
      toast.message("自动备份正在进行，请稍后再试");
      return;
    }
    backupOperationRef.current = "import";
    setCloudBackupBusy("import");
    try {
      let draft: Record<string, unknown> & { canvas?: { blocks?: unknown[] }; clientUpdatedAt?: string };
      let restoredImages = 0;
      const pendingImages: Array<{ sourceUrl: string; blob: Blob; mime: string }> = [];
      if (/\.zip$/i.test(file.name)) {
        const { default: JSZip } = await import("jszip");
        const zip = await JSZip.loadAsync(file);
        const snapRaw = await zip.file("snapshot.json")?.async("string");
        if (!snapRaw) throw new Error("备份包里缺 snapshot.json");
        draft = JSON.parse(snapRaw);
        const maniRaw = await zip.file("assets-manifest.json")?.async("string");
        const manifest: Array<{ file: string; sourceUrl: string; mime: string }> = maniRaw ? JSON.parse(maniRaw) : [];
        if (!Array.isArray(manifest)) throw new Error("备份图片清单格式不对");
        for (const m of manifest) {
          if (!m || typeof m.file !== "string" || !m.file.trim() || m.file.startsWith("/") || m.file.includes("\\") || m.file.split("/").some((part) => part === "..") || typeof m.sourceUrl !== "string" || !m.sourceUrl.trim() || (m.mime !== undefined && typeof m.mime !== "string")) {
            throw new Error("备份图片清单缺少有效来源或文件");
          }
          const entry = zip.file(m.file);
          if (!entry) throw new Error("备份包缺少清单中的图片，尚未恢复工作区");
          const blob = await entry.async("blob");
          if (!blob.size) throw new Error("备份包包含空图片，尚未恢复工作区");
          await assertManhuaBackupImage(blob, m.mime);
          // 这里只解析到内存，用户确认之前不写本机缓存或当前工作区。
          pendingImages.push({
            blob: new Blob([blob], { type: m.mime || "image/png" }),
            mime: m.mime || "image/png",
            sourceUrl: m.sourceUrl,
          });
        }
      } else {
        draft = JSON.parse(await file.text());
      }
      // 先预跑真实同步恢复转换；坏快照不能在落图片后才抛错并留下半恢复状态。
      draft = prepareManhuaBackupRestore(draft) as unknown as typeof draft;
      const stats = countDraftPayloadStats(draft as { canvas?: { blocks?: unknown[] } });
      const at = String(draft.clientUpdatedAt || "").slice(0, 16) || "未知时间";
      const cur = latestDraftSnapshotRef.current;
      const curStats = cur ? countDraftPayloadStats(buildLocalCloudDraftSnapshot(cur)) : null;
      const curLine = curStats ? `;当前工作区:节点 ${curStats.nodes}、图 ${curStats.images}` : "";
      const imgLine = pendingImages.length ? `,随包图片 ${pendingImages.length} 张待恢复` : "";
      if (!window.confirm(`将用备份(${at},节点 ${stats.nodes}、图 ${stats.images}${imgLine}${curLine})覆盖当前工作区。确定导入?`)) return;
      if (pendingImages.length) {
        const backupSources = new Map(collectManhuaBackupImageSources(draft as Parameters<typeof collectManhuaBackupImageSources>[0]).map((source) => [source.sourceUrl, source.gcsUri]));
        restoredImages = await importLocalMediaRecords(pendingImages.map((item) => ({ ...item, gcsUri: backupSources.get(item.sourceUrl) || assetImageGcsUri(item.sourceUrl) })));
      }
      applyCloudDraftToUi(draft as Parameters<typeof applyCloudDraftToUi>[0]);
      toast.success(restoredImages ? `已回填:${restoredImages} 张图从备份包本机回灌` : "已从备份文件回填");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? maskMediaProviderDetails(e.message) : "备份文件解析失败");
    } finally {
      backupOperationRef.current = null;
      setCloudBackupBusy(null);
    }
  }, [countDraftPayloadStats, applyCloudDraftToUi]);
  const uploadCloudBackupNow = useCallback(async () => {
    if (backupOperationRef.current) return;
    if (autoBackupInFlightRef.current) {
      toast.message("自动备份正在进行，请稍后再试");
      return;
    }
    const snap = latestDraftSnapshotRef.current;
    if (!snap) {
      toast.error("当前没有可备份的工作区内容");
      return;
    }
    backupOperationRef.current = "upload";
    setCloudBackupBusy("upload");
    try {
      const payload = buildLocalCloudDraftSnapshot(snap);
      const confirmed = await syncCloudDraftPayload(payload);
      lastAutoBackupSerializedRef.current = "";
      const stats = countDraftPayloadStats(payload);
      if (confirmed) {
        toast.success(`备份完成:节点 ${stats.nodes} 个、图片 ${stats.images} 张已入云端`);
      } else if (cloudConflictRef.current) {
        toast.error("云端已有其他版本，已暂停上传。请先导出本机副本，再读取云端版本。");
      } else {
        // false = 走了兜底通道,成败未知——不许把"未知"谎报成"已入云端"(复审 P1-6)
        toast.message("备份已转入备用通道处理,完成前请勿视为已入云;稍后可再点一次确认");
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? maskMediaProviderDetails(e.message) : "备份上传失败，请稍后重试");
    } finally {
      backupOperationRef.current = null;
      setCloudBackupBusy(null);
    }
  }, [syncCloudDraftPayload, countDraftPayloadStats]);
  /**
   * 自动云备份（2026-08-20 用户拍板：15 分钟检查一次,有新增图片/节点才上云,没新增不动；
   * 覆盖旧「只有用户点上传才存云」口径）。内容没变或上一发在途就跳过；
   * 失败静默，下个周期自然重试——不拿报错打扰创作。
   */
  useEffect(() => {
    const tick = async () => {
      if (autoBackupInFlightRef.current || backupOperationRef.current) return;
      const snap = latestDraftSnapshotRef.current;
      if (!snap) return;
      const payload = buildLocalCloudDraftSnapshot(snap);
      let serialized = "";
      try {
        serialized = JSON.stringify(payload);
      } catch {
        serialized = "";
      }
      if (serialized && serialized === lastAutoBackupSerializedRef.current) return;
      autoBackupInFlightRef.current = true;
      try {
        const ok = await syncCloudDraftPayload(payload);
        // 只有确认落云才记「已备份」；跳过/兜底未知一律留给下个周期重试（审查建议 1）
        if (ok && serialized) lastAutoBackupSerializedRef.current = serialized;
      } catch {
        /* 静默：下个周期重试 */
      } finally {
        autoBackupInFlightRef.current = false;
      }
    };
    const timer = window.setInterval(() => {
      void tick();
    }, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [syncCloudDraftPayload]);
  const restoreCloudBackupNow = useCallback(async () => {
    if (backupOperationRef.current) return;
    if (autoBackupInFlightRef.current || cloudDraftSyncInFlightRef.current) {
      toast.message("备份正在进行，请稍后再读取云端版本");
      return;
    }
    backupOperationRef.current = "restore";
    setCloudBackupBusy("restore");
    try {
      // 回填前强制取最新云备份，别用登录时的旧缓存
      const fresh = await cloudDraftQuery.refetch();
      if (fresh.isError) throw new Error("云端读取失败，本机原稿保留");
      const draft = fresh.data?.draft;
      if (!draft) {
        toast.error("云端没有备份可回填");
        return;
      }
      const at = String(draft.clientUpdatedAt || "").slice(0, 16) || "未知时间";
      const cloudStats = countDraftPayloadStats(draft);
      const cur = latestDraftSnapshotRef.current;
      const curStats = cur ? countDraftPayloadStats(buildLocalCloudDraftSnapshot(cur)) : null;
      const compareLine = curStats
        ? `\n当前工作区:节点 ${curStats.nodes} 个、图 ${curStats.images} 张 → 云端快照:节点 ${cloudStats.nodes} 个、图 ${cloudStats.images} 张`
        : "";
      if (
        !window.confirm(
          `将用云端备份（${at}）覆盖当前工作区，本机未上传的改动会丢失。${compareLine}\n确定回填？`,
        )
      ) {
        return;
      }
      if (projectScope && !fresh.data?.generation) throw new Error("云端版本凭据缺失，请刷新后重试");
      latestDraftSnapshotRef.current = null;
      clearDraftBaseGeneration();
      const saved = applyCloudDraftToUi(draft);
      acceptCloudGeneration(fresh.data?.generation, saved.writerOk && saved.canvasOk && saved.prefsOk && saved.atOk);
      cloudConflictRef.current = false;
      setCloudConflict(false);
      projectCloudLast.current = "";
      toast.success("已从云端备份回填");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? maskMediaProviderDetails(e.message) : "回填失败，请稍后重试");
    } finally {
      backupOperationRef.current = null;
      setCloudBackupBusy(null);
    }
  }, [cloudDraftQuery, applyCloudDraftToUi, countDraftPayloadStats, acceptCloudGeneration]);

  /** 登录后：云端与本机比新，胜出方驱动 UI，并补写较弱一侧 */
  useEffect(() => {
    if (!user?.id) {
      cloudHydrateDoneRef.current = false;
      setCloudSyncReady(false);
      return;
    }
    if (cloudHydrateDoneRef.current) return;
    if (cloudDraftQuery.isLoading || cloudDraftQuery.isFetching) return;
    if (projectScope && cloudDraftQuery.isError) {
      setCloudSyncReady(false);
      toast.error("作品云端读取失败，已暂停云端保存；本机内容保留，请重试读取。");
      return;
    }
    // 用户正在取回的本机稿保持只读原状，重试成功也须另行确认替换。
    if (projectScope && localRecoveryViewed && !allowViewedDraftReplacement) return;
    cloudHydrateDoneRef.current = true;

    const localParts = readLocalDraftPartsForHydrate();
    const remoteGeneration = cloudDraftQuery.data?.generation;
    const hasLocal = Boolean(localParts.writer || localParts.canvas || localParts.prefs);
    // 另一设备推进过云版本时，本机稿不能因时间戳较新就自动覆盖；旧客户端无凭据也先保留。
    const openingConflict = Boolean(projectScope && hasLocal && !localParts.readFailed &&
      cloudDraftQuery.data?.draft && readDraftBaseGeneration() !== remoteGeneration);
    if (projectScope) {
      if (openingConflict || !remoteGeneration) pauseConflictedDraft();
      else acceptCloudGeneration(remoteGeneration, false);
    }
    const choice = chooseManhuaDraftHydrate({
      cloud: openingConflict ? null : cloudDraftQuery.data?.draft ?? null,
      localWriter: localParts.writer,
      localCanvas: localParts.canvas,
      localPrefs: localParts.prefs,
      localClientUpdatedAt: localParts.clientUpdatedAt,
      localReadFailed: localParts.readFailed,
    });

    // The old render must not be uploaded while the chosen cloud state is applied.
    latestDraftSnapshotRef.current = null;
    if (choice.source === "cloud" && projectScope) {
      // Opening an independently selected work loads that work's own saved content.
      clearDraftBaseGeneration();
      const saved = applyCloudDraftToUi(choice.draft);
      if (saved.writerOk && saved.canvasOk && saved.prefsOk && saved.atOk && remoteGeneration) saveDraftBaseGeneration(remoteGeneration);
    } else if (choice.source === "cloud") {
      // 备份手动化（用户 2026-08-10 拍板）：云端较新也**绝不自动覆盖本机**——
      // 用户正在生图/出片/精修时被静默回填，一切成果变泡影（实际发生过）。
      // 只提示有备份可回填，恢复动作交给顶栏「回填备份」按钮（带确认）。
      toast.message(
        `云端有较新备份（${String(choice.draft.clientUpdatedAt).slice(0, 16)}）。如需恢复请点顶栏「回填备份」；当前工作区不受影响。`,
      );
      pushDebug("cloudDraft:hydrate-skip-auto", {
        level: "ok",
        detail: `cloud newer · blocks=${choice.draft.canvas.blocks.length} · at=${choice.draft.clientUpdatedAt}`,
      });
    } else if (choice.source === "local") {
      // 备份手动化：本机较新也不再自动上传——上传只走「上传备份」按钮
      // 本机读失败键再尽力写一次
      persistManhuaDraftLocally({
        writerSession: choice.draft.writerSession,
        // 本机胜出时使用本机原稿，不经云字段白名单再清洗一次。
        blocks: localParts.canvas?.blocks || [],
        edges: localParts.canvas?.edges || [],
        factoryPrefs: choice.draft.factoryPrefs,
        clientUpdatedAt: choice.draft.clientUpdatedAt,
      });
    } else if (cloudDraftQuery.isError) {
      pushDebug("cloudDraft:hydrate-skip", {
        level: "warn",
        detail: "云端暂不可用，继续本机通路",
      });
    }

    if (projectScope && !openingConflict && choice.source !== "cloud" && remoteGeneration) saveDraftBaseGeneration(remoteGeneration);
    setCloudSyncReady(true);
  }, [
    user?.id,
    cloudDraftQuery.isLoading,
    cloudDraftQuery.isFetching,
    cloudDraftQuery.isError,
    cloudDraftQuery.data?.draft,
    cloudDraftQuery.data?.generation,
    localRecoveryViewed,
    allowViewedDraftReplacement,
    acceptCloudGeneration,
    pauseConflictedDraft,
    applyCloudDraftToUi,
    syncCloudDraftPayload,
    pushDebug,
  ]);

  /** 登录后更新本机草稿快照；云端备份由顶部入口手动触发。 */
  useEffect(() => {
    if (!user?.id || !cloudSyncReady) return;
    // 扩写/出片期间停云同步，避免直传狂刷拖死长任务
    if (factoryBusy || writerBusy) return;
    const clientUpdatedAt = new Date().toISOString();
    const factoryPrefs = {
      manhuaVfxByScope,
      narrativeLightingId: factoryNarrativeLightingId,
      narrativeLightingManual,
      topic: factoryTopic,
      femaleId: factoryFemaleId,
      maleId: factoryMaleId,
      artStyleId: factoryArtStyleId,
      femaleLeadManual,
      maleLeadManual,
      artStyleManual,
      customAssetRefs,
      shareAssetToLibrary,
      directorBoardMainByEpisode,
      directorBoardBySegment,
      directorBoardMotionOverlayBySegment,
      assetSelectionScopeKey: manhuaAssetSelectionScopeKey(factoryTopic, projectBible?.assetCanon),
    };
    const writerSession = {
      ...(projectScope && isMvProject && (!initialWriterSession || initialWriterSession.workspaceKind === "mv") ? { workspaceKind: "mv" as const } : {}),
      topic: factoryTopic,
      brief: writerBrief,
      novelDraft,
      novelOrigin: novelOriginRef.current,
      episodeCount: writerEpisodeCount,
      focusEpisode: writerFocusEpisode,
      writerPack,
      writerConfirmed,
      directorUnlocked,
      projectBible,
      manhuaUiMode,
      assetsSkipped,
      workflowPhase,
      editTransitionByEpisode,
      customAssetRefs,
      characterVoiceLocks,
      audioReferenceLock,
      characterLookSets,
      segmentLookBindings,
      segmentCapacityModeByEpisode,
      stylePack,
      shareAssetToLibrary,
      publicTemplateId,
      directorStrategyContract,
      directionSelection,
      // 只存真选过的档。存自动预选值会让下次打开时把它当显式选型，
      // 一张历史 2.5 画布重开两次就被静默改成 mini
      videoModel: explicitWriterVideoModel,
      deliveryPackage,
      cineVocabLocale: factoryCineVocabLocale,
      chainIgnoreByScene,
    };
    // 本机双写补强（与既有 LS effect 叠加；失败不阻断）
    const localWrite = persistManhuaDraftLocally({
      writerSession,
      blocks,
      edges,
      factoryPrefs,
      clientUpdatedAt,
    });
    setNovelSaveError(Boolean(novelDraft?.text) && !localWrite.writerOk);
    // 手动上传按钮从这个 ref 取当前工作区快照
    latestDraftSnapshotRef.current = { writerSession, blocks, edges, factoryPrefs, clientUpdatedAt, manhuaActionPlans };

    // 备份手动化（用户 2026-08-10 拍板）：防抖自动上传拆除——云备份只在用户
    // 点「上传备份」时发生。本机 persistManhuaDraftLocally 双写保留（防刷新丢失，
    // 那是本地工作区不是云备份）。
  }, [
    manhuaVfxByScope,
    user?.id,
    cloudSyncReady,
    factoryBusy,
    writerBusy,
    factoryTopic,
    writerBrief,
    novelDraft,
    writerEpisodeCount,
    writerFocusEpisode,
    writerPack,
    writerConfirmed,
    directorUnlocked,
    projectBible,
    manhuaUiMode,
    assetsSkipped,
    workflowPhase,
    editTransitionByEpisode,
    customAssetRefs,
    characterVoiceLocks,
    audioReferenceLock,
    characterLookSets,
    segmentLookBindings,
    segmentCapacityModeByEpisode,
    stylePack,
    shareAssetToLibrary,
    directorBoardMainByEpisode,
    directorBoardBySegment,
    directorBoardMotionOverlayBySegment,
    publicTemplateId,
    directorStrategyContract,
    explicitWriterVideoModel,
    deliveryPackage,
    factoryCineVocabLocale,
    chainIgnoreByScene,
    blocks,
    edges,
    factoryFemaleId,
    factoryMaleId,
    factoryArtStyleId,
    femaleLeadManual,
    maleLeadManual,
    artStyleManual,
    factoryNarrativeLightingId,
    narrativeLightingManual,
    // 审查 P2：本机双写快照里已经带 directionSelection，依赖也要带，否则只改导演卡不落盘
    directionSelection,
    // 1466 R1：快照里带 manhuaActionPlans，依赖也要带，否则只改时间轴再点「上传备份」传的是旧计划
    manhuaActionPlans,
    syncCloudDraftPayload,
  ]);

  /** 抽屉改造型后回写 Bible cast（保留 confirmedAt 与剧情正文） */
  useEffect(() => {
    if (!writerConfirmed || !projectBible) return;
    const sceneId = factorySceneId || projectBible.cast.sceneId || "";
    const wardrobeIds = factoryWardrobeId.trim()
      ? [factoryWardrobeId.trim()]
      : projectBible.cast.wardrobePropContinuityIds;
    const nextCast = {
      ...projectBible.cast,
      lane: castBundle.lane,
      characterIds: selectedCharacterIds,
      ancientArchetypeIds: factoryAncientArchetypeIds,
      artStyleId: factoryArtStyleId,
      sceneId: sceneId || undefined,
      propIds: factoryPropIds,
      wardrobePropContinuityIds: wardrobeIds,
      identityLockZh: factoryIdentityLockZh || projectBible.cast.identityLockZh,
    };
    const same =
      nextCast.lane === projectBible.cast.lane &&
      nextCast.artStyleId === projectBible.cast.artStyleId &&
      nextCast.sceneId === projectBible.cast.sceneId &&
      nextCast.identityLockZh === projectBible.cast.identityLockZh &&
      nextCast.characterIds.join("|") === projectBible.cast.characterIds.join("|") &&
      nextCast.ancientArchetypeIds.join("|") === projectBible.cast.ancientArchetypeIds.join("|") &&
      nextCast.propIds.join("|") === projectBible.cast.propIds.join("|") &&
      nextCast.wardrobePropContinuityIds.join("|") ===
        projectBible.cast.wardrobePropContinuityIds.join("|");
    if (same) return;
    setProjectBible({
      ...projectBible,
      cast: nextCast,
      focusEpisode: writerFocusEpisode,
      manualOverrides: {
        femaleLead: femaleLeadManual,
        maleLead: maleLeadManual,
        ancient: ancientManual,
        artStyle: artStyleManual,
        scene: sceneManual,
        props: propManual,
        wardrobe: wardrobeManual,
      },
    });
  }, [
    writerConfirmed,
    projectBible,
    castBundle.lane,
    selectedCharacterIds,
    factoryAncientArchetypeIds,
    factoryArtStyleId,
    factorySceneId,
    factoryPropIds,
    factoryWardrobeId,
    factoryIdentityLockZh,
    writerFocusEpisode,
    femaleLeadManual,
    maleLeadManual,
    ancientManual,
    artStyleManual,
    sceneManual,
    propManual,
    wardrobeManual,
  ]);
  const selectedCraftShotIds = useMemo(
    () => (factoryCraftShotId.trim() ? [factoryCraftShotId.trim()] : []),
    [factoryCraftShotId],
  );
  const selectedPathRecipeIds = useMemo(
    () => (factoryPathRecipeId.trim() ? [factoryPathRecipeId.trim()] : []),
    [factoryPathRecipeId],
  );
  const selectedNarrativeLightingIds = useMemo(
    () => (factoryNarrativeLightingId.trim() ? [factoryNarrativeLightingId.trim()] : []),
    [factoryNarrativeLightingId],
  );
  const selectedMaleHairstyleIds = useMemo(
    () => (factoryMaleHairstyleId.trim() ? [factoryMaleHairstyleId.trim()] : []),
    [factoryMaleHairstyleId],
  );
  const selectedMaleMicroIds = useMemo(
    () => (factoryMaleMicroId.trim() ? [factoryMaleMicroId.trim()] : []),
    [factoryMaleMicroId],
  );
  const selectedPromoLayoutIds = useMemo(
    () => (factoryPromoLayoutId.trim() ? [factoryPromoLayoutId.trim()] : []),
    [factoryPromoLayoutId],
  );
  const selectedActionRecipeIds = useMemo(
    () => (factoryActionRecipeId.trim() ? [factoryActionRecipeId.trim()] : []),
    [factoryActionRecipeId],
  );
  const selectedCineVocabIds = useMemo(
    () => (factoryCineVocabId.trim() ? [factoryCineVocabId.trim()] : []),
    [factoryCineVocabId],
  );
  const selectedWardrobeIds = useMemo(
    () => (factoryWardrobeId.trim() ? [factoryWardrobeId.trim()] : []),
    [factoryWardrobeId],
  );

  const debugInjectSummary = useMemo(() => {
    if (!debugMode) return "";
    const lines = [
      `topic: ${factoryTopic.trim() || "—"}`,
      `focusEpisode: ${writerFocusEpisode}`,
      `runScope: ${factoryRunScope}`,
      `castApply: ${castHardApplyReady ? "hard(after-writer)" : "soft-preview"} · lane=${castBundle.lane}`,
      `projectBible: ${summarizeManhuaProjectBible(projectBible)}`,
      `chars: ${selectedCharacterIds.join(",") || "—"}`,
      `ancient: ${factoryAncientArchetypeIds.join(",") || "—"}`,
      `artStyle: ${factoryArtStyleId}`,
      `imageEngine: gpt-image-2-2026-04-21 · keyart=library-pad+edit`,
      `genre/scene: ${factoryGenreId || "auto"} / ${factorySceneId || "auto"}`,
      `props: ${factoryPropIds.join(",") || "—"}`,
      `craft: ${selectedCraftShotIds.join(",") || "—"}`,
      `pathRecipe: ${selectedPathRecipeIds.join(",") || "—"}`,
      `actionRecipe: ${selectedActionRecipeIds.join(",") || "—"}`,
      `lighting: ${selectedNarrativeLightingIds.join(",") || "—"}`,
      `maleHair/micro: ${selectedMaleHairstyleIds.join(",") || "—"} / ${selectedMaleMicroIds.join(",") || "—"}`,
      `cineVocab: ${selectedCineVocabIds.join(",") || "—"}`,
      `wardrobe: ${selectedWardrobeIds.join(",") || "—"}`,
      `promo: ${selectedPromoLayoutIds.join(",") || "—"}`,
      `reverseMode: ${factoryReverseMode}`,
      `writerPack: ${writerPack ? `${writerPack.seriesTitle} · ${writerPack.episodes.length}ep · confirmed=${writerConfirmed}` : "—"}`,
      `progress: ${factoryProgress || "—"}`,
    ];
    return lines.join("\n");
  }, [
    debugMode,
    factoryTopic,
    writerFocusEpisode,
    factoryRunScope,
    castHardApplyReady,
    castBundle.lane,
    projectBible,
    selectedCharacterIds,
    factoryAncientArchetypeIds,
    factoryArtStyleId,
    factoryGenreId,
    factorySceneId,
    factoryPropIds,
    selectedCraftShotIds,
    selectedPathRecipeIds,
    selectedActionRecipeIds,
    selectedNarrativeLightingIds,
    selectedMaleHairstyleIds,
    selectedMaleMicroIds,
    selectedCineVocabIds,
    selectedWardrobeIds,
    selectedPromoLayoutIds,    factoryReverseMode,
    writerPack,
    writerConfirmed,
    factoryProgress,
  ]);

  const keyArtPreviewUrl = useMemo(() => {
    const key = blocks.find(
      (b) => b.id.startsWith("keyart-") && (b.outputUrl || b.outputUrls?.[0] || b.refImageUrl),
    );
    return key?.outputUrl || key?.outputUrls?.[0] || key?.refImageUrl || "";
  }, [blocks]);

  /**
   * 用户资产原数组继续用于画廊、编辑与草稿；生成链只读与当前 canon 对齐的安全视图。
   * 这样旧剧角色图和旧 primaryBindings 都能保留，但不会静默进入新剧本提示词。
   */
  const consumableCustomAssetRefs = useMemo(
    () =>
      consumableManhuaCustomAssetRefsForCanon(
        customAssetRefs,
        projectBible?.assetCanon,
      ),
    [customAssetRefs, projectBible?.assetCanon],
  );

  /** 已铺工厂板时：手法/动效/场景/反推档（已铺可同步）变更同步进节点，不必整板重铺（短防抖） */
  useEffect(() => {
    const hasFactory = blocks.some((b) => MANHUA_FACTORY_STAGE_ORDER.some((s) => b.id.startsWith(`${s}-`)));
    if (!hasFactory || factoryBusy) return;
    const timer = window.setTimeout(() => {
      setBlocks((prev) => {
        const next = applyFactoryPrefsToBlocks(prev, {
          directionCanon: activeDirectionCanon,
          craftShotIds: selectedCraftShotIds,          pathCameraRecipeIds: selectedPathRecipeIds,
          narrativeLightingIds: selectedNarrativeLightingIds,
          maleHairstyleIds: selectedMaleHairstyleIds,
          maleMicroExpressionIds: selectedMaleMicroIds,
          promoCoverLayoutIds: selectedPromoLayoutIds,
          actionCameraRecipeIds: selectedActionRecipeIds,
          cineVocabIds: selectedCineVocabIds,
            cineVocabLocale: factoryCineVocabLocale,
          wardrobePropContinuityIds: selectedWardrobeIds,
          sceneId: factorySceneId || undefined,
          propIds: factoryPropIds,
          genreId: factoryGenreId || undefined,
          characterIds: selectedCharacterIds,
          ancientArchetypeIds: factoryAncientArchetypeIds,
          identityLockZh: factoryIdentityLockZh || castBundle.identityLockZh,
          artStyleId: factoryArtStyleId,
          videoReverseOutputMode: factoryReverseMode,
          customRefs: consumableCustomAssetRefs,
          assetCanon: projectBible?.assetCanon,
        });
        const changed = next.some((b, i) => {
          const p = prev[i];
          return (
            !p ||
            p.prompt !== b.prompt ||
            p.videoReverseOutputMode !== b.videoReverseOutputMode ||
            p.pathCameraRecipeId !== b.pathCameraRecipeId ||
            p.refImageUrl !== b.refImageUrl ||
            p.imageMode !== b.imageMode
          );
        });
        if (!changed) return prev;
        saveCanvasState(next, edges);
        return next;
      });
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅跟工厂选择器
  }, [
    factoryCraftShotId,    factoryPathRecipeId,
    factoryNarrativeLightingId,
    factoryMaleHairstyleId,
    factoryMaleMicroId,
    factoryPromoLayoutId,
    factoryActionRecipeId,
    factoryCineVocabId,
    factoryWardrobeId,
    factorySceneId,
    factoryPropIds,
    factoryGenreId,
    factoryFemaleId,
    factoryMaleId,
    factoryAncientArchetypeIds,
    factoryIdentityLockZh,
    factoryArtStyleId,
    factoryReverseMode,
    consumableCustomAssetRefs,
    selectedCraftShotIds,    selectedPathRecipeIds,
    selectedNarrativeLightingIds,
    selectedMaleHairstyleIds,
    selectedMaleMicroIds,
    selectedPromoLayoutIds,
    selectedActionRecipeIds,
    selectedCineVocabIds,
    selectedWardrobeIds,
    selectedCharacterIds,
    // 审查 P2：换导演卡后「已铺节点同步设置」要真的跑一次，否则提示说会同步、实际不动
    activeDirectionCanon,
  ]);
  const craftShotGrouped = useMemo(() => {
    const cats: CraftShotCategory[] = ["lighting", "camera", "emotion", "transition"];
    return cats.map((category) => ({
      category,
      label: CRAFT_SHOT_CATEGORY_LABEL_ZH[category],
      items: CRAFT_SHOT_BANK.filter((e) => e.category === category),
    }));
  }, []);
  const writerContext = useMemo(() => {
    if (!writerConfirmed || !writerPack) return undefined;
    const addon = projectBible?.assetCanon
      ? formatWriterAssetCanonFactoryAddon(projectBible.assetCanon, writerFocusEpisode)
      : "";
    return composeWriterPackFactoryContext(writerPack, writerFocusEpisode, {
      assetCanonAddonZh: addon || undefined,
    });
  }, [writerConfirmed, writerPack, writerFocusEpisode, projectBible?.assetCanon]);

  const assetScriptAlign = useMemo(
    () =>
      evaluateManhuaAssetScriptAlignment({
        assetCanon: projectBible?.assetCanon,
        customRefs: customAssetRefs,
        assetBlocks: blocks.filter(
          (b) => b.id.startsWith("charsheet-") || b.id.startsWith("sceneplate-"),
        ),
      }),
    [projectBible?.assetCanon, customAssetRefs, blocks],
  );

  /**
   * canon↔现剧本人物表 漂移：已锁 bible 是旧剧本角色，但剧本已换角。
   * 此时「按剧本重出」仍会用旧 canon 出旧角色——给出明确警示与正确路径。
   */
  const canonWriterDriftHintZh = useMemo(() => {
    const drift = detectManhuaCanonWriterDrift(
      projectBible?.assetCanon,
      writerPack?.charactersMd,
    );
    if (!drift.drifted) return "";
    const oldNames = drift.onlyInBible.slice(0, 4).join("、") || drift.bibleCast.slice(0, 4).join("、");
    const newNames = drift.writerCast.slice(0, 4).join("、");
    return `已锁定的角色设定图还停在旧剧本（${oldNames}），但现在的剧本主角是（${newNames}）。此时点「按剧本重出设定图」仍会出旧角色。请先把每集可拍表补齐「意图」等字段、让剧本过门禁，再点上方「确认并进入资产设定」按新剧本重建角色，才会出对人。`;
  }, [projectBible?.assetCanon, writerPack?.charactersMd]);

  const optimizeCopyMutation = trpc.mvAnalysis.optimizeCustomCopy.useMutation();
  const canvasTerraVisionMutation = trpc.mvAnalysis.canvasTerraVisionMarkdown.useMutation();
  const canvasTerraVideoReverseMutation = trpc.mvAnalysis.canvasTerraVideoReverse.useMutation();
  const expandWriterMutation = trpc.mvAnalysis.expandManhuaWriterPack.useMutation();
  /** 模板免费试写：零扣费，限流在服务端；这里只负责展示与触发 */
  const trialWriterMutation = trpc.mvAnalysis.trialManhuaWriterTemplate.useMutation();
  const trialWriterQuotaQuery = trpc.mvAnalysis.manhuaWriterTrialQuota.useQuery(undefined, {
    staleTime: 30_000,
    retry: 1,
  });
  const trialWriterRecentQuery = trpc.mvAnalysis.manhuaWriterTrialRecent.useQuery(undefined, {
    staleTime: 30_000,
    retry: 1,
  });
  const [trialWriterResult, setTrialWriterResult] = useState<ManhuaWriterTrialResult | null>(null);
  const [trialWriterError, setTrialWriterError] = useState("");
  const [trialWriterInput, setTrialWriterInput] = useState<{ topic: string; brief: string; publicTemplateId: string; model?: ManhuaWriterModel } | null>(null);
  const [trialWriterDismissed, setTrialWriterDismissed] = useState(false);
  const [staleTrialFingerprint, setStaleTrialFingerprint] = useState("");
  useEffect(() => {
    const saved = trialWriterRecentQuery.data?.find((result) =>
      result.input.topic === factoryTopic.trim() &&
      result.input.brief === writerBrief.trim() &&
      result.input.publicTemplateId === publicTemplateId && (!result.input.model || migrateManhuaWriterModel(result.input.model) === manhuaWriterAuxModel(writerModel)),
    );
    if (!saved) return;
    // 旧试写记录可能带旧线路值（glm / deepseek），读出时迁成新值再比对与显示
    const savedInput = { ...saved.input, model: saved.input.model ? manhuaWriterAuxModel(saved.input.model) : undefined };
    const sameDisplayed = trialWriterInput?.topic === savedInput.topic &&
      trialWriterInput?.brief === savedInput.brief &&
      trialWriterInput?.publicTemplateId === savedInput.publicTemplateId && trialWriterInput?.model === savedInput.model;
    if (sameDisplayed && (trialWriterResult || trialWriterDismissed)) return;
    setTrialWriterResult(saved);
    setTrialWriterError("");
    setTrialWriterInput(savedInput);
    setTrialWriterDismissed(false);
  }, [trialWriterRecentQuery.data, trialWriterResult, trialWriterInput, trialWriterDismissed, factoryTopic, writerBrief, publicTemplateId, writerModel]);
  /** 编剧室全员走公开面：服务端只回匿名功能卡（内部 id/真名永不进本页） */
  const manhuaViralTemplatesQuery = trpc.manhuaViralTemplate.listApprovedPublic.useQuery(undefined, {
    staleTime: 0,
    refetchOnWindowFocus: "always",
    retry: 1,
  });
  const templateCatalogConnected = useManhuaTemplateCatalogEvents(Boolean(user?.id), () => manhuaViralTemplatesQuery.refetch());
  const approvedViralTemplateCards = useMemo(
    () => (manhuaViralTemplatesQuery.data?.groups || []).flatMap((group) => group.items),
    [manhuaViralTemplatesQuery.data?.groups],
  );
  const selectedViralTemplate = useMemo(
    () => approvedViralTemplateCards.find((card) => card.publicId === publicTemplateId) || null,
    [approvedViralTemplateCards, publicTemplateId],
  );
  const recommendedViralTemplate = useMemo(
    () =>
      recommendPublicManhuaViralTemplate(
        approvedViralTemplateCards,
        `${factoryTopic}\n${writerBrief}`,
      ),
    [approvedViralTemplateCards, factoryTopic, writerBrief],
  );
  /** 展示名映射：公开卡 nameZh 本身即匿名（赛道·爆款节奏 公开码），文案由服务端随卡下发 */
  const viralTemplateAnonLabelById = useMemo(() => {
    const out = new Map<string, string>();
    for (const group of manhuaViralTemplatesQuery.data?.groups || []) {
      (group.items || []).forEach((tpl) => {
        out.set(tpl.publicId, tpl.nameZh);
      });
    }
    return out;
  }, [manhuaViralTemplatesQuery.data?.groups]);
  useEffect(() => {
    if (!manhuaViralTemplatesQuery.isSuccess || !publicTemplateId) return;
    if (!approvedViralTemplateCards.some((card) => card.publicId === publicTemplateId)) {
      setPublicTemplateId("");
      toast.message("剧情增强方案已更新，请重新选择");
    }
  }, [approvedViralTemplateCards, manhuaViralTemplatesQuery.isSuccess, publicTemplateId]);
  const splitPropSheetMutation = trpc.mvAnalysis.splitManhuaPropSheet.useMutation();
  const cropDirectorBoardMutation = trpc.mvAnalysis.cropManhuaDirectorBoardMain.useMutation();
  const buildDirectorBoardPromptMutation =
    trpc.mvAnalysis.buildManhuaDirectorBoardPrompt.useMutation();
  const [assetZipBusy, setAssetZipBusy] = useState(false);
  const [assetStandardizeBusyId, setAssetStandardizeBusyId] = useState<string | null>(null);
  // 覆盖费用确认等待期和整个任务期，阻止另一入口同帧创建第二张付费订单。
  const assetActionLocked = useRef(false);
  const assetConfirmationScope = useMemo(
    () => ({ customAssetRefs, projectBible, userId: user?.id }),
    [customAssetRefs, projectBible, user?.id],
  );
  const { confirmAssetAction, assetConfirmationDialog } = useManhuaAssetConfirmation(assetConfirmationScope);

  const pathTrackLabelZh = useMemo(() => {
    const path = getPathCameraRecipeById(selectedPathRecipeIds[0]);
    const action = getActionCameraRecipeById(selectedActionRecipeIds[0]);
    const picks = [path ? `路径·${path.nameZh}` : "", action ? `动作·${action.nameZh}` : ""].filter(
      Boolean,
    );
    return picks.length ? picks.join(" + ") : "未选运镜配方 · 按剧本时间轴推进";
  }, [selectedPathRecipeIds, selectedActionRecipeIds]);
  const narrativeLightingLabelZh = useMemo(() => {
    const e = getNarrativeLightingById(factoryNarrativeLightingId);
    return e ? `${e.nameZh}（${e.stageZh}）` : "";
  }, [factoryNarrativeLightingId]);

  const assembleProjectKey = JSON.stringify([user?.id, projectBible?.seriesTitle, projectBible?.assetCanon, writerPack?.rawMarkdown,
    blocks.filter(block => stageKeyFromBlockId(block.id) === "clip").map(block => [block.id, block.outputUrl, block.prompt, block.manhuaEditTrim])]);
  const assembleContextRef = useRef({ projectKey: assembleProjectKey, blocks });
  assembleContextRef.current = { projectKey: assembleProjectKey, blocks };
  const assembleSubmitRef = useRef(false);
  const [assembleReceipts, setAssembleReceipts] = useState<ManhuaAssembleReceipt[]>([]);
  useEffect(() => {
    if (!user?.id) { setAssembleReceipts([]); return; }
    try { setAssembleReceipts(readManhuaAssembleReceipts(localStorage, String(user.id))); }
    catch { toast.error("合成恢复记录暂不可读，原记录已保留"); }
  }, [user?.id]);

  const assembleManhuaFinal = useCallback(
    async (
      clips: Array<{
        subtitleSource?: ManhuaSubtitleSource;
        episodeIndex: number;
        episodeTitle?: string;
        clipUrl?: string;
        keyartUrl?: string;
        segmentIndex?: number;
        blockId?: string;
        trimInSec?: number;
        trimOutSec?: number;
        shotPieces?: Array<{
          shotIndex: number;
          timelineOrder?: number;
          trimInSec: number;
          trimOutSec: number;
          durationSec: number;
        }>;
      }>,
    ) => {
      if (assembleBusy || factoryBusy || assembleSubmitRef.current) return;
      const ready = clips.filter((c) => c.clipUrl);
      if (!ready.length) {
        toast.error("至少需要一集成片才能合成长片");
        return;
      }
      const transition = manhuaAssembleTransitionOf(editTransitionByEpisode, ready);
      if (!transition) { toast.error("所选集的转场设置不同，请分别生成或先统一转场"); return; }
      const targetEpisodes = new Set(ready.map((clip) => clip.episodeIndex));
      const planned = Array.from(targetEpisodes).flatMap((episodeIndex) =>
        queuedManhuaClipBlocks(
          blocks,
          episodeIndex,
          resolveManhuaEpisodeClipVideoModel(
            blocks,
            episodeIndex,
            explicitWriterVideoModel || undefined,
          ),
        )
          .filter((block) => (getBlockEpisodeIndex(block) ?? 1) === episodeIndex)
          .map((block) => ({
            episodeIndex,
            segmentIndex: resolveClipLocalSegmentIndex(block.id, block.prompt, episodeIndex),
          })),
      );
      const completeness = inspectManhuaAssembleCompleteness({
        planned,
        selected: ready.map((clip) => ({
          episodeIndex: clip.episodeIndex,
          segmentIndex: Math.max(1, Math.floor(Number(clip.segmentIndex) || 1)),
        })),
      });
      if (!completeness.complete) {
        toast.error("不能把试片或半集导出为整集", {
          description: completeness.hintZh,
        });
        return;
      }
      try {
        // 无效／半份粗剪顺序在扣费前拒绝，服务端随后再次按同一合同校验。
        buildManhuaAssemblePlan(ready);
      } catch {
        toast.error("剪辑顺序不完整，请在剪辑台重新确认后再合成");
        return;
      }
      assembleSubmitRef.current = true;
      setAssembleBusy(true);
      pushDebug("assemble:start", {
        level: "info",
        detail: `clips=${ready.map((c) => c.episodeIndex).join(",")}`,
      });
      try {
        // 合成由服务端按任务统一扣费/退款；配乐在配乐间单独确认，不在此隐式生成。
        const capabilities = await fetch("/api/jobs?op=manhuaAssembleCapabilities", {
          credentials: "include", cache: "no-store", signal: AbortSignal.timeout(10_000),
        });
        if (!capabilities.ok || !hasManhuaAssembleCapabilities(await capabilities.json())) {
          throw new Error("合成服务正在更新，请稍后再试；尚未提交任务或扣积分");
        }

        // 短入队（www→Vercel rewrite→Fly）+ GET 轮询，不走长任务直连 api 子域
        pushDebug("assemble:render", { level: "info", detail: "queued · polling…" });
        const { jobId } = await createJobSameOrigin({
          type: "video",
          userId: user?.id ? String(user.id) : "",
          input: buildManhuaAssembleJobInput({
            clips: ready,
            transition,
            expectedSegments: planned,
            topic: factoryTopic,
            seriesTitle: writerPack?.seriesTitle || projectBible?.seriesTitle || "",
            logline: writerPack?.logline || projectBible?.logline || "",
            musicVolume: 0.35,
            musicFadeInSec: 1,
            musicFadeOutSec: 2,
          }),
        });
        pushDebug("assemble:queued", { level: "info", detail: `jobId=${jobId}` });
        const job = await pollJobUntilTerminal(jobId, {
          maxWaitMs: 18 * 60_000,
          intervalMs: 3000,
          onPoll: (tick) => {
            if (tick.attempt === 1 || tick.attempt % 5 === 0) {
              pushDebug("assemble:poll", {
                level: "info",
                detail: `#${tick.attempt} · ${tick.status} · ${Math.round(tick.elapsedMs / 1000)}s`,
              });
            }
          },
        });
        if (job.status !== "succeeded") {
          throw new Error(job.error || "合成失败");
        }
        const out = (job.output || {}) as {
          subtitleTimeline?: ManhuaRenderedSubtitle;
          finalVideoUrl?: string;
          videoUrl?: string;
          sceneCount?: number;
        };
        const finalVideoUrl = String(out.finalVideoUrl || out.videoUrl || "").trim();
        if (!finalVideoUrl) throw new Error("合成完成但未返回成片地址");
        const receipt: ManhuaAssembleReceipt = { jobId, ownerId: String(user?.id || ""),
          title: writerPack?.seriesTitle || projectBible?.seriesTitle || "整集成片", url: finalVideoUrl,
          createdAt: Date.now(), subtitleTimeline: normalizeManhuaRenderedSubtitle(out.subtitleTimeline) };
        setAssembleReceipts(previous => [receipt, ...previous.filter(row => row.jobId !== jobId)]);
        try { saveManhuaAssembleReceipt(localStorage, receipt); }
        catch { toast.error("成片已返回，但本机恢复记录未保存，请及时从恢复记录打开下载"); }
        const mayApply = () => canApplyManhuaAssembleResult({ submittedProject: assembleProjectKey,
          currentProject: assembleContextRef.current.projectKey, blocks: assembleContextRef.current.blocks, clips: ready });
        if (!mayApply()) {
          toast.message("原项目合成已返回，可在成片恢复记录中查看；未写入当前项目");
          return;
        }
        // 不再 setState：下面把成片节点写进 blocks，finalAssembleVideoUrl 会自动跟上
        // 整集节点落画布（段列制最右收口）：成片不再只活在坞面板的 state 里
        setBlocks((prev) => {
          if (!canApplyManhuaAssembleResult({ submittedProject: assembleProjectKey, currentProject: assembleContextRef.current.projectKey, blocks: prev, clips: ready })) return prev;
          const finalId = `final-e${String(writerFocusEpisode).padStart(2, "0")}`;
          const existing = prev.find((b) => b.id === finalId);
          const baseBlock = {
            ...(existing ?? {
              ...defaultCanvasBlock("video", 0, 0),
              id: finalId,
              episodeIndex: writerFocusEpisode,
            }),
            prompt: existing?.prompt || `第${writerFocusEpisode}集 · 整集成片`,
          };
          const nextBlock = replaceManhuaFinalAssembleVersion(baseBlock, {
            subtitleTimeline: out.subtitleTimeline,
            url: finalVideoUrl,
            jobId,
            // 这一版长片用的就是本次提交的那批段成片；指纹落档，终审才判得出旧料
            sourceKey: manhuaFinalCutSourceKey(ready, transition),
          });
          const next = existing
            ? prev.map((b) => (b.id === finalId ? nextBlock : b))
            : [...prev, nextBlock];
          const laid = layoutManhuaEpisodeReadableChain(next, writerFocusEpisode, {
            assetCanon: projectBible?.assetCanon,
          });
          setEdges((eds) => {
            saveCanvasState(laid, eds);
            return eds;
          });
          return laid;
        });
        pushDebug("assemble:done", {
          level: "ok",
          detail: `scenes=${out.sceneCount || ready.length} · final ok`,
          response: finalVideoUrl.slice(0, 180),
        });
        toast.success(`长片已合成（${out.sceneCount || ready.length} 个镜片，保留原声）`);
        // 沉浸态下坞是独立视图，先切换再滚动
        setImmersiveWorkspaceView("clip_dock");
        window.setTimeout(() => {
          document.querySelector("#manhua-clip-dock-zone")?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 80);
      } catch (e: unknown) {
        const msg = e instanceof Error ? maskMediaProviderDetails(e.message) : "合成失败";
        pushDebug("assemble:error", { level: "error", detail: msg });
        toast.error(msg);
      } finally {
        assembleSubmitRef.current = false;
        setAssembleBusy(false);
      }
    },
    [
      assembleBusy,
      assembleProjectKey,
      editTransitionByEpisode,
      factoryBusy,
      chargeWorkflowStepMutation,
      factoryTopic,
      writerPack?.seriesTitle,
      writerPack?.logline,
      projectBible?.seriesTitle,
      projectBible?.logline,
      projectBible?.assetCanon,
      writerPack,
      characterLookSets,
      segmentLookBindings,
      writerFocusEpisode,
      pushDebug,
      user?.id,
      blocks,
      explicitWriterVideoModel,
      writerVideoModel,
    ],
  );

  /** 仅出片后台：id→垫图 path 与四视角切片，绝不写入节点提示词 */
  const manhuaAssetMaps = useMemo(() => {
    const reg = buildManhuaAssetLockRegistry({
      characterIds: selectedCharacterIds,
      artStyleId: factoryArtStyleId,
      sceneId: factorySceneId,
      propIds: factoryPropIds,
      customRefs: consumableCustomAssetRefs,
      characterLookSets,
      assetCanon: projectBible?.assetCanon,
      lookRefs: customAssetRefs,
      characterSheetUrlById: collectManhuaCharacterSheetUrlById(
        blocks,
        projectBible?.assetCanon,
      ),
      propImageUrlById: collectManhuaPropImageUrlById(customAssetRefs, projectBible?.assetCanon),
    });
    return {
      registry: reg,
      pathById: buildManhuaAssetPathById(reg),
      tileUrlsById: buildManhuaAssetTileUrlsById(reg),
    };
  }, [
    selectedCharacterIds,
    factoryArtStyleId,
    factorySceneId,
    factoryPropIds,
    consumableCustomAssetRefs,
    characterLookSets,
    projectBible?.assetCanon,
    customAssetRefs,
    blocks,
  ]);

  /**
   * 画布成片节点的 @ 面板数据源：与工作台同一资产真源（manhuaAssetMaps 的 registry），
   * 缩略图取槽位图 URL；点了没出图的候选 → 走工作台同一条补图链路。
   */
  const manhuaCanvasMention = useMemo(() => {
    const registry = manhuaAssetMaps.registry;
    /**
     * 缩略图用全量 id→path（pathById 不过滤协议）：槽位图大量是同源相对路径
     * （/api/…、/growth/…），只收 https 会把它们全滤掉、面板一排灰。
     * logical:// 这类不可渲染的协议才排除。
     */
    const thumbUrlByAssetId: Record<string, string> = {};
    for (const [id, p] of Object.entries(manhuaAssetMaps.pathById)) {
      const path = String(p || "").trim();
      if (id && path && !path.startsWith("logical://")) thumbUrlByAssetId[id] = path;
    }
    for (const r of customAssetRefs) {
      const id = String(r?.id || "").trim();
      const url = String(r?.url || "").trim();
      if (id && url) thumbUrlByAssetId[id] = url;
    }
    return {
      registry,
      assetCanon: projectBible?.assetCanon ?? null,
      thumbUrlByAssetId,
      onRequestGenerateAsset: (c: ManhuaMentionCandidate) => {
        toast.info(`「${c.labelZh}」还没有定妆图`, {
          description: "正在按剧本补这一张，出图后回来敲 @ 就能挂上",
        });
        void confirmAssetsAndPrepareImages?.();
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manhuaAssetMaps, customAssetRefs, projectBible?.assetCanon]);

  const runDeps = useMemo<CanvasRunDeps>(
    () => ({
      userId: user?.id ? String(user.id) : "",
      userPlan,
      userRole,
      repairSceneTileOwnership: async (imageUrls) => {
        // Only references actually compiled into this request; never touch other segments.
        const identity = (url: string) => { try { return decodeURIComponent(new URL(url).pathname); } catch { return url.split("?")[0]; } };
        const wanted = new Set(imageUrls.map(identity));
        for (const ref of customAssetRefs) {
          if (ref.role !== "scene" || !ref.tileUrls) continue;
          const existingTiles = Object.fromEntries(Object.entries(ref.tileUrls)
            .filter(([, url]) => typeof url === "string" && wanted.has(identity(url)))) as Partial<Record<ManhuaSceneTileSlot, string>>;
          if (!Object.keys(existingTiles).length) continue;
          const source = blocksRef.current.find((b) => b.id === `sceneplate-${ref.seedLibraryId}`);
          const sheetUrl = source?.outputUrl || source?.outputUrls?.[0];
          if (!sheetUrl) throw new Error("场景原图记录缺失，已在生成前停止");
          await cropManhuaSheet2x2({ sheetUrl, existingTiles });
        }
      },
      authorizeManhuaClip: pilotReview.authorize,
      onManhuaPilotChanged: pilotReview.refresh,
      onVideoTaskCreated: () => pilotReview.refresh(),
      characterVoiceLocks,
      audioReferenceLock,
      manhuaAssetPathById: manhuaAssetMaps.pathById,
      // 0916：本镜已采用且未失效的片场视角图。采用与失效判定在这里一次做完，
      // canvasRunBlock 只消费结果——出站层不做业务判定。
      manhuaAdoptedStageFrames: (block: CanvasBlock) => {
        const episode = Number(block.episodeIndex) || Number(block.id.match(/^clip-e(\d+)-/)?.[1]) || 1;
        // 与 canvasRunBlock 的 parseClipIndexFromBlockId 同口径（clip-e01-g03）
        const segmentIndex = Number(/-g(\d{1,3})\b/.exec(block.id)?.[1]) || undefined;
        if (!segmentIndex) return [];
        const currentWorldTaskIdBySourceVersion: Record<string, string> = {};
        for (const r of customAssetRefs) {
          if (r.role !== "scene" || r.world3d?.status !== "succeeded" || !r.world3d.taskId) continue;
          const eligibility = evaluateManhuaWorld3dEligibility(r);
      const version = eligibility.currentWorld3d ? eligibility.sourceVersion : undefined;
          if (version) currentWorldTaskIdBySourceVersion[version] = r.world3d.taskId;
        }
        const actorIds = (block.previsStudio?.spec.actors || []).map((a) => a.id);
        // 按集段取：镜序由分镜决定，不能在这里枚举，枚举错了采用就永远命中不了
        return requireManhuaStageFramesForSegment(customAssetRefs, {
          episode,
          segmentIndex,
          actorIds,
          currentWorldTaskIdBySourceVersion,
        }).map((ref) => ({ refId: ref.id, url: ref.url, labelZh: ref.labelZh || ref.id, sourceZh: `${formatManhuaStageFrameSourceZh(ref)} · 采用镜头 ${(ref.stageFrameAdoptions || []).map(a => a.shotId).join("、")}` }));
      },
      manhuaAssetTileUrlsById: manhuaAssetMaps.tileUrlsById,
      manhuaDirectorBoardUrlByEpisode: directorBoardUrlByEpisode,
      manhuaDirectorBoardUrlByEpisodeSegment: directorBoardUrlByEpisodeSegment,
      manhuaDirectorBoardMotionOverlayByEpisodeSegment:
        directorBoardMotionOverlayBySegment,
      manhuaAtReferenceEntries: buildManhuaAtReferenceIndex({
        registry: manhuaAssetMaps.registry,
        boardUrlByEpisode: directorBoardUrlByEpisode,
      }),
      manhuaWriterVideoModel: explicitWriterVideoModel || undefined,
      getManhuaEpisodeSegmentPromptsForVoiceGate: (episodeIndex) =>
        collectManhuaEpisodeSegmentPromptsForVoiceGate(blocksRef.current, episodeIndex),
      optimizeCopy: async ({ sourceText, optimizationBrief, modelName, storyboardCandidate, storyboardEpisodeIndex, factoryTextStage }) => {
        const templateReferences = writerPack?.episodes.find(episode => episode.index === storyboardEpisodeIndex)?.templateReferences;
        if (storyboardCandidate && !writerConfirmed) throw new Error("请先确认本集剧本，未生成分镜。");
        if (storyboardCandidate && (!templateReferences || templateReferences.length < 3 || templateReferences.length > 5)) throw new Error("请先让创作顾问为本集推荐3—5个模板并提取亮点，再生成正式分镜。");
        const t0 = Date.now();
        const reqPreview = [
          `model=${modelName || "default"}`,
          optimizationBrief ? `brief:\n${optimizationBrief.slice(0, 2000)}` : "",
          `source:\n${String(sourceText || "").slice(0, 6000)}`,
        ]
          .filter(Boolean)
          .join("\n\n");
        const maxAttempts = storyboardCandidate || factoryTextStage ? 1 : 3;
        let lastErr: unknown;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            const res = await optimizeCopyMutation.mutateAsync({
              sourceText,
              optimizationBrief,
              modelName,
              // 1111：线路三只用于连载扩写 / 小说改编；其他文字步骤明示改用线路一（选择器下方有提示）
              ...(storyboardCandidate || factoryTextStage ? { storyboardCandidate, factoryTextStage, writerModel: manhuaWriterAuxModel(writerModel), publicTemplateId, templateReferences } : {}),
            });
            const md = res.result.optimizedMarkdown;
            if (debugMode) {
              pushDebug("optimizeCopy:ok", {
                level: "ok",
                ms: Date.now() - t0,
                detail: `model=${modelName || "default"} · out=${md.length}c · try=${attempt}`,
                request: reqPreview,
                response: md.slice(0, 8000),
              });
            }
            return md;
          } catch (e: unknown) {
            lastErr = e;
            const msg = e instanceof Error ? maskMediaProviderDetails(e.message) : "optimizeCopy failed";
            const canRetry = attempt < maxAttempts && isTransientFactoryError(msg);
            if (debugMode) {
              pushDebug(canRetry ? "optimizeCopy:retry" : "optimizeCopy:error", {
                level: canRetry ? "warn" : "error",
                ms: Date.now() - t0,
                detail: canRetry ? `try=${attempt}/${maxAttempts} · ${msg}` : msg,
                request: reqPreview,
                response: msg,
              });
            }
            if (!canRetry) {
              throw new Error(formatManhuaFactoryUserError(msg));
            }
            await new Promise((r) => setTimeout(r, 1200 * attempt));
          }
        }
        throw lastErr instanceof Error
          ? new Error(formatManhuaFactoryUserError(lastErr.message))
          : new Error("文案生成失败，请稍后重试");
      },
      canvasTerraVisionMarkdown: async ({ prompt, images }) => {
        const res = await canvasTerraVisionMutation.mutateAsync({ prompt, images });
        const md = String(res.markdown || "").trim();
        if (!md) throw new Error("多图分析返回为空");
        return md;
      },
      canvasTerraVideoReverse: async ({ userHint, images, outputMode, targetEngine }) => {
        const res = await canvasTerraVideoReverseMutation.mutateAsync({
          userHint,
          images,
          outputMode,
          targetEngine,
        });
        const md = String(res.markdown || "").trim();
        if (!md) throw new Error("视频反推返回为空");
        return md;
      },
      uploadImageFile: async (file) => {
        const { uploadOneCanvasAsset } = await import("@/lib/canvasUpload");
        const asset = await uploadOneCanvasAsset({
          file,
          index: Date.now() % 1000,
          getSignedUploadUrl: (input) => getSignedUrlMutation.mutateAsync(input),
        });
        return asset.url;
      },
    }),
    [
      optimizeCopyMutation,
      writerModel, publicTemplateId, writerConfirmed, writerPack,
      canvasTerraVisionMutation,
      canvasTerraVideoReverseMutation,
      getSignedUrlMutation,
      debugMode,
      pushDebug,
      user?.id,
      userPlan,
      userRole,
      pilotReview.authorize,
      pilotReview.refresh,
      characterVoiceLocks,
      audioReferenceLock,
      manhuaAssetMaps,
      customAssetRefs,
      directorBoardUrlByEpisode,
      directorBoardUrlByEpisodeSegment,
      directorBoardMotionOverlayBySegment,
      explicitWriterVideoModel,
    ],
  );

  /**
   * **最新**运行上下文。每次渲染同步刷新这个 ref，异步长跑一律从这里读。
   *
   * 为什么不能再用 useCallback 闭包：工厂编排跑几分钟，中途用户换账号、
   * 重新确认编剧稿、载入另一份云草稿，闭包里还是启动那一刻的旧值——
   * 补 hook 依赖只能让**新的**调用拿到新值，救不了**在途**的那一次
   * （0914 审查 P1-2 原话：生产时未保证最新）。
   *
   * workspaceId 的口径是查过存储契约的，不是猜的：漫剧云草稿每个用户只有一份
   * （`manhua_cloud_drafts` 在 userId 上是唯一索引，GCS 也按 userId 寻址，
   * `manhuaCloudDraft.get/upsert` 只认 ctx.user.id，回包里没有草稿 id），
   * 所以工作区身份就是「该用户的那一份草稿」。剧名@确认时刻只是**版本**线索，
   * 单独拿它当空间身份是错的，因此分成 workspaceId 与 projectVersion 两项。
   */
  const runImageWorldBlock = useCallback(async (block:CanvasBlock, sourceUrl:string, onTaskCreated:(jobId:string)=>Promise<void>, assertCurrent:()=>void, variants?:("flare"|"sunburst")[]) => {
    const scope=vfxPersistenceScope,epoch=vfxPersistenceEpoch;
    const guard=()=>{assertCurrent();if(currentVfxScopeRef.current!==scope||manhuaOutboundEpochRef.current!==epoch||backupOperationRef.current||cloudConflictRef.current)throw new Error("作品状态已变化，未继续提交拆景请求");};
    guard();
    if(block.kind==="text"){
      const result=await trpcUtils.client.imageWorld.analyze.mutate({sourceUri:sourceUrl,requestId:block.id});guard();return {outputText:result.text};
    }
    const material=await trpcUtils.imageWorld.source.fetch({sourceUri:sourceUrl});guard();
    const result=await runCanvasBlock({...runDeps,singleTextAttempt:true,assertCurrentSource:guard,imageVariants:variants,onImageTaskCreated:async (_id,jobId)=>onTaskCreated(jobId)},{...block,refImageUrl:material.url},{visionImages:[{url:material.url,mimeType:"image/png"}],texts:[]});
    guard();return result;
  },[runDeps,vfxPersistenceScope,vfxPersistenceEpoch,trpcUtils]);

  const manhuaOutboundContextRef = useRef({
    userId: "",
    workspaceId: "",
    projectVersion: "unconfirmed",
  });
  manhuaOutboundContextRef.current = {
    userId: user?.id != null ? String(user.id) : "",
    // 没有登录就没有工作区身份。留空，由闸口明确拒绝，不编一个假 id 糊过去。
    workspaceId: user?.id != null ? `manhua-cloud-draft:${user.id}${projectScope ? `:${projectScope.projectId}` : ""}` : "",
    projectVersion: projectBible
      ? `${projectBible.seriesTitle}@${projectBible.confirmedAt}`
      : "unconfirmed",
  };

  /**
   * 按**这一次操作本身**派生准备与试片口径，不拿全局试片状态一刀切。
   *
   * 原片编辑／延长走的是已有原片，本来就不是新试片：
   * 若当前集的试片还没批准，旧写法会给编辑预览也带上 pilotRun，
   * 被执行器的「10 秒试片不能代替原片编辑或延长」直接拒掉，
   * 于是编辑这一段**永远取不到确认**（0914 审查 P2）。
   */
  const deriveClipOperationOptions = useCallback(
    (block: CanvasBlock | undefined) => {
      const workMode = String(
        (block as Record<string, unknown> | undefined)?.seedance25WorkMode ?? "",
      ).trim();
      const isEdit = Boolean(block && isManhuaVideoEditBlock(block));
      const isExtend = workMode === "video_extend";
      return {
        isEdit,
        isExtend,
        // 编辑是单目标的「已备原片」运行，上游图/文不参与；与编排器同口径。
        preparedVideoEdit: isEdit,
        pilotDurationSec,
      };
    },
    [pilotDurationSec],
  );

  /**
   * **生产唯一的 clip 操作准备入口。**
   *
   * 工作台预览、工作台确认、画布 clip 重跑三条路全部走它。
   *
   * 0914 复审点名的正是这里：画布重跑原本自己 collect 一套、也不传 pilotRun，
   * 我却在测试里替它补上工厂准备与 pilotRun 才让两侧对上——
   * 那是给生产补它没有的步骤，什么也没证明。现在入口统一，
   * 「确认的那一份 === 真正发出去的那一份」由结构保证，不靠测试凑。
   */
  /**
   * compileManhuaRerun 定义在本函数之后，用 ref 取当前实现，避开 TDZ；
   * 同时保证长跑 await 期间读到的是**当前**语义（复审 P2 的同一条要求）。
   */
  const compileManhuaRerunRef = useRef<
    ((block: CanvasBlock) => Promise<
      | (ManhuaRerunCompileResult & { videoRunPatch?: Partial<CanvasBlock> })
      | null
    >) | null
  >(null);

  const prepareManhuaClipRunInput = useCallback(
    async (blockId: string, pilotRun = false) => {
      const block = blocksRef.current.find((item) => item.id === blockId);
      if (!block) throw new Error("该段节点已不存在，请刷新后重试");
      const operation = deriveClipOperationOptions(block);
      if (pilotRun && (operation.isEdit || operation.isExtend)) throw new Error("原片编辑或延长不能作为试片");

      // **按操作类型分流的重编译，全在入口内完成。**
      //
      // 普通重生成才按当前字段重编译（走 compileManhuaRerun → ensureManhuaFragmentClips，
      // 其中包含 clearManhuaVideoEditOperation 与关键图输入检查）。
      // 原片编辑／延长**不重编译**：那条路会把操作清成普通生成，
      // 用户确认的是「改这段原片」，发出去的却变成「重新生成一段」（0914 复审 P1）。
      //
      // 结果**不写回 state**：用一份就地替换的 blocks 传进准备器，
      // 避免「setState 之后立刻读 blocksRef」拿到还没更新的节点。
      let sourceBlock = block;
      if (!operation.preparedVideoEdit && !operation.isExtend) {
        const compiled = await compileManhuaRerunRef.current?.(block);
        if (compiled?.prompt?.trim()) {
          sourceBlock = {
            ...block,
            ...applyManhuaRerunCompilePatch(compiled),
            ...(compiled.videoRunPatch ?? {}),
          } as CanvasBlock;
        }
      }
      const workingBlocks =
        sourceBlock === block
          ? blocksRef.current
          : blocksRef.current.map((item) => (item.id === blockId ? sourceBlock : item));

      const { preparedBlock, upstream } = await prepareManhuaFactoryClipInput({
        blocks: workingBlocks,
        edges,
        blockId,
        fallbackBlock: sourceBlock,
        stage: "clip",
        episodeIndex: getBlockEpisodeIndex(sourceBlock) ?? writerFocusEpisode,
        shotContinuity,
        preparedVideoEdit: operation.preparedVideoEdit,
      });
      // 试片只取入口的显式选择；编辑／延长已在上方拒绝试片意图。
      return { preparedBlock, upstream, runOptions: { pilotRun, pilotDurationSec: operation.pilotDurationSec } };
    },
    [deriveClipOperationOptions, edges, shotContinuity, writerFocusEpisode],
  );

  /** 取当前归属。**每次调用都重新读 ref**，绝不缓存。 */
  const manhuaOutboundScope = useCallback(
    (blockId: string): CanvasOutboundConfirmationScope => ({
      userId: manhuaOutboundContextRef.current.userId,
      workspaceId: manhuaOutboundContextRef.current.workspaceId,
      projectVersion: manhuaOutboundContextRef.current.projectVersion,
      blockId,
      epoch: manhuaOutboundEpochRef.current,
    }),
    [],
  );

  /** 两个归属是不是同一个（不含 blockId 之外的顺序差异） */
  const sameManhuaOutboundScope = useCallback(
    (a: CanvasOutboundConfirmationScope, b: CanvasOutboundConfirmationScope) =>
      String(a.userId) === String(b.userId) &&
      String(a.workspaceId) === String(b.workspaceId) &&
      String(a.projectVersion) === String(b.projectVersion) &&
      String(a.blockId) === String(b.blockId) &&
      Number(a.epoch) === Number(b.epoch),
    [],
  );

  /**
   * 归属一变（换账号／重新确认编剧稿），旧确认全部作废。
   * 不能只靠 confirmedAt 表示有效——审查原话：确认状态不能只用 confirmedAt 表示有效。
   */
  const lastOutboundIdentityRef = useRef("");
  useEffect(() => {
    const identity = `${manhuaOutboundContextRef.current.userId}|${manhuaOutboundContextRef.current.workspaceId}|${manhuaOutboundContextRef.current.projectVersion}`;
    if (!lastOutboundIdentityRef.current) {
      lastOutboundIdentityRef.current = identity;
      return;
    }
    if (lastOutboundIdentityRef.current === identity) return;
    lastOutboundIdentityRef.current = identity;
    bumpManhuaOutboundEpoch();
  }, [user?.id, projectBible, bumpManhuaOutboundEpoch]);

  /**
   * 算出某一段**真正会发出去**的内容，交给工作台的生成前确认展示。
   * 走的是生产代码路径本身（同一份组装、同一个请求体构造函数），不是另写一套预览逻辑；
   * 在真正下单那一刻回卷，因此不建单、不扣费。不支持的模式会抛出明确原因，由界面展示。
   */
  /**
   * 确认这一段。**只接受用户当前正在看的那一份**：
   * 调用方把展示时拿到的 snapshotId 传回来，这里重新准备一次再比对，
   * 不一致就拒绝并要求重新查看——否则用户看的是 A、批准的却是 B。
   */
  const confirmClipOutbound = useCallback(
    async (blockId: string, shownSnapshotId: string, pilotRun = false) => {
      // await 之前先捕获当时的归属；await 之后再取一次比对。
      // 中间用户可能换账号、重新确认编剧稿、载入另一份云草稿——
      // 迟到的这一次不能写回，也不能拿旧世代的快照批准新工作区的内容。
      const scopeAtStart = manhuaOutboundScope(blockId);
      const block = blocksRef.current.find((item) => item.id === blockId);
      if (!block) throw new Error("该段节点已不存在，请刷新后重试");
      // 确认走**生产唯一入口**，与画布重跑用的是同一个函数
      const { preparedBlock, upstream, runOptions } = await prepareManhuaClipRunInput(blockId, pilotRun);
      const preview = await previewCanvasBlockOutbound(runDeps, preparedBlock, upstream, runOptions);
      if (preview.compile.blocked || preview.compile.fatalZh) {
        throw new Error(
          preview.compile.fatalZh ||
            `出站校验未通过，未确认：${preview.compile.issues
              .map((issue) => issue.detailZh)
              .join("；")}`,
        );
      }
      const scope = manhuaOutboundScope(blockId);
      if (!sameManhuaOutboundScope(scopeAtStart, scope)) {
        throw new Error(
          "你在确认过程中切换了账号或项目，本次确认已作废、未提交。请重新查看最新内容再确认。",
        );
      }
      const fingerprint = manhuaOutboundConfirmationFingerprint(preview, scope);
      if (!shownSnapshotId || shownSnapshotId !== fingerprint) {
        throw new Error(
          "这一段的内容在你查看之后又变了，已取消本次确认。请重新点「查看实际发送内容」核对最新的一份再确认。",
        );
      }
      // 写 ref 之前最后再核一次世代：上面几行到这里之间仍可能被切走。
      if (manhuaOutboundEpochRef.current !== scope.epoch) {
        throw new Error(
          "工作区在你确认过程中被重新载入，本次确认已作废、未提交。请重新查看最新内容再确认。",
        );
      }
      const confirmedAt = Date.now();
      outboundConfirmationsRef.current = {
        ...outboundConfirmationsRef.current,
        [blockId]: { fingerprint, scope, confirmedAt },
      };
      setOutboundConfirmedAtByBlock((prev) => ({ ...prev, [blockId]: confirmedAt }));
    },
    [
      runDeps,
      manhuaOutboundScope,
      sameManhuaOutboundScope,
      prepareManhuaClipRunInput,
    ],
  );

  const previewClipOutbound = useCallback(
    async (blockId: string, pilotRun = false) => {
      // 与确认同一口径：load 前捕获归属，await 后对照最新，不一致就弃置这次结果。
      // 否则跨项目同 blockId 的迟到回执会把新预览覆盖掉（0914 审查 P1-3）。
      const scopeAtStart = manhuaOutboundScope(blockId);
      const block = blocksRef.current.find((item) => item.id === blockId);
      if (!block) throw new Error("该段节点已不存在，请刷新后重试");
      // 预览走**生产唯一入口**：画布重跑用的是同一个函数，
      // 所以「预览 === 真正发出去的」由结构保证。
      const { preparedBlock, upstream, runOptions } = await prepareManhuaClipRunInput(blockId, pilotRun);
      const preview = await previewCanvasBlockOutbound(runDeps, preparedBlock, upstream, runOptions);

      const scopeNow = manhuaOutboundScope(blockId);
      if (!sameManhuaOutboundScope(scopeAtStart, scopeNow)) {
        throw new Error(
          "你在读取过程中切换了账号或项目，这份内容已不属于当前工作区。请重新查看。",
        );
      }
      // snapshotId 就是这一份内容在当前归属下的指纹：确认时拿它比对，
      // 保证「用户看到的那一份」才是被批准的那一份。
      return {
        ...preview,
        snapshotId: manhuaOutboundConfirmationFingerprint(preview, scopeNow),
      };
    },
    [
      runDeps,
      manhuaOutboundScope,
      sameManhuaOutboundScope,
      prepareManhuaClipRunInput,
    ],
  );


  const setDirectorBoardMainForEpisode = useCallback(
    (episodeIndex: number, entry: { gcsUri: string; url?: string } | null) => {
      const ep = Math.max(1, Math.floor(episodeIndex) || 1);
      setDirectorBoardMainByEpisode((prev) => {
        const next = { ...prev };
        if (!entry || (!entry.gcsUri && !entry.url)) delete next[ep];
        else {
          next[ep] = {
            gcsUri: String(entry.gcsUri || "").trim(),
            ...(entry.url ? { url: String(entry.url).trim() } : {}),
          };
          if (next[ep]!.gcsUri) resignedBoardGcsUriRef.current.delete(next[ep]!.gcsUri);
        }
        saveManhuaDirectorBoardMainByEpisode(next);
        return next;
      });
    },
    [],
  );

  /** 段级导演板写入/删除（entry=null 删除该段；段图删完自动收掉集条目） */
  const setDirectorBoardMainForSegment = useCallback(
    (episodeIndex: number, segIndex: number, entry: { gcsUri: string; url?: string } | null) => {
      const ep = Math.max(1, Math.floor(episodeIndex) || 1);
      const seg = Math.max(1, Math.floor(segIndex) || 1);
      setDirectorBoardBySegment((prev) => {
        const next = { ...prev };
        const segMap = { ...(next[ep] || {}) };
        if (!entry || (!entry.gcsUri && !entry.url)) delete segMap[seg];
        else {
          segMap[seg] = {
            gcsUri: String(entry.gcsUri || "").trim(),
            ...(entry.url ? { url: String(entry.url).trim() } : {}),
          };
          if (segMap[seg]!.gcsUri) resignedBoardGcsUriRef.current.delete(segMap[seg]!.gcsUri);
        }
        if (Object.keys(segMap).length) next[ep] = segMap;
        else delete next[ep];
        saveManhuaDirectorBoardBySegment(next);
        return next;
      });
    },
    [],
  );

  const setDirectorBoardMotionOverlayForSegment = useCallback(
    (episodeIndex: number, segmentIndex: number, overlay: import("@shared/manhuaDirectorBoardOverlay").ManhuaBoardMotionOverlay) => {
      const ep = Math.max(1, Math.floor(episodeIndex) || 1);
      const seg = Math.max(1, Math.floor(segmentIndex) || 1);
      setDirectorBoardMotionOverlayBySegment((prev) => {
        const next = {
          ...prev,
          [ep]: { ...(prev[ep] || {}), [seg]: overlay },
        };
        const normalized = normalizeDirectorBoardOverlayBySegment(next);
        saveManhuaDirectorBoardOverlayBySegment(normalized);
        return normalized;
      });
    },
    [],
  );

  const ingestDirectorBoardFile = useCallback(
    async (episodeIndex: number, file: File, segIndex?: number | null) => {
      const ep = Math.max(1, Math.floor(episodeIndex) || 1);
      const { uploadOneCanvasAsset } = await import("@/lib/canvasUpload");
      const asset = await uploadOneCanvasAsset({
        file,
        index: Date.now() % 1000,
        getSignedUploadUrl: (input) => getSignedUrlMutation.mutateAsync(input),
      });
      const boardUrl = String(asset.url || "").trim();
      if (!/^https?:\/\//i.test(boardUrl)) throw new Error("导演板上传失败");
      const cropped = await cropDirectorBoardMutation.mutateAsync({ boardUrl });
      const mainUrl = String(cropped?.url || "").trim();
      const gcsUri = String(cropped?.gcsUri || "").trim();
      if (!/^https?:\/\//i.test(mainUrl)) throw new Error("导演板裁切未返回主画面地址");
      if (!/^gs:\/\//i.test(gcsUri)) throw new Error("导演板裁切未返回长期存储地址");
      const seg = segIndex != null && Number.isFinite(segIndex) ? Math.max(1, Math.floor(segIndex)) : null;
      if (seg) {
        setDirectorBoardMainForSegment(ep, seg, { gcsUri, url: mainUrl });
        toast.success(`第${ep}集·段${String(seg).padStart(2, "0")}导演板已裁切并接入本段垫图`);
      } else {
        setDirectorBoardMainForEpisode(ep, { gcsUri, url: mainUrl });
        toast.success(`第${ep}集导演板已裁切并接入成片垫图`);
      }
      return mainUrl;
    },
    [
      cropDirectorBoardMutation,
      getSignedUrlMutation,
      setDirectorBoardMainForEpisode,
      setDirectorBoardMainForSegment,
    ],
  );

  /** 方案 B：拼导演板出图提示词并复制，用户自行出图后再「上传导演板」裁切入库 */
  const copyDirectorBoardPrompt = useCallback(async () => {
    const ep = writerFocusEpisode;
    const epMeta = writerPack?.episodes.find((e) => e.index === ep);
    const epBody = epMeta?.body || "";
    const segmentPlan = parseManhuaEpisodeSegmentPlanFromMarkdown(epBody);
    if (!segmentPlan.segments.length) {
      toast.error("本集可拍表为空，无法拼导演板提示词");
      return;
    }
    const res = await buildDirectorBoardPromptMutation.mutateAsync({
      episodeNumber: ep,
      episodeTitleZh: String(epMeta?.title || "").trim(),
      directorStrategyId: directorStrategyContract?.strategyId,
      segments: segmentPlan.segments.map((s) => ({
        index: s.index,
        intentZh: s.intentZh,
        dialogueZh: s.dialogueZh,
        performanceZh: s.performanceZh,
        sceneZh: s.sceneZh,
        paletteZh: s.paletteZh,
        castZh: s.castZh,
        wardrobePropZh: s.wardrobePropZh,
        lightingCameraZh: s.lightingCameraZh,
      })),
    });
    const textPrompt = String(res?.promptZh || "").trim();
    if (!textPrompt) throw new Error("导演板提示词为空");
    const nextStepZh =
      "请先出齐定妆/场景/道具，再出导演板整版图，最后点「上传导演板」裁切接入。";
    if (await copyText(textPrompt)) {
      toast.success("已复制导演板提示词", { description: nextStepZh });
      return;
    }
    // 提示词是等服务端生成完才复制的，此时用户那次点击的手势已过期，浏览器会拒写剪贴板。
    // 不能假装复制成功，也不能让辛苦生成的提示词就此丢掉——给一个重试按钮，
    // 用户点它是一次全新手势，剪贴板才允许写入。
    toast.error("提示词已生成，但没能自动复制", {
      // 固定 id：常驻 toast 反复失败时只留一条，不堆积
      id: "director-board-prompt-copy-failed",
      description: "点「再复制一次」即可——那一次点击浏览器才放行剪贴板。",
      duration: Infinity,
      action: {
        label: "再复制一次",
        onClick: () => {
          void copyText(textPrompt).then((ok) => {
            if (ok) toast.success("已复制导演板提示词", { description: nextStepZh });
            else toast.error("还是没复制成功", { description: "请换浏览器再试，或改用截图记录。" });
          });
        },
      },
    });
  }, [
    writerFocusEpisode,
    writerPack,
    directorStrategyContract?.strategyId,
    buildDirectorBoardPromptMutation,
  ]);

  /** 见下方赋值处：ZIP 导入要先写剧本，但剧本导入函数定义在后面，用 ref 转一手 */
  const importWriterFromTextRef = useRef<((raw: string) => Promise<boolean>) | null>(null);

  const importAssetZipFile = useCallback(
    async (file: File) => {
      setAssetZipBusy(true);
      try {
        const { uploadOneCanvasAsset } = await import("@/lib/canvasUpload");
        const { importManhuaAssetZipFile } = await import("@/lib/manhuaAssetZipImport");
        const result = await importManhuaAssetZipFile({
          file,
          getSignedUploadUrl: (input) => getSignedUrlMutation.mutateAsync(input),
          uploadOne: async (f, index) => {
            const asset = await uploadOneCanvasAsset({
              file: f,
              index,
              getSignedUploadUrl: (input) => getSignedUrlMutation.mutateAsync(input),
            });
            return { url: asset.url, gcsUri: asset.gcsUri };
          },
        });
        /**
         * 剧本必须**先于**资产写入。
         *
         * 同剧导入会保留既有参考；换剧仍须先完成备份确认并清旧资产。
         * 因此剧本仍要先落定，确认取消或解析失败时不得把新 ZIP 资产挂进旧剧。
         */
        let scriptImported = 0;
        const bestScript = result.scripts[0];
        if (bestScript) {
          const ok =
            !writerPack ||
            window.confirm(
              `资产包里带着剧本（${bestScript.path.split("/").pop()}，正文约 ${bestScript.charCount} 字、对白 ${bestScript.dialogueCount} 句）。\n\n` +
                "导入它会替换当前剧本。取消则只挂资产、不动剧本。是否导入？",
          );
          if (ok) {
            const imported = await importWriterFromTextRef.current?.(bestScript.text);
            if (!imported) {
              toast.message("剧本未导入，已停止挂载这份资产包", {
                description: "旧剧本与旧资产保持不变。",
              });
              return;
            }
            scriptImported = 1;
          }
        }
        if (result.addedRefs.length) {
          setCustomAssetRefs((prev) =>
            normalizeManhuaCustomAssetRefs([...prev, ...result.addedRefs]),
          );
        }
        // 换剧备份里的 state.json 是完整快照：先恢复长期 GCS 身份与手调轨迹；
        // 同包若另带导演板图片，下面的裁切结果再按集覆盖主板。
        if (result.directorBoardState) {
          setDirectorBoardMainByEpisode(result.directorBoardState.mainByEpisode);
          saveManhuaDirectorBoardMainByEpisode(result.directorBoardState.mainByEpisode);
          setDirectorBoardBySegment(result.directorBoardState.bySegment);
          saveManhuaDirectorBoardBySegment(result.directorBoardState.bySegment);
          setDirectorBoardMotionOverlayBySegment(
            result.directorBoardState.motionOverlayBySegment,
          );
          saveManhuaDirectorBoardOverlayBySegment(
            result.directorBoardState.motionOverlayBySegment,
          );
        }
        // 报成功入库数，不报尝试数：裁切失败还说「导演板 6 集」等于骗自己
        const failedBoardEpisodes: number[] = [];
        let boardsIngested = 0;
        for (const board of result.directorBoards) {
          try {
            const cropped = await cropDirectorBoardMutation.mutateAsync({
              boardUrl: board.boardUrl,
            });
            const mainUrl = String(cropped?.url || "").trim();
            const gcsUri = String(cropped?.gcsUri || "").trim();
            if (/^https?:\/\//i.test(mainUrl) && /^gs:\/\//i.test(gcsUri)) {
              setDirectorBoardMainForEpisode(board.episodeIndex, { gcsUri, url: mainUrl });
              boardsIngested += 1;
            } else {
              failedBoardEpisodes.push(board.episodeIndex);
            }
          } catch (e) {
            console.warn("[zip] director board crop failed", e);
            failedBoardEpisodes.push(board.episodeIndex);
          }
        }
        const boardDescZh = result.directorBoards.length
          ? `导演板 ${boardsIngested}/${result.directorBoards.length} 集`
          : result.directorBoardState
            ? "导演板状态已恢复"
            : "导演板 0 集";
        const scriptDescZh = result.scripts.length
          ? scriptImported
            ? ` · 剧本已导入（${result.scripts.length} 份中取对白最全的一份）`
            : ` · 识别到 ${result.scripts.length} 份剧本（未导入）`
          : "";
        toast.success("资产包已导入", {
          description: `参考图 ${result.addedRefs.length} 张（待确认 ${result.quarantinedCount}） · ${boardDescZh} · 跳过 ${result.skippedCount} · 去重 ${result.droppedDupes}${scriptDescZh}`,
        });
        if (failedBoardEpisodes.length) {
          toast.error("部分导演板未接入", {
            description: `第 ${failedBoardEpisodes.sort((a, b) => a - b).join("、")} 集裁切失败，这些集成片将缺导演板垫图；可在工作台单独上传。`,
          });
        }
      } finally {
        setAssetZipBusy(false);
      }
    },
    // writerPack 只用来判断「要不要问用户确认替换」；剧本导入函数走 ref，不进依赖
    [cropDirectorBoardMutation, getSignedUrlMutation, setDirectorBoardMainForEpisode, writerPack],
  );

  /**
   * 画布节点重跑：设定图走编剧表重编译；成片走 ensureManhuaFragmentClips 重铺 prompt。
   * 旧产物进 outputUrls 暂存，避免「按钮转了但吃旧稿」。
   */
  const compileManhuaRerun = useCallback(
    async (block: CanvasBlock) => {
      if (!shouldRecompileManhuaBlockOnRerun(block.id)) return null;
      const ep = getBlockEpisodeIndex(block) ?? writerFocusEpisode;
      if (isManhuaAssetSheetBlockId(block.id)) {
        const compiled = compileManhuaAssetSheetPromptForRerun(block, {
          assetCanon: projectBible?.assetCanon,
          episodeIndex: ep,
          topic: factoryTopic,
          artStyleId: projectBible?.cast?.artStyleId || factoryArtStyleId,
          customRefs: consumableCustomAssetRefs,
          characterIds: projectBible?.cast?.characterIds,
          ancientArchetypeIds: projectBible?.cast?.ancientArchetypeIds,
          sceneId: factorySceneId || projectBible?.cast?.sceneId,
          assetBlocks: blocks
            .filter(
              (b) =>
                b.id.startsWith("charsheet-") ||
                b.id.startsWith("sceneplate-") ||
                b.id.startsWith("propsheet-") ||
                b.id.startsWith("propplate-"),
            )
            .map((b) => ({
              id: b.id,
              outputUrl: b.outputUrl,
              outputUrls: b.outputUrls,
            })),
        });
        if (!compiled) {
          throw new Error("无法按当前编剧表重编译本设定图，请走工作台「重出」");
        }
        return {
          ...applyManhuaRerunCompilePatch(compiled),
          changed: compiled.changed,
          beforePrompt: compiled.beforePrompt,
          afterPrompt: compiled.afterPrompt,
        };
      }
      if (isManhuaClipBlockId(block.id) || isManhuaKeyartBlockId(block.id)) {
        const sheetUrls = collectManhuaCharacterSheetUrlById(blocks, projectBible?.assetCanon);
        const epBody =
          writerPack?.episodes.find((e) => e.index === ep)?.body || "";
        const segmentPlan = parseManhuaEpisodeSegmentPlanFromMarkdown(epBody);
        const ensured = ensureManhuaFragmentClips(blocks, edges, ep, {
          // 段成片提示词吃「本段戏核」：生产者在剧本页折叠区，这里是唯一的喂入口
          storyEmotionLineByEpisodeSegment,
          directionCanon: activeDirectionCanon,
          segmentCapacityMode: getManhuaSegmentCapacityMode(segmentCapacityModeByEpisode, ep),
          lengthTierId: writerLengthTierId,
          assetCanon: projectBible?.assetCanon,
          characterSheetUrlById: sheetUrls,
          propImageUrlById: collectManhuaPropImageUrlById(
            customAssetRefs,
            projectBible?.assetCanon,
          ),
          customRefs: consumableCustomAssetRefs,
          segmentPlan: segmentPlan.segments.length ? segmentPlan : null,
          characterLookSets,
          lookRefs: customAssetRefs,
          segmentLookBindings,
          directorBoardUrlByEpisode,
          directorBoardUrlByEpisodeSegment,
          directorBoardMotionOverlayByEpisodeSegment:
            directorBoardMotionOverlayBySegment,
          videoModel: explicitWriterVideoModel || undefined,
        });
        const fresh = ensured.blocks.find((b) => b.id === block.id);
        if (isManhuaClipBlockId(block.id)) {
          if (!fresh || fresh.archivedFromPreviousScript || !queuedManhuaClipBlocks(
            ensured.blocks, ep, explicitWriterVideoModel || undefined,
          ).some((candidate) => candidate.id === fresh.id)) {
            throw new Error("原稿分段已变化，旧片已保留；请从当前分段列表重新选择，不会重跑历史片段。");
          }
          // 静帧版本差异由工作台提示核对，不强制重出或阻断成片。
        }
        if (!fresh?.prompt?.trim()) {
          throw new Error("无法重算本段成片提示词，请先「审阅成片提示词」铺段");
        }
        const beforePrompt = String(block.prompt || "");
        const afterPrompt = fresh.prompt.trim();
        const compiled = {
          prompt: afterPrompt,
          beforePrompt,
          afterPrompt,
          stashOutputUrls: Array.from(
            new Set(
              [block.outputUrl, ...(block.outputUrls || [])].filter(Boolean) as string[],
            ),
          ),
          changed: beforePrompt.trim() !== afterPrompt,
        };
        return {
          ...applyManhuaRerunCompilePatch(compiled),
          changed: compiled.changed,
          beforePrompt,
          afterPrompt,
          ...(isManhuaKeyartBlockId(block.id) ? {
            imageRunPatch: {
              imageMode: fresh.imageMode,
              refImageUrl: fresh.refImageUrl,
              editFusionUrls: fresh.editFusionUrls,
              manhuaKeyartLookState: fresh.manhuaKeyartLookState,
              manhuaKeyartSourceState: fresh.manhuaKeyartSourceState,
            },
          } : {}),
          // 与新生成稿同批透传；只改 prompt 会留下上一轮 video_edit 模式和原片绑定。
          videoRunPatch: {
            videoModel: fresh.videoModel,
            seedance25WorkMode: fresh.seedance25WorkMode,
            seedance25RefVideoUrls: fresh.seedance25RefVideoUrls,
            refVideoUrl: fresh.refVideoUrl,
          },
        };
      }
      return null;
    },
    [
      blocks,
      edges,
      writerFocusEpisode,
      projectBible,
      factoryTopic,
      factoryArtStyleId,
      factorySceneId,
      customAssetRefs,
      consumableCustomAssetRefs,
      writerPack,
      characterLookSets,
      segmentLookBindings,
      directorBoardUrlByEpisode,
      directorBoardUrlByEpisodeSegment,
      directorBoardMotionOverlayBySegment,
      storyEmotionLineByEpisodeSegment,
      activeDirectionCanon,
      explicitWriterVideoModel,
      writerVideoModel,
    ],
  );
  compileManhuaRerunRef.current = compileManhuaRerun as never;

  const handleBlocksChange = useCallback(
    (next: CanvasBlock[] | ((prev: CanvasBlock[]) => CanvasBlock[])) => {
      setBlocks((cur) => {
        const resolved = typeof next === "function" ? next(cur) : next;
        const cleaned = sanitizeManhuaClipBlocksPrompts(resolved);
        setEdges((edges) => {
          saveCanvasState(cleaned, edges);
          return edges;
        });
        return cleaned;
      });
    },
    [],
  );

  const persistClipAudioStudio = useCallback((clipId: string, audioStudio: NonNullable<CanvasBlock["audioStudio"]>) => {
    // 付费请求发出前同步确认任务号已保存，不能依赖稍后执行的 React updater。
    return persistCanvasAudioBlock(blocksRef, clipId,
      block => ({ ...block, audioStudio, error: undefined }),
      next => saveCanvasState(next, edges), setBlocks);
  }, [edges]);

  const persistClipPrevisStudio = useCallback((clipId: string, previsStudio: NonNullable<CanvasBlock["previsStudio"]>, reference?: ManhuaSegmentReferenceEntry): boolean => {
    const current=blocksRef.current;
    const target=current.find(block=>block.id===clipId);
    if(!target||(target.previsStudio&&target.previsStudio.scopeId!==previsStudio.scopeId))return false;
    if(reference&&(factoryBusy||target.status==="running"||target.videoTaskStatus==="queued"))return false;
    const next=current.map(block=>{
      if(block!==target)return block;
      const updated={...block,previsStudio};
      return reference?setManhuaSegmentReference(updated,"previs",reference):updated;
    });
    // 编号真正保存成功才允许入队；不能在 React updater 里启动网络副作用。
    if(!saveCanvasState(next,edges))return false;
    blocksRef.current=next;
    setBlocks(next);
    return true;
  }, [edges, factoryBusy]);

  // 进页一次：清掉历史成片节点里误写的网址（裸奔）+ 本机媒体库回灌
  useEffect(() => {
    let cancelled = false;
    setBlocks((cur) => {
      const cleaned = sanitizeManhuaClipBlocksPrompts(cur);
      if (cleaned === cur) return cur;
      setEdges((edges) => {
        saveCanvasState(cleaned, edges);
        return edges;
      });
      return cleaned;
    });
    void (async () => {
      const boot = blocksRef.current;
      scheduleCacheCanvasMediaToLocalStore(boot);
      await cacheCanvasMediaToLocalStore(boot);
      if (cancelled) return;
      const snapshot = blocksRef.current;
      const hydrated = await rehydrateBlocksFromLocalMedia(snapshot);
      if (cancelled) return;
      setBlocks((cur) => {
        const merged = mergeHydratedCanvasBlocks(cur, snapshot, hydrated);
        if (merged === cur) return cur;
        setEdges((edges) => {
          saveCanvasState(merged, edges);
          return edges;
        });
        return merged;
      });
    })();
    return () => {
      cancelled = true;
    };
    // 仅挂载时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEdgesChange = useCallback((next: CanvasEdge[]) => {
    setEdges(next);
    setBlocks((cur) => {
      saveCanvasState(cur, next);
      return cur;
    });
  }, []);

  /** 成片新出完 → 强制自动下载到本机（云端不成片仓） */
  const clipAutoDlPrevRef = useRef<CanvasBlock[] | null>(null);
  const clipAutoDlQueueRef = useRef(Promise.resolve());
  useEffect(() => {
    const prev = clipAutoDlPrevRef.current;
    clipAutoDlPrevRef.current = blocks;
    if (prev == null) return; // 首帧只建基线，避免打开旧稿连下历史片
    const seriesTitle =
      String(writerPack?.seriesTitle || "").trim() ||
      String(factoryTopic || "").trim() ||
      "漫剧";
    const pending = collectPendingClipAutoDownloads({
      prev,
      next: blocks,
      seriesTitle,
    });
    if (!pending.length) return;
    clipAutoDlQueueRef.current = clipAutoDlQueueRef.current
      .then(async () => {
        const r = await runPendingClipAutoDownloads(pending);
        if (r.attempted <= 0) return;
        if (r.ok > 0 || r.fallback > 0) {
          toast.success(
            r.attempted === 1
              ? "成片已自动下载到本机"
              : `已自动下载 ${r.ok + r.fallback} 段成片到本机`,
            { description: MANHUA_CLIP_AUTO_DOWNLOAD_HINT_ZH },
          );
        }
        if (r.failed > 0 && r.ok + r.fallback === 0) {
          toast.error("成片自动下载失败", {
            description: "请点预览旁「下载」手动保存到本机，勿只靠页面预览。",
          });
        } else if (r.failed > 0) {
          toast.message("部分成片需手动下载", {
            description: "请点预览旁「下载」补存失败的段。",
          });
        }
      })
      .catch(() => undefined);
  }, [blocks, writerPack?.seriesTitle, factoryTopic]);

  const stageChipStatus = useMemo(() => {
    const scoped = filterBlocksByEpisode(blocks, writerFocusEpisode);
    const pool = scoped.length ? scoped : blocks;
    return MANHUA_FACTORY_STAGE_ORDER.flatMap((stage) => {
      const b = pool.find((x) => x.id.startsWith(`${stage}-`));
      // 第 1–2 集无 recap_card：不展示空闲 chip，避免误导
      if (stage === "recap_card" && !b) return [];
      return [
        {
          stage,
          label: MANHUA_FACTORY_STAGE_LABEL_ZH[stage],
          status: b?.status || ("idle" as const),
        },
      ];
    });
  }, [blocks, writerFocusEpisode]);

  const resolveRunEpisodeIndexes = useCallback(
    (sourceBlocks: CanvasBlock[] = blocks): number[] => {
      if (factoryRunScope === "dock") {
        const items = collectManhuaClipDockItems(sourceBlocks);
        const fromDock = episodeIndexesFromDockSelection(items, dockSelectedIds);
        if (fromDock.length) return fromDock;
        toast.message("坞内未勾选片段，改跑焦点集");
      }
      const onCanvas = new Set(
        sourceBlocks.map((b) => getBlockEpisodeIndex(b)).filter((n): n is number => n != null),
      );
      if (onCanvas.has(writerFocusEpisode) || !onCanvas.size) {
        return [writerFocusEpisode];
      }
      // 焦点集链尚未铺上时，仍优先跑焦点集（ensureStudioSpawned 应已补铺）
      return [writerFocusEpisode];
    },
    [factoryRunScope, blocks, dockSelectedIds, writerFocusEpisode],
  );

  const remapDockSelectionAfterSpawn = useCallback(
    (nextBlocks: CanvasBlock[], touchedEpisode?: number) => {
      setDockSelectedIds((prev) => {
        const alive = new Set(nextBlocks.map((b) => b.id));
        const next = new Set<string>();
        for (const id of Array.from(prev)) {
          if (alive.has(id)) next.add(id);
        }
        if (touchedEpisode != null) {
          const story = nextBlocks.find(
            (b) => b.id.startsWith("story-") && getBlockEpisodeIndex(b) === touchedEpisode,
          );
          if (story) next.add(story.id);
        }
        return next;
      });
    },
    [],
  );

  const ensureStudioSpawned = useCallback(
    (topic?: string, previewEpisode?: number) => {
      const focusEp = Math.max(1, Math.floor(previewEpisode ?? writerFocusEpisode));
      if (manhuaEpisodeHasFactoryChain(blocks, focusEp)) {
        const nextBlocks = topic && previewEpisode == null ? applyTopicToFactoryStory(blocks, topic) : blocks;
        if (topic && previewEpisode == null) {
          setBlocks(nextBlocks);
          saveCanvasState(nextBlocks, edges);
        }
        return { blocks: nextBlocks, edges };
      }

      const continuity =
        writerConfirmed && writerPack
          ? resolveManhuaEpisodeSpawnContinuity(writerPack.episodes, focusEp)
          : {
              episodeIndex: focusEp,
              episodeTitle: undefined as string | undefined,
              endingHook: undefined as string | undefined,
              previousEndingHook: undefined as string | undefined,
              previouslyOnRecap: undefined as string | undefined,
            };
      const focusCtx =
        writerConfirmed && writerPack
          ? composeWriterPackFactoryContext(writerPack, continuity.episodeIndex, {
              assetCanonAddonZh: projectBible?.assetCanon
                ? formatWriterAssetCanonFactoryAddon(
                    projectBible.assetCanon,
                    continuity.episodeIndex,
                  )
                : undefined,
            })
          : writerContext;
      const hardCast =
        writerConfirmed || directorUnlocked
          ? resolveHardCastForSpawn({
              topicOverride: topic || factoryTopic,
              charactersMd: writerPack?.charactersMd,
            })
          : null;
      const identityFromCanon = projectBible?.assetCanon
        ? formatWriterAssetCanonIdentityLock(projectBible.assetCanon, {
            episodeIndex: continuity.episodeIndex,
          })
        : "";
      let spawned = spawnManhuaDramaStudio({
        originX: 60,
        originY: 80 + Math.max(0, continuity.episodeIndex - 1) * 420,
        topic,
        seriesTitle: writerPack?.seriesTitle,
        genreId: factoryGenreId || undefined,
        sceneId: factorySceneId || undefined,
        propIds: hardCast?.propIds ?? factoryPropIds,
        characterIds: hardCast?.characterIds ?? selectedCharacterIds,
        ancientArchetypeIds: hardCast?.ancientArchetypeIds ?? factoryAncientArchetypeIds,
        identityLockZh:
          identityFromCanon ||
          hardCast?.identityLockZh ||
          factoryIdentityLockZh ||
          castBundle.identityLockZh,
        artStyleId: factoryArtStyleId,
        craftShotIds: selectedCraftShotIds,
        pathCameraRecipeIds: selectedPathRecipeIds,
        narrativeLightingIds: selectedNarrativeLightingIds,
        maleHairstyleIds: selectedMaleHairstyleIds,
        maleMicroExpressionIds: selectedMaleMicroIds,
        promoCoverLayoutIds: selectedPromoLayoutIds,
        actionCameraRecipeIds: selectedActionRecipeIds,
        cineVocabIds: selectedCineVocabIds,
        cineVocabLocale: factoryCineVocabLocale,
        wardrobePropContinuityIds: hardCast?.wardrobePropContinuityIds ?? selectedWardrobeIds,
        videoReverseOutputMode: factoryReverseMode,
        customRefs: consumableCustomAssetRefs,
        assetCanon: projectBible?.assetCanon,
        stylePack,
        writerContext: focusCtx,
        includeDirectorCraft: Boolean(focusCtx) || directorUnlocked,
        directorStrategyContract,
        directionCanon: activeDirectionCanon,
        episodeIndex: continuity.episodeIndex,
        episodeTitle: continuity.episodeTitle,
        previousEndingHook: continuity.previousEndingHook,
        previouslyOnRecap: continuity.previouslyOnRecap,
        // 补铺新一集时不能用自动预选值：第 1 集已在跑 2.5 的项目会被拽回 mini，
        // 段表 4→6、扣费口径跟着变。用户没真选过就跟画布上已有的档走。
        videoModel: resolveManhuaCanvasClipVideoModel(
          blocks,
          explicitWriterVideoModel || undefined,
        ) as CanvasBlock["videoModel"],
      });
      spawned = {
        ...spawned,
        blocks: layoutManhuaEpisodeReadableChain(spawned.blocks, focusEp, {
          assetCanon: projectBible?.assetCanon,
          characterSheetUrlById: collectManhuaCharacterSheetUrlById(
            spawned.blocks,
            projectBible?.assetCanon,
          ),
          propImageUrlById: collectManhuaPropImageUrlById(customAssetRefs, projectBible?.assetCanon),
        }),
      };
      if (previewEpisode == null && spawned.genreInferred && spawned.resolvedGenreId && !factoryGenreId) {
        setFactoryGenreId(spawned.resolvedGenreId);
        toast.message(
          `已按题材自动套用剧种「${MANHUA_SCENE_GENRE_LABEL_ZH[spawned.resolvedGenreId as keyof typeof MANHUA_SCENE_GENRE_LABEL_ZH] || spawned.resolvedGenreId}」`,
        );
      }
      if (previewEpisode == null && spawned.resolvedSceneId && !factorySceneId) {
        setFactorySceneId(spawned.resolvedSceneId);
      }

      const hasOtherEpisodes = blocks.some((b) => {
        const ep = getBlockEpisodeIndex(b);
        return ep != null && ep !== continuity.episodeIndex;
      });
      const next = replaceManhuaEpisodeChain(blocks, edges, spawned, continuity.episodeIndex);
      if (previewEpisode != null) return next;
      setBlocks(next.blocks);
      setEdges(next.edges);
      // 画布被整份换掉：旧的生成前确认一律作废，在途的预览／确认也一并失效。
      bumpManhuaOutboundEpoch();
      saveCanvasState(next.blocks, next.edges);
      remapDockSelectionAfterSpawn(next.blocks, continuity.episodeIndex);
      if (hasOtherEpisodes) {
        toast.message(`已补铺第${continuity.episodeIndex}集工厂链`);
      }
      return next;
    },
    [
      blocks,
      edges,
      factoryGenreId,
      factorySceneId,
      factoryPropIds,
      factoryArtStyleId,
      factoryTopic,
      factoryAncientArchetypeIds,
      factoryIdentityLockZh,
      castBundle.identityLockZh,
      resolveHardCastForSpawn,
      selectedCharacterIds,      selectedCraftShotIds,
      selectedPathRecipeIds,
      selectedNarrativeLightingIds,
      selectedMaleHairstyleIds,
      selectedMaleMicroIds,
      selectedPromoLayoutIds,
      selectedActionRecipeIds,
      selectedCineVocabIds,
      selectedWardrobeIds,
      factoryReverseMode,
      customAssetRefs,
      consumableCustomAssetRefs,
      stylePack,
      writerContext,
      directorUnlocked,
      directorStrategyContract,
      writerConfirmed,
      writerPack,
      writerFocusEpisode,
      explicitWriterVideoModel,
      projectBible?.assetCanon,
      remapDockSelectionAfterSpawn,
      // 审查 P1：初铺/补铺必须用界面当前选的导演卡
      activeDirectionCanon,
    ],
  );

  const expandWriterRoom = useCallback(async (opts?: { fromEpisodeOverride?: number; templateTrialFingerprint?: string }) => {
    const topic = factoryTopic.trim();
    const brief = writerBrief.trim();
    const requestedSeriesTitle = writerPack && topic && topic !== writerPack.seriesTitle ? topic : undefined;
    if (novelDraft?.enabled && opts?.templateTrialFingerprint) { toast.error("小说改编请使用下方扩写入口，题材试写未读取小说原文"); return; }
    let sourceExcerpt;
    try { sourceExcerpt = novelDraft ? prepareNovelExcerpt(novelDraft) : undefined; }
    catch (error) { toast.error(error instanceof Error ? error.message : "小说选段无效"); return; }
    if(sourceExcerpt && !publicTemplateId) { toast.error("底本改编请先选择故事模板"); return; }
    const designInject = [
      buildNarrativeLightingInjectBlock(selectedNarrativeLightingIds),
      buildMaleHairstyleInjectBlock(selectedMaleHairstyleIds),
      buildMaleMicroExpressionInjectBlock(selectedMaleMicroIds),
    ].filter(Boolean).join("\n\n");
    const mergedBrief = [brief, designInject, requestedSeriesTitle ? `用户已将本剧改名为《${requestedSeriesTitle}》，输出沿用此剧名，不另拟标题。` : ""].filter(Boolean).join("\n\n");
    if (mergedBrief.length > 2000) {
      toast.error("补充条件与已选手法超过2000字，请精简补充条件后再扩写；原稿保留，本次未提交");
      return;
    }
    if (!topic && !brief) {
      toast.error("请先填写题材，或至少写几句补充条件");
      return;
    }
    if (!hasManhuaSeedanceLayoutChoice(writerVideoModel)) {
      toast.error(`请先选择成片引擎（${writerLayoutChoiceLabelsZh}）`);
      return;
    }
    /** 立刻收窄为成片三选一，避免 async/state 下空串回流导致 tsc 失败 */
    const selectedVideoModel: ManhuaSeedanceLayoutVideoModel = writerVideoModel;
    /** 门禁「补密度」带 override：从首个不足集起局部改写，整集重写（段起点=1） */
    const fromEpisode = Math.max(0, Math.floor(opts?.fromEpisodeOverride ?? writerFromEpisode));
    const fromSegment = opts?.fromEpisodeOverride != null ? 1 : writerFromSegment;
    // 改名沿用当前作品身份；不强制下载备份，不因标题不同清空已付费资产。
    const expansionQuote = manhuaWriterExpansionQuote(writerEpisodeCount, fromEpisode, writerModel);
    const expansionFloor = manhuaWriterExpansionQuote(writerEpisodeCount, fromEpisode, writerModel, manhuaWriterCheapestModel()).credits;
    if (!window.confirm(`${manhuaWriterModelLabel(writerModel)} · 扩写 ${expansionQuote.episodes} 集，每集${expansionFloor < expansionQuote.credits ? "最多" : ""} ${manhuaWriterEpisodeCredits(writerModel)} 积分，共${expansionFloor < expansionQuote.credits ? "最多" : ""} ${expansionQuote.credits} 积分${manhuaWriterSettleNote(expansionQuote.credits, expansionFloor)}。成功后替换本次改写范围，其余集数与已出片资产保留；生成失败不替换原稿、不扣积分。是否继续？`)) return;
    setWriterBusy(true);
    // 补密度路径：过了 confirm 等全部早退才挂自动重检标，防悬挂被无关剧本变更误触发
    if (opts?.fromEpisodeOverride != null) gateRecheckPendingRef.current = true;
    const t0 = Date.now();
    const count = Math.max(MANHUA_WRITER_GENERATION_MIN, clampWriterEpisodeCount(writerEpisodeCount));
    const reqPreview = `topic=${topic}\nepisodes=${count}\nbrief:\n${mergedBrief.slice(0, 4000)}\npublicTemplate=${publicTemplateId || "off"}\nvideoModel=${selectedVideoModel}`;
    pushDebug("expandWriterPack:start", {
      detail: `topicLen=${topic.length} briefLen=${brief.length} episodes=${count} overwriteOld=1 publicTemplate=${publicTemplateId || "off"} videoModel=${selectedVideoModel}`,
      request: reqPreview,
    });
    const expandSignature = JSON.stringify({
      topic,
      mergedBrief,
      sourceExcerpt,
      count,
      writerModel,
      publicTemplateId,
      templateTrialFingerprint: opts?.templateTrialFingerprint,
      writerLengthTierId,
      selectedVideoModel,
      fromEpisode,
      fromSegment,
    });
    const expandRequestId =
      writerExpandRetryRef.current?.signature === expandSignature
        ? writerExpandRetryRef.current.requestId
        : crypto.randomUUID();
    writerExpandRetryRef.current = { signature: expandSignature, requestId: expandRequestId };
    try {
      const request = expandWriterMutation.mutateAsync({
          topic,
          brief: mergedBrief || undefined,
          sourceExcerpt,
          episodeCount: count,
          model: writerModel,
          confirmedCredits: manhuaWriterExpansionQuote(count, fromEpisode, writerModel).credits,
          requestId: expandRequestId,
          publicTemplateId: publicTemplateId || undefined,
          templateTrialFingerprint: opts?.templateTrialFingerprint,
          lengthTierId: writerLengthTierId,
          videoModel: selectedVideoModel,
          fromEpisode: fromEpisode || undefined,
          fromSegment: fromEpisode > 0 ? fromSegment : undefined,
          lockedEpisodeBody:
            fromEpisode > 0 && fromSegment > 1
              ? writerPack?.episodes.find((e) => e.index === fromEpisode)?.body ||
                undefined
              : undefined,
          directionSelection: directionSelection
            ? manhuaDirectionSelectionForRequest(directionSelection)
            : undefined,
        });
      // 两个模型均按服务端实际流活动计算失联，不用旧固定320秒截断仍在生成的正文。
      const res = await request;
      writerExpandRetryRef.current = null;
      if (!res.ready || !res.pack?.episodes?.every((episode) => String(episode.body || "").trim().length >= 20)) {
        throw new Error("扩写结果不完整，旧稿和试写对照均已保留；请核对扣点记录后重试");
      }
      // 局部改写：保留集沿用旧正文，资产表按名取并集，新角色照样进表
      let pack = spliceManhuaWriterPackFromEpisode(
        writerPack,
        res.pack,
        fromEpisode,
      );
      if (requestedSeriesTitle) pack = applyManhuaWriterSeriesTitle(pack, requestedSeriesTitle);
      const previousCanon =
        projectBible?.assetCanon ||
        (writerPack
          ? evaluateWriterPackAssetAndDensity({
      preserveFullSpecs: true, previousCanon: projectBible?.assetCanon,
              charactersMd: writerPack.charactersMd,
              propsMd: writerPack.propsMd,
              locationsMd: writerPack.locationsMd,
              episodes: writerPack.episodes,
              targetSec: writerLayoutProfile.targetSec,
              segmentCount: writerLayoutProfile.segmentCount,
              durationSecPerSegment: writerLayoutProfile.durationSecPerSegment,
              segmentMin: writerLayoutProfile.segmentMin,
              segmentMax: writerLayoutProfile.segmentMax,
            }).canon
          : null);
      const nextCanon = evaluateWriterPackAssetAndDensity({
      preserveFullSpecs: true, previousCanon: projectBible?.assetCanon,
        charactersMd: pack.charactersMd,
        propsMd: pack.propsMd,
        locationsMd: pack.locationsMd,
        episodes: pack.episodes,
        targetSec: writerLayoutProfile.targetSec,
        segmentCount: writerLayoutProfile.segmentCount,
        durationSecPerSegment: writerLayoutProfile.durationSecPerSegment,
        segmentMin: writerLayoutProfile.segmentMin,
        segmentMax: writerLayoutProfile.segmentMax,
      }).canon;
      const assetReview = markManhuaCustomAssetRefsForCanonChanges({
            refs: customAssetRefs,
            previousCanon,
            nextCanon,
          });
      const nextCustomAssetRefs = assetReview.refs;
      const nextDirectorStrategyContract =
        res.directorStrategyContract || directorStrategyContract;
      if (isPlaceholderSeriesTitle(pack.seriesTitle)) {
        const fallback = deriveSeriesTitleFromTopic(topic);
        if (fallback) pack.seriesTitle = fallback;
      }
      if (!res.ready && !writerPackLooksReady(pack)) {
        toast.message("已生成草稿，建议检查每集片尾钩子是否完整");
      }
      // 新剧情包不应继续展示旧静帧/成片/多集坞（云草稿残留）
      let cleaned = stripManhuaFactoryCanvasArtifacts(blocks, edges, {
        fromEpisode: fromEpisode || undefined,
        fromSegment: fromEpisode > 0 ? fromSegment : undefined,
      });
      const cleanedTouched = cleaned.removedCount > 0 || cleaned.archivedCount > 0;
      const nextBlocks = cleanedTouched ? cleaned.blocks : blocks;
      const nextEdges = cleanedTouched ? cleaned.edges : edges;
      if (cleanedTouched) {
        if (abortRef.current) abortRef.current.abort();
        setBlocks(nextBlocks);
        setEdges(nextEdges);
        // 画布被整份换掉：旧的生成前确认一律作废，在途的预览／确认也一并失效。
        bumpManhuaOutboundEpoch();
        saveCanvasState(nextBlocks, nextEdges);
        setDockSelectedIds(new Set());
        setWorkflowPhase("outline");
      }
      // 只有新稿真实返回后才切换状态；失败路径必须继续保留旧剧本、资产与导演板。
      setWriterConfirmed(false);
      setDirectorUnlocked(false);
      setAssetsSkipped(false);
      setWorkflowPhase("outline");
      setProjectBible(null);
      setCustomAssetRefs(nextCustomAssetRefs);
      const overlaysForReview = markManhuaDirectorBoardOverlaysForReview(directorBoardMotionOverlayBySegment);
      setDirectorBoardMotionOverlayBySegment(overlaysForReview);
      saveManhuaDirectorBoardOverlayBySegment(overlaysForReview);
      materializedBoardIdsRef.current.clear();
      setWriterConfirmBlockers([]);
      setWriterPack(pack);
      setDirectorStrategyContract(nextDirectorStrategyContract);
      // 扩写对比：旧包快照 vs 新包，逐集逐行高亮；首次扩写无旧包不出对比
      if (writerPack) {
        const packDiff = diffManhuaWriterPacks(writerPack, pack);
        setWriterPackDiff(packDiff);
        toast.success(`扩写完成：${packDiff.summaryZh}`, {
          description: "点「对比上一版」查看逐行高亮",
        });
      } else {
        setWriterPackDiff(null);
      }
      setWriterFocusEpisode(fromEpisode || 1);
      setWriterConfirmBlockers([]);
      // 新剧本立刻落盘并覆盖本机+云端旧稿，避免刷新后又被旧云草稿盖回
      const clientUpdatedAt = new Date().toISOString();
      setCharacterVoiceLocks([]);
      setAudioReferenceLock(null);
      const writerSession = {
        topic,
        brief,
        novelDraft,
        novelOrigin: novelOriginRef.current,
        episodeCount: count,
        focusEpisode: 1,
        writerPack: pack,
        writerConfirmed: false,
        directorUnlocked: false,
        projectBible: null,
        manhuaUiMode,
        assetsSkipped: false,
        workflowPhase: "outline" as const,
        customAssetRefs: nextCustomAssetRefs,
        characterVoiceLocks: [] as ManhuaCharacterVoiceLock[],
        audioReferenceLock: null as ManhuaAudioReferenceLock | null,
        shareAssetToLibrary,
        publicTemplateId,
        directorStrategyContract: nextDirectorStrategyContract,
        videoModel: selectedVideoModel,
      };
      const factoryPrefs = {
        narrativeLightingId: factoryNarrativeLightingId,
        narrativeLightingManual,
        topic,
        femaleId: factoryFemaleId,
        maleId: factoryMaleId,
        artStyleId: factoryArtStyleId,
        femaleLeadManual,
        maleLeadManual,
        artStyleManual,
        customAssetRefs: nextCustomAssetRefs,
        shareAssetToLibrary,
        directorBoardMainByEpisode,
        directorBoardBySegment,
        directorBoardMotionOverlayBySegment: overlaysForReview,
      };
      persistManhuaDraftLocally({
        writerSession,
        blocks: nextBlocks,
        edges: nextEdges,
        factoryPrefs,
        clientUpdatedAt,
      });
      // 备份手动化：扩写完成也不自动上云——用户点「上传备份」才存
      const epDigest = pack.episodes
        .map((ep) => `第${ep.index}集·${ep.title || ""}：${String(ep.endHook || "").slice(0, 80)}`)
        .join("\n");
      pushDebug("expandWriterPack:ok", {
        level: "ok",
        ms: Date.now() - t0,
        detail: `${pack.seriesTitle || "—"} · ${pack.episodes.length}ep · ready=${Boolean(res.ready)} · clearedFactory=${cleaned.removedCount} · archivedPaid=${cleaned.archivedCount} · overwritten=1 · publicTemplate=${publicTemplateId || "off"} · videoModel=${selectedVideoModel}`,
        request: reqPreview,
        response: `${pack.seriesTitle || ""}\n${pack.logline || ""}\n${epDigest}`.slice(0, 8000),
      });
      const layoutHint =
        res.layout?.labelZh && res.layout?.segmentCount
          ? `（新写作参考：${res.layout.labelZh} · ${res.layout.segmentCount}×${res.layout.durationSecPerSegment}s；实际出片按秒位分段）`
          : "";
      const costHint = `本次扣 ${res.creditsCost} 积分`;
      const templateHint = res.appliedTemplate?.publicId || res.appliedTemplate?.nameZh
        ? ` · 已应用剧情增强「${res.appliedTemplate.nameZh || viralTemplateAnonLabelById.get(res.appliedTemplate.publicId) || "剧情增强方案"}」`
        : "";
      toast.success(
        cleaned.removedCount > 0 || cleaned.archivedCount > 0
          ? `已扩写 ${pack.episodes.length} 集${layoutHint}：新剧本已覆盖旧稿；旧工厂链已清${
              cleaned.archivedCount > 0
                ? `，${cleaned.archivedCount} 个已出图/已出片节点转为存档保留（不进新剧本垫图）`
                : ""
            } · ${costHint}${templateHint}`
          : `已扩写 ${pack.episodes.length} 集${layoutHint}：新剧本已覆盖本机与云端旧稿 · ${costHint}${templateHint}`,
      );
      if (assetReview.markedRefCount > 0) {
        toast.message(`${assetReview.markedRefCount} 张旧设定图需要重新确认`, {
          description: "剧本中的对应人物、场景或道具描述已变化；图片仍保留，但确认前不会进入出片。",
        });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? maskMediaProviderDetails(e.message) : "扩写失败";
      if (opts?.templateTrialFingerprint && msg.includes("剧情增强方案在试写后已更新")) {
        setStaleTrialFingerprint(opts.templateTrialFingerprint);
      }
      pushDebug("expandWriterPack:error", {
        level: "error",
        ms: Date.now() - t0,
        detail: msg,
        request: reqPreview,
        response: msg,
      });
      toast.error(msg);
      gateRecheckPendingRef.current = false;
    } finally {
      setWriterBusy(false);
    }
  }, [
    factoryTopic,
    writerBrief,
    novelDraft,
    writerEpisodeCount,
    writerLengthTierId,
    writerVideoModel,
    writerFromEpisode,
    writerFromSegment,
    publicTemplateId,
    writerModel,
    customAssetRefs,
    selectedCharacterIds,
    factorySceneId,
    expandWriterMutation,
    selectedMaleHairstyleIds,
    selectedMaleMicroIds,
    blocks,
    edges,
    pushDebug,
    writerPack,
    projectBible?.assetCanon,
    writerLayoutProfile,
    manhuaUiMode,
    shareAssetToLibrary,
    factoryFemaleId,
    factoryMaleId,
    factoryArtStyleId,
    femaleLeadManual,
    maleLeadManual,
    artStyleManual,
    directorBoardMainByEpisode,
    directorBoardBySegment,
    directorBoardMotionOverlayBySegment,
    syncCloudDraftPayload,
    selectedNarrativeLightingIds,
    factoryNarrativeLightingId,
    narrativeLightingManual,
    // 审查 P1：扩写请求要带界面当前选的副卡/主卡
    directionSelection,
  ]);

  const importWriterRoomFromText = useCallback(
    async (raw: string) => {
      const text = String(raw || "").trim();
      if (!text) {
        toast.error("请先粘贴剧本，或选择 .txt / .md 文件");
        return false;
      }
      const res = importManhuaWriterPackFromText(text, {
        topic: factoryTopic.trim() || undefined,
        episodeCount: writerEpisodeCount,
      });
      if (!res.ok) {
        toast.error(maskMediaProviderDetails(res.error));
        pushDebug("importWriterPack:error", {
          level: "error",
          detail: res.error,
          request: text.slice(0, 4000),
        });
        return false;
      }
      const risk = inspectManhuaSeriesSwitchRisk({
        writerPack,
        blocks,
        customAssetRefs,
        directorBoardMainByEpisode,
        directorBoardBySegment,
        directorBoardMotionOverlayBySegment,
      });
      const transition = classifyManhuaScriptImportTransition({
        currentSeriesTitle: writerPack?.seriesTitle,
        incomingSeriesTitle: res.pack.seriesTitle,
        hasExistingProject: risk.needsBackup,
      });
      const switchesSeries = transition === "new_series";
      const previousCanon =
        projectBible?.assetCanon ||
        (writerPack
          ? evaluateWriterPackAssetAndDensity({
      preserveFullSpecs: true, previousCanon: projectBible?.assetCanon,
              charactersMd: writerPack.charactersMd,
              propsMd: writerPack.propsMd,
              locationsMd: writerPack.locationsMd,
              episodes: writerPack.episodes,
              targetSec: writerLayoutProfile.targetSec,
              segmentCount: writerLayoutProfile.segmentCount,
              durationSecPerSegment: writerLayoutProfile.durationSecPerSegment,
              segmentMin: writerLayoutProfile.segmentMin,
              segmentMax: writerLayoutProfile.segmentMax,
            }).canon
          : null);
      const incomingCanon = evaluateWriterPackAssetAndDensity({
      preserveFullSpecs: true, previousCanon: projectBible?.assetCanon,
        charactersMd: res.pack.charactersMd,
        propsMd: res.pack.propsMd,
        locationsMd: res.pack.locationsMd,
        episodes: res.pack.episodes,
        targetSec: writerLayoutProfile.targetSec,
        segmentCount: writerLayoutProfile.segmentCount,
        durationSecPerSegment: writerLayoutProfile.durationSecPerSegment,
        segmentMin: writerLayoutProfile.segmentMin,
        segmentMax: writerLayoutProfile.segmentMax,
      }).canon;
      const assetReview = switchesSeries
        ? { refs: [] as typeof customAssetRefs, changedAnchorIds: [], markedRefCount: 0 }
        : markManhuaCustomAssetRefsForCanonChanges({
            refs: customAssetRefs,
            previousCanon,
            nextCanon: incomingCanon,
          });
      if (switchesSeries) {
        const allowed = await confirmManhuaSeriesSwitchWithBackup({
          risk,
          download: () =>
            downloadManhuaSeriesSwitchBackup({
              writerPack,
              topic: factoryTopic.trim() || undefined,
              previousSeriesTitle: writerPack?.seriesTitle || undefined,
              incomingSeriesTitle: res.pack.seriesTitle || undefined,
              blocks,
              customAssetRefs,
              directorBoardMainByEpisode,
              directorBoardBySegment,
              directorBoardMotionOverlayBySegment,
              characterIds: selectedCharacterIds,
              artStyleId: factoryArtStyleId,
              sceneId: factorySceneId || undefined,
            }),
          onBackupOk: (r) => {
            toast.success(`先前专案备份已下载：${r.filename}`);
          },
          onBackupFail: (msg) => {
            toast.error(`备份失败，已中止导入：${msg}`);
          },
        });
        if (!allowed) return false;
      }
      let cleaned = stripManhuaFactoryCanvasArtifacts(blocks, edges);
      if (switchesSeries && risk.needsBackup) {
        const seriesCleared = stripManhuaSeriesAssetsForNewProject(
          cleaned.blocks,
          cleaned.edges,
        );
        cleaned = {
          ...cleaned,
          blocks: seriesCleared.blocks,
          edges: seriesCleared.edges,
          removedCount: cleaned.removedCount + seriesCleared.removedCount,
        };
      }
      if (
        cleaned.removedCount > 0 ||
        cleaned.archivedCount > 0 ||
        switchesSeries
      ) {
        if (abortRef.current) abortRef.current.abort();
        setBlocks(cleaned.blocks);
        setEdges(cleaned.edges);
        // 画布被整份换掉：旧的生成前确认一律作废，在途的预览／确认也一并失效。
        bumpManhuaOutboundEpoch();
        saveCanvasState(cleaned.blocks, cleaned.edges);
        setDockSelectedIds(new Set());
        setWorkflowPhase("outline");
      }
      setWriterPack(res.pack);
      setNovelDraft(previous => previous ? { ...previous, enabled: false } : null);
      setDirectorStrategyContract(
        resolveManhuaDirectorStrategyContract({
          topic: factoryTopic.trim() || res.pack.seriesTitle,
          brief: [res.pack.logline, res.pack.episodes[0]?.body].filter(Boolean).join("\n"),
        }),
      );
      setWriterConfirmed(false);
      // 新正文必须重新确认；无旧节点可清理时，也不能继承上一稿的解锁与跳过状态。
      setDirectorUnlocked(false);
      setAssetsSkipped(false);
      setWorkflowPhase("outline");
      setManhuaUiMode("workbench");
      setImmersiveWorkspaceView("topic");
      setProjectBible(null);
      setCustomAssetRefs(assetReview.refs);
      // 导入新剧本：清掉库选角残留——「当前出演人物」以剧本人物表为准，
      // 旧系列/默认原型不得继续占位（2026-08-10 用户点名 bug）
      setFactoryFemaleId("");
      setFactoryMaleId("");
      setFemaleLeadManual(false);
      setMaleLeadManual(false);
      if (switchesSeries) {
        setEditTransitionByEpisode({});
        setDirectorBoardMainByEpisode({});
        saveManhuaDirectorBoardMainByEpisode({});
        setDirectorBoardBySegment({});
        saveManhuaDirectorBoardBySegment({});
        setDirectorBoardMotionOverlayBySegment({});
        saveManhuaDirectorBoardOverlayBySegment({});
        // 1466 R1：动作计划引用旧剧的集/段/镜与导演板落点，换剧或清空时随导演板一并清
        setManhuaActionPlans({});
        saveManhuaActionPlans({});
      } else {
        const overlaysForReview = markManhuaDirectorBoardOverlaysForReview(
          directorBoardMotionOverlayBySegment,
        );
        setDirectorBoardMotionOverlayBySegment(overlaysForReview);
        saveManhuaDirectorBoardOverlayBySegment(overlaysForReview);
      }
      materializedBoardIdsRef.current.clear();
      setWriterFocusEpisode(1);
      setWriterEpisodeCount(Math.max(MANHUA_WRITER_GENERATION_MIN, res.pack.episodeCount));
      setWriterImportDraft(text);
      setWriterConfirmBlockers([]);
      if (!factoryTopic.trim()) {
        setFactoryTopic(res.pack.seriesTitle);
      }
      pushDebug("importWriterPack:ok", {
        level: "ok",
        detail: `${res.pack.seriesTitle} · ${res.pack.episodes.length}ep · via=${res.via} · clearedFactory=${cleaned.removedCount}`,
        request: text.slice(0, 4000),
        response: res.pack.episodes.map((ep) => `第${ep.index}集·${ep.title}`).join("\n"),
      });
      toast.success(
        switchesSeries
          ? `已导入 ${res.pack.episodes.length} 集《${res.pack.seriesTitle}》；旧专案已备份并清空设定，避免串味`
          : `已导入 ${res.pack.episodes.length} 集《${res.pack.seriesTitle}》；既有图片、编辑版本与主图选择已保留，确认后按新人物表重新认领`,
      );
      if (assetReview.markedRefCount > 0) {
        toast.message(`${assetReview.markedRefCount} 张旧设定图需要重新确认`, {
          description: "对应剧本设定已变化；图片和主图选择仍保留，确认前不会用于出片。",
        });
      }
      return true;
    },
    [
      factoryTopic,
      writerEpisodeCount,
      writerPack,
      projectBible?.assetCanon,
      writerLayoutProfile,
      blocks,
      edges,
      customAssetRefs,
      selectedCharacterIds,
      factoryArtStyleId,
      factorySceneId,
      directorBoardMainByEpisode,
      directorBoardBySegment,
      directorBoardMotionOverlayBySegment,
      pushDebug,
    ],
  );

  /**
   * 供 ZIP 导入回调调用。
   *
   * ZIP 导入（importAssetZipFile）定义在本函数之前，不能把它写进依赖数组——
   * 依赖数组在渲染时立即求值，那时这个 const 还在 TDZ 里会直接抛错。用 ref 转一手。
   */
  importWriterFromTextRef.current = importWriterRoomFromText;

  const onWriterImportFile = useCallback(
    async (file: File | null) => {
      if (!file) return;
      const name = file.name.toLowerCase();
      if (!/\.(txt|md|markdown)$/.test(name) && file.type && !/^text\//i.test(file.type)) {
        toast.error("请上传 .txt 或 .md 文本文件");
        return;
      }
      if (file.size > 2_000_000) {
        toast.error("文件过大，请控制在约 2MB 以内");
        return;
      }
      try {
        const text = await file.text();
        await importWriterRoomFromText(text);
      } catch {
        toast.error("读取文件失败，请改用粘贴导入");
      }
    },
    [importWriterRoomFromText],
  );

  const backupCurrentSeriesProject = useCallback(async () => {
    const risk = inspectManhuaSeriesSwitchRisk({
      writerPack,
      blocks,
      customAssetRefs,
      directorBoardMainByEpisode,
      directorBoardBySegment,
      directorBoardMotionOverlayBySegment,
    });
    if (!risk.needsBackup) {
      toast.message("当前没有可备份的剧本或已出图资产");
      return;
    }
    try {
      const r = await downloadManhuaSeriesSwitchBackup({
        writerPack,
        topic: factoryTopic.trim() || undefined,
        previousSeriesTitle: writerPack?.seriesTitle || undefined,
        // 手动备份：题材框若已改成新剧名，禁止拿它当备份名
        incomingSeriesTitle:
          factoryTopic.trim() &&
          factoryTopic.trim() !== String(writerPack?.seriesTitle || "").trim()
            ? factoryTopic.trim()
            : undefined,
        blocks,
        customAssetRefs,
        directorBoardMainByEpisode,
        directorBoardBySegment,
        directorBoardMotionOverlayBySegment,
        characterIds: selectedCharacterIds,
        artStyleId: factoryArtStyleId,
        sceneId: factorySceneId || undefined,
      });
      toast.success(`已下载先前专案备份：${r.filename}（${r.okCount} 项）`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? maskMediaProviderDetails(e.message) : "备份失败");
    }
  }, [
    writerPack,
    blocks,
    customAssetRefs,
    factoryTopic,
    selectedCharacterIds,
    factoryArtStyleId,
    factorySceneId,
    directorBoardMainByEpisode,
    directorBoardBySegment,
    directorBoardMotionOverlayBySegment,
  ]);

  /**
   * 一键清空：跟「导入新剧本」共用同一段清空逻辑，但不依赖导入新文本触发——
   * 用户单纯想清掉旧设定/残留占位符，不必先粘一份新剧本才能清空。
   * 备份是否下载交给面板上的勾选框（默认勾选），不再用 window.confirm 两连问。
   */
  const clearCurrentSeriesProject = useCallback(async (withBackup: boolean) => {
    const risk = inspectManhuaSeriesSwitchRisk({
      writerPack,
      blocks,
      customAssetRefs,
      directorBoardMainByEpisode,
      directorBoardBySegment,
      directorBoardMotionOverlayBySegment,
    });
    if (!risk.needsBackup) {
      toast.message("当前没有可清空的剧本或已出图资产");
      setShowClearSeriesConfirm(false);
      return;
    }
    if (withBackup) {
      try {
        const r = await downloadManhuaSeriesSwitchBackup({
          writerPack,
          topic: factoryTopic.trim() || undefined,
          previousSeriesTitle: writerPack?.seriesTitle || undefined,
          blocks,
          customAssetRefs,
          directorBoardMainByEpisode,
          directorBoardBySegment,
          directorBoardMotionOverlayBySegment,
          characterIds: selectedCharacterIds,
          artStyleId: factoryArtStyleId,
          sceneId: factorySceneId || undefined,
          // 一键清空不是「换新剧」，没有 incoming 剧名要保护，跳过追问先前剧名
          askPreviousTitle: false,
        });
        toast.success(`已备份并清空：${r.filename}`);
      } catch (e: unknown) {
        toast.error(e instanceof Error ? maskMediaProviderDetails(e.message) : "备份失败，已中止清空");
        return;
      }
    }
    let cleaned = stripManhuaFactoryCanvasArtifacts(blocks, edges);
    const seriesCleared = stripManhuaSeriesAssetsForNewProject(cleaned.blocks, cleaned.edges);
    cleaned = {
      ...cleaned,
      blocks: seriesCleared.blocks,
      edges: seriesCleared.edges,
      removedCount: cleaned.removedCount + seriesCleared.removedCount,
    };
    if (abortRef.current) abortRef.current.abort();
    setBlocks(cleaned.blocks);
    setEdges(cleaned.edges);
    // 画布被整份换掉：旧的生成前确认一律作废，在途的预览／确认也一并失效。
    bumpManhuaOutboundEpoch();
    saveCanvasState(cleaned.blocks, cleaned.edges);
    setDockSelectedIds(new Set());
    setWorkflowPhase("outline");
    setEditTransitionByEpisode({});
    setWriterPack(null);
    setWriterConfirmed(false);
    setProjectBible(null);
    setCustomAssetRefs([]);
    setDirectorBoardMainByEpisode({});
    saveManhuaDirectorBoardMainByEpisode({});
    setDirectorBoardBySegment({});
    saveManhuaDirectorBoardBySegment({});
    setDirectorBoardMotionOverlayBySegment({});
    saveManhuaDirectorBoardOverlayBySegment({});
    // 1466 R1：动作计划引用旧剧的集/段/镜与导演板落点，换剧或清空时随导演板一并清
    setManhuaActionPlans({});
    saveManhuaActionPlans({});
    materializedBoardIdsRef.current.clear();
    setWriterFocusEpisode(1);
    setWriterImportDraft("");
    setWriterConfirmBlockers([]);
    if (!withBackup) {
      toast.success("旧专案已清空（未下载备份）");
    }
    setShowClearSeriesConfirm(false);
  }, [
    writerPack,
    blocks,
    edges,
    customAssetRefs,
    factoryTopic,
    selectedCharacterIds,
    factoryArtStyleId,
    factorySceneId,
    directorBoardMainByEpisode,
    directorBoardBySegment,
    directorBoardMotionOverlayBySegment,
  ]);

  // 返回是否确认成功：调用方据此决定是否切视图（失败时 extras 已被切开展示门禁红字，勿再关）
  /** 本集已有带付费产物的工厂节点：「确认剧本大纲」会把它们归档重铺，才需要提供不重铺的恢复入口。 */
  const focusEpisodeHasPaidChain = useMemo(
    () => blocks.some(b => (getBlockEpisodeIndex(b) ?? 1) === writerFocusEpisode && !b.archivedFromPreviousScript
      && isManhuaFactoryArtifactBlock(b) && manhuaBlockHasPaidOutput(b)),
    [blocks, writerFocusEpisode],
  );
  /** 从当前快照读取采用范围；异步读取期间发生的项目或任务变化一律中止确认。 */
  const readWriterReconfirmation = useCallback(async () => {
    if (user?.id == null) return undefined;
    const snapshot = latestDraftSnapshotRef.current;
    const scope = currentVoiceStoryboardScope.current;
    if (!snapshot || snapshot.writerSession.writerPack !== writerPack || snapshot.blocks !== blocks)
      throw new Error("当前剧本快照尚未同步，请稍后重新确认。");
    const indexes = await loadAdvisorReconfirmationEpisodeIndexes(localStorage, String(user.id), writerPack, projectBible?.confirmedAt);
    if (scope !== currentVoiceStoryboardScope.current || snapshot !== latestDraftSnapshotRef.current || blocks !== blocksRef.current)
      throw new Error("读取备份期间剧本、画布或作品已改变，未重新确认。");
    if (advisorRewriteRuntimeBusyRef.current || advisorRewriteHasActiveWork(blocksRef.current))
      throw new Error("仍有运行或待核实任务，未重新确认剧本。");
    return indexes;
  }, [user?.id, writerPack, projectBible?.confirmedAt, blocks]);

  /** 只改时长/切点可恢复确认；改过剧情必须先重新确认对应集。 */
  const restoreWriterConfirmation = useCallback(async () => {
    if (writerConfirmationBusyRef.current) return;
    writerConfirmationBusyRef.current = true;
    try {
    let advisorReconfirmFromEpisode: number | undefined;
    try {
      advisorReconfirmFromEpisode = (await readWriterReconfirmation())?.[0];
    } catch (error) {
      toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "无法读取改写备份，未恢复确认；请先检查本机存储。");
      return;
    }
    const blocker = manhuaRestoreConfirmationBlocker({ blocks, writerPack, episodeIndex: writerFocusEpisode, advisorReconfirmFromEpisode });
    if (blocker) {
      toast.error(blocker);
      return;
    }
    if (!window.confirm(
      "只恢复剧本确认，不重铺链条：已有静帧、音轨、白模和成片原地保留。适用于只改了镜头时长或制作片段切点；改过台词或剧情请改用「确认剧本大纲」重铺。继续？",
    )) return;
    setWriterConfirmed(true);
    setDirectorUnlocked(true);
    toast.success("已恢复剧本确认，本集链条未改动。");
    } finally { writerConfirmationBusyRef.current = false; }
  }, [blocks, writerPack, writerFocusEpisode, readWriterReconfirmation]);
  const confirmWriterToDirector = useCallback(async (): Promise<boolean> => {
    if (writerConfirmationBusyRef.current) return false;
    writerConfirmationBusyRef.current = true;
    try {
    // 审查 P1：确认这一下用同一份法典快照——冻结进 Bible 的和初铺进节点的必须是同一张卡
    const confirmedDirectionCanon = activeDirectionCanon;
    if (!writerPack || !writerPackLooksReady(writerPack)) {
      toast.error("请先扩写或导入剧本，并检查剧情包是否完整");
      return false;
    }
    if (!hasManhuaSeedanceLayoutChoice(writerVideoModel)) {
      toast.error(`请先选择成片引擎（${writerLayoutChoiceLabelsZh}）`);
      return false;
    }
    const densityGate = evaluateWriterPackAssetAndDensity({
      preserveFullSpecs: true, previousCanon: projectBible?.assetCanon,
      charactersMd: writerPack.charactersMd,
      propsMd: writerPack.propsMd,
      locationsMd: writerPack.locationsMd,
      episodes: writerPack.episodes,
      targetSec: writerLayoutProfile.targetSec,
      segmentCount: writerLayoutProfile.segmentCount,
      durationSecPerSegment: writerLayoutProfile.durationSecPerSegment,
      segmentMin: writerLayoutProfile.segmentMin,
      segmentMax: writerLayoutProfile.segmentMax,
    });
    if (!densityGate.ok) {
      setWriterConfirmBlockers(densityGate.errors.slice(0, 6));
      setWriterConfirmAssetTablesEmpty(densityGate.assetTablesEmpty);
      // 红字横幅渲染在题材/编剧视图；沉浸工作台下若不切开，用户只能看到截断的
      // toast，门禁就成了「看不见原因的死路」。切开并滚到横幅。
      setImmersiveWorkspaceView("topic");
      window.setTimeout(() => {
        document
          .querySelector("[data-manhua-writer-confirm-blockers]")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
      toast.error("剧本未过密度/资产表门禁", {
        description: densityGate.errors.slice(0, 4).join("；"),
      });
      pushDebug("confirmWriterToDirector", {
        level: "warn",
        detail: densityGate.errors.join(" | ").slice(0, 500),
      });
      return false;
    }
    let changedEpisodes: number[] | undefined;
    try {
      changedEpisodes = await readWriterReconfirmation();
      // 已有作品的单集确认即使没有匹配改写记录，也不能清理其他集。
      if (!changedEpisodes && projectBible) changedEpisodes = [writerFocusEpisode];
    } catch (error) {
      toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "无法读取改写备份，未重新确认；请先检查本机存储。");
      return false;
    }
    setWriterConfirmBlockers([]);
    const canon = densityGate.canon;
    setWriterConfirmed(true);
    setDirectorUnlocked(true);
    const topicForSpawn = factoryTopic.trim() || writerPack.seriesTitle || writerPack.logline || "连载短剧";
    if (!factoryTopic.trim()) {
      setFactoryTopic(topicForSpawn);
    }
    // 库 Cast 仍作可选补充；身份锁与场景以编剧表真源为准
    const hardCast = resolveHardCastForSpawn({
      topicOverride: topicForSpawn,
      charactersMd: writerPack.charactersMd,
    });
    const continuity = resolveManhuaEpisodeSpawnContinuity(writerPack.episodes, changedEpisodes?.[0] ?? writerFocusEpisode);
    if (changedEpisodes?.length) setWriterFocusEpisode(continuity.episodeIndex);
    const mainSceneId =
      canon.episodeMainSceneId[continuity.episodeIndex] || canon.locations[0]?.id || "";
    const identityFromCanon = formatWriterAssetCanonIdentityLock(canon, {
      episodeIndex: continuity.episodeIndex,
    });
    // 主场景跟编剧表，勿残留题材推荐的皇宫大殿库 id
    if (mainSceneId) {
      setFactorySceneId(mainSceneId);
    }
    const sceneForBible = mainSceneId || factorySceneId || recommendedScene?.id || "";
    const bible = buildManhuaProjectBible({
      topic: topicForSpawn,
      pack: writerPack,
      cast: {
        lane: hardCast.lane,
        characterIds: hardCast.characterIds,
        ancientArchetypeIds: hardCast.ancientArchetypeIds,
        artStyleId: factoryArtStyleId,
        sceneId: sceneForBible || undefined,
        propIds: hardCast.propIds,
        wardrobePropContinuityIds: hardCast.wardrobePropContinuityIds,
        identityLockZh: identityFromCanon || hardCast.identityLockZh,
      },
      focusEpisode: continuity.episodeIndex,
      directorStrategyContract,
      directionCanon: confirmedDirectionCanon,
      assetCanon: canon,
      storyEmotion: projectBible?.storyEmotion,
      manualOverrides: {
        femaleLead: femaleLeadManual,
        maleLead: maleLeadManual,
        ancient: ancientManual,
        artStyle: artStyleManual,
        scene: sceneManual,
        props: propManual,
        wardrobe: wardrobeManual,
      },
    });
    setProjectBible(bible);
    setFactoryIdentityLockZh(identityFromCanon || hardCast.identityLockZh || "");
    const spawned = spawnManhuaDramaStudio({
      originX: 60,
      originY: 80 + Math.max(0, continuity.episodeIndex - 1) * 420,
      topic: topicForSpawn,
      seriesTitle: writerPack.seriesTitle,
      genreId: factoryGenreId || undefined,
      sceneId: factorySceneId || undefined,
      propIds: hardCast.propIds,
      characterIds: hardCast.characterIds,
      ancientArchetypeIds: hardCast.ancientArchetypeIds,
      identityLockZh: identityFromCanon || hardCast.identityLockZh,
      artStyleId: factoryArtStyleId,      craftShotIds: selectedCraftShotIds,
      pathCameraRecipeIds: selectedPathRecipeIds,
      narrativeLightingIds: selectedNarrativeLightingIds,
      maleHairstyleIds: selectedMaleHairstyleIds,
      maleMicroExpressionIds: selectedMaleMicroIds,
      promoCoverLayoutIds: selectedPromoLayoutIds,
      actionCameraRecipeIds: selectedActionRecipeIds,
      cineVocabIds: selectedCineVocabIds,
            cineVocabLocale: factoryCineVocabLocale,
      wardrobePropContinuityIds: hardCast.wardrobePropContinuityIds,
      videoReverseOutputMode: factoryReverseMode,
      customRefs: consumableManhuaCustomAssetRefsForCanon(customAssetRefs, canon),
      // 用刚算出的 canon，不能读 projectBible——上一行的 setState 本轮还没生效，
      // 首次确认编剧时它还是 null，等于 assetCanon 传了 undefined
      assetCanon: canon,
      writerContext: composeWriterPackFactoryContext(writerPack, continuity.episodeIndex, {
        assetCanonAddonZh: formatWriterAssetCanonFactoryAddon(canon, continuity.episodeIndex),
      }),
      includeDirectorCraft: true,
      directorStrategyContract,
      directionCanon: confirmedDirectionCanon,
      episodeIndex: continuity.episodeIndex,
      episodeTitle: continuity.episodeTitle,
      endingHook: continuity.endingHook,
      previousEndingHook: continuity.previousEndingHook,
      previouslyOnRecap: continuity.previouslyOnRecap,
      videoModel: hasManhuaSeedanceLayoutChoice(writerVideoModel)
        ? (writerVideoModel as CanvasBlock["videoModel"])
        : undefined,
    });
    if (spawned.genreInferred && spawned.resolvedGenreId && !factoryGenreId) {
      setFactoryGenreId(spawned.resolvedGenreId);
    }
    if (spawned.resolvedSceneId && !factorySceneId) {
      setFactorySceneId(spawned.resolvedSceneId);
    }
    // 顾问改写的再次确认保留此前集；普通新剧确认仍清理整条旧链。
    const cleaned = stripManhuaFactoryCanvasArtifacts(blocks, edges, changedEpisodes ? { onlyEpisodes: changedEpisodes } : undefined);
    const next = {
      blocks: [...cleaned.blocks, ...spawned.blocks],
      edges: [...cleaned.edges, ...spawned.edges],
      resolvedGenreId: spawned.resolvedGenreId,
      genreInferred: spawned.genreInferred,
      resolvedSceneId: spawned.resolvedSceneId,
      characterIds: spawned.characterIds,
    };
    setBlocks(next.blocks);
    setEdges(next.edges);
    // 画布被整份换掉：旧的生成前确认一律作废，在途的预览／确认也一并失效。
    bumpManhuaOutboundEpoch();
    saveCanvasState(next.blocks, next.edges);
    remapDockSelectionAfterSpawn(next.blocks, continuity.episodeIndex);
    const tips = [
      continuity.previousEndingHook ? "上集钩子" : null,
      continuity.previouslyOnRecap ? "前情提要" : null,
      `表人物${canon.characters.length}`,
      `场景池${canon.locations.length}`,
      mainSceneId ? `本集主场景已锁定` : null,
      cleaned.removedCount > 0 ? `已替换旧链${cleaned.removedCount}节点` : null,
    ].filter(Boolean);
    pushDebug("confirmWriterToDirector", {
      level: "ok",
      detail: `ep=${continuity.episodeIndex} · ${summarizeManhuaProjectBible(bible)} · canonChars=${canon.characters.length} · mainScene=${mainSceneId || "—"} · clearedFactory=${cleaned.removedCount}`,
    });
    setManhuaUiMode("workbench");
    setImmersiveWorkspaceView("workbench");
    // 确认剧本只进资产设定阶段，不再自动出图（2026-08-10 用户明令拿掉：
    // 出图是付费动作，且用户常有现成资产 ZIP 可导入——自动触发等于未经同意扣费/烧上游。
    // 生成设定图一律由用户在资产设定页显式点击触发）
    setWorkflowPhase("assets");
    toast.success(
      `已确认剧情并锁定编剧表（${tips.join("·")}）。既有图片与编辑版本仍保留为候选；只会把已认领到当前人物表的图片用于出片。`,
    );
    return true;
    } finally { writerConfirmationBusyRef.current = false; }
  }, [
    readWriterReconfirmation,
    user?.id,
    projectBible?.confirmedAt,
    projectBible?.storyEmotion,
    writerPack,
    factoryTopic,
    writerVideoModel,
    writerLayoutProfile,
    resolveHardCastForSpawn,
    recommendedScene?.id,
    femaleLeadManual,
    maleLeadManual,
    ancientManual,
    artStyleManual,
    sceneManual,
    propManual,
    wardrobeManual,
    selectedCraftShotIds,
    selectedPathRecipeIds,
    selectedNarrativeLightingIds,
    selectedMaleHairstyleIds,
    selectedMaleMicroIds,
    selectedPromoLayoutIds,
    selectedActionRecipeIds,
    selectedCineVocabIds,
    factoryArtStyleId,
    factoryReverseMode,
    factoryGenreId,
    factorySceneId,
    writerFocusEpisode,
    blocks,
    edges,
    customAssetRefs,
    remapDockSelectionAfterSpawn,
    pushDebug,
    // 审查 P1：确认时必须用界面上当前选的导演卡冻结进 Bible / 初铺节点，
    // 少了这条依赖，回调会捕获旧的（甚至 null）法典，界面选了新卡也白选
    activeDirectionCanon,
  ]);

  // A2 闭环收尾：门禁「补密度」扩写成功、新稿落盘后自动重跑一次编剧确认；
  // 过了直接放行进导演，没过红字刷新为最新缺口（失败路径在 expandWriterRoom catch 里撤标）
  useEffect(() => {
    if (!gateRecheckPendingRef.current || writerBusy || !writerPack) return;
    gateRecheckPendingRef.current = false;
    const timer = window.setTimeout(() => {
      // 通过与否 confirmWriterToDirector 自己会 toast/滚红字，这里不再叠加
      void confirmWriterToDirector();
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writerPack, writerBusy]);

  const confirmWriterSeriesSpawn = useCallback(() => {
    if (writerConfirmationBusyRef.current) return;
    if (!writerPack || !writerPackLooksReady(writerPack)) {
      toast.error("请先扩写并检查剧情包是否完整");
      return;
    }
    if (!hasManhuaSeedanceLayoutChoice(writerVideoModel)) {
      toast.error(`请先选择成片引擎（${writerLayoutChoiceLabelsZh}）`);
      return;
    }
    const selectedVideoModel: ManhuaSeedanceLayoutVideoModel = writerVideoModel;
    const densityGate = evaluateWriterPackAssetAndDensity({
      preserveFullSpecs: true, previousCanon: projectBible?.assetCanon,
      charactersMd: writerPack.charactersMd,
      propsMd: writerPack.propsMd,
      locationsMd: writerPack.locationsMd,
      episodes: writerPack.episodes,
      targetSec: writerLayoutProfile.targetSec,
      segmentCount: writerLayoutProfile.segmentCount,
      durationSecPerSegment: writerLayoutProfile.durationSecPerSegment,
      segmentMin: writerLayoutProfile.segmentMin,
      segmentMax: writerLayoutProfile.segmentMax,
    });
    if (!densityGate.ok) {
      setWriterConfirmBlockers(densityGate.errors.slice(0, 6));
      setWriterConfirmAssetTablesEmpty(densityGate.assetTablesEmpty);
      // 同 confirmWriterToDirector：沉浸态下切到编剧视图，让门禁原因可见
      setImmersiveWorkspaceView("topic");
      window.setTimeout(() => {
        document
          .querySelector("[data-manhua-writer-confirm-blockers]")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
      toast.error("剧本未过密度/资产表门禁", {
        description: densityGate.errors.slice(0, 4).join("；"),
      });
      return;
    }
    setWriterConfirmBlockers([]);
    const canon = densityGate.canon;
    const episodes = [...writerPack.episodes]
      .sort((a, b) => a.index - b.index)
      .slice(0, MANHUA_SERIES_SPAWN_MAX);
    const n = episodes.length;
    const nodeEstimate = episodes.reduce(
      (sum, ep) => sum + (shouldAttachManhuaPreviouslyOn(ep.index) ? 8 : 7),
      0,
    );
    if (
      !window.confirm(
        `将按集铺 ${n} 条工厂链（约 ${nodeEstimate} 个节点，最多 ${MANHUA_SERIES_SPAWN_MAX} 集同屏），积分与耗时较高。继续？`,
      )
    ) {
      return;
    }
    setWriterConfirmed(true);
    setDirectorUnlocked(true);
    const topicForSpawn = factoryTopic.trim() || writerPack.seriesTitle || writerPack.logline || "连载短剧";
    if (!factoryTopic.trim()) {
      setFactoryTopic(topicForSpawn);
    }
    const hardCast = resolveHardCastForSpawn({
      topicOverride: topicForSpawn,
      charactersMd: writerPack.charactersMd,
    });
    const identityFromCanon = formatWriterAssetCanonIdentityLock(canon, {
      episodeIndex: writerFocusEpisode,
    });
    const mainSceneId =
      canon.episodeMainSceneId[writerFocusEpisode] || canon.locations[0]?.id || "";
    if (mainSceneId) {
      setFactorySceneId(mainSceneId);
    }
    const sceneForBible = mainSceneId || factorySceneId || recommendedScene?.id || "";
    setProjectBible(
      buildManhuaProjectBible({
        topic: topicForSpawn,
        pack: writerPack,
        cast: {
          lane: hardCast.lane,
          characterIds: hardCast.characterIds,
          ancientArchetypeIds: hardCast.ancientArchetypeIds,
          artStyleId: factoryArtStyleId,
          sceneId: sceneForBible || undefined,
          propIds: hardCast.propIds,
          wardrobePropContinuityIds: hardCast.wardrobePropContinuityIds,
          identityLockZh: identityFromCanon || hardCast.identityLockZh,
        },
        focusEpisode: writerFocusEpisode,
        directorStrategyContract,
        directionCanon: buildManhuaDirectionCanonFromSelection(directionSelection),
        assetCanon: canon,
        storyEmotion: projectBible?.storyEmotion,
        manualOverrides: {
          femaleLead: femaleLeadManual,
          maleLead: maleLeadManual,
          ancient: ancientManual,
          artStyle: artStyleManual,
          scene: sceneManual,
          props: propManual,
          wardrobe: wardrobeManual,
        },
      }),
    );
    setFactoryIdentityLockZh(identityFromCanon || hardCast.identityLockZh || "");
    setManhuaUiMode("workbench");
    const spawned = spawnManhuaDramaStudioSeries({
      originX: 60,
      originY: 80,
      topic: topicForSpawn,
      seriesTitle: writerPack.seriesTitle,
      genreId: factoryGenreId || undefined,
      sceneId: factorySceneId || undefined,
      propIds: hardCast.propIds,
      characterIds: hardCast.characterIds,
      ancientArchetypeIds: hardCast.ancientArchetypeIds,
      identityLockZh: identityFromCanon || hardCast.identityLockZh,
      artStyleId: factoryArtStyleId,      craftShotIds: selectedCraftShotIds,
      pathCameraRecipeIds: selectedPathRecipeIds,
      narrativeLightingIds: selectedNarrativeLightingIds,
      maleHairstyleIds: selectedMaleHairstyleIds,
      maleMicroExpressionIds: selectedMaleMicroIds,
      promoCoverLayoutIds: selectedPromoLayoutIds,
      actionCameraRecipeIds: selectedActionRecipeIds,
      cineVocabIds: selectedCineVocabIds,
            cineVocabLocale: factoryCineVocabLocale,
      wardrobePropContinuityIds: hardCast.wardrobePropContinuityIds,
      videoReverseOutputMode: factoryReverseMode,
      customRefs: consumableManhuaCustomAssetRefsForCanon(customAssetRefs, canon),
      // 同 confirmWriterToDirector：读 state 会拿到本轮还没更新的旧值
      assetCanon: canon,
      episodes: episodes.map((ep) => ({
        index: ep.index,
        title: ep.title,
        endHook: ep.endHook,
        body: ep.body,
      })),
      writerContextForEpisode: (ep) =>
        composeWriterPackFactoryContext(writerPack, ep.index, {
          assetCanonAddonZh: formatWriterAssetCanonFactoryAddon(canon, ep.index),
        }),
      includeDirectorCraft: true,
      directorStrategyContract,
      maxEpisodes: MANHUA_SERIES_SPAWN_MAX,
      videoModel: selectedVideoModel,
    });
    if (spawned.genreInferred && spawned.resolvedGenreId && !factoryGenreId) {
      setFactoryGenreId(spawned.resolvedGenreId);
    }
    if (spawned.resolvedSceneId && !factorySceneId) {
      setFactorySceneId(spawned.resolvedSceneId);
    }
    const cleaned = stripManhuaFactoryCanvasArtifacts(blocks, edges);
    const nextBlocks = [...cleaned.blocks, ...spawned.blocks];
    const nextEdges = [...cleaned.edges, ...spawned.edges];
    setBlocks(nextBlocks);
    setEdges(nextEdges);
    // 画布被整份换掉：旧的生成前确认一律作废，在途的预览／确认也一并失效。
    bumpManhuaOutboundEpoch();
    saveCanvasState(nextBlocks, nextEdges);
    // 铺板后预勾选各集 story，便于立刻用「成片坞已勾选集」跑多集
    setDockSelectedIds(
      new Set(spawned.blocks.filter((b) => b.id.startsWith("story-")).map((b) => b.id)),
    );
    setFactoryRunScope("dock");
    toast.success(
      `已按集铺板 ${spawned.episodeCount} 行链（${writerLayoutProfile.labelZh}；实际段数已按原稿秒位计算；旧成品已转存档；坞已预勾选可跑）`,
    );
  }, [
    projectBible?.storyEmotion,
    writerPack,
    factoryTopic,
    writerVideoModel,
    writerLayoutProfile,
    resolveHardCastForSpawn,
    recommendedScene?.id,
    femaleLeadManual,
    maleLeadManual,
    ancientManual,
    artStyleManual,
    sceneManual,
    propManual,
    wardrobeManual,
    writerFocusEpisode,    selectedCraftShotIds,
    selectedPathRecipeIds,
    selectedNarrativeLightingIds,
    selectedMaleHairstyleIds,
    selectedMaleMicroIds,
    selectedPromoLayoutIds,
    selectedActionRecipeIds,
    selectedCineVocabIds,
    factoryArtStyleId,
    factoryReverseMode,
    factoryGenreId,
    factorySceneId,
    customAssetRefs,
    directorStrategyContract,
    blocks,
    edges,
    // 审查 P1：按集铺板同样要用当前选的导演卡
    directionSelection,
  ]);

  const stopFactory = useCallback(() => {
    if (!abortRef.current) {
      toast.message("当前没有进行中的生成");
      return;
    }
    abortRef.current.abort();
    toast.message("已请求中断", {
      // 0917 线上实测：中断只拦得住还没发出的；已发出的出图/成片请求上游已收单，会出完并照常扣费
      description: "未发出的不再发；已发出的会出完并照常扣费（无法追回）。已完成的片段保留，可改设定后继续。",
    });
  }, []);

  const uploadCustomAssetFiles = useCallback(
    async (files: FileList | File[], role?: ManhuaCustomAssetRole) => {
      const list = Array.from(files || []).filter((f) => /^image\//i.test(f.type));
      if (!list.length) {
        toast.message("请选择图片文件");
        return;
      }
      const resolvedRole = normalizeManhuaCustomAssetRole(role);
      try {
        const { assets, failed } = await uploadCanvasFilesParallel({
          files: list,
          getSignedUploadUrl: (input) => getSignedUrlMutation.mutateAsync(input),
        });
        const added: ManhuaCustomAssetRef[] = await Promise.all(assets
          .filter((a) => a.kind === "image" && /^https:\/\//i.test(a.url))
          .map(async (a) => ({
            id: makeManhuaCustomAssetId(),
            url: a.url,
            gcsUri: a.gcsUri,
            // 上传成功项仍保留；浏览器无法解码时，编辑预检会明确阻止付费。
            ...await readAssetImageDimensions(a.previewUrl || a.url).catch(() => ({})),
            role: resolvedRole,
            labelZh: a.fileName?.replace(/\.[^.]+$/, "").slice(0, 40) || "上传参考",
            source: "upload" as const,
          })));
        if (added.length) {
          setCustomAssetRefs((prev) =>
            normalizeManhuaCustomAssetRefs([...prev, ...added]),
          );
          const roleZh =
            resolvedRole === "character"
              ? "人物"
              : resolvedRole === "scene"
                ? "场景"
                : resolvedRole === "prop"
                  ? "道具"
                  : resolvedRole === "wardrobe"
                    ? "服装"
                    : "";
          toast.message(`已上传 ${added.length} 张${roleZh || "参考"}图`, {
            description: roleZh
              ? `已归入「我的${roleZh}」。`
              : "请到对应分区勾选人物、场景或服装道具。",
          });
        }
        if (failed.length) {
          toast.error(`${failed.length} 张上传失败`, {
            description: failed[0]?.error || "请重试",
          });
        }
      } catch (e: unknown) {
        toast.error("上传失败", {
          description: e instanceof Error ? maskMediaProviderDetails(e.message) : "请稍后重试",
        });
      }
    },
    [getSignedUrlMutation],
  );

  /**
   * 道具拼板拆分导入：一张图里挤了 N 件道具，切成单件图分别进「我的道具」，
   * 而不是整张拼板当一件参考图喂给融图模型（模型只能靠文字猜哪个是哪个）。
   */
  const importPropSheetFile = useCallback(
    async (file: File) => {
      if (!/^image\//i.test(file.type)) {
        toast.message("请选择图片文件");
        return;
      }
      try {
        const { assets, failed } = await uploadCanvasFilesParallel({
          files: [file],
          getSignedUploadUrl: (input) => getSignedUrlMutation.mutateAsync(input),
        });
        const sheetUrl = assets.find((a) => a.kind === "image" && /^https:\/\//i.test(a.url))?.url;
        if (!sheetUrl) {
          toast.error("拼板上传失败", { description: failed[0]?.error || "请重试" });
          return;
        }
        const res = await splitPropSheetMutation.mutateAsync({ sheetUrl });
        const added: ManhuaCustomAssetRef[] = res.items.map((item) => ({
          id: makeManhuaCustomAssetId(),
          url: item.url,
          // 长期资产存 gcsUri：item.url 是 7 天签名链接，过期后单靠它再也签不出新链接；
          // 有 gcsUri 才能在任意时刻现签（见下方 resign effect）。
          gcsUri: item.gcsUri,
          role: "prop" as const,
          labelZh: (item.note ? `${item.name}（${item.note}）` : item.name).slice(0, 40),
          source: "upload" as const,
        }));
        setCustomAssetRefs((prev) => normalizeManhuaCustomAssetRefs([...prev, ...added]));
        toast.message(`已拆出 ${added.length} 件道具单件图`, {
          description: res.titlesFromCache
            ? "标题读取自缓存，未重复调用识图。已归入「我的道具」，可改名。"
            : "已归入「我的道具」，可改名；读不出标题的按编号占位。",
        });
      } catch (e: unknown) {
        toast.error("拼板拆分失败", {
          description: e instanceof Error ? maskMediaProviderDetails(e.message) : "请稍后重试",
        });
      }
    },
    [getSignedUrlMutation, splitPropSheetMutation],
  );

  const setCustomAssetRole = useCallback(
    (id: string, role: ManhuaCustomAssetRef["role"]) => {
      setCustomAssetRefs((prev) =>
        normalizeManhuaCustomAssetRefs(
          prev.map((r) =>
            r.id === id
              ? {
                  ...r,
                  role,
                  // 换分栏后按新角色自动填用途，仍可在下拉手改
                  refDuty: defaultManhuaCustomAssetRefDuty(role),
                }
              : r,
          ),
        ),
      );
    },
    [],
  );

  const setCustomAssetDuty = useCallback((id: string, duty: ManhuaCustomAssetRefDuty | null) => {
    setCustomAssetRefs((prev) =>
      normalizeManhuaCustomAssetRefs(
        prev.map((r) => (r.id === id ? { ...r, refDuty: duty } : r)),
      ),
    );
  }, []);

  /**
   * 手动改名：自动识别只求 95%，剩下认错/认不出的（阿咎_半身、s05_xx 前缀）
   * 由用户改成与剧本表一致的名字，labelMatchesName 即命中，门禁与认领同步解锁。
   */
  const setCustomAssetLabel = useCallback((id: string, labelZh: string) => {
    const label = String(labelZh || "").trim().slice(0, 40);
    setCustomAssetRefs((prev) =>
      normalizeManhuaCustomAssetRefs(
        prev.map((r) => {
          if (r.id !== id) return r;
          // 「清除明确认领」会把 claimSource 留在 manual（挡住名字匹配）；
          // 之后用户改名是更新的认领意图，必须让名字匹配重新生效，
          // 否则改名入口和清除入口互相打架，改什么都认不上。
          const unblockNameClaim =
            r.claimSource === "manual" && !(r.claimedAnchorIds || []).length;
          return {
            ...r,
            labelZh: label || undefined,
            ...(unblockNameClaim ? { claimSource: "name" as const } : {}),
          };
        }),
      ),
    );
  }, []);

  const setCustomAssetClaims = useCallback((id: string, anchorIds: string[]) => {
    const claimedAnchorIds = Array.from(
      new Set(anchorIds.map((v) => String(v || "").trim()).filter(Boolean)),
    ).slice(0, 24);
    setCustomAssetRefs((prev) =>
      normalizeManhuaCustomAssetRefs(
        prev.map((r) =>
          r.id === id ? { ...r, claimedAnchorIds, claimSource: "manual" as const } : r,
        ),
      ),
    );
  }, []);

  const setCharacterPrimaryRef = useCallback(
    (
      id: string,
      anchorId: string,
      duty: ManhuaCharacterPrimaryDuty,
      groupRefIds: string[],
      stateId?: string,
    ) => {
      setCustomAssetRefs((prev) =>
        selectManhuaCharacterPrimaryRef(prev, {
          refId: id,
          anchorId,
          duty,
          groupRefIds,
          ...(stateId ? { stateId } : {}),
        }),
      );
      toast.success(stateId ? "已设为该状态的当前图（与常态图并存）" : duty === "identity" ? "已设为当前锁脸图" : "已设为当前妆造图", {
        description: "其他版本仍保留，但不会再作为额外角色进入生成。",
      });
    },
    [],
  );

  const acceptCustomAssetReview = useCallback((id: string) => {
    setCustomAssetRefs((prev) =>
      normalizeManhuaCustomAssetRefs(
        prev.map((r) =>
          r.id === id ? { ...r, reviewStatus: "accepted" as const, qualityIssues: [] } : r,
        ),
      ),
    );
  }, []);

  /** AI 去字（3 分）：物理擦除画面文字，其余像素保真——同标准化计费链 */
  const detextCustomAsset = useCallback(
    async (id: string) => {
      if (assetStandardizeBusyId || assetActionLocked.current) return;
      const ref = customAssetRefs.find((item) => item.id === id);
      if (!ref) return;
      const cost = manhuaAssetStandardizeCredits("medium");
      assetActionLocked.current = true;
      try {
        if (!(await confirmAssetAction({
          title: "确认去字费用",
          description: `将调用 AI 图片编辑，精确擦除这张图画面上的所有文字/水印/标牌字样，其余画面保持原样。\n\n${cost} 积分/张；失败自动退回。原图会保留。\n处理约需 1–2 分钟，期间请不要关闭页面。`,
          details: `参考图：${ref.labelZh || "资产"}`,
        }))) return;
        setAssetStandardizeBusyId(id);
        // Legacy scene tiles must be verified against their owned source sheet before queueing.
        await runDeps.repairSceneTileOwnership?.([ref.url]);
        const source = await prepareAssetImageEdit(ref);
        const { jobId } = await createJobSameOrigin({
          type: "image",
          userId: String(user?.id || ""),
          input: buildCanvasGptImage2JobInput({
            prompt:
              "精确擦除画面中出现的所有文字、字样、水印、标牌与印章文字，用周围的材质、光影自然补全被擦除区域；构图、人物、陈设、色调与其余像素保持原样。禁止新增任何元素。",
            aspectRatio: source.aspectRatio,
            referenceImageUrls: [source.url],
            generalImageEdit: true,
            providerOverride: "openai",
            imageLane: "asset",
            openaiImageVariant: readOpenAiImageVariantPref(),
            gcsSubdir: "manhua-asset-detext",
            assetStandardizeQuality: "medium",
            assetRefId: ref.id,
          }),
        });
        const job = await pollJobUntilTerminal(jobId, { maxWaitMs: 12 * 60_000, intervalMs: 2500 });
        if (job.status !== "succeeded") throw new Error(job.error || "去字失败");
        const out = (job.output || {}) as { imageUrl?: string; imageUrls?: string[] };
        const imageUrl = String(out.imageUrl || out.imageUrls?.[0] || "").trim();
        if (!/^https:\/\//i.test(imageUrl)) throw new Error("去字未返回有效图片");
        setCustomAssetRefs((prev) =>
          normalizeManhuaCustomAssetRefs([
            ...prev,
            {
              ...ref,
              id: makeManhuaCustomAssetId(),
              url: imageUrl,
              gcsUri: assetImageGcsUri(imageUrl),
              sourceWidth: undefined,
              sourceHeight: undefined,
              labelZh: `${ref.labelZh || "资产"}·去字`,
              reviewStatus: "converted",
              qualityIssues: [],
              claimSource: "converted",
              source: "generated",
              primaryBindings: [],
            },
          ]),
        );
        toast.success(`去字完成 · 已扣 ${cost} 积分`, { description: "原图仍保留，可对比后删除旧图。" });
      } catch (error) {
        toast.error("去字失败", {
          description: error instanceof Error ? maskMediaProviderDetails(error.message) : "已进入失败退分流程",
        });
      } finally {
        assetActionLocked.current = false;
        setAssetStandardizeBusyId(null);
      }
    },
    [assetStandardizeBusyId, customAssetRefs, user?.id, confirmAssetAction, runDeps],
  );

  /**
   * 自定义图片编辑：复用资产标准化的短入队、服务端幂等扣费与失败退分。
   * 原图不覆盖；成功结果以新资产追加，便于用户对照和恢复。
   */
  const editCustomAsset = useCallback(
    async (id: string, instructionZh: string, quality: ManhuaAssetStandardizeQuality = "medium") => {
      if (assetStandardizeBusyId || assetActionLocked.current) return false;
      const ref = customAssetRefs.find((item) => item.id === id);
      if (!ref) return false;
      const prompt = buildManhuaAssetImageEditPrompt(instructionZh);
      if (!prompt) {
        toast.error("请先写清楚要修改的内容");
        return false;
      }
      const cost = manhuaAssetStandardizeCredits(quality);
      assetActionLocked.current = true;
      try {
        if (!(await confirmAssetAction({
          title: "确认图片编辑费用",
          description: `将按你的要求编辑这张图片。\n\n${quality === "high" ? "高质（high）" : "标准（medium）"}：${cost} 积分/张；失败自动退回。原图会保留，新图进入同一资产栏。\n处理约需 1–2 分钟，期间请不要关闭页面。`,
          details: `参考图：${ref.labelZh || "资产"}\n修改要求：${instructionZh.trim()}`,
        }))) return false;
        setAssetStandardizeBusyId(id);
        // Legacy scene tiles must be verified against their owned source sheet before queueing.
        await runDeps.repairSceneTileOwnership?.([ref.url]);
        const source = await prepareAssetImageEdit(ref);
        const { jobId } = await createJobSameOrigin({
          type: "image",
          userId: String(user?.id || ""),
          input: buildCanvasGptImage2JobInput({
            prompt,
            aspectRatio: source.aspectRatio,
            referenceImageUrls: [source.url],
            generalImageEdit: true,
            providerOverride: "openai",
            imageLane: "asset",
            openaiImageVariant: readOpenAiImageVariantPref(),
            gcsSubdir: "manhua-asset-edited",
            assetStandardizeQuality: quality,
            assetRefId: ref.id,
          }),
        });
        const job = await pollJobUntilTerminal(jobId, {
          maxWaitMs: 12 * 60_000,
          intervalMs: 2500,
        });
        if (job.status !== "succeeded") throw new Error(job.error || "图片编辑失败");
        const out = (job.output || {}) as { imageUrl?: string; imageUrls?: string[] };
        const imageUrl = String(out.imageUrl || out.imageUrls?.[0] || "").trim();
        if (!/^https:\/\//i.test(imageUrl)) throw new Error("图片编辑未返回有效图片");
        setCustomAssetRefs((prev) =>
          normalizeManhuaCustomAssetRefs([
            ...prev,
            {
              ...ref,
              id: makeManhuaCustomAssetId(),
              url: imageUrl,
              gcsUri: assetImageGcsUri(imageUrl),
              sourceWidth: undefined,
              sourceHeight: undefined,
              labelZh: `${ref.labelZh || "资产"}·编辑`,
              reviewStatus: "converted",
              qualityIssues: [],
              claimSource: "converted",
              source: "generated",
              primaryBindings: [],
            },
          ]),
        );
        toast.success(`图片编辑完成 · 已扣 ${cost} 积分`, {
          description: "原图仍保留，可对比后再决定是否删除。",
        });
        return true;
      } catch (error) {
        toast.error("图片编辑失败", {
          description: error instanceof Error ? maskMediaProviderDetails(error.message) : "已进入失败退分流程",
        });
        return false;
      } finally {
        assetActionLocked.current = false;
        setAssetStandardizeBusyId(null);
      }
    },
    [assetStandardizeBusyId, customAssetRefs, user?.id, confirmAssetAction, runDeps],
  );

  /** 免费裁字：客户端裁剪后作为新参考图入库（零调用零扣费），旧图保留待删 */
  const cropCustomAssetToFile = useCallback(
    async (id: string, crop: { x: number; y: number; w: number; h: number }) => {
      const ref = customAssetRefs.find((item) => item.id === id);
      if (!ref) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("图片加载失败"));
        void refreshAssetImageUrl(ref).then((url) => { img.src = url; }, reject);
      });
      const sx = Math.round(img.naturalWidth * crop.x);
      const sy = Math.round(img.naturalHeight * crop.y);
      const sw = Math.max(16, Math.round(img.naturalWidth * crop.w));
      const sh = Math.max(16, Math.round(img.naturalHeight * crop.h));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error("裁剪导出失败");
      const file = new File([blob], `${(ref.labelZh || "资产").slice(0, 20)}_去字.png`, {
        type: "image/png",
      });
      const role = ref.role === "unset" ? "scene" : ref.role;
      await uploadCustomAssetFiles([file], role);
      toast.success("已裁好并入库", { description: "新图进了同分栏；确认没问题后把旧图 ✕ 掉。" });
    },
    [customAssetRefs],
  );

  const standardizeCustomAsset = useCallback(
    async (id: string, quality: ManhuaAssetStandardizeQuality) => {
      if (assetStandardizeBusyId || assetActionLocked.current) return;
      const ref = customAssetRefs.find((item) => item.id === id);
      if (!ref) return;
      const cost = manhuaAssetStandardizeCredits(quality);
      assetActionLocked.current = true;
      try {
        if (!(await confirmAssetAction({
          title: "确认资产标准化费用",
          description: `将调用 AI 图片编辑，把这张图标准化为工作流可用资产。\n\n${quality === "high" ? "高质" : "标准"}：${cost} 积分/张；失败自动退回。原图会保留。\n处理约需 1–2 分钟，期间请不要关闭页面，否则新图无法进入资产库。`,
          details: `参考图：${ref.labelZh || "资产"}`,
        }))) return;
        setAssetStandardizeBusyId(id);
        // Legacy scene tiles must be verified against their owned source sheet before queueing.
        await runDeps.repairSceneTileOwnership?.([ref.url]);
        const source = await prepareAssetImageEdit(ref);
        const claimedNames = (ref.claimedAnchorNamesZh || []).filter(Boolean).slice(0, 8);
        const multiPropSheet = ref.role === "prop" && claimedNames.length > 1;
        const rolePrompt =
          ref.role === "character"
            ? "保留同一人物的脸、年龄、发型、服装与身份特征，补全为单人竖版 2:3 资产照；头顶到胸口或全身完整可见，背景干净，不新增人物，不改变身份。"
            : ref.role === "scene"
              ? "保留同一地点的建筑、陈设、光线与时代信息，整理为干净的横版 3:2 场景空镜；画面无人脸特写，不改变地点。"
              : multiPropSheet
                ? `保留同一批道具（${claimedNames.join("、")}）的材质、颜色、形制与磨损，整理为横版等分资产拼板；每格只放一件道具，不新增品类。`
                : "保留同一件物品的材质、颜色、形制与磨损，整理为单件居中的竖版 2:3 道具设定图；不新增其他物品。";
        const aspectRatio = ref.role === "scene" || multiPropSheet ? "16:9" : "9:16";
        const { jobId } = await createJobSameOrigin({
          type: "image",
          userId: String(user?.id || ""),
          input: buildCanvasGptImage2JobInput({
            prompt: `${rolePrompt}\n禁止文字、标签、边框、水印、拼图和多宫格。`,
            aspectRatio,
            referenceImageUrls: [source.url],
            generalImageEdit: true,
            providerOverride: "openai",
            imageLane: "asset",
            openaiImageVariant: readOpenAiImageVariantPref(),
            gcsSubdir: "manhua-asset-standardized",
            assetStandardizeQuality: quality,
            assetRefId: ref.id,
          }),
        });
        const job = await pollJobUntilTerminal(jobId, { maxWaitMs: 12 * 60_000, intervalMs: 2500 });
        if (job.status !== "succeeded") throw new Error(job.error || "资产标准化失败");
        const out = (job.output || {}) as { imageUrl?: string; imageUrls?: string[] };
        const imageUrl = String(out.imageUrl || out.imageUrls?.[0] || "").trim();
        if (!/^https:\/\//i.test(imageUrl)) throw new Error("资产标准化未返回有效图片");
        setCustomAssetRefs((prev) =>
          normalizeManhuaCustomAssetRefs([
            ...prev,
            {
              ...ref,
              id: makeManhuaCustomAssetId(),
              url: imageUrl,
              gcsUri: assetImageGcsUri(imageUrl),
              sourceWidth: undefined,
              sourceHeight: undefined,
              labelZh: `${ref.labelZh || "资产"}·标准化`,
              reviewStatus: "converted",
              qualityIssues: [],
              claimSource: "converted",
              source: "generated",
              primaryBindings: [],
            },
          ]),
        );
        toast.success(`标准化完成 · 已扣 ${cost} 积分`, { description: "原图仍保留，新图已进入资产库。" });
      } catch (error) {
        toast.error("资产标准化失败", {
          description: error instanceof Error ? maskMediaProviderDetails(error.message) : "已进入失败退分流程",
        });
      } finally {
        assetActionLocked.current = false;
        setAssetStandardizeBusyId(null);
      }
    },
    [assetStandardizeBusyId, customAssetRefs, user?.id, confirmAssetAction, runDeps],
  );

  const handleSegmentIntentChange = useCallback(
    (segmentIndex: number, intentZh: string) => {
      const intent = String(intentZh || "").trim().slice(0, 80);
      const ep = writerFocusEpisode;
      setWriterPack((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          episodes: prev.episodes.map((e) =>
            e.index === ep
              ? {
                  ...e,
                  body: upsertManhuaSegmentIntentInMarkdown(e.body || "", segmentIndex, intent),
                }
              : e,
          ),
        };
      });
      setBlocks((prev) => {
        const next = prev.map((b) => {
          if ((getBlockEpisodeIndex(b) ?? 1) !== ep) return b;
          const stage = stageKeyFromBlockId(b.id);
          if (stage !== "story" && stage !== "beats" && stage !== "reverse") return b;
          const base = b.outputText || b.prompt || "";
          const updated = upsertManhuaSegmentIntentInMarkdown(base, segmentIndex, intent);
          if (updated === base) return b;
          return {
            ...b,
            outputText: b.outputText != null ? updated : b.outputText,
            prompt: b.outputText != null ? b.prompt : updated,
          };
        });
        setEdges((eds) => {
          saveCanvasState(next, eds);
          return eds;
        });
        return next;
      });
    },
    [writerFocusEpisode],
  );

  const handleSegmentCastChange = useCallback(
    (segmentIndex: number, castZh: string) => {
      const cast = String(castZh || "").trim().slice(0, 80);
      const ep = writerFocusEpisode;
      setWriterPack((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          episodes: prev.episodes.map((e) =>
            e.index === ep
              ? {
                  ...e,
                  body: upsertManhuaSegmentCastInMarkdown(e.body || "", segmentIndex, cast),
                }
              : e,
          ),
        };
      });
      setBlocks((prev) => {
        const next = prev.map((b) => {
          if ((getBlockEpisodeIndex(b) ?? 1) !== ep) return b;
          const stage = stageKeyFromBlockId(b.id);
          if (stage !== "story" && stage !== "beats" && stage !== "reverse") return b;
          const base = b.outputText || b.prompt || "";
          const updated = upsertManhuaSegmentCastInMarkdown(base, segmentIndex, cast);
          if (updated === base) return b;
          return {
            ...b,
            outputText: b.outputText != null ? updated : b.outputText,
            prompt: b.outputText != null ? b.prompt : updated,
          };
        });
        setEdges((eds) => {
          saveCanvasState(next, eds);
          return eds;
        });
        return next;
      });
    },
    [writerFocusEpisode],
  );

  const removeCustomAssetRef = useCallback((id: string) => {
    setCustomAssetRefs((prev) => prev.filter((r) => r.id !== id));
  }, []);

  // 已保存坐标由用户掌握；进入漫剧画布不再自动迁移布局。

  /**
   * 段列头卡生产者：导演板真源（段级 store + 集级兜底）→ 画布 board 节点投影。
   * id 固定 board-eXX-sNN / board-eXX（版式按此归列；不带随机尾缀，天然幂等）。
   * 反向：头卡在画布上被删（且画布还有其它漫剧节点=非整体换稿）→ 视为删该板，
   * 清 store 真源，不复活——删除语义与卡面一致。
   */
  useEffect(() => {
    if (canvasMode !== "manhua") return;
    const expected = new Map<string, { url: string; ep: number; seg: number | null }>();
    for (const [epKey, segMap] of Object.entries(directorBoardUrlByEpisodeSegment)) {
      const ep = Number(epKey);
      if (!Number.isFinite(ep) || ep < 1) continue;
      for (const [segKey, url] of Object.entries(segMap || {})) {
        const seg = Number(segKey);
        const u = String(url || "").trim();
        if (!Number.isFinite(seg) || seg < 1 || !u) continue;
        expected.set(
          `board-e${String(ep).padStart(2, "0")}-s${String(seg).padStart(2, "0")}`,
          { url: u, ep, seg },
        );
      }
    }
    for (const [epKey, url] of Object.entries(directorBoardUrlByEpisode)) {
      const ep = Number(epKey);
      const u = String(url || "").trim();
      if (!Number.isFinite(ep) || ep < 1 || !u) continue;
      expected.set(`board-e${String(ep).padStart(2, "0")}`, { url: u, ep, seg: null });
    }
    // 真源已不含的 id 从「已落块」记忆剔除（换剧/删除后的残留会让下次同 id 上传被秒删）
    for (const id of Array.from(materializedBoardIdsRef.current)) {
      if (!expected.has(id)) materializedBoardIdsRef.current.delete(id);
    }
    const presentBoards = blocks.filter((b) => b.id.startsWith("board-e"));
    const presentById = new Map(presentBoards.map((b) => [b.id, b]));
    const hasOtherManhuaNodes = blocks.some(
      (b) => b.id.startsWith("keyart-") || b.id.startsWith("clip-") || b.id.startsWith("charsheet-"),
    );
    const toAdd: CanvasBlock[] = [];
    const toRefresh = new Map<string, string>();
    for (const [id, e] of Array.from(expected.entries())) {
      const hit = presentById.get(id);
      if (hit) {
        materializedBoardIdsRef.current.add(id);
        if (String(hit.outputUrl || "").trim() !== e.url) toRefresh.set(id, e.url);
        continue;
      }
      if (materializedBoardIdsRef.current.has(id) && hasOtherManhuaNodes) {
        // 画布上被删过 → 清真源（下轮 expected 不再含它）
        materializedBoardIdsRef.current.delete(id);
        if (e.seg != null) setDirectorBoardMainForSegment(e.ep, e.seg, null);
        else setDirectorBoardMainForEpisode(e.ep, null);
        continue;
      }
      const nb = defaultCanvasBlock("image", 0, 0);
      toAdd.push({
        ...nb,
        id,
        prompt:
          e.seg != null
            ? `第${String(e.ep).padStart(2, "0")}集·段${String(e.seg).padStart(2, "0")} 导演板 · 本段成片垫图`
            : `第${String(e.ep).padStart(2, "0")}集 导演板 · 全集共用垫图（无段级板时兜底）`,
        aspectRatio: "16:9",
        status: "done",
        outputUrl: e.url,
        outputUrls: [e.url],
        episodeIndex: e.ep,
      });
      materializedBoardIdsRef.current.add(id);
    }
    // 真源已删/换剧 → 收掉画布残卡
    const toDrop = presentBoards.filter((b) => !expected.has(b.id)).map((b) => b.id);
    for (const id of toDrop) materializedBoardIdsRef.current.delete(id);
    if (!toAdd.length && !toRefresh.size && !toDrop.length) return;
    setBlocks((prev) => {
      let next = prev;
      if (toDrop.length) next = next.filter((b) => !toDrop.includes(b.id));
      if (toRefresh.size) {
        next = next.map((b) => {
          const u = toRefresh.get(b.id);
          return u ? { ...b, outputUrl: u, outputUrls: [u] } : b;
        });
      }
      if (toAdd.length) {
        // 新头卡按段列归位（只在真的新增时排；URL 刷新/删除不动用户摆位）
        next = layoutManhuaEpisodeReadableChain([...next, ...toAdd], writerFocusEpisode, {
          assetCanon: projectBible?.assetCanon,
          characterSheetUrlById: collectManhuaCharacterSheetUrlById(next, projectBible?.assetCanon),
          customRefs: customAssetRefs,
        });
      }
      setEdges((eds) => {
        saveCanvasState(next, eds);
        return eds;
      });
      return next;
    });
  }, [
    blocks,
    canvasMode,
    directorBoardUrlByEpisodeSegment,
    directorBoardUrlByEpisode,
    writerFocusEpisode,
    projectBible?.assetCanon,
    customAssetRefs,
    setDirectorBoardMainForSegment,
    setDirectorBoardMainForEpisode,
  ]);

  /**
   * 删除本集设定图画廊里的一张或多张（画布块 + 连线一起清；可随时重出，不扣费）。
   *
   * ⚠️ 批量必须一次调用传全部 id，不能 forEach 逐个调：
   * 本函数闭包捕获的是本次渲染的 blocks，同一事件循环里连调 N 次会各自
   * 从同一份旧数组算、后一次覆盖前一次——界面报「删除 5 项」实际只少 1 张
   * （审查 P0 实锤）。所以对外只暴露批量口，单张是它的 1 元素特例。
   */
  const removeEpisodeSheetBlocks = useCallback(
    (blockIds: readonly string[]) => {
      const kill = new Set(blockIds.filter(Boolean));
      if (!kill.size) return;
      const nextBlocks = blocks.filter((b) => !kill.has(b.id));
      if (nextBlocks.length === blocks.length) return;
      const nextEdges = edges.filter((e) => !kill.has(e.fromId) && !kill.has(e.toId));
      setBlocks(nextBlocks);
      setEdges(nextEdges);
      // 画布被整份换掉：旧的生成前确认一律作废，在途的预览／确认也一并失效。
      bumpManhuaOutboundEpoch();
      saveCanvasState(nextBlocks, nextEdges);
    },
    [blocks, edges],
  );
  const removeEpisodeSheetBlock = useCallback(
    (blockId: string) => removeEpisodeSheetBlocks([blockId]),
    [removeEpisodeSheetBlocks],
  );

  /** 基于库参考生成新人物/场景/服装道具（扣费；授权进库半价） */
  const generateCustomAssetFromLibrary = useCallback(
    async (opts: { role: ManhuaCustomAssetRole; seedLibraryId: string }) => {
      if (factoryBusy) {
        toast.message("请等待当前生成结束");
        return;
      }
      if (!user?.id) {
        toast.message("请先登录后再生成资产图");
        return;
      }
      const seed = resolveManhuaCustomAssetSeed({
        role: opts.role,
        seedLibraryId: opts.seedLibraryId,
        artStyleId: factoryArtStyleId,
        topic: factoryTopic,
      });
      if (!seed) {
        toast.message("未找到库参考，请先点选对应库条目");
        return;
      }
      const style = getManhuaArtStylePreset(factoryArtStyleId);
      const prompt = applyManhuaAssetDirection(buildManhuaCustomAssetGenFromLibraryPrompt({
        role: opts.role,
        seedLabelZh: seed.labelZh,
        seedPromptZh: seed.promptZh,
        topic: factoryTopic,
        artStyleLabelZh: style.labelZh,
        artStylePromptZh: style.promptZh,
      }), activeDirectionCanon);
      // 有类似人物/服装道具/场景库图 → 垫图；无类似才纯文案出图
      const refAbs = seed.previewPath
        ? absolutizeManhuaAssetUrl(seed.previewPath, window.location.origin)
        : "";
      const usePad = Boolean(refAbs && /^https:\/\//i.test(refAbs) && seed.strategy !== "text");
      setFactoryBusy(true);
      const roleZh =
        opts.role === "character" ? "人物" : opts.role === "scene" ? "场景" : "服装道具";
      setFactoryProgress(
        usePad ? `基于库参考生成新${roleZh}…` : `按文案生成新${roleZh}…`,
      );
      try {
        toast.message(`正在生成新${roleZh}`, {
          description: usePad
            ? `${assetShareBillingUi.priceLabelZh} · 参考「${seed.labelZh}」`
            : `${assetShareBillingUi.priceLabelZh} · 按文案生成（库中无近似参考图）`,
        });
        const stillRole =
          opts.role === "character" || opts.role === "scene" || opts.role === "prop"
            ? opts.role
            : "prop"; // wardrobe → prop（出图 API 无服装独立 role）
        const res = await generateAssetStillMutation.mutateAsync({
          prompt,
          role: stillRole,
          shareToLibrary: shareAssetToLibrary,
          labelZh: `新${roleZh}·${seed.labelZh}`,
          aspectRatio: "9:16",
          referenceImageUrl: usePad ? refAbs : undefined,
        });
        const url = String(res.imageUrl || "").trim();
        if (!/^https:\/\//i.test(url)) {
          throw new Error("未返回可用图片地址");
        }
        const ref: ManhuaCustomAssetRef = {
          id: makeManhuaCustomAssetId(),
          url,
          role: opts.role,
          labelZh: `新${roleZh}·${seed.labelZh}`,
          source: "generated",
          seedLibraryId: seed.seedLibraryId,
        };
        setCustomAssetRefs((prev) => normalizeManhuaCustomAssetRefs([...prev, ref]));
        void assetShareQuote.refetch();
        const doneDesc = res.giftedBlocksHalfPrice
          ? `已扣 ${res.creditsCharged} 积分（兑换码积分原价），已无条件匿名进参考库`
          : res.halfPriceApplied
            ? `已扣 ${res.creditsCharged} 积分（半价），已匿名进参考库`
            : res.shareToLibrary
              ? `已扣 ${res.creditsCharged} 积分，已匿名进参考库`
              : `已扣 ${res.creditsCharged} 积分；勾选授权可用充值积分半价并进库`;
        toast.message(`已生成新${roleZh}并勾选`, { description: doneDesc });
      } catch (e: unknown) {
        toast.error(`新${roleZh}生成失败`, {
          description: e instanceof Error ? maskMediaProviderDetails(e.message) : "请稍后重试",
        });
      } finally {
        setFactoryBusy(false);
        setFactoryProgress("");
      }
    },
    [
      assetShareBillingUi.priceLabelZh,
      activeDirectionCanon,
      assetShareQuote,
      factoryArtStyleId,
      factoryBusy,
      factoryTopic,
      generateAssetStillMutation,
      shareAssetToLibrary,
      user?.id,
    ],
  );

  /** 从剧本表（或自传/库）锁资产：有图则复用，缺图才生成；齐后进分镜 */
  /** 清图/重出前把带成品图的资产块并入暂存区（本地持久，可救回） */
  const stashManhuaAssetBlocksBeforePurge = useCallback(
    (
      removed: CanvasBlock[],
      assetCanon?: NonNullable<typeof projectBible>["assetCanon"] | null,
    ) => {
      if (typeof window === "undefined") return;
      const incoming: Partial<ManhuaAssetStashEntry>[] = [];
      for (const b of removed) {
        const url = b.outputUrl || b.outputUrls?.[0];
        if (!url || !/^https:\/\//i.test(url)) continue;
        if (
          !b.id.startsWith("charsheet-") &&
          !b.id.startsWith("sceneplate-") &&
          !b.id.startsWith("propsheet-")
        ) {
          continue;
        }
        const role: ManhuaAssetStashRole = b.id.startsWith("sceneplate-")
          ? "scene"
          : b.id.startsWith("propsheet-")
            ? "prop"
            : "character";
        const seedId = seedIdFromManhuaSheetBlockId(b.id);
        const labelZh =
          (role === "character"
            ? assetCanon?.characters.find((c) => c.id === seedId || b.id.includes(c.id))?.nameZh
            : role === "prop"
              ? assetCanon?.props.find((p) => p.id === seedId || b.id.includes(p.id))?.nameZh
              : assetCanon?.locations.find((l) => l.id === seedId || b.id.includes(l.id))
                  ?.nameZh) || undefined;
        incoming.push({
          blockId: b.id,
          role,
          imageUrl: url,
          outputUrls: b.outputUrls,
          labelZh,
          prompt: b.prompt,
        });
      }
      if (!incoming.length) return;
      try {
        const prev = parseManhuaAssetStash(
          localStorage.getItem(MANHUA_ASSET_STASH_STORAGE_KEY),
        );
        const merged = mergeManhuaAssetStash(prev, incoming);
        localStorage.setItem(
          MANHUA_ASSET_STASH_STORAGE_KEY,
          JSON.stringify(merged),
        );
        setAssetStashCount(merged.length);
        toast.message(`已存入暂存区（${incoming.length} 张）`, {
          description: "万一清错了，可在资产设定点「暂存区恢复」找回",
        });
      } catch {
        /* 暂存失败不影响主流程 */
      }
    },
    [],
  );

  /**
   * 换用公有库里挑的那张：不生图，但照收费（拿走的是别人贡献的成品，用户 2026-07-29 口径）。
   * 扣费成功才把图写回该锚点的设定图节点；旧图先进暂存区，手滑了还能恢复。
   */
  const swapManhuaAssetSheetFromLibrary = useCallback(
    async (anchorId: string, libraryImageUrl?: string) => {
      const url = String(libraryImageUrl || "").trim();
      const anchor = String(anchorId || "").trim();
      if (!anchor || !/^https:\/\//i.test(url)) {
        toast.message("请先在库里点选一张");
        return;
      }
      if (!user?.id) {
        toast.message("请先登录后再使用库内资产");
        return;
      }
      const target = blocks.find(
        (b) =>
          (b.id.startsWith("charsheet-") ||
            b.id.startsWith("sceneplate-") ||
            b.id.startsWith("propsheet-")) &&
          b.id.includes(anchor) &&
          // 主角有全身与脸特写两块，换库图只落到主块，不动派生的脸
          !b.id.startsWith("charsheet-face-"),
      );
      if (!target) {
        toast.message("没找到这个资产的设定图节点");
        return;
      }
      const role: ManhuaAssetRecycleRole = target.id.startsWith("sceneplate-")
        ? "scene"
        : target.id.startsWith("propsheet-")
          ? "prop"
          : "character";
      try {
        const res = await chargeAssetRegenMutation.mutateAsync({
          role,
          tileCount: 1,
          mode: "library",
        });
        stashManhuaAssetBlocksBeforePurge([target], projectBible?.assetCanon);
        handleBlocksChange((prev) =>
          prev.map((b) =>
            b.id === target.id
              ? {
                  ...b,
                  outputUrl: url,
                  outputUrls: [],
                  status: "done" as const,
                  error: undefined,
                }
              : b,
          ),
        );
        openManhuaFactoryCanvas(target.id);
        toast.message("已换成库内资产", {
          description: `已扣 ${res.creditsCharged} 积分；原图已进暂存区，可恢复`,
        });
      } catch (e: unknown) {
        toast.error("换用库内资产失败", {
          description: e instanceof Error ? maskMediaProviderDetails(e.message) : "请稍后重试",
        });
      }
    },
    [
      blocks,
      handleBlocksChange,
      openManhuaFactoryCanvas,
      projectBible?.assetCanon,
      stashManhuaAssetBlocksBeforePurge,
      chargeAssetRegenMutation,
      user?.id,
    ],
  );


  /** 从暂存区救回资产块：本地不存在的重新加回画布 */
  const restoreManhuaAssetsFromStash = useCallback(() => {
    if (typeof window === "undefined") return;
    const stash = parseManhuaAssetStash(
      localStorage.getItem(MANHUA_ASSET_STASH_STORAGE_KEY),
    );
    if (!stash.length) {
      toast.message("暂存区是空的");
      return;
    }
    setBlocks((prev) => {
      const haveIds = new Set(prev.map((b) => b.id));
      const haveUrls = new Set(
        prev.map((b) => b.outputUrl || b.outputUrls?.[0]).filter(Boolean) as string[],
      );
      const CHAR_Y = 80;
      const SCENE_Y = 520;
      const PROP_Y = 960;
      const GAP = 380;
      let c = 0;
      let s = 0;
      let p = 0;
      const revived: CanvasBlock[] = [];
      for (const e of stash) {
        if (haveIds.has(e.blockId) || haveUrls.has(e.imageUrl)) continue;
        const isScene = e.role === "scene";
        const isProp = e.role === "prop";
        const y = isScene ? SCENE_Y : isProp ? PROP_Y : CHAR_Y;
        const col = isScene ? s++ : isProp ? p++ : c++;
        const blk = defaultCanvasBlock("image", 60 + col * GAP, y);
        blk.id = e.blockId;
        blk.prompt = e.prompt || "";
        blk.aspectRatio = "9:16";
        blk.imageModel = "gpt-image-2";
        blk.imageMode = "generate";
        blk.outputUrl = e.imageUrl;
        if (e.outputUrls?.length) blk.outputUrls = e.outputUrls;
        blk.status = "done";
        blk.width = 360;
        blk.height = 400;
        revived.push(blk);
      }
      if (!revived.length) {
        toast.message("暂存区里的图当前都还在，无需恢复");
        return prev;
      }
      const next = [...prev, ...revived];
      saveCanvasState(next, edges);
      toast.success(`已从暂存区恢复 ${revived.length} 张`, {
        description: "重新敲 @ 即可把它们挂回段落",
      });
      return next;
    });
  }, [edges]);

  /** 清理暂存区：清空本地暂存的旧设定图（不影响画布现有图） */
  const clearManhuaAssetStash = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.removeItem(MANHUA_ASSET_STASH_STORAGE_KEY);
    } catch {
      /* 忽略 */
    }
    setAssetStashCount(0);
    toast.message("已清理暂存区", {
      description: "暂存的旧设定图已清空；画布上现有的图不受影响",
    });
  }, []);

  /**
   * 已出图却没拿到 @ 槽位、且库还能装下的设定卡张数。
   * 按钮数字按「还能认领几张」报，避免库已满仍显示「认领 17 张」。
   */
  const unadoptedSheetCount = useMemo(() => {
    const plans = planManhuaSheetAdoptions({
      blocks,
      customRefs: customAssetRefs,
      assetCanon: projectBible?.assetCanon,
    });
    if (!plans.length) return 0;
    const room = Math.max(0, MANHUA_CUSTOM_ASSET_REFS_MAX - customAssetRefs.length);
    return Math.min(plans.length, room);
  }, [blocks, customAssetRefs, projectBible?.assetCanon]);

  /**
   * 重新认领本集设定图：把画布上已出图、却没进「我的角色 / 我的场景 / 我的道具」
   * 的设定卡挂回 @ 号。纯本地改绑，不重画、不扣积分。
   *
   * 留这个手动入口是因为认领一旦漏掉，症状是静帧里的人脸悄悄换人，
   * 门禁不报错、只有出完图才看得出来，用户需要一个能自己修的按钮。
   */
  const adoptEpisodeSheetsToMyLibrary = useCallback(async () => {
    const assetCanon = projectBible?.assetCanon;
    const plans = planManhuaSheetAdoptions({
      blocks,
      customRefs: customAssetRefs,
      assetCanon,
    });
    if (!plans.length) {
      toast.message("本集设定图都已挂上 @ 号，无需认领");
      return;
    }
    /**
     * 逐条累积在本地快照上，最后一次写回 state：
     * 报数要按真正进了库的张数，不能按 plans.length——从前容量满了照样报「已认领 17 张」，
     * 实际只挂上十一张，用户以为齐了，出静帧才发现有人没锁脸。
     */
    let nextRefs = customAssetRefs;
    for (const plan of plans) {
      let refUrl = plan.url;
      let tileUrls: Partial<Record<ManhuaSceneTileSlot, string>> | null = null;
      if (plan.layout === "grid2x2") {
        try {
          const tiles = await cropManhuaSheet2x2({
            sheetUrl: plan.url,
            objectPrefix: `manhua-scene-tiles/${plan.seedId}`,
          });
          tileUrls = Object.fromEntries(tiles.map((t) => [t.slot, t.url]));
          const main = tiles.find((t) => t.slot === "topLeft") || tiles[0];
          if (main?.url) refUrl = main.url;
        } catch {
          /* 切图失败就挂整张：总比这一集没垫图强 */
        }
      }
      const charDuty: "identity" | "look" = plan.blockId.startsWith("charsheet-face-")
        ? "identity"
        : blocks.some((b) => b.id === manhuaHeroFaceSheetId(plan.seedId))
          ? "look"
          : "identity";
      nextRefs = upsertGeneratedManhuaCustomAssetRef(nextRefs, {
        url: refUrl,
        role: plan.role,
        labelZh: plan.labelZh,
        seedLibraryId: plan.seedId,
        refDuty: plan.role === "character" ? charDuty : plan.role === "prop" ? "style" : "space",
        tileUrls,
      });
    }
    const adopted = Math.max(0, nextRefs.length - customAssetRefs.length);
    setCustomAssetRefs(nextRefs);
    if (!adopted) {
      toast.error("认领没能写进素材库", {
        description: "素材库可能已满，请先清掉用不到的参考图再试",
      });
      return;
    }
    const missed = plans.length - adopted;
    toast.success(`已认领 ${adopted} 张设定图`, {
      description: missed
        ? `还有 ${missed} 张没能挂上，素材库快满了，清掉用不到的参考图再点一次`
        : "已写进我的角色 / 我的场景 / 我的道具，静帧现在能锁到这些脸与场景",
    });
  }, [blocks, customAssetRefs, projectBible?.assetCanon]);

  const confirmAssetsAndPrepareImages = useCallback(
    async (opts?: {
      assetCanonOverride?: NonNullable<typeof projectBible>["assetCanon"];
      episodeIndexOverride?: number;
      topicOverride?: string;
      /** 剧情写回事务已取得的新画布；不读取上一次渲染的旧闭包。 */
      graphOverride?: {blocks:CanvasBlock[];edges:CanvasEdge[]};
      preserveCharacterFaceIds?: string[];
      onImageTaskCreated?: (blockId:string,jobId:string)=>void|Promise<void>;
      assertCurrent?: () => void;
      isCurrent?: () => boolean;
      episodesOverride?: NonNullable<typeof writerPack>["episodes"];
      /** 清掉旧生成设定图并强制按现稿重出（重扩写/用户点「按剧本重出」） */
      forceRegenerate?: boolean;
      /**
       * 只补编剧表里的某一个资产（左栏「待生成」卡点击）。
       * 设了就不清旧图、不动其他资产、不跳阶段——只出这一张。
       */
      onReceipt?: (value: {planned:number;completed:number;assets:Array<{id:string;role:string;name:string;has2d:boolean}>}) => void;
      onlyAnchorId?: string;
      /**
       * 只补编剧表里这一批缺图的资产（「补齐 N 张」按钮）。
       * 与 onlyAnchorId 同性质：只出这几张、绝不清已出、不跳阶段——
       * 让「补齐 N 张」名副其实（N=真实要出的张数），根治误点清全量。
       */
      onlyAnchorIds?: string[];
      /**
       * 「重出本类 N 张」：这些 anchor 即使已有成品图，也按**新编译的提示词**重出。
       * 工作台「重出本类」走本路径重编译；画布节点重跑已接 compileManhuaRerun。
       * 与增量同性质：不清别的资产、不跳阶段。
       */
      regenerateAnchorIds?: string[];
      /** 用户在重出弹框写的「哪里要改进」；只压到重出那几张的提示词尾部 */
      regenerateNoteZh?: string;
    }) => {
      opts?.assertCurrent?.();
      const assetCanon = opts?.assetCanonOverride ?? projectBible?.assetCanon;
      const episodeIndex = opts?.episodeIndexOverride ?? writerFocusEpisode;
      const topic = String(opts?.topicOverride || factoryTopic || "").trim();
      const forceRegenerate = Boolean(opts?.forceRegenerate);
      const onlyAnchorIdList = (opts?.onlyAnchorIds || [])
        .map((s) => String(s || "").trim())
        .filter(Boolean);
      const regenerateAnchorIds = (opts?.regenerateAnchorIds || [])
        .map((s) => String(s || "").trim())
        .filter(Boolean);
      const onlyAnchorId =
        String(opts?.onlyAnchorId || "").trim() || (onlyAnchorIdList.length === 1 ? onlyAnchorIdList[0]! : "");
      /** 增量补图/重出（单张或多张）：一律不清旧图、不跳阶段 */
      const isIncremental =
        Boolean(onlyAnchorId) || onlyAnchorIdList.length > 0 || regenerateAnchorIds.length > 0;
      /** 本轮限定处理的 anchor（补缺 + 重出合起来） */
      const scopedAnchorIds = Array.from(
        new Set(onlyAnchorIdList.concat(onlyAnchorId ? [onlyAnchorId] : []).concat(regenerateAnchorIds)),
      );
      const anchorIdMatch = (planId: string) =>
        scopedAnchorIds.length > 0 ? scopedAnchorIds.some((a) => seedIdFromManhuaSheetBlockId(planId) === a) : true;
      /** 这张是否属于「已有图也要重出」 */
      const isRegenPlan = (planId: string) =>
        regenerateAnchorIds.some((a) => seedIdFromManhuaSheetBlockId(planId) === a);
      const writerMainSceneId =
        assetCanon?.episodeMainSceneId[episodeIndex] || assetCanon?.locations[0]?.id || "";
      // 按剧本出资产：主场景跟编剧表；清掉未列入场景表的库示范场景（如 scene_06 皇宫大殿）
      if (writerMainSceneId) {
        setFactorySceneId(writerMainSceneId);
      }

      let workingRefs = customAssetRefs;
      let canvasBlocks = opts?.graphOverride?.blocks ?? blocks;
      let canvasEdges = opts?.graphOverride?.edges ?? edges;
      const align = evaluateManhuaAssetScriptAlignment({
        assetCanon,
        customRefs: workingRefs,
        assetBlocks: canvasBlocks.filter(
          (b) => b.id.startsWith("charsheet-") || b.id.startsWith("sceneplate-"),
        ),
      });
      const shouldPurge =
        !isIncremental && (forceRegenerate || Boolean(assetCanon && !align.aligned));
      if (shouldPurge) {
        const purged = purgeStaleCustomAssetRefsForCanon(workingRefs, assetCanon, {
          forceAllGenerated: forceRegenerate,
        });
        workingRefs = purged.refs;
        if (purged.removedCount > 0) {
          setCustomAssetRefs(purged.refs);
        }
        const removeIds = new Set(
          collectStaleAssetSheetBlockIds(canvasBlocks, assetCanon, {
            forceAllSheets: forceRegenerate,
          }),
        );
        if (removeIds.size > 0) {
          if (abortRef.current) abortRef.current.abort();
          // 清图前先存进暂存区：误清/重出可救回（防「手贱」）
          stashManhuaAssetBlocksBeforePurge(
            canvasBlocks.filter((b) => removeIds.has(b.id)),
            assetCanon,
          );
          canvasBlocks = canvasBlocks.filter((b) => !removeIds.has(b.id));
          canvasEdges = canvasEdges.filter(
            (e) => !removeIds.has(e.fromId) && !removeIds.has(e.toId),
          );
          setBlocks(canvasBlocks);
          setEdges(canvasEdges);
          saveCanvasState(canvasBlocks, canvasEdges);
        }
      } else if (assetCanon?.locations?.length) {
        const locIds = new Set(assetCanon.locations.map((l) => l.id));
        const locNames = assetCanon.locations.map((l) => l.nameZh).filter(Boolean);
        const filtered = workingRefs.filter((r) => {
          if (r.role !== "scene") return true;
          const seed = String(r.seedLibraryId || "").trim();
          if (seed && locIds.has(seed)) return true;
          const label = String(r.labelZh || "").trim();
          if (label && locNames.some((n) => label.includes(n) || n.includes(label))) return true;
          if (/^scene_\d+/i.test(seed)) return false;
          return true;
        });
        if (filtered.length !== workingRefs.length) {
          workingRefs = filtered;
          setCustomAssetRefs(filtered);
        }
      }

      const sceneId =
        writerMainSceneId ||
        factorySceneId ||
        recommendedScene?.id ||
        "";
      const assetBlocks = canvasBlocks.filter(
        (b) => b.id.startsWith("charsheet-") || b.id.startsWith("sceneplate-"),
      );
      const ingestSheetToMyLibrary = async (
        plan: {
          id: string;
          kind: "charsheet" | "sceneplate" | "propsheet";
          labelZh: string;
          layout?: "single" | "grid2x2" | "heroFace" | "heroLook";
        },
        url: string | null | undefined,
      ) => {
        opts?.assertCurrent?.();
        const u = String(url || "").trim();
        if (!/^https:\/\//i.test(u)) return;
        const seedLibraryId = seedIdFromManhuaSheetBlockId(plan.id);
        /**
         * 四视角拼板整张不能当垫图：模型会把四格读成四个不同地点。切开只把
         * 主视角挂成垫图；拼板本身仍留在节点输出里给人看。切失败就退回整张，
         * 总比这一集没场景垫图强。
         */
        let refUrl = u;
        let tileUrls: Partial<Record<ManhuaSceneTileSlot, string>> | null = null;
        if (plan.kind === "sceneplate" && plan.layout === "grid2x2") {
          try {
            const tiles = await cropManhuaSheet2x2({
              sheetUrl: u,
              objectPrefix: `manhua-scene-tiles/${seedLibraryId}`,
            });
            // 四格全存：段内按机位挑；url 取主视角当默认（建立镜头的纵深）
            tileUrls = Object.fromEntries(tiles.map((t) => [t.slot, t.url]));
            const main = tiles.find((t) => t.slot === "topLeft") || tiles[0];
            if (main?.url) refUrl = main.url;
          } catch (cropErr) {
            console.warn(
              `[canvas] scene sheet crop failed · ${
                cropErr instanceof Error ? cropErr.message.slice(0, 120) : "unknown"
              }`,
            );
          }
        }
        /**
         * 主角拆两张：大头照锁脸、全身照锁妆造，绑定句按这个职责分工写。
         * 同步既有节点时拿不到 layout，改看有没有同源大头照——有就说明
         * 这张是配套的全身照，否则是配角的单张定妆（仍算锁脸）。
         */
        opts?.assertCurrent?.();
        const charDuty: "identity" | "look" = plan.id.startsWith("charsheet-face-")
          ? "identity"
          : plan.layout === "heroLook" ||
              canvasBlocks.some((b) => b.id === manhuaHeroFaceSheetId(seedLibraryId))
            ? "look"
            : "identity";
        const upsertInput = {
          newAssetId: makeManhuaCustomAssetId(),
          url: refUrl,
          role:
            plan.kind === "charsheet"
              ? ("character" as const)
              : plan.kind === "propsheet"
                ? ("prop" as const)
                : ("scene" as const),
          labelZh: plan.labelZh,
          seedLibraryId,
          refDuty:
            plan.kind === "charsheet"
              ? charDuty
              : plan.kind === "propsheet"
                ? ("style" as const)
                : ("space" as const),
          tileUrls,
        };
        // 本地快照同步跟上：下面的门禁/对齐判断读的是 workingRefs，不是 React state
        workingRefs = upsertGeneratedManhuaCustomAssetRef(workingRefs, upsertInput);
        setCustomAssetRefs((prev) => upsertGeneratedManhuaCustomAssetRef(prev, upsertInput));
      };
      /**
       * 已有画布设定图 → 同步进「我的角色 / 我的场景 / 我的道具」分栏。
       *
       * 必须在每条路径开头都跑一次：只挂在「资产已齐 → 早退」那一支时，按剧本重出
       * 与增量补图全都绕过它，十张定妆只有最早那张拿到 @角色 槽位，其余人在静帧里
       * 锁不到脸——门禁只查节点有没有图，照样放行，钱花完才看出喂错了脸。
       */
      const syncExistingSheetsToMyLibrary = async () => {
        const adoptions = planManhuaSheetAdoptions({
          blocks: canvasBlocks,
          customRefs: workingRefs,
          assetCanon,
        });
        for (const plan of adoptions) {
          await ingestSheetToMyLibrary(
            {
              id: plan.blockId,
              kind: plan.kind,
              labelZh: plan.labelZh,
              layout: plan.layout,
            },
            plan.url,
          );
        }
        return adoptions.length;
      };
      // 先认领再判对齐：refs 缺人会让下面的门禁与「已齐」判断都基于残缺名单
      await syncExistingSheetsToMyLibrary();
      opts?.assertCurrent?.();

      const gateInput = {
        characterIds: selectedCharacterIds,
        ancientArchetypeIds: factoryAncientArchetypeIds,
        sceneId,
        artStyleId: factoryArtStyleId,
        topic,
        customRefs: workingRefs,
        assetCanon,
        episodeIndex,
        episodes: (opts?.episodesOverride ?? writerPack?.episodes)?.map((ep) => ({
          index: ep.index,
          body: ep.body,
          title: ep.title,
        })),
        assetBlocks,
      };
      const gate = evaluateManhuaAssetImageGate(gateInput);
      if (!gate.castLocked || !gate.sceneLocked) {
        toast.message(
          gate.viaWriterCanon
            ? "剧本人物/场景表不完整，无法自动出设定图"
            : "请上传并勾选人物与场景，或先确认含人物表的剧本",
        );
        setWorkflowPhase("assets");
        setManhuaAssetDrawer(!gate.castLocked ? "characters" : "assets");
        return;
      }
      setAssetsSkipped(false);
      const hasEpisodeSheetMedia = assetBlocks.some((b) =>
        Boolean(b.outputUrl || b.outputUrls?.[0]),
      );
      const alignAfterPurge = evaluateManhuaAssetScriptAlignment({
        assetCanon,
        customRefs: workingRefs,
        assetBlocks,
      });
      // 强制重出 / 与现稿不对齐时绝不早退进分镜
      if (
        !forceRegenerate &&
        !isIncremental &&
        alignAfterPurge.aligned &&
        gate.ready &&
        hasEpisodeSheetMedia
      ) {
        setWorkflowPhase("storyboard");
        toast.message(
          gate.viaCustomUpload
            ? "自传参考已齐，进入分镜"
            : "剧本资产图已齐，已写入我的角色与场景分栏，进入分镜",
        );
        return;
      }
      if (factoryBusy) {
        toast.message("请等待当前生成结束");
        return;
      }

      /**
       * 道具形制先联网核对：朝笏被画成一张纸就是因为没人告诉模型它长什么样。
       * 查不到的道具照旧出图，只是少一行形制——不让检索挡住生成。
       */
      let propShapeHintsZh: Record<string, string> = {};
      const propNamesToLookup = (assetCanon?.props || [])
        .map((p) => String(p.nameZh || "").trim())
        .filter(Boolean)
        .slice(0, MANHUA_PROP_SHAPE_LOOKUP_MAX);
      if (propNamesToLookup.length) {
        try {
          setFactoryProgress("核对道具实物形制…");
          const res = await lookupPropShapesMutation.mutateAsync({ namesZh: propNamesToLookup });
          propShapeHintsZh = res.hints || {};
          pushDebug("propShapeLookup", {
            detail: `asked=${propNamesToLookup.length} · got=${Object.keys(propShapeHintsZh).length}`,
          });
        } catch (e: unknown) {
          console.warn("[propShapeLookup]", e instanceof Error ? maskMediaProviderDetails(e.message) : String(e));
        }
      }
      opts?.assertCurrent?.();
      const plannedAll = planManhuaAssetImageSpawns(gateInput, {
        // 单补/补齐时 gate 可能已 ready（其他资产齐），必须强制按剧本表出卡才拿得到这几张
        forceEpisodeSheets: forceRegenerate || !hasEpisodeSheetMedia || isIncremental,
        regenerateAnchorIds,
        regenerateNoteZh: opts?.regenerateNoteZh,
        propShapeHintsZh,
      });
      const plans = (isIncremental
        ? plannedAll.filter((p) => anchorIdMatch(p.id))
        : plannedAll).filter(plan => !(plan.id.startsWith("charsheet-face-") && opts?.preserveCharacterFaceIds?.includes(seedIdFromManhuaSheetBlockId(plan.id)))).map(plan => ({ ...plan, prompt: applyManhuaAssetDirection(plan.prompt, activeDirectionCanon) }));
      /**
       * 重出档位按**真实张数**算，不按锚点数：主角一个人就有全身 + 脸特写两张，
       * 按锚点算会少收（2 张收成 15）。
       */
      const regenTileCount = Math.max(1, plans.filter((p) => isRegenPlan(p.id)).length);
      if (!plans.length) {
        toast.message(
          isIncremental
            ? "这几张暂时不在出图计划里（已有图或不出单件图），可在画布上点节点重出"
            : hasEpisodeSheetMedia
              ? gate.hintZh || "资产图未齐"
              : "暂无可生成的设定图：请确认剧本人物/场景表，或到「我的角色 / 我的场景」上传参考",
        );
        return;
      }

      const ac = new AbortController();
      abortRef.current = ac;
      setFactoryBusy(true);
      setFactoryProgress(
        isIncremental
          ? `补齐 ${plans.length} 张（${plans[0]?.labelZh || "设定图"}…）`
          : gate.viaWriterCanon
            ? "从剧本出角色/场景设定图…"
            : "准备角色/场景图…",
      );
      pushDebug("confirmAssetsFromScript:start", {
        detail: `plans=${plans.length} · viaCanon=${gate.viaWriterCanon} · missingCast=${gate.missingCastIds.length}`,
      });
      /** 重出但没出图的：结算时要排除（已把旧图放回，不能收钱） */
      const regenFailedIds = new Set<string>();
      const completedPlanIds = new Set<string>();
      try {
        let working = [...canvasBlocks];
        /**
         * 全画布统一排版：人物 / 道具 / 场景上下堆在最左，往右依次是
         * 静帧+导演版、成片提示词、出片。旧版只认角色和场景、各挤成一行，
         * 道具没人排，留在生成时的原始坐标上，画面就是一团乱。
         */
        opts?.assertCurrent?.();
        working = layoutManhuaEpisodeReadableChain(working, episodeIndex, {
          assetCanon,
          characterSheetUrlById: collectManhuaCharacterSheetUrlById(
            working,
            assetCanon,
          ),
          propImageUrlById: collectManhuaPropImageUrlById(workingRefs, assetCanon),
        });
        setBlocks(working);
        saveCanvasState(working, canvasEdges);
        // 视口滚到左上资产带并高亮，别让人去右边找
        {
          const focusAssetId =
            plans[0]?.id ||
            working.find((b) => b.id.startsWith("charsheet-"))?.id ||
            working.find((b) => b.id.startsWith("sceneplate-"))?.id;
          if (focusAssetId) openManhuaFactoryCanvas(focusAssetId);
        }
        for (let i = 0; i < plans.length; i++) {
          opts?.assertCurrent?.();
          const plan = plans[i]!;
          if (ac.signal.aborted) break;
          /**
           * A：主角脸特写以同角色全身图为底图裁切放大（走 edit + refImageUrl），
           * 不再独立重画——独立两次生成连性别都能漂（陆清和曾「全身女·脸特写男」）。
           * 底图没出就跳过这张，绝不退回独立重画。
           */
          /** 重出前先抓住旧图：等下要当垫图，免得重画时身份漂走 */
          const previousBlock = working.find((b) => b.id === plan.id);
          const prevSheetUrl = String(
            working.find((b) => b.id === plan.id)?.outputUrl ||
              working.find((b) => b.id === plan.id)?.outputUrls?.[0] ||
              "",
          ).trim();
          let deriveRefUrl = "";
          if (plan.deriveFromSheetId) {
            const src = working.find((b) => b.id === plan.deriveFromSheetId);
            deriveRefUrl = String(src?.outputUrl || src?.outputUrls?.[0] || "").trim();
            if (!deriveRefUrl) {
              toast.message(`跳过 ${plan.labelZh} 的脸特写`, {
                description: "全身图还没出，脸特写要以它为底图才不会漂脸",
              });
              continue;
            }
          }
          let block = working.find((b) => b.id === plan.id);
          if (!block) {
            // 落点交给统一排版算，这里给个占位坐标即可
            block = defaultCanvasBlock("image", MANHUA_CANVAS_LAYOUT.originX, MANHUA_CANVAS_LAYOUT.originY);
            block.id = plan.id;
            block.prompt = plan.prompt;
            block.aspectRatio = "9:16";
            block.imageModel = "gpt-image-2";
            block.imageMode = deriveRefUrl ? "edit" : "generate";
            block.refImageUrl = deriveRefUrl || undefined;
            block.width = 360;
            block.height = 400;
            working = layoutManhuaEpisodeReadableChain([...working, block], episodeIndex, {
              assetCanon,
            });
            block = working.find((b) => b.id === plan.id)!;
          } else if (!(block.outputUrl || block.outputUrls?.[0]) || isRegenPlan(plan.id)) {
            // 已有图 + 指定重出 → 按新编译的提示词重跑（清掉旧产物，别让 UI 显示成已完成）
            block = {
              ...block,
              prompt: plan.prompt,
              status: "idle",
              error: undefined,
              ...(isRegenPlan(plan.id)
                ? { outputUrl: undefined, outputUrls: undefined }
                : {}),
              ...(deriveRefUrl
                ? { imageMode: "edit" as const, refImageUrl: deriveRefUrl }
                : {}),
            };
            working = working.map((b) => (b.id === plan.id ? block! : b));
          } else {
            await ingestSheetToMyLibrary(plan, block.outputUrl || block.outputUrls?.[0]);
            completedPlanIds.add(plan.id);
            continue;
          }
          setBlocks(working);
          saveCanvasState(working, canvasEdges);
          if (i === 0) openManhuaFactoryCanvas(plan.id);
          const planKindZh =
            plan.kind === "charsheet" ? "角色图" : plan.kind === "propsheet" ? "道具图" : "场景图";
          setFactoryProgress(`${planKindZh} · ${plan.labelZh}`);
          toast.message(
            `${isRegenPlan(plan.id) ? "正在重出" : "正在出"}${planKindZh}：${plan.labelZh}`,
          );
          const regenRoleForBilling =
            plan.kind === "charsheet"
              ? ("character" as const)
              : plan.kind === "propsheet"
                ? ("prop" as const)
                : ("scene" as const);
          /**
           * 重出也走画布这条「入队 + 轮询」长任务：同步接口打 GPT-Image-2 会撞网关 120s
           * 上限（实测 502），图没出还把旧图清了。旧图当垫图，避免重画时身份漂走。
           */
          let out: Partial<CanvasBlock>;
          try {
            opts?.assertCurrent?.();
            out = await runCanvasBlock(
              {...runDeps,onImageTaskCreated:opts?.onImageTaskCreated ?? runDeps.onImageTaskCreated},
              isRegenPlan(plan.id) && !deriveRefUrl && prevSheetUrl
                ? { ...block, imageMode: "edit" as const, refImageUrl: prevSheetUrl }
                : block,
              { visionImages: [], texts: [] },
            );
            opts?.assertCurrent?.();
          } catch (error) {
            // 已提交任务保留原编号；失败恢复原图，不把旧图当作新生成成功。
            if ((!opts?.isCurrent || opts.isCurrent()) && previousBlock) {
              working = working.map(b => b.id === plan.id ? previousBlock : b);
              saveCanvasState(working, canvasEdges);
              blocksRef.current = working;
              setBlocks(working);
            }
            throw error;
          }
          const regenFailed =
            isRegenPlan(plan.id) && !(out.outputUrl || out.outputUrls?.[0]) && Boolean(prevSheetUrl);
          working = working.map((b) =>
            b.id === plan.id
              ? {
                  ...b,
                  ...out,
                  // 重出没出图就把旧图放回去：用户点的是「改进这张」，不该反被清成空卡
                  ...(regenFailed
                    ? { outputUrl: prevSheetUrl, outputUrls: [] as string[] }
                    : {}),
                  status:
                    out.outputUrl || out.outputUrls?.[0] || regenFailed
                      ? ("done" as const)
                      : ("error" as const),
                  error:
                    out.outputUrl || out.outputUrls?.[0] || regenFailed
                      ? undefined
                      : "角色/场景图未返回可用地址",
                }
              : b,
          );
          if (regenFailed) {
            regenFailedIds.add(plan.id);
            toast.error(`重出失败：${plan.labelZh}`, {
              description: "已保留原图，未扣积分。可改一下描述再试一次。",
            });
          }
          setBlocks(working);
          saveCanvasState(working, canvasEdges);
          const outUrl = out.outputUrl || out.outputUrls?.[0];
          await ingestSheetToMyLibrary(plan, outUrl);
          if (outUrl) {
            completedPlanIds.add(plan.id);
            pushDebug("confirmAssetsFromScript:engine", {
              level: "ok",
              detail: `${plan.kind}:${plan.labelZh} · ${out.imageModel || "gpt-image-2"}`,
            });
            // 自动入库：出图成功 → 去名匿名进公有库（半成品被 decide 拦掉，不入库）
            const recycleRole: ManhuaAssetRecycleRole =
              plan.kind === "charsheet"
                ? "character"
                : plan.kind === "propsheet"
                  ? "prop"
                  : "scene";
            if (decideManhuaAssetRecycle({ hasImage: true }).recycle) {
              const canonProperNames = [
                ...(assetCanon?.characters ?? []).map((c) => c.nameZh),
                ...(assetCanon?.locations ?? []).map((l) => l.nameZh),
                ...(assetCanon?.props ?? []).map((p) => p.nameZh),
              ].filter(Boolean);
              const anonLabel = anonymizeManhuaLibraryLabelZh(
                plan.labelZh,
                canonProperNames,
                recycleRole,
              );
              void contributeToLibraryRef
                .current({ role: recycleRole, imageUrl: outUrl, labelZh: anonLabel })
                .catch(() => {
                  /* 入库失败不影响出图；静默 */
                });
            }
          }
        }
        /**
         * 重出扣费放在**出图之后**，按真实出图张数结算（1 张 15 / 2 张 20，超出每张 +5）。
         * 先扣后生成会在生图失败时留下一笔要退的账，退款接口一开就能被刷；没拿到图就不收，
         * 这条账最干净。补缺图不走这里（那条仍是原有计费路径）。
         */
        if (regenerateAnchorIds.length) {
          const paidPlans = plans.filter(
            (p) =>
              isRegenPlan(p.id) &&
              Boolean(
                working.find((b) => b.id === p.id)?.outputUrl ||
                  working.find((b) => b.id === p.id)?.outputUrls?.[0],
              ),
          );
          const paidTiles = paidPlans.filter((p) => !regenFailedIds.has(p.id)).length;
          if (paidTiles > 0) {
            const billRole =
              paidPlans[0]?.kind === "sceneplate"
                ? ("scene" as const)
                : paidPlans[0]?.kind === "propsheet"
                  ? ("prop" as const)
                  : ("character" as const);
            try {
              const charge = await chargeAssetRegenMutation.mutateAsync({
                role: billRole,
                tileCount: paidTiles,
                mode: "redraw",
              });
              toast.message(`重出完成 ${paidTiles} 张`, {
                description: `已扣 ${charge.creditsCharged} 积分`,
              });
            } catch (e: unknown) {
              toast.error("重出已完成，但扣费失败", {
                description: e instanceof Error ? maskMediaProviderDetails(e.message) : "请检查积分余额",
              });
            }
          }
        }
        /**
         * 段列制后 readableChain 是唯一版式出口（排版+@资产标签一体）；
         * 旧三柱大卡 layoutManhuaCanvasBlocks 退役——双版式互相覆盖正是
         * 「画布根本没变/一团乱」的根源（2026-08-11 段列化收敛）。
         */
        opts?.assertCurrent?.();
        working = layoutManhuaEpisodeReadableChain(working, episodeIndex, {
          assetCanon,
          characterSheetUrlById: collectManhuaCharacterSheetUrlById(
            working,
            assetCanon,
          ),
          propImageUrlById: collectManhuaPropImageUrlById(workingRefs, assetCanon),
        });
        setBlocks(working);
        saveCanvasState(working, canvasEdges);
        {
          const focusAssetId =
            // 增量补：镜头停在刚补的那张，别跳回第一个角色
            (isIncremental ? plans[0]?.id : "") ||
            working.find((b) => b.id.startsWith("charsheet-"))?.id ||
            working.find((b) => b.id.startsWith("sceneplate-"))?.id;
          if (focusAssetId) openManhuaFactoryCanvas(focusAssetId);
        }
        blocksRef.current = working;
        opts?.onReceipt?.({planned:plans.length,completed:completedPlanIds.size,assets:workingRefs.map(r=>({id:r.id,role:r.role,name:r.labelZh||"",has2d:Boolean(r.url)}))});
        const nextGate = evaluateManhuaAssetImageGate({
          ...gateInput,
          customRefs: workingRefs,
          assetBlocks: working.filter(
            (b) => b.id.startsWith("charsheet-") || b.id.startsWith("sceneplate-"),
          ),
        });
        if (isIncremental) {
          // 增量补不改阶段：用户只是回填缺图，不该被推进/推回
          const doneCount = completedPlanIds.size;
          toast.message(
            doneCount >= plans.length
              ? `已补齐 ${plans.length} 张`
              : `补齐 ${doneCount}/${plans.length} 张，没出的可再点一次`,
          );
          pushDebug("confirmAssetsFromScript:incremental", {
            level: doneCount >= plans.length ? "ok" : "warn",
            detail: `done=${doneCount}/${plans.length}`,
          });
        } else if (nextGate.ready) {
          setWorkflowPhase("storyboard");
          toast.message("角色图 / 场景图已齐，已按竖排对齐画布，可出关键静帧");
          pushDebug("confirmAssetsFromScript:ok", {
            level: "ok",
            detail: `plans=${plans.length}`,
          });
        } else {
          setWorkflowPhase("assets");
          toast.message(nextGate.hintZh || "资产图仍未齐，可点「确认资产并出角色/场景图」重试");
          pushDebug("confirmAssetsFromScript:partial", {
            level: "warn",
            detail: nextGate.hintZh || "not-ready",
          });
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? maskMediaProviderDetails(e.message) : "资产图生成失败";
        toast.error("角色/场景图未完成", { description: msg });
        if (!isIncremental) setWorkflowPhase("assets");
        pushDebug("confirmAssetsFromScript:error", { level: "error", detail: msg });
      } finally {
        if (!opts?.isCurrent || opts.isCurrent()) {
          setFactoryBusy(false);
          setFactoryProgress("");
          abortRef.current = null;
        }
      }
    },
    [
      blocks,
      customAssetRefs,
      edges,
      factoryAncientArchetypeIds,
      factoryArtStyleId,
      factoryBusy,
      factorySceneId,
      factoryTopic,
      projectBible?.assetCanon,
      pushDebug,
      recommendedScene?.id,
      runDeps,
      selectedCharacterIds,
      activeDirectionCanon,
      stashManhuaAssetBlocksBeforePurge,
      writerFocusEpisode,
      writerPack?.episodes,
    ],
  );

  useEffect(() => {
    confirmAssetsAutoRef.current = confirmAssetsAndPrepareImages;
  }, [confirmAssetsAndPrepareImages]);

  const runFactory = useCallback(
    async (
      untilStage: ManhuaFactoryStageKey,
      opts?: {
        forceFromStage?: ManhuaFactoryStageKey;
        /** 按集各自续跑起点；优先于 forceFromStage */
        forceFromStageByEpisode?: Partial<Record<number, ManhuaFactoryStageKey>>;
        /** 覆盖运行范围解析出的集号列表 */
        episodeIndexes?: number[];
        /** 仅重跑已铺好的指定节点（工作台单镜重出）。 */
        targetBlockIds?: string[];
        keyartShotIndex?: number;
        /** 工作台「生成片段」：只跑该镜静帧（若缺）+ 该镜成片。 */
        fragmentShotIndex?: number;
        /** 依次生成多个片段（缺片批量）。 */
        fragmentShotIndexes?: number[];
        /** true：覆盖重出本集全部关键静帧；默认只补失败/缺失 */
        overwriteKeyarts?: boolean;
        /** 已确认分镜只补缺图：跳过故事、角色和反推生成，不改写现有段表。 */
        keyartOnlyFromConfirmedShots?: boolean;
        /** 单镜重拍/编辑已预编译，ensure 不得覆盖。 */
        preservePreparedTargetBlocks?: boolean;
        /** 避免 setState 与立即运行之间竞态：本次执行直接采用这些完整节点。 */
        preparedTargetBlocks?: CanvasBlock[];
        deferVideoEditAdoption?: boolean;
        /** 质检试片要求一次提交时使用。 */
        maxRetries?: number;
        stopOnError?: boolean;
        /** 首段5秒或10秒、零自动重试的小样。 */
        pilotRun?: boolean;
        pilotDurationSec?: 5 | 10;
        /** 已有小样上的重拍/编辑不受“先批小样”入口限制。 */
        bypassPilotGate?: boolean;
      },
    ) => {
      if (factoryBusy || abortRef.current) return;
      const ac = new AbortController();
      abortRef.current = ac;
      setFactoryBusy(true);
      setFactoryProgress("准备中…");
      window.setTimeout(() => {
        document.querySelector("#manhua-live-progress-zone")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
        const canvasDetails = document.getElementById(
          "manhua-factory-canvas-details",
        ) as HTMLDetailsElement | null;
        if (canvasDetails) canvasDetails.open = true;
      }, 40);
      const runStartedAt = Date.now();
      const fragmentShotIndexes = (
        opts?.fragmentShotIndexes?.length
          ? opts.fragmentShotIndexes
          : typeof opts?.fragmentShotIndex === "number" && opts.fragmentShotIndex >= 1
            ? [opts.fragmentShotIndex]
            : []
      )
        .map((n) => Math.floor(n))
        .filter((n) => n >= 1);
      const uniqueFragmentIndexes = Array.from(new Set(fragmentShotIndexes));
      pushDebug("factoryRun:start", {
        detail: `until=${untilStage} · force=${opts?.forceFromStage || "—"} · frag=${uniqueFragmentIndexes.join(",") || "—"}`,
      });
      let workingBlocks = blocks;
      let workingEdges = edges;
      let factorySaveTimer: number | undefined;
      const flushFactorySave = () => {
        if (factorySaveTimer != null) {
          window.clearTimeout(factorySaveTimer);
          factorySaveTimer = undefined;
        }
        saveCanvasState(workingBlocks, workingEdges);
      };
      try {
        if (opts?.keyartShotIndex !== undefined &&
          (untilStage !== "keyart" || opts.episodeIndexes?.length !== 1 || !Number.isInteger(opts.keyartShotIndex) || opts.keyartShotIndex < 1)) {
          throw new Error("当前镜目标无效，本次未提交");
        }
        if (opts?.keyartShotIndex !== undefined) {
          prepareManhuaKeyartShotTarget(blocks, edges, opts.episodeIndexes![0]!, opts.keyartShotIndex, undefined, opts.targetBlockIds?.[0]);
        }
        // 已有原片编辑不需要铺故事/资产，也不能改动其他节点或补生成静帧。
        const preparedEditOnly = untilStage === "clip" &&
          opts?.episodeIndexes?.length === 1 && uniqueFragmentIndexes.length === 1 &&
          isPreparedManhuaVideoEditRun({
            episodeIndex: opts.episodeIndexes[0]!,
            fragmentShotIndex: uniqueFragmentIndexes[0],
            targetBlockIds: opts.targetBlockIds,
            preparedTargetBlocks: opts.preparedTargetBlocks,
            preservePreparedTargetBlocks: opts.preservePreparedTargetBlocks,
          }) && blocks.filter((block) => block.id === opts.targetBlockIds?.[0]).length === 1;
        if (
          opts?.preservePreparedTargetBlocks &&
          opts.preparedTargetBlocks?.some((block) => block.seedance25WorkMode === "video_edit") &&
          !preparedEditOnly
        ) {
          throw new Error("视频编辑目标或集段不匹配，请重新选择一个已有片段；本次未提交");
        }
        const preserveConfirmedShots = opts?.keyartOnlyFromConfirmedShots === true;
        const spawned = preparedEditOnly || preserveConfirmedShots || opts?.keyartShotIndex !== undefined ? { blocks, edges } : ensureStudioSpawned(factoryTopic);
        const cleanedGraph = preparedEditOnly || preserveConfirmedShots || opts?.keyartShotIndex !== undefined
          ? spawned
          : sanitizeManhuaRecapUpstreamLinks(spawned.blocks, spawned.edges);
        workingBlocks = cleanedGraph.blocks;
        workingEdges = cleanedGraph.edges;
        if (opts?.preparedTargetBlocks?.length) {
          const preparedById = new Map(
            opts.preparedTargetBlocks
              .filter((block) => !preparedEditOnly || block.id === opts.targetBlockIds?.[0])
              .map((block) => [block.id, block] as const),
          );
          workingBlocks = workingBlocks.map((block) => preparedById.get(block.id) || block);
          setBlocks(workingBlocks);
          saveCanvasState(workingBlocks, workingEdges);
        }
        if (
          !preparedEditOnly && !preserveConfirmedShots && (cleanedGraph.edges.length !== spawned.edges.length ||
          spawned.blocks.some(
            (b) => b.id.startsWith("story-") && Boolean(b.parentId?.startsWith("recap_card-")),
          ))
        ) {
          setBlocks(workingBlocks);
          setEdges(workingEdges);
          saveCanvasState(workingBlocks, workingEdges);
        }
        const episodeIndexes = opts?.episodeIndexes?.length
          ? opts.episodeIndexes
          : resolveRunEpisodeIndexes(workingBlocks);
        if (untilStage === "clip" && !opts?.bypassPilotGate) {
          const pilotIndexes = opts?.pilotRun ? [1] : uniqueFragmentIndexes;
          for (const episodeIndex of episodeIndexes) {
            await pilotReview.authorize({
              episodeIndex,
              videoModel: resolveManhuaEpisodeClipVideoModel(
                workingBlocks,
                episodeIndex,
                explicitWriterVideoModel || undefined,
              ),
              segmentIndex: pilotIndexes.length === 1 ? pilotIndexes[0]! : 1,
              durationSec: opts?.pilotRun ? (opts.pilotDurationSec ?? MANHUA_PILOT_DURATION_SEC) : 15,
              pilotRun: opts?.pilotRun === true,
            });
          }
        }
        pushDebug("factoryRun:episodes", {
          detail: `eps=[${episodeIndexes.join(",")}] · chars=${selectedCharacterIds.join(",") || "—"} · path=${selectedPathRecipeIds.join(",") || "—"} · action=${selectedActionRecipeIds.join(",") || "—"}`,
        });

        /** A：出静帧/成片前强制资产门禁 + 注入人物/场景/画风（含重出） */
        const needsAssetLock = !preparedEditOnly && (untilStage === "keyart" || untilStage === "clip");
        if (needsAssetLock) {
          const sceneId =
            projectBible?.assetCanon?.episodeMainSceneId[writerFocusEpisode] ||
            factorySceneId ||
            recommendedScene?.id ||
            "";
          const gate = evaluateManhuaAssetImageGate({
            characterIds: selectedCharacterIds,
            ancientArchetypeIds: factoryAncientArchetypeIds,
            sceneId,
            artStyleId: factoryArtStyleId,
            customRefs: consumableCustomAssetRefs,
            assetCanon: projectBible?.assetCanon,
            episodeIndex: writerFocusEpisode,
            assetBlocks: workingBlocks.filter(
              (b) => b.id.startsWith("charsheet-") || b.id.startsWith("sceneplate-"),
            ),
          });
          if (!gate.ready) {
            pushDebug("factoryRun:assetGate", {
              level: "warn",
              detail: gate.hintZh || "assets not ready",
            });
            toast.message(gate.hintZh || "请先锁定本集角色设定卡与场景设定图", {
              description: "库内示意封面不算；可自传勾选人物+场景替代。",
            });
            setWorkflowPhase("assets");
            setManhuaAssetDrawer(!gate.castLocked ? "characters" : "assets");
            setFactoryBusy(false);
            setFactoryProgress("");
            return;
          }
          if (!preserveConfirmedShots) workingBlocks = applyFactoryPrefsToBlocks(workingBlocks, {
            directionCanon: activeDirectionCanon,
            craftShotIds: selectedCraftShotIds,            pathCameraRecipeIds: selectedPathRecipeIds,
            narrativeLightingIds: selectedNarrativeLightingIds,
            maleHairstyleIds: selectedMaleHairstyleIds,
            maleMicroExpressionIds: selectedMaleMicroIds,
            promoCoverLayoutIds: selectedPromoLayoutIds,
            actionCameraRecipeIds: selectedActionRecipeIds,
            cineVocabIds: selectedCineVocabIds,
            cineVocabLocale: factoryCineVocabLocale,
            wardrobePropContinuityIds: selectedWardrobeIds,
            sceneId,
            propIds: factoryPropIds,
            genreId: factoryGenreId || undefined,
            characterIds: selectedCharacterIds,
            ancientArchetypeIds: factoryAncientArchetypeIds,
            identityLockZh: factoryIdentityLockZh || castBundle.identityLockZh,
            artStyleId: factoryArtStyleId,
            videoReverseOutputMode: factoryReverseMode,
            customRefs: consumableCustomAssetRefs,
            assetCanon: projectBible?.assetCanon,
          });
          if (!preserveConfirmedShots && opts?.keyartShotIndex === undefined) {
            setBlocks(workingBlocks);
            saveCanvasState(workingBlocks, workingEdges);
          }
        }

        const fragmentLabel = uniqueFragmentIndexes.length
          ? uniqueFragmentIndexes.map((n) => String(n).padStart(2, "0")).join("、")
          : "";
        toast.message(
          preparedEditOnly
            ? `编辑片段 ${fragmentLabel}（第 ${episodeIndexes.join("、")} 集）`
            : fragmentLabel
            ? `生成片段 ${fragmentLabel}（第 ${episodeIndexes.join("、")} 集）`
            : opts?.keyartShotIndex !== undefined
              ? `第 ${episodeIndexes[0]} 集 · 生成第 ${opts.keyartShotIndex} 镜静帧（仅当前镜）`
            : untilStage === "reverse"
              ? `漫剧工厂：故事→角色→节拍→反推（第 ${episodeIndexes.join("、")} 集）`
              : untilStage === "keyart"
                ? `一次生成本集全部分镜静帧（第 ${episodeIndexes.join("、")} 集）`
                : `漫剧工厂：全部分镜静帧 + 成片（第 ${episodeIndexes.join("、")} 集）`,
        );
        let completed = 0;
        let skipped = 0;
        let lastError: { id: string; message: string } | null = null;
        const fragmentPasses = uniqueFragmentIndexes.length
          ? uniqueFragmentIndexes
          : [undefined as number | undefined];
        outer: for (const episodeIndex of episodeIndexes) {
          for (const fragmentShotIndex of fragmentPasses) {
            if (ac.signal.aborted) break outer;
            const fragmentPad =
              typeof fragmentShotIndex === "number"
                ? String(fragmentShotIndex).padStart(2, "0")
                : "";
            setFactoryProgress(
              fragmentPad
                ? `第${episodeIndex}集 · 片段 ${fragmentPad}`
                : `第${episodeIndex}集 · 准备…`,
            );
            const forceFromStage =
              opts?.forceFromStageByEpisode?.[episodeIndex] ?? opts?.forceFromStage;
            let effectiveTargetBlockIds = opts?.targetBlockIds;
            const episodeBody =
              writerPack?.episodes.find((episode) => episode.index === episodeIndex)?.body ||
              "";
            const episodeSegmentPlan =
              parseManhuaEpisodeSegmentPlanFromMarkdown(episodeBody);
            // 审阅、10 秒试片、单段、整集、失败续跑共用同一份真实编译上下文。
            // 以前只有工作台审阅传了资产/造型/可拍表，runFactory 会再次 ensure 后把它们冲掉。
            const ensureOptions = {
              // 段成片提示词吃「本段戏核」：生产者在剧本页折叠区，这里是唯一的喂入口
              storyEmotionLineByEpisodeSegment,
              directionCanon: activeDirectionCanon,
              assetCanon: projectBible?.assetCanon,
              characterSheetUrlById: collectManhuaCharacterSheetUrlById(
                workingBlocks,
                projectBible?.assetCanon,
              ),
              propImageUrlById: collectManhuaPropImageUrlById(
                customAssetRefs,
                projectBible?.assetCanon,
              ),
              customRefs: consumableCustomAssetRefs,
              segmentPlan: !writerPack?.episodes.find(e=>e.index===episodeIndex)?.storyboardNeedsReview && episodeSegmentPlan.segments.length
                ? episodeSegmentPlan
                : null,
              characterLookSets,
              lookRefs: customAssetRefs,
              segmentLookBindings,
              directorBoardUrlByEpisode,
              directorBoardUrlByEpisodeSegment,
              directorBoardMotionOverlayByEpisodeSegment:
                directorBoardMotionOverlayBySegment,
              videoModel:
                explicitWriterVideoModel || undefined,
              // 本集容量模式：block_when_over 超容量时 ensure 抛错，整次生成在扣费前停下
              segmentCapacityMode: getManhuaSegmentCapacityMode(
                segmentCapacityModeByEpisode,
                episodeIndex,
              ),
              lengthTierId: writerLengthTierId,
            };
            // 改引擎/改每段镜数/改原稿后段表重排：已出片的段会被停放并按新段表重出重扣费，
            // 必须在扣费前让用户点头，不能静默烧一遍。
            const archiveOnResegment = countManhuaRenderedClipsToArchiveOnResegment(
              workingBlocks,
              episodeIndex,
              explicitWriterVideoModel || undefined,
            );
            if (
              archiveOnResegment > 0 &&
              !window.confirm(
                `第${episodeIndex}集有 ${archiveOnResegment} 段已出片的成片与当前分段不一致（改引擎/改镜后段表重排）。继续会把它们停放到历史，并按新段表重新出片、重新扣费；取消则本次不生成。继续？`,
              )
            ) {
              throw new Error(`已取消：第${episodeIndex}集段表重排未确认，未扣费`);
            }
            if (opts?.pilotRun) {
              const prepared = ensureManhuaFragmentClips(
                workingBlocks,
                workingEdges,
                episodeIndex,
                ensureOptions,
              );
              workingBlocks = prepared.blocks;
              workingEdges = prepared.edges;
              const pilotClip = workingBlocks.find(
                (block) =>
                  block.id.startsWith("clip-") &&
                  (getBlockEpisodeIndex(block) ?? 1) === episodeIndex &&
                  resolveClipLocalSegmentIndex(block.id, block.prompt, episodeIndex) === 1,
              );
              if (!pilotClip) throw new Error("首段成片节点未就绪，请先铺好分镜提示词");
              // 这里只验证秒轴；执行器裁本次请求，不能把试片短稿写回正片节点。
              compileManhuaPilotPrompt(pilotClip.prompt, opts.pilotDurationSec);
              effectiveTargetBlockIds = [pilotClip.id];
              setBlocks(workingBlocks);
              setEdges(workingEdges);
              saveCanvasState(workingBlocks, workingEdges);
            }
            // 各段按本段已确认参考和原声独立生成；前段成片、尾帧及链深度不再拦截提交。
            // 已有接力素材仍由流水线按用户偏好使用，不要求前段先完成。
            if (opts?.keyartShotIndex !== undefined) {
              const prepared = prepareManhuaKeyartShotTarget(workingBlocks, workingEdges, episodeIndex, opts.keyartShotIndex, ensureOptions, opts.targetBlockIds?.[0]);
              const target = prepared.blocks.find((block) => block.id === prepared.targetBlockId)!;
              // 偏好注入可用于编译当前镜，但不改写同集其他镜或其他集。
              workingBlocks = blocks.some((block) => block.id === target.id)
                ? blocks.map((block) => block.id === target.id ? target : block)
                : [...blocks, target];
              const ids = new Set(workingBlocks.map((block) => block.id));
              workingEdges = prepared.edges.filter((edge) => ids.has(edge.fromId) && ids.has(edge.toId));
              effectiveTargetBlockIds = [target.id];
              setBlocks(workingBlocks);
              setEdges(workingEdges);
              saveCanvasState(workingBlocks, workingEdges);
            }
            const keyartExpectedTotal = countExpectedManhuaKeyartShots(
              workingBlocks,
              episodeIndex,
              explicitWriterVideoModel || undefined,
            );
            const keyartProgressZh = () => {
              const counts = countManhuaKeyartProgress(
                // 只数这一轮真会跑的静帧：改选引擎后残留的旧节点若也计入，
                // 分母会被顶回 18、永远显示 12/18，与推进板和队列各说各话
                queuedManhuaKeyartBlocks(
                  workingBlocks,
                  episodeIndex,
                  explicitWriterVideoModel || undefined,
                ),
                episodeIndex,
                getBlockEpisodeIndex,
                keyartExpectedTotal,
              );
              return {
                counts,
                text: formatManhuaKeyartProgressZh(counts, episodeIndex),
              };
            };
            if (untilStage === "reverse") {
              const next = await runManhuaEpisodeStoryboard({
                graph: { blocks: workingBlocks, edges: workingEdges }, episode: episodeIndex,
                body: splitManhuaEpisodeStoryText(episodeBody).story, question: "按本集已确认剧情和对白生成完整分镜，保留原文含义与台词。",
                deps: runDeps, ensureOptions, signal: ac.signal,
              });
              if (!saveCanvasState(next.blocks, next.edges)) throw new Error("完整分镜保存失败，未采用新分镜");
              workingBlocks = next.blocks; workingEdges = next.edges;
              setBlocks(workingBlocks); setEdges(workingEdges); completed += 1;
              continue;
            }
            const result = await runManhuaDramaFactoryPipeline({
              deps: runDeps,
              blocks: workingBlocks,
              edges: workingEdges,
              untilStage,
              episodeIndex,
              forceFromStage,
              targetBlockIds: effectiveTargetBlockIds,
              keyartShotIndex: opts?.keyartShotIndex,
              fragmentShotIndex,
              shotContinuity,
              skipDone: true,
              overwriteKeyarts: opts?.overwriteKeyarts === true,
              keyartOnlyFromConfirmedShots: opts?.keyartOnlyFromConfirmedShots === true,
              preservePreparedTargetBlocks:
                opts?.pilotRun || opts?.preservePreparedTargetBlocks === true,
              ensureOptions,
              deferVideoEditAdoption: opts?.deferVideoEditAdoption,
              maxRetries: opts?.pilotRun ? 0 : opts?.maxRetries,
              stopOnError: opts?.pilotRun ? true : opts?.stopOnError,
              pilotRun: opts?.pilotRun === true,
              pilotDurationSec: opts?.pilotDurationSec,
              // 单段、批量、重跑都从这里下发。currentScope 按**当前**账号/项目/节点现算，
              // 不从确认记录里读回来——那样等于自己和自己比。
              resolveOutboundGate: (blockId) => ({
                currentScope: manhuaOutboundScope(blockId),
                confirmation: outboundConfirmationsRef.current[blockId],
                confirmOnGenerate: true,
              }),
              signal: ac.signal,
              onBlocksChange: (next) => {
                workingBlocks = next;
                // 出一张立刻上屏；存盘防抖，避免每张都同步写 localStorage 卡顿
                flushSync(() => {
                  setBlocks(next);
                });
                if (factorySaveTimer != null) window.clearTimeout(factorySaveTimer);
                factorySaveTimer = window.setTimeout(() => {
                  factorySaveTimer = undefined;
                  setEdges((eds) => {
                    workingEdges = eds;
                    saveCanvasState(next, eds);
                    return eds;
                  });
                }, 450);
              },
              onStageStart: (id, index, total, label) => {
                if (stageStartedAtRef.current != null) {
                  pushDebug("factoryStage:donePrev", {
                    level: "ok",
                    ms: Date.now() - stageStartedAtRef.current,
                  });
                }
                stageStartedAtRef.current = Date.now();
                const stageBlock = workingBlocks.find((b) => b.id === id);
                const videoModel =
                  stageBlock?.kind === "video"
                    ? String(stageBlock.videoModel || "seedance-2.0-fast")
                    : "—";
                const stillRefs =
                  stageBlock?.kind === "video"
                    ? [
                        stageBlock.refImageUrl,
                        ...(stageBlock.editFusionUrls || []),
                      ].filter(Boolean).length
                    : 0;
                // 关键静帧：只显示「已成功出图张数」，绝不用流水线 16/17 冒充进度
                if (label === MANHUA_FACTORY_STAGE_LABEL_ZH.keyart || id.startsWith("keyart-")) {
                  const { counts, text } = keyartProgressZh();
                  setFactoryProgress(text);
                  pushDebug("factoryStage:start", {
                    detail: `ep${episodeIndex} · keyart done=${counts.done}/${counts.total} fail=${counts.failed} · batch=${index + 1}/${total} · id=${id}`,
                  });
                  return;
                }
                setFactoryProgress(
                  fragmentPad
                    ? `第${episodeIndex}集 · 第${fragmentPad}段 · ${index + 1}/${total} · ${label}`
                    : `第${episodeIndex}集 · ${index + 1}/${total} · ${label}`,
                );
                pushDebug("factoryStage:start", {
                  detail: `ep${episodeIndex} · seg=${fragmentPad || "—"} · ${index + 1}/${total} · ${label} · videoModel=${videoModel} · stillRefs=${stillRefs} · id=${id}`,
                });
                toast.message(`第${episodeIndex}集 ${index + 1}/${total}`, {
                  description:
                    videoModel !== "—"
                      ? `${label} · ${videoModel}`
                      : label,
                });
              },
              onStageDone: (id, _index, _total, label) => {
                if (label === MANHUA_FACTORY_STAGE_LABEL_ZH.keyart || id.startsWith("keyart-")) {
                  setFactoryProgress(keyartProgressZh().text);
                  return;
                }
                setFactoryProgress(opts?.pilotRun ? `第${episodeIndex}集 · 试片已生成，待审阅` : `第${episodeIndex}集 · 已完成 · ${label}`);
              },
              onStageError: (id, label, message) => {
                if (label === MANHUA_FACTORY_STAGE_LABEL_ZH.keyart || id.startsWith("keyart-")) {
                  setFactoryProgress(keyartProgressZh().text);
                  pushDebug("factoryStage:error", {
                    level: "warn",
                    detail: `ep${episodeIndex} · ${id} · ${message.slice(0, 160)}`,
                  });
                  return;
                }
                setFactoryProgress(`第${episodeIndex}集 · ${label}失败`);
              },
              onStageSkip: (_id, label) => {
                if (label === MANHUA_FACTORY_STAGE_LABEL_ZH.keyart) {
                  setFactoryProgress(keyartProgressZh().text);
                } else {
                  setFactoryProgress(`第${episodeIndex}集 · 跳过已完成 · ${label}`);
                }
                pushDebug("factoryStage:skip", {
                  level: "warn",
                  detail: `ep${episodeIndex} · ${label}`,
                });
              },
              onStageRetry: (_id, label, attempt, message) => {
                if (label === MANHUA_FACTORY_STAGE_LABEL_ZH.keyart) {
                  setFactoryProgress(`${keyartProgressZh().text} · 重试 ${attempt}`);
                } else {
                  setFactoryProgress(`第${episodeIndex}集 · 重试 ${attempt} · ${label}`);
                }
                pushDebug("factoryStage:retry", {
                  level: "warn",
                  detail: `ep${episodeIndex} · ${label} · attempt=${attempt} · ${message.slice(0, 160)}`,
                });
                toast.message(`瞬时失败，自动重试 ${attempt}`, {
                  description: `${label}：${formatManhuaFactoryUserError(message).slice(0, 120)}`,
                });
              },
            });
            workingBlocks = result.blocks;
            if (opts?.pilotRun) pilotReview.refresh();
            completed += result.completedIds.length;
            skipped += result.skippedIds.length;
            if (stageStartedAtRef.current != null) {
              pushDebug("factoryStage:donePrev", {
                level: "ok",
                ms: Date.now() - stageStartedAtRef.current,
              });
              stageStartedAtRef.current = null;
            }
            // 单镜/单片段失败不拦后续镜——继续出齐本集分镜；但必须立刻用人话提示（不靠 debug）
            if (result.errors.length) {
              lastError = result.errors[0]!;
              const rawDetail = result.errors
                .map((e) => `${e.id}:${maskMediaProviderDetails(e.message)}`)
                .join(" · ");
              pushDebug("factoryRun:shotError", {
                level: "warn",
                detail: rawDetail.slice(0, 280),
              });
              const stageZh = manhuaFactoryStageLabelFromBlockId(lastError.id);
              const friendly = formatManhuaFactoryUserError(lastError.message);
              const failN = result.errors.length;
              const keyartFail =
                failN > 1 && result.errors.every((e) => e.id.startsWith("keyart-"));
              toast.error(
                keyartFail ? `关键静帧 ${failN} 张未出成` : `${stageZh}未完成`,
                {
                  description: friendly,
                },
              );
            }
          }
        }
        const userStopped =
          ac.signal.aborted || lastError?.message === "已取消";
        if (userStopped) {
          pushDebug("factoryRun:aborted", {
            level: "warn",
            ms: Date.now() - runStartedAt,
            detail: `completed=${completed} skipped=${skipped}`,
          });
          toast.message(
            `已中断生成（完成 ${completed}` +
              (skipped ? `、跳过 ${skipped}` : "") +
              "）",
            { description: "已完成片段保留；可改资产/画风后继续测，不必重跑整条。" },
          );
        } else if (lastError && completed === 0) {
          const errStage = stageKeyFromBlockId(lastError.id);
          const stageZh =
            (errStage && MANHUA_FACTORY_STAGE_LABEL_ZH[errStage]) ||
            manhuaFactoryStageLabelFromBlockId(lastError.id);
          const friendly = formatManhuaFactoryUserError(lastError.message || "");
          pushDebug("factoryRun:error", {
            level: "error",
            ms: Date.now() - runStartedAt,
            detail: `${errStage || "unknown"} · ${lastError.message || ""}`,
          });
          toast.error(`${stageZh}失败`, { description: friendly });
        } else if (lastError) {
          const friendly = formatManhuaFactoryUserError(lastError.message);
          pushDebug("factoryRun:partial", {
            level: "warn",
            ms: Date.now() - runStartedAt,
            detail: `completed=${completed} skipped=${skipped} · ${lastError.message}`,
          });
          toast.message(
            `已跑完可跑节点：新跑 ${completed}` + (skipped ? ` · 跳过 ${skipped}` : ""),
            {
              description: `部分未完成：${friendly}。可单独重出失败步骤。`,
            },
          );
        } else if (completed === 0 && skipped === 0) {
          pushDebug("factoryRun:empty", { level: "warn", detail: "no-submitted-or-completed-stage" });
          toast.error("本次没有提交生成任务", { description: "没有可执行的节点，请检查本段生成范围；本次未新跑视频。" });
        } else {
          pushDebug("factoryRun:ok", {
            level: "ok",
            ms: Date.now() - runStartedAt,
            detail: `completed=${completed} skipped=${skipped}`,
          });
          toast.success(opts?.pilotRun ? "试片已生成，请审阅；正片保持不变" : `本次生成完成：新跑 ${completed}` + (skipped ? ` · 跳过 ${skipped}` : ""));
        }
        setFactoryProgress("");
      } catch (e: unknown) {
        const msg = e instanceof Error ? maskMediaProviderDetails(e.message) : "漫剧工厂失败";
        const userStopped = ac.signal.aborted || msg === "已取消";
        pushDebug(userStopped ? "factoryRun:aborted" : "factoryRun:exception", {
          level: userStopped ? "warn" : "error",
          ms: Date.now() - runStartedAt,
          detail: msg,
        });
        if (userStopped) {
          toast.message("已中断生成", {
            description: "已完成片段保留；可改设定后继续测。",
          });
        } else {
          toast.error("生成失败", {
            description: formatManhuaFactoryUserError(msg),
          });
        }
        setFactoryProgress("");
      } finally {
        flushFactorySave();
        abortRef.current = null;
        stageStartedAtRef.current = null;
        setFactoryBusy(false);
      }
    },
    [
      blocks,
      edges,
      ensureStudioSpawned,
      factoryBusy,
      factoryTopic,
      factorySceneId,
      factoryAncientArchetypeIds,
      factoryArtStyleId,
      factoryPropIds,
      factoryGenreId,
      factoryIdentityLockZh,
      factoryReverseMode,
      customAssetRefs,
      consumableCustomAssetRefs,
      recommendedScene?.id,
      castBundle.identityLockZh,
      projectBible?.assetCanon,
      writerFocusEpisode,
      runDeps,
      resolveRunEpisodeIndexes,
      pushDebug,
      selectedCharacterIds,
      selectedCraftShotIds,      selectedPathRecipeIds,
      selectedNarrativeLightingIds,
      selectedMaleHairstyleIds,
      selectedMaleMicroIds,
      selectedPromoLayoutIds,
      selectedActionRecipeIds,
      selectedCineVocabIds,
      factoryCineVocabLocale,
      selectedWardrobeIds,
      shotContinuity,
      chainIgnoreByScene,
      confirmAssetsAndPrepareImages,
      pilotReview.authorize,
      pilotReview.refresh,
      directorBoardUrlByEpisode,
      directorBoardUrlByEpisodeSegment,
      directorBoardMotionOverlayBySegment,
      storyEmotionLineByEpisodeSegment,
      activeDirectionCanon,
      explicitWriterVideoModel,
      writerVideoModel,
      segmentCapacityModeByEpisode,
      // 审查 P1-2 点名漏掉的一项。它现在读 ref、依赖为空，本身稳定；
      // 列进来是为了别再出现「闭包里少一项就拿到旧上下文」这类问题。
      manhuaOutboundScope,
    ],
  );

  const handleRetakeClip = useCallback(
    (clipBlockId: string, variable: ManhuaRetakeVariable, runOptions?: { maxRetries: number; stopOnError: boolean }) => {
      if (factoryBusy) {
        toast.message("请等待当前生成结束");
        return;
      }
      const hit = blocks.find((b) => b.id === clipBlockId);
      if (!hit) {
        toast.message("找不到成片节点");
        return;
      }
      if (hit.manhuaGenerationHold) { toast.message("本段保留，不重拍"); return; }
      const episodeIndex = getBlockEpisodeIndex(hit) ?? writerFocusEpisode;
      const localFrag = resolveClipLocalSegmentIndex(hit.id, hit.prompt, episodeIndex);
      const attempt = Math.max(1, Math.floor((hit.manhuaRetake?.attempt || 0) + 1));
      const retakeBase = clearManhuaVideoEditOperation(hit);
      const retakeVideoModel = resolveManhuaEpisodeClipVideoModel(
        blocks,
        episodeIndex,
        explicitWriterVideoModel || undefined,
      );
      if (!isCanvasProductVideoModel(retakeVideoModel)) {
        toast.error("请先选择可用的成片引擎");
        return;
      }
      const preparedBlock: CanvasBlock = {
        ...retakeBase,
        videoModel: retakeVideoModel,
        prompt: patchPromptForRetakeVariable(retakeBase.prompt, variable, attempt),
        status: "idle",
        error: undefined,
        manhuaClipQuality: undefined,
        outputUrl: undefined,
        outputUrls: mergeManhuaMediaVersions(
          [],
          [hit.outputUrl, ...(hit.outputUrls || [])],
        ),
        lastFrameUrl: undefined,
        manhuaRetake: { variable, attempt, maxAttempts: 3 },
      };
      setBlocks((prev) => {
        const next = prev.map((b) => (b.id === clipBlockId ? preparedBlock : b));
        setEdges((eds) => {
          saveCanvasState(next, eds);
          return eds;
        });
        return next;
      });
      toast.message("按建议单变量重拍", { description: "只改一项，正在重出片段…" });
      setFactoryRunScope("focus");
      ensureStudioSpawned(factoryTopic);
      void runFactory("clip", {
        forceFromStage: "clip",
        episodeIndexes: [episodeIndex],
        fragmentShotIndexes: [localFrag],
        targetBlockIds: [clipBlockId],
        preservePreparedTargetBlocks: true,
        preparedTargetBlocks: [preparedBlock],
        bypassPilotGate: true,
        ...runOptions,
      });
    },
    [
      factoryBusy,
      blocks,
      writerFocusEpisode,
      factoryTopic,
      ensureStudioSpawned,
      runFactory,
      explicitWriterVideoModel,
      writerVideoModel,
    ],
  );

  const handleVideoEditClip = useCallback(
    async (clipBlockId: string, instructionZh: string) => {
      if (factoryBusy) {
        toast.message("请等待当前生成结束");
        return "未提交，请查看工作区提示。";
      }
      const hit = blocksRef.current.find((block) => block.id === clipBlockId);
      const displayUrl = String(hit?.outputUrl || hit?.outputUrls?.[0] || "").trim();
      let sourceUrl = resolveUrlForCloudSync(displayUrl) || displayUrl;
      const instruction = String(instructionZh || "").replace(/\s+/g, " ").trim().slice(0, 240);
      if (!canUseSeedance25) {
        toast.error("当前账号未开放高级视频编辑");
        return "未提交，请查看工作区提示。";
      }
      if (!hit || !isAdvisorMediaSourceUrl(sourceUrl)) {
        toast.error("没有可编辑的原片");
        return "未提交，请查看工作区提示。";
      }
      if (hit.status === "running" || hit.videoTaskStatus === "queued" || hit.videoTaskStatus === "running") {
        toast.message("原视频任务仍在处理，请查询原任务，不重复提交编辑");
        return "原视频任务未结束，未重新提交。";
      }
      if (hit.manhuaGenerationHold) { toast.message("本段保留，不编辑原片"); return "本段保留，未提交。"; }
      if (!instruction) {
        toast.message("请先写清要改的画面");
        return "未提交，请查看工作区提示。";
      }
      if (!window.confirm("将生成一个局部编辑版；原片会保留，可随时切回。继续？")) {
        return "未提交，请查看工作区提示。";
      }
      try { sourceUrl = await resolveAdvisorMediaReferenceUrl(sourceUrl); }
      catch (error) { toast.error(error instanceof Error ? error.message : "原片读取失败，未提交"); return "原片读取失败，未提交视频编辑。"; }
      const latest = blocksRef.current.find(block => block.id === clipBlockId);
      if (latest !== hit) return "原片已变化，请重新检查后再编辑，未提交。";
      const episodeIndex = getBlockEpisodeIndex(hit) ?? writerFocusEpisode;
      const localFrag = resolveClipLocalSegmentIndex(hit.id, hit.prompt, episodeIndex);
      const preparedBlock: CanvasBlock = {
        ...hit,
        prompt: applyManhuaVideoEditInstruction(hit.prompt, instruction),
        videoModel: "seedance-2.5",
        seedance25WorkMode: "video_edit",
        refVideoUrl: sourceUrl,
        seedance25RefVideoUrls: [sourceUrl],
        status: "idle",
        error: undefined,
        // 新编辑成功前保留当前原片、质检和尾帧；预检失败也不能先清掉成品。
        outputUrls: mergeManhuaMediaVersions(
          [],
          [sourceUrl, ...(hit.outputUrls || [])],
        ),
      };
      const next = blocksRef.current.map(block => block.id === clipBlockId ? preparedBlock : block);
      if (!saveCanvasState(next, edges)) {
        toast.error("画布保存失败，原片保留，未提交视频编辑");
        return "画布保存失败，未提交视频编辑。";
      }
      blocksRef.current = next;
      setBlocks(next);
      toast.message("正在准备局部视频编辑", {
        description: "原片保留在版本历史；编辑结果回来后会重新质检。",
      });
      setFactoryRunScope("focus");
      void runFactory("clip", {
        forceFromStage: "clip",
        episodeIndexes: [episodeIndex],
        fragmentShotIndexes: [localFrag],
        targetBlockIds: [clipBlockId],
        preservePreparedTargetBlocks: true,
        preparedTargetBlocks: [preparedBlock],
        deferVideoEditAdoption: true,
        bypassPilotGate: true,
      });
      return "已进入视频编辑预检；请完成发送内容与费用确认。任务进度请查看原成片节点，尚未生成完成。";
    },
    [
      factoryBusy,
      edges,
      writerFocusEpisode,
      runFactory,
      canUseSeedance25,
    ],
  );

  const advisorMediaSourceList = (): AdvisorMediaSource[] => blocksRef.current.flatMap(b => {
    const displayUrl = String(b.outputUrl || b.outputUrls?.[0] || (b.kind === "image" ? b.refImageUrl : "") || "");
    const url = resolveUrlForCloudSync(displayUrl) || displayUrl;
    if (b.archivedFromPreviousScript || !["image", "video"].includes(b.kind) || !isAdvisorMediaSourceUrl(url)) return [];
    return [{ blockId: b.id, kind: b.kind as "image" | "video", url,
      label: `第${getBlockEpisodeIndex(b) ?? writerFocusEpisode}集 · ${b.kind === "image" ? "图片" : "视频"} · ${b.id}`,
      revision: JSON.stringify({ scope: manhuaOutboundScope(b.id), prompt: b.prompt, aspectRatio: b.aspectRatio }),
      aspectRatio: b.aspectRatio === "16:9" ? "16:9" : "9:16" }];
  });
  const validateAdvisorMediaEdit = (plan: AdvisorMediaPlan) => {
    if (!user?.id || factoryBusy || writerBusy || cloudConflict) throw new Error("工作区忙或有云端冲突，请稍后处理素材修改");
    assertAdvisorMediaSource(plan, advisorMediaSourceList());
    const b = blocksRef.current.find(b => b.id === plan.blockId);
    if (!b || b.status === "running" || b.videoTaskStatus === "queued" || b.manhuaGenerationHold) throw new Error("素材正在处理或已锁定，未提交修改");
  };

  // ── 段级参考（白模站位 / 预混母轨）与外部成片登记：0908 自由画布验证过的工艺接进工厂 ──
  const [segmentRefBusyId, setSegmentRefBusyId] = useState<string | null>(null);
  const segmentReferenceUploadLocked = useRef(false);
  /** 段参考上传进度 0–1；null = 不在传 */
  const [segmentRefProgress, setSegmentRefProgress] = useState<number | null>(null);
  const patchClipBlockPersist = useCallback(
    (clipBlockId: string, patch: (block: CanvasBlock) => CanvasBlock) => {
      setBlocks((prev) => {
        const next = prev.map((b) => (b.id === clipBlockId ? patch(b) : b));
        setEdges((eds) => {
          saveCanvasState(next, eds);
          return eds;
        });
        return next;
      });
    },
    [],
  );
  const handleSegmentReferenceUpload = useCallback(
    async (clipBlockId: string, slot: ManhuaSegmentReferenceSlot, file: File) => {
      if (factoryBusy) {
        toast.message("请等待当前生成结束");
        return;
      }
      const planned = /^clip-e(\d{2})-g(\d{2})-planned$/.exec(clipBlockId);
      if (!planned && !blocksRef.current.some((b) => b.id === clipBlockId)) {
        toast.message("找不到成片节点");
        return;
      }
      if (planned && (slot !== "registered" || !writerConfirmed || Number(planned[1]) !== writerFocusEpisode)) {
        toast.error("当前剧本或登记段已变化，请回工作台重新选择");
        return;
      }
      const kindError = manhuaSegmentReferenceKindError(slot, inferCanvasAssetKind(file));
      if (kindError) {
        toast.error(kindError);
        return;
      }
      if (segmentRefBusyId || segmentReferenceUploadLocked.current) {
        toast.message("上一段参考还在上传，稍等再传");
        return;
      }
      segmentReferenceUploadLocked.current = true;
      setSegmentRefBusyId(clipBlockId);
      setSegmentRefProgress(0);
      try {
        const plannedSegment = planned
          ? groupShotsIntoSegments(resolveShotsForEpisodeKeyarts(blocksRef.current, writerFocusEpisode), {
              videoModel: activePilotVideoModel,
            }).find((segment) => segment.index === Number(planned[2]))
          : undefined;
        if (planned && !plannedSegment) throw new Error("当前原稿找不到此段，请重新打开工作台");
        const plannedRevision = plannedSegment
          ? buildManhuaAutoSegmentBinding(writerFocusEpisode, plannedSegment, activePilotVideoModel).revision
          : "";
        // 先探本地文件，再上传大视频；不让不合段长的旧片占用 GCS 上传和用户时间。
        const durationSec = await probeMediaFileDurationSec(file);
        if (plannedSegment && (durationSec == null || Math.abs(durationSec - plannedSegment.durationSec) > 1.5)) {
          throw new Error(`第${plannedSegment.index}段规划${plannedSegment.durationSec}秒，所选视频${durationSec == null ? "时长无法读取" : `${durationSec.toFixed(1)}秒`}，请选对应片段`);
        }
        const { uploadOneCanvasAsset } = await import("@/lib/canvasUpload");
        const asset = await uploadOneCanvasAsset({
          file,
          index: Date.now() % 1000,
          getSignedUploadUrl: (input) => getSignedUrlMutation.mutateAsync(input),
          onProgress: (fraction) => setSegmentRefProgress(fraction),
        });
        const entry: ManhuaSegmentReferenceEntry = {
          url: asset.url,
          gcsUri: asset.gcsUri,
          fileName: file.name,
          durationSec,
          updatedAt: new Date().toISOString(),
        };
        if (slot === "registered") {
          if (plannedSegment) {
            const liveWriter = loadManhuaWriterSessionFromStorage();
            const plannedBody = writerPack?.episodes.find((episode) => episode.index === writerFocusEpisode)?.body;
            const liveBody = liveWriter?.writerPack?.episodes.find((episode) => episode.index === writerFocusEpisode)?.body;
            if (!liveWriter?.writerConfirmed || !plannedBody || liveBody !== plannedBody || liveWriter.writerPack?.seriesTitle !== writerPack?.seriesTitle) {
              throw new Error("上传期间编剧稿已变化，文件未登记，请重新确认当前剧本");
            }
            const currentBlocks = blocksRef.current;
            const currentSegment = groupShotsIntoSegments(resolveShotsForEpisodeKeyarts(currentBlocks, writerFocusEpisode), {
              videoModel: activePilotVideoModel,
            }).find((segment) => segment.index === plannedSegment.index);
            if (!currentSegment || buildManhuaAutoSegmentBinding(writerFocusEpisode, currentSegment, activePilotVideoModel).revision !== plannedRevision) {
              throw new Error("上传期间原稿分段已变化，文件未登记，请重新核对段号");
            }
            const existing = queuedManhuaClipBlocks(currentBlocks, writerFocusEpisode, activePilotVideoModel).find((block) => {
              const binding = normalizeManhuaAutoSegmentBinding(block.manhuaAutoSegment);
              return binding?.segmentIndex === plannedSegment.index && binding.revision === plannedRevision;
            });
            if (existing) {
              patchClipBlockPersist(existing.id, (block) => registerManhuaExistingClip(block, entry));
            } else {
              const parent = currentBlocks.find((block) => block.id.startsWith(`story-e${String(writerFocusEpisode).padStart(2, "0")}`) && !block.archivedFromPreviousScript);
              const created = createManhuaRegisteredSegmentClip({
                episodeIndex: writerFocusEpisode,
                episodeTitle: writerPack?.episodes.find((episode) => episode.index === writerFocusEpisode)?.title,
                segment: currentSegment,
                videoModel: activePilotVideoModel,
                parent,
                entry,
              });
              setBlocks((prev) => {
                const next = [...prev, created];
                setEdges((eds) => {
                  saveCanvasState(next, eds);
                  return eds;
                });
                return next;
              });
            }
          } else {
            patchClipBlockPersist(clipBlockId, (block) => registerManhuaExistingClip(block, entry));
          }
          setDockSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(clipBlockId);
            return next;
          });
          toast.message("已登记为本段成片", { description: MANHUA_REGISTERED_CLIP_SUMMARY_ZH });
        } else {
          patchClipBlockPersist(clipBlockId, (b) => setManhuaSegmentReference(b, slot, entry));
          const lenZh = durationSec != null ? `${durationSec.toFixed(1)} 秒，` : "时长未探到，";
          toast.message(`${MANHUA_SEGMENT_REFERENCE_LABEL_ZH[slot]}已挂到本段`, {
            description:
              slot === "previs"
                ? `${lenZh}下次出片作为 @视频1：只锁走位、景别与机位，不进画面。Seedance ≤30 秒；Wan 3.0 ≤15 秒才送。`
                : `${lenZh}下次出片作为唯一音轨 @音频1：逐句配音不再并列送。Seedance ≤30 秒；Wan 3.0 ≤15 秒才送。`,
          });
        }
      } catch (error) {
        toast.error(`上传失败：${error instanceof Error ? maskMediaProviderDetails(error.message) : String(error)}`);
      } finally {
        segmentReferenceUploadLocked.current = false;
        setSegmentRefProgress(null);
        setSegmentRefBusyId(null);
      }
    },
    [factoryBusy, writerConfirmed, writerFocusEpisode, activePilotVideoModel, writerPack, getSignedUrlMutation, patchClipBlockPersist, segmentRefBusyId],
  );
  /**
   * 1108 图库无人物空镜 → 本段登记成片：与「登记已有成片」同一条链（同段修订身份、同一节点/新建登记节点），
   * 额外落「空镜·无人物」标记（assetId + 署名 + 勾选时间）与登记裁点；合成时按 assetId 由服务端核对并现签。
   */
  const handleRegisterStockEmptyShot = useCallback(
    async (segmentIndex: number, pick: ManhuaStockEmptyShotPick) => {
      // 未登记一律抛错：登记面板靠异常保留「已选素材 + 裁点 + 勾选」并就地显示原因；
      // 静默 return 会让面板把它当成功收起，用户以为登记了、其实本段没有空镜。
      if (factoryBusy) throw new Error("请等待当前生成结束后再登记空镜");
      if (!writerConfirmed) throw new Error("请先确认当前剧本，再登记空镜");
      try {
        const currentBlocks = blocksRef.current;
        const segment = groupShotsIntoSegments(resolveShotsForEpisodeKeyarts(currentBlocks, writerFocusEpisode), {
          videoModel: activePilotVideoModel,
        }).find((row) => row.index === segmentIndex);
        if (!segment) throw new Error("当前原稿找不到此段，请重新打开工作台");
        const registration = buildManhuaStockEmptyShotRegistration({
          asset: pick.asset,
          inSec: pick.inSec,
          outSec: pick.outSec,
          plannedDurationSec: segment.durationSec,
          noPersonConfirmed: pick.noPersonConfirmed,
          nowIso: new Date().toISOString(),
        });
        const revision = buildManhuaAutoSegmentBinding(writerFocusEpisode, segment, activePilotVideoModel).revision;
        const existing = queuedManhuaClipBlocks(currentBlocks, writerFocusEpisode, activePilotVideoModel).find((block) => {
          const binding = normalizeManhuaAutoSegmentBinding(block.manhuaAutoSegment);
          return binding?.segmentIndex === segment.index && binding.revision === revision;
        });
        if (existing) {
          patchClipBlockPersist(existing.id, (block) => registerManhuaStockEmptyShotClip(block, registration));
        } else {
          const parent = currentBlocks.find((block) => block.id.startsWith(`story-e${String(writerFocusEpisode).padStart(2, "0")}`) && !block.archivedFromPreviousScript);
          const created = registerManhuaStockEmptyShotClip(
            createManhuaRegisteredSegmentClip({
              episodeIndex: writerFocusEpisode,
              episodeTitle: writerPack?.episodes.find((episode) => episode.index === writerFocusEpisode)?.title,
              segment,
              videoModel: activePilotVideoModel,
              parent,
              entry: registration.entry,
            }),
            registration,
          );
          setBlocks((prev) => {
            const next = [...prev, created];
            setEdges((eds) => {
              saveCanvasState(next, eds);
              return eds;
            });
            return next;
          });
        }
        toast.message(`已登记为第 ${segment.index} 段空镜·无人物`, {
          description: `图库空镜 · 裁点 ${registration.window.inSec}–${registration.window.outSec} 秒；${MANHUA_REGISTERED_CLIP_SUMMARY_ZH}`,
        });
      } catch (error) {
        throw new Error(`空镜未登记：${error instanceof Error ? maskMediaProviderDetails(error.message) : String(error)}`);
      }
    },
    [factoryBusy, writerConfirmed, writerFocusEpisode, activePilotVideoModel, writerPack, patchClipBlockPersist],
  );
  const stockEmptyShotCreditBySegment = useMemo(() => {
    const out: Record<number, string> = {};
    for (const block of blocks) {
      if (block.kind !== "video" || block.archivedFromPreviousScript || (getBlockEpisodeIndex(block) ?? 1) !== writerFocusEpisode) continue;
      const mark = manhuaStockEmptyShotMarkOf(block);
      const segmentIndex = normalizeManhuaAutoSegmentBinding(block.manhuaAutoSegment)?.segmentIndex;
      if (mark && segmentIndex) out[segmentIndex] = "图库空镜";
    }
    return out;
  }, [blocks, writerFocusEpisode]);
  /** 1108 图库照片 → 「我的场景」场景参考图（恒为 scene·空间参考；标记让它不能被改成人物、不进角色卡）。 */
  // 失败直接抛给抽屉（抽屉 toast 并保持打开，可换一张）；这里不吞错，否则抽屉会当成功关闭、参考图却没挂上。
  const handleAdoptStockSceneReference = useCallback((asset: StockFootageAssetView) => {
    const ref = buildManhuaSceneReferenceFromStock(asset, makeManhuaCustomAssetId());
    setCustomAssetRefs((prev) => normalizeManhuaCustomAssetRefs([...prev.filter((r) => r.stockFootage?.assetId !== asset.assetId), ref]));
    toast.message("已挂为场景参考图", { description: "只作空间/画风参考，不入片" });
  }, []);
  const handleSegmentReferenceClear = useCallback(
    (clipBlockId: string, slot: ManhuaSegmentReferenceSlot) => {
      patchClipBlockPersist(clipBlockId, (b) => setManhuaSegmentReference(b, slot, null));
      toast.message(`已移除本段${MANHUA_SEGMENT_REFERENCE_LABEL_ZH[slot]}`);
    },
    [patchClipBlockPersist],
  );


  const handleReviewPilot = useCallback(
    async (decision: "approve" | "reject", taskId: string) => {
      await pilotReview.decide(decision, taskId);
      toast.message(decision === "approve" ? "试片已通过" : "试片已退回", {
        description:
          decision === "approve"
            ? "已保存本次试片审核结果；正式成片可独立生成。"
            : "可调整提示词、轨迹或生成档后重新生成首段试片。",
      });
    },
    [pilotReview.decide],
  );

  const handleSelectClipVersion = useCallback((clipBlockId: string, url: string) => {
    const selectedUrl = String(url || "").trim();
    if (!/^https?:\/\//i.test(selectedUrl)) return;
    setBlocks((previous) => {
      const next = previous.map((block) =>
        block.id === clipBlockId
          ? {
              ...block,
              outputUrl: selectedUrl,
              outputUrls: mergeManhuaMediaVersions(
                [selectedUrl],
                [block.outputUrl, ...(block.outputUrls || [])],
              ),
              status: "done" as const,
              error: undefined,
              manhuaClipQuality: undefined,
              lastFrameUrl: undefined,
            }
          : block,
      );
      setEdges((currentEdges) => {
        saveCanvasState(next, currentEdges);
        return currentEdges;
      });
      return next;
    });
    toast.message("已切换成片版本", { description: "该版本需重新质检后才能进成片坞。" });
  }, []);

  const handleSelectFinalVideoVersion = useCallback(
    (url: string) => {
      const finalId = `final-e${String(writerFocusEpisode).padStart(2, "0")}`;
      updateFinalBlock(finalId, (block) => selectManhuaFinalVideoVersion(block, url));
      toast.message("已切换整集成片版本", {
        description: "预览与下载现在使用这一版；原版本仍保留。",
      });
    },
    [updateFinalBlock, writerFocusEpisode],
  );

  const handleReplaceCharacterVoiceAudio = useCallback(
    (input: { characterTag: string; audioUrl: string; labelZh?: string }) => {
      const characterTag = String(input.characterTag || "").trim();
      const audioUrl = String(input.audioUrl || "").trim();
      if (!characterTag || !/^https:\/\//i.test(audioUrl)) return;
      setCharacterVoiceLocks((prev) => {
        const existing = prev.find((x) => x.characterTag === characterTag);
        const lock: ManhuaCharacterVoiceLock = {
          id: existing?.id || makeManhuaCharacterVoiceLockId(),
          characterTag,
          characterId: existing?.characterId,
          labelZh: String(input.labelZh || existing?.labelZh || "").trim().slice(0, 40),
          audioUrl,
          sourceVideoUrl: existing?.sourceVideoUrl,
          sourceClipId: existing?.sourceClipId,
          startSec: existing?.startSec,
          durationSec: existing?.durationSec,
          createdAt: Date.now(),
        };
        return normalizeManhuaCharacterVoiceLocks([
          ...prev.filter((x) => x.characterTag !== characterTag),
          lock,
        ]);
      });
    },
    [],
  );

  const resumeFromFailure = useCallback(() => {
    const episodeIndexes = resolveRunEpisodeIndexes();
    if (hasFailedManhuaVideoEdit(blocks, episodeIndexes)) {
      toast.message(MANHUA_EDIT_RESUME_HINT_ZH);
      return;
    }
    const forceFromStageByEpisode: Partial<Record<number, ManhuaFactoryStageKey>> = {};
    const toRun: number[] = [];
    for (const ep of episodeIndexes) {
      const stage = resolveFactoryResumeStage(blocks, ep);
      if (!stage) continue;
      forceFromStageByEpisode[ep] = stage;
      toRun.push(ep);
    }
    if (!toRun.length) {
      toast.message(
        episodeIndexes.length > 1
          ? `第 ${episodeIndexes.join("、")} 集链路都已完成，无需续跑`
          : `第${episodeIndexes[0] ?? writerFocusEpisode}集链路都已完成，无需续跑`,
      );
      return;
    }
    const summary = toRun
      .map((ep) => `第${ep}集·${MANHUA_FACTORY_STAGE_LABEL_ZH[forceFromStageByEpisode[ep]!]}`)
      .join("；");
    toast.message(`按集续跑：${summary}`);
    void runFactory("clip", { forceFromStageByEpisode, episodeIndexes: toRun });
  }, [blocks, runFactory, resolveRunEpisodeIndexes, writerFocusEpisode]);

  /** 工作台模式即沉浸三栏（未确认时灰掉生成，编剧入口在紧凑顶栏） */
  const immersiveWorkbench =
    canvasMode === "manhua" && manhuaUiMode === "workbench";

  const [workspaceHeaderHeight, setWorkspaceHeaderHeight] = useState(48);
  useEffect(() => {
    if (!immersiveWorkbench) return;
    const header = document.querySelector<HTMLElement>("[data-manhua-product-header]");
    if (!header) return;
    const read = () => setWorkspaceHeaderHeight(Math.max(0, Math.ceil(header.getBoundingClientRect().height)) + 8);
    const observer = new ResizeObserver(read); observer.observe(header); read();
    return () => observer.disconnect();
  }, [immersiveWorkbench, immersiveWorkspaceView]);

  // 画布通过展开视口与显示筛选减少拥挤，布局仍只由显式对齐操作修改。

  const voiceStoryboardScope = user?.id && writerPack ? `${user.id}:${projectScope?.projectId || projectBible?.confirmedAt || writerPack.seriesTitle}` : "";
  const voiceStoryboardKey = `mvs:voice-storyboard:v1:${voiceStoryboardScope}`;
  const [voiceStoryboard, setVoiceStoryboard] = useState<VoiceStoryboardCandidate | null>(null);
  const [voiceStoryboardVisible, setVoiceStoryboardVisible] = useState(false);
  const voiceStoryboardLock = useRef(false);
  const [voiceStoryboardLoading, setVoiceStoryboardLoading] = useState(true);
  const currentVoiceStoryboardSource = useRef<(episode: number) => string>(() => "");
  currentVoiceStoryboardSource.current = episode => {
    const body = writerPack?.episodes.find(item => item.index === episode)?.body || "";
    return voiceStoryboardSource(blocksRef.current, edges, JSON.stringify({body,templateReferences:writerPack?.episodes.find(ep=>ep.index===episode)?.templateReferences,projectBible,publicTemplateId,writerModel,customAssetRefs,explicitWriterVideoModel,characterLookSets,segmentLookBindings,segmentCapacityMode:getManhuaSegmentCapacityMode(segmentCapacityModeByEpisode,episode),writerLengthTierId}));
  };
  const currentVoiceStoryboardScope = useRef(voiceStoryboardScope);
  currentVoiceStoryboardScope.current = voiceStoryboardScope;
  useEffect(() => {
    let cancelled = false;
    setVoiceStoryboard(null); setVoiceStoryboardVisible(false); setVoiceStoryboardLoading(true);
    if (!voiceStoryboardScope) { setVoiceStoryboardLoading(false); return; }
    void readVoiceStoryboardRaw(localStorage, voiceStoryboardKey).then(raw => {
      if (!cancelled) setVoiceStoryboard(raw ? JSON.parse(raw) as VoiceStoryboardCandidate : null);
    }).catch(error => {
      if (!cancelled) toast.error(error instanceof Error ? error.message : "分镜候选未能读取，原请求保留。");
    }).finally(() => { if (!cancelled) setVoiceStoryboardLoading(false); });
    return () => { cancelled = true; };
  }, [voiceStoryboardKey, voiceStoryboardScope]);

  async function applyVoiceStoryboard(episode: number): Promise<string> {
    if (voiceStoryboardLoading || voiceStoryboardLock.current || writerBusy || factoryBusy || cloudConflict || advisorRewriteHasActiveWork(blocksRef.current)) throw new Error("仍有任务或云端冲突，未采用分镜。");
    const scope = voiceStoryboardScope, key = voiceStoryboardKey;
    voiceStoryboardLock.current = true;
    try {
      const raw = await readVoiceStoryboardRaw(localStorage, key);
      if (scope !== currentVoiceStoryboardScope.current || raw !== JSON.stringify(voiceStoryboard)) throw new Error("当前分镜候选或作品已变化，请重新查看后采用。");
      const candidate = requireVoiceStoryboardCandidate(voiceStoryboard, scope, episode, currentVoiceStoryboardSource.current(episode));
      if (!window.confirm(`采用第${episode}集完整文字分镜？旧画布会先备份，已有图片和视频保留；不会提交图片或视频生成。`)) return "用户取消，原分镜保留。";
      await backupSceneProduction(undefined, episode);
      const persisted = await readVoiceStoryboardRaw(localStorage, key);
      if (scope !== currentVoiceStoryboardScope.current || persisted !== raw || writerBusy || factoryBusy || cloudConflict || advisorRewriteHasActiveWork(blocksRef.current)) throw new Error("备份期间作品、请求或制作状态已变化，未采用分镜。");
      requireVoiceStoryboardCandidate(candidate, scope, episode, currentVoiceStoryboardSource.current(episode));
      if (!saveCanvasState(candidate.blocks, candidate.edges)) throw new Error("分镜写回保存失败，原稿及候选保留。");
      blocksRef.current = candidate.blocks;
      setBlocks(candidate.blocks); setEdges(candidate.edges); bumpManhuaOutboundEpoch();
      setWriterFocusEpisode(episode); setWorkflowPhase("storyboard"); setManhuaUiMode("workbench"); setImmersiveWorkspaceView("workbench");
      setVoiceStoryboardVisible(false);
      return `第${episode}集文字分镜已采用并保存，旧稿已备份；图片和视频没有生成。`;
    } finally { voiceStoryboardLock.current = false; }
  }

  async function prepareImportedStoryboard(episode: number, text: string): Promise<void> {
    if (!voiceStoryboardScope || !writerConfirmed || !writerPack?.episodes.some(item => item.index === episode)) throw new Error("请先确认当前作品本集正文，导入草稿保留。");
    if (voiceStoryboardLoading || voiceStoryboardLock.current || abortRef.current || writerBusy || factoryBusy || cloudConflict || advisorRewriteHasActiveWork(blocksRef.current)) throw new Error("仍有制作任务或云端冲突，导入草稿保留，未采用。");
    voiceStoryboardLock.current = true;
    const scope = voiceStoryboardScope, key = voiceStoryboardKey;
    const sourceAtEntry = currentVoiceStoryboardSource.current(episode);
    try {
    const raw = await readVoiceStoryboardRaw(localStorage, key);
    if (scope !== currentVoiceStoryboardScope.current || sourceAtEntry !== currentVoiceStoryboardSource.current(episode)) throw new Error("读取候选期间作品或画布已变化，导入草稿保留。");
    const previous = raw ? JSON.parse(raw) as VoiceStoryboardCandidate : voiceStoryboard;
    if (previous) {
      if (previous.scope !== voiceStoryboardScope) throw new Error("原候选不属于当前作品，未覆盖。");
      setVoiceStoryboard(previous); setVoiceStoryboardVisible(true);
      throw new Error("已有分镜候选或待核实请求，请先查看原结果，保留记录后归档；不会被导入覆盖。");
    }
      const source = sourceAtEntry;
      const graph = ensureStudioSpawned(factoryTopic, episode);
      const result = importManhuaEpisodeStoryboard({ graph, episode, text, ensureOptions: {
        storyEmotionLineByEpisodeSegment, directionCanon: activeDirectionCanon, assetCanon: projectBible?.assetCanon,
        characterSheetUrlById: collectManhuaCharacterSheetUrlById(graph.blocks, projectBible?.assetCanon),
        propImageUrlById: collectManhuaPropImageUrlById(customAssetRefs, projectBible?.assetCanon), customRefs: consumableCustomAssetRefs,
        segmentPlan: null, characterLookSets, lookRefs: customAssetRefs, segmentLookBindings,
        directorBoardUrlByEpisode, directorBoardUrlByEpisodeSegment, directorBoardMotionOverlayByEpisodeSegment: directorBoardMotionOverlayBySegment,
        videoModel: explicitWriterVideoModel || undefined, segmentCapacityMode: getManhuaSegmentCapacityMode(segmentCapacityModeByEpisode, episode), lengthTierId: writerLengthTierId,
      }});
      const candidate: VoiceStoryboardCandidate = { id: crypto.randomUUID(), scope: voiceStoryboardScope, episode,
        source, requestSource: source, status: "ready", resultState: "returned", question: "导入已审文字分镜（免费，不调用模型）", ...result };
      if (await readVoiceStoryboardRaw(localStorage, key) !== raw) throw new Error("校验期间另一窗口已保存分镜请求，导入草稿保留，未覆盖原请求。");
      await saveVoiceStoryboardDurable(localStorage, key, candidate, { expectedRaw: raw });
      if (scope !== currentVoiceStoryboardScope.current) throw new Error("候选已保留在原作品，当前作品已切换，未采用。");
      setVoiceStoryboard(candidate); setVoiceStoryboardVisible(true);
    } finally { voiceStoryboardLock.current = false; }
  }

  async function prepareVoiceStoryboard(episode: number, question: string, signal: AbortSignal, resume = false, reconcile = false): Promise<string> {
    if (!voiceStoryboardScope || !writerConfirmed || !writerPack?.episodes.some(e => e.index === episode)) throw new Error("请先确认当前作品本集剧本，未生成分镜。");
    if (voiceStoryboardLoading || voiceStoryboardLock.current || abortRef.current || writerBusy || factoryBusy || cloudConflict || advisorRewriteHasActiveWork(blocksRef.current)) throw new Error("仍有制作任务或云端冲突，未重复提交。");
    voiceStoryboardLock.current = true;
    const sourceAtEntry = currentVoiceStoryboardSource.current(episode);
    try {
    const previousRaw = await readVoiceStoryboardRaw(localStorage, voiceStoryboardKey);
    if (currentVoiceStoryboardScope.current !== voiceStoryboardScope || sourceAtEntry !== currentVoiceStoryboardSource.current(episode)) throw new Error("读取原请求期间作品或画布已变化，未提交。");
    const persisted = previousRaw ? JSON.parse(previousRaw) as VoiceStoryboardCandidate : null;
    // 存储容量不足时屏幕上的原文可能比磁盘记录完整；只恢复同一请求，不覆盖另一请求。
    const previous = reconcile && voiceStoryboard?.id === persisted?.id && voiceStoryboard?.scope === voiceStoryboardScope && voiceStoryboard?.text?.trim() ? voiceStoryboard : persisted;
    if (previous && previous.scope !== voiceStoryboardScope) throw new Error("原任务不属于当前作品，未覆盖、未重提。");
    if (previous && previous.status !== "ready" && !resume) {
      setVoiceStoryboard(previous); setVoiceStoryboardVisible(true);
      throw new Error(voiceStoryboardResultState(previous) === "unknown" ? "上次分镜请求结果未知，不能重复提交；请核对原请求。" : "上次分镜结果已保留，不能重复提交；请先重建候选或保留记录后归档。");
    }
    if (previous?.status === "ready" && !reconcile) {
      setVoiceStoryboard(previous); setVoiceStoryboardVisible(true);
      return "已有完整分镜候选，已重新展示，请先审阅或关闭并明确舍弃候选，不重复生成。";
    }
    const references = writerPack.episodes.find(e => e.index === episode)?.templateReferences;
    if (!resume && (!references || references.length < 3 || references.length > 5)) throw new Error("请先让创作顾问为本集推荐3—5个模板并提取亮点，未生成分镜。");
    if (!resume && !window.confirm(`按第${episode}集已确认正文生成完整文字分镜候选？沿用现有文字生成入口及费用规则，原稿保留，不自动重试。\n\n${question}`)) return "用户取消，未提交。";
    if (signal.aborted) return "语音已结束，未提交。";
    const body = writerPack.episodes.find(e => e.index === episode)!.body;
    const source = sourceAtEntry;
    const scope = voiceStoryboardScope, key = voiceStoryboardKey;
    if (resume && (!previous || previous.scope !== scope || previous.episode !== episode)) throw new Error("原任务不属于当前作品本集，未覆盖、未重提。");
    if (resume && !reconcile && !previous?.upstreamTaskId) throw new Error("原请求没有可续查的任务编号；已有原文请使用免费重建，未知结果不得重投。");
    const sourceChanged = resume && normalizeVoiceStoryboardSource(previous!.source) !== normalizeVoiceStoryboardSource(source);
    if (reconcile) {
      if (!resume || !previous?.text?.trim() || voiceStoryboardResultState(previous) !== "returned") throw new Error("请先取回原任务完整结果。");
      if (!window.confirm(`${sourceChanged ? "当前正文或画布已变化。" : ""}按当前画布核对这份已返回的分镜？只重建候选，不调用模型、不扣费；请逐项核对候选仍符合当前正文，确认采用前不会写回。`)) return "取消核对，原结果保留。";
      await saveVoiceStoryboardDurable(localStorage,`${key}:history:${previous.id}:before-reconcile:${crypto.randomUUID()}`,previous);
    }
    const requestId=resume ? previous!.id : crypto.randomUUID();
    const candidate: VoiceStoryboardCandidate = resume ? {...previous!,status:"pending",requestSource:previous!.requestSource || previous!.source,source:reconcile?source:previous!.source,error:undefined} : {id:requestId, scope, episode, source, requestSource:source, question, status:"pending",resultState:"unknown"};
    await saveVoiceStoryboardDurable(localStorage, key, candidate, { expectedRaw: previousRaw });
    if (scope !== currentVoiceStoryboardScope.current || signal.aborted || sourceAtEntry !== currentVoiceStoryboardSource.current(episode)) {
      const unsent: VoiceStoryboardCandidate = {...candidate,status:"failed",resultState:"failed",error:"保存期间作品/画布改变或等待取消，本次没有提交生成。"};
      if (!resume) {
        try { await saveVoiceStoryboardDurable(localStorage,key,unsent,{expectedRaw:JSON.stringify(candidate)}); }
        catch { /* 原请求仍保留；作品切换时不写入另一作品。 */ }
        if (scope === currentVoiceStoryboardScope.current) { setVoiceStoryboard(unsent); setVoiceStoryboardVisible(true); }
      }
      throw new Error("原请求已保留，作品切换、画布改变或等待已结束，未提交生成。");
    }
    setFactoryBusy(true); setVoiceStoryboard(candidate); setVoiceStoryboardVisible(true);
    const ac = new AbortController(); abortRef.current = ac;
    let completedCandidate: VoiceStoryboardCandidate | undefined = candidate.text?.trim() ? candidate : undefined;
    try {
      // 原稿变化只阻止采用，不能阻止读回已付费结果。
      if (sourceChanged && !reconcile) {
        const task = await trpcUtils.client.mvAnalysis.storyboardCopyStatus.query({requestId});
        candidate.upstreamStatus = task.status;
        candidate.resultState = task.status === "succeeded" ? "returned" : task.status === "failed" ? "failed" : "unknown";
        candidate.text = task.result?.result.optimizedMarkdown || candidate.text;
        candidate.error = task.status === "succeeded" ? "原结果已取回；原稿或画布已变化，请先核对后再采用。不会重新生成。" : task.error || (task.status === "failed" ? "原任务已明确失败，可保留记录后归档，不会自动重新生成。" : "原任务仍在执行，可继续查询同一编号。");
        completedCandidate = candidate.text ? candidate : undefined;
        await saveVoiceStoryboardDurable(localStorage,key,candidate);
        if(currentVoiceStoryboardScope.current===scope)setVoiceStoryboard(candidate);
        return candidate.error;
      }
      // 预铺只返回副本；所有模型输出先保留在候选，不触碰当前画布。
      const graph = ensureStudioSpawned(factoryTopic, episode);
      const ensureOptions = {
        storyEmotionLineByEpisodeSegment, directionCanon:activeDirectionCanon, assetCanon:projectBible?.assetCanon,
        characterSheetUrlById:collectManhuaCharacterSheetUrlById(graph.blocks,projectBible?.assetCanon),
        propImageUrlById:collectManhuaPropImageUrlById(customAssetRefs,projectBible?.assetCanon), customRefs:consumableCustomAssetRefs,
        segmentPlan: writerPack.episodes.find(e=>e.index===episode)?.storyboardNeedsReview ? null : parseManhuaEpisodeSegmentPlanFromMarkdown(body),
        characterLookSets, lookRefs:customAssetRefs, segmentLookBindings, directorBoardUrlByEpisode, directorBoardUrlByEpisodeSegment,
        directorBoardMotionOverlayByEpisodeSegment:directorBoardMotionOverlayBySegment, videoModel:explicitWriterVideoModel || undefined,
        segmentCapacityMode:getManhuaSegmentCapacityMode(segmentCapacityModeByEpisode,episode), lengthTierId:writerLengthTierId,
      };
      const result = await runManhuaEpisodeStoryboard({graph,episode,body:splitManhuaEpisodeStoryText(body).story,question,deps:{...runDeps,singleTextAttempt:true,
        optimizeCopy:async input => {
          if (reconcile) return previous!.text!;
          if (!resume) {
            candidate.requestInput = input;
            await saveVoiceStoryboardDurable(localStorage,key,candidate);
            if (scope !== currentVoiceStoryboardScope.current || signal.aborted || sourceAtEntry !== currentVoiceStoryboardSource.current(episode)) {
              candidate.resultState = "failed";
              throw new Error("保存实际输入期间作品或画布改变，未提交生成。");
            }
            const text = await runDeps.optimizeCopy(input);
            // 先保存已付费取得的原文，后续结构校验失败也能查看，不靠重生成找回。
            candidate.text = text;
            candidate.resultState = "returned";
            completedCandidate = candidate;
            await saveVoiceStoryboardDurable(localStorage,key,candidate);
            if (currentVoiceStoryboardScope.current === scope) setVoiceStoryboard({...candidate});
            return text;
          }
          // 历史后台请求只续查原编号；新提交复用工厂原文案入口。
          let task = await trpcUtils.client.mvAnalysis.storyboardCopyStatus.query({requestId});
          candidate.upstreamStatus=task.status;
          while(task.status === "running") {
            if(ac.signal.aborted)throw new Error("已停止本页等待；原服务端任务保留，可续查结果");
            if(task.error)throw new Error(task.error);
            await new Promise(resolve=>setTimeout(resolve,3000));
            task=await trpcUtils.client.mvAnalysis.storyboardCopyStatus.query({requestId});
            candidate.upstreamStatus=task.status;
          }
          candidate.resultState = task.status === "succeeded" ? "returned" : task.status === "failed" ? "failed" : "unknown";
          if(task.status!=="succeeded"||!task.result)throw new Error(task.error||"原分镜任务未成功");
          candidate.text = task.result.result.optimizedMarkdown;
          completedCandidate = candidate;
          await saveVoiceStoryboardDurable(localStorage,key,candidate);
          return candidate.text;
        },
      },ensureOptions,signal:ac.signal});
      const ready: VoiceStoryboardCandidate = {...candidate,status:"ready",...result,text:candidate.text ?? result.text};
      completedCandidate = ready;
      await saveVoiceStoryboardDurable(localStorage,key,ready);
      if (currentVoiceStoryboardScope.current === scope) setVoiceStoryboard(ready);
      return JSON.stringify({status:"candidate_ready",episode,note:"完整文字分镜候选已保存并展示；当前作品未改，用户确认后applyStoryboard。未生成图片或视频。"});
    } catch (error) {
      const failed: VoiceStoryboardCandidate = {...(completedCandidate || candidate),status:"pending",error:(completedCandidate || candidate).text?.trim()
        ? `完整原文已返回，但校验或保存未通过：${error instanceof Error ? error.message : "结果尚不可采用"}。可免费重建或保留原文后归档；若本机保存失败，请在刷新前复制下方原文。原画布未改，不重复生成。`
        : voiceStoryboardResultState(candidate) === "returned" ? `原请求已返回，但没有可重建的完整原文：${error instanceof Error ? error.message : "结果为空"}。可保留记录后归档，不会自动重新生成。`
        : voiceStoryboardResultState(candidate) === "failed" ? `原任务已明确失败：${error instanceof Error ? error.message : "生成失败"}。可保留记录后归档，不会自动重新生成。`
        : `未确认完整结果：${error instanceof Error ? error.message : "请求中断"}。保留原请求记录，不重复提交。`};
      if (currentVoiceStoryboardScope.current === scope) setVoiceStoryboard(failed);
      // 容量不足时保留屏幕上的完整结果；不能用第二次存储错误抹掉已付费产物。
      try { await saveVoiceStoryboardDurable(localStorage,key,failed); } catch { /* 原 pending 记录仍保留，禁止自动重提。 */ }
      throw error;
    } finally { if(abortRef.current===ac)abortRef.current=null;setFactoryBusy(false); }
    } finally { voiceStoryboardLock.current = false; }
  }

  async function archiveVoiceStoryboardCandidate(): Promise<void> {
    if (!voiceStoryboard || voiceStoryboard.scope !== voiceStoryboardScope || currentVoiceStoryboardScope.current !== voiceStoryboardScope) throw new Error("候选不属于当前作品，未归档。");
    if (factoryBusy || writerBusy || voiceStoryboardLock.current || abortRef.current || cloudConflict || advisorRewriteHasActiveWork(blocksRef.current)) throw new Error("仍有任务或冲突，未归档。");
    if (voiceStoryboardResultState(voiceStoryboard) === "unknown") throw new Error("原请求结果未知，不能解除后重新生成。");
    if (!window.confirm("保留原文、原请求与历史版本后归档这份候选？当前画布不变。再次生成必须重新确认并可能计费，不会自动提交。")) return;
    voiceStoryboardLock.current = true;
    const scope = voiceStoryboardScope;
    try {
    const persistedRaw = await readVoiceStoryboardRaw(localStorage, voiceStoryboardKey);
    const persisted = JSON.parse(persistedRaw || "null") as VoiceStoryboardCandidate | null;
    if (!persisted || persisted.id !== voiceStoryboard.id || persisted.scope !== voiceStoryboardScope) throw new Error("当前请求已变化，未归档。");
    if (JSON.stringify(persisted) !== JSON.stringify(voiceStoryboard)) await saveVoiceStoryboardDurable(localStorage,`${voiceStoryboardKey}:history:${persisted.id}:before-archive:${crypto.randomUUID()}`,persisted);
    // 若先前保存失败，必须先保全屏幕上的完整结果，不能只归档旧 pending 空壳。
    await saveVoiceStoryboardDurable(localStorage,voiceStoryboardKey,voiceStoryboard,{expectedRaw:persistedRaw});
    await archiveVoiceStoryboardDurable(localStorage,voiceStoryboardKey,voiceStoryboard);
    if (currentVoiceStoryboardScope.current !== scope) return;
    setVoiceStoryboard(null); setVoiceStoryboardVisible(false);
    toast.message("原请求与结果已归档；如需生成，请重新发出要求并确认。");
    } finally { voiceStoryboardLock.current = false; }
  }

  function backupVoiceProduction(episodeIndex = writerFocusEpisode) {
    if (!writerPack || !user?.id || !latestDraftSnapshotRef.current) throw new Error("缺少当前作品或账户，无法先备份，未执行制作。");
    const key = `manhua-advisor-rewrite-backup:${user.id}:${crypto.randomUUID()}`;
    const restorableDraft = buildLocalCloudDraftSnapshot(latestDraftSnapshotRef.current);
    const json = JSON.stringify({createdAt:new Date().toISOString(),episodeIndex,changes:["语音制作或还原前备份"],writerPack,projectBible:projectBible||null,restorableDraft});
    localStorage.setItem(key,json);
    if(localStorage.getItem(key)!==json) throw new Error("改前备份未完整保存，未执行制作。");
    return key;
  }
  async function backupSceneProduction(signal?: AbortSignal, episodeIndex = writerFocusEpisode) {
    if (!writerPack || !user?.id || !latestDraftSnapshotRef.current) throw new Error("缺少当前作品或账户，未提交生成。");
    const scope = currentVoiceStoryboardScope.current;
    const key = `manhua-advisor-rewrite-backup:${user.id}:${crypto.randomUUID()}`;
    const json = JSON.stringify({createdAt:new Date().toISOString(),episodeIndex,changes:["制作前完整备份"],writerPack,projectBible:projectBible||null,restorableDraft:buildLocalCloudDraftSnapshot(latestDraftSnapshotRef.current)});
    await saveSceneProductionBackup(String(user.id), key, json);
    signal?.throwIfAborted();
    if (currentVoiceStoryboardScope.current !== scope) throw new Error("备份期间作品已切换，未提交生成；旧备份保留。");
    return key;
  }
  async function restoreAdvisorBackup(backup: AdvisorBackupEntry) {
    if (!user?.id || !backup.key.startsWith(`manhua-advisor-rewrite-backup:${user.id}:`) || localStorage.getItem(backup.key) !== backup.json) throw new Error("备份归属或内容已变化，未还原。");
    if (writerBusy || factoryBusy || assembleBusy || burnSubtitleBusy || cloudConflict || backupOperationRef.current || autoBackupInFlightRef.current || asset3dBusyIds.length || sceneWorldBusyIds.length || advisorRewriteHasActiveWork(blocksRef.current)) throw new Error("仍有任务或云端冲突，先处理原任务，未还原。");
    // Preflight first, then preserve the present version before the existing
    // confirmed import path. A model's request alone never authorizes restore.
    const target = prepareManhuaBackupRestore(JSON.parse(backup.json));
    const undoKey = backupVoiceProduction();
    const undo = JSON.parse(localStorage.getItem(undoKey)!);
    undo.adoptedWriterPack = target.writerSession.writerPack;
    const savedUndo = JSON.stringify(undo);
    localStorage.setItem(undoKey, savedUndo);
    if (localStorage.getItem(undoKey) !== savedUndo) throw new Error("当前版本备份不完整，未还原。");
    await importBackupFile(new File([backup.json], "顾问改前版本.json", {type:"application/json"}));
  }

  function saveEpisodeTemplateReferences(episodeIndex: number, originalBody: string, plans: AdvisorTemplatePlan[]): boolean {
    const snapshot = latestDraftSnapshotRef.current;
    const currentPack = snapshot?.writerSession.writerPack;
    if (!snapshot || !currentPack || currentVoiceStoryboardScope.current !== voiceStoryboardScope || currentPack.episodes.find(ep=>ep.index===episodeIndex)?.body !== originalBody) {
      toast.error("当前作品或本集正文已变化，模板方案保留在原对话，未覆盖新稿。"); return false;
    }
    const nextPack = {...currentPack, episodes:currentPack.episodes.map(ep=>ep.index===episodeIndex?{...ep,templateReferences:plans}:ep)};
    const nextSession = buildManhuaWriterSession({...snapshot.writerSession,writerPack:nextPack});
    const saved = serializeManhuaWriterSession(nextSession);
    const before = localStorage.getItem(MANHUA_WRITER_SESSION_LS_KEY);
    try {
      localStorage.setItem(MANHUA_WRITER_SESSION_LS_KEY,saved);
      if (localStorage.getItem(MANHUA_WRITER_SESSION_LS_KEY)!==saved) throw new Error("模板参考未完整保存");
    } catch {
      try { if (before!==null) localStorage.setItem(MANHUA_WRITER_SESSION_LS_KEY,before); } catch { /* 原回执保留在顾问恢复记录。 */ }
      toast.error("本集模板参考保存失败，请保留当前对话。"); return false;
    }
    advisorMountContinuation.current = { draftKey:manhuaAdvisorMountKey(user?.id!=null?String(user.id):undefined,projectBible?.confirmedAt,nextPack),mountedKey:advisorComponentKey };
    latestDraftSnapshotRef.current={...snapshot,writerSession:nextSession};
    setWriterPack(nextPack);
    return true;
  }

  const [audioVoiceClipId, setAudioVoiceClipId] = useState<string>();
  const advisorActionRevision=useMemo(()=>advisorWorkflowRevision([writerFocusEpisode,writerConfirmed,factoryTopic,writerBrief,publicTemplateId,writerEpisodeCount,blocks,customAssetRefs,editTransitionByEpisode,manhuaVfxByScope]),[writerFocusEpisode,writerConfirmed,factoryTopic,writerBrief,publicTemplateId,writerEpisodeCount,blocks,customAssetRefs,editTransitionByEpisode,manhuaVfxByScope]);
  const [advisorRigRequest,setAdvisorRigRequest]=useState<{id:string;assetId:string}|undefined>();
  const [advisorWorldRequest,setAdvisorWorldRequest]=useState<{id:string;assetId:string;clipId?:string}|undefined>();
  const advisorModelControls=useRef(new Map<string,AdvisorModelControl>());
  const registerAdvisorModelControl=useCallback<AdvisorModelRegistration>((assetId,control)=>{if(control)advisorModelControls.current.set(assetId,control);else advisorModelControls.current.delete(assetId);},[]);
  const advisorEditControl=useRef<AdvisorEditControl|null>(null);
  const registerAdvisorEditControl=useCallback((control:AdvisorEditControl|null)=>{advisorEditControl.current=control;},[]);
  /** 顾问 videoEdit：画布视频块与后期工坊「局部修改」各自登记，汇总后按 targetId 预填；只打开面板，不提交。 */
  const advisorVideoEditHub=useMemo(()=>createAdvisorVideoEditHub(),[]);
  const advisorWorldControl=useRef<AdvisorWorldControl|null>(null);
  const registerAdvisorWorldControl=useCallback((control:AdvisorWorldControl|null)=>{advisorWorldControl.current=control;},[]);
  const advisorEffectsControls=useRef(new Map<string,AdvisorEffectsControl>());
  const registerAdvisorEffectsControl=useCallback<AdvisorEffectsRegistration>((scope,tool,control)=>{const key=`${scope}:${tool}`;if(control)advisorEffectsControls.current.set(key,control);else advisorEffectsControls.current.delete(key);},[]);
  const advisorScoringControls=useRef(new Map<string,AdvisorScoringControl>());
  const registerAdvisorScoringControl=useCallback<AdvisorScoringRegistration>((scope,control)=>{if(control)advisorScoringControls.current.set(scope,control);else advisorScoringControls.current.delete(scope);},[]);
  const audioVoiceControls = useRef(new Map<string,CanvasAudioVoiceControl>());
  const registerAudioVoiceControl = useCallback((clipId:string,control:CanvasAudioVoiceControl|null) => {
    if (control) audioVoiceControls.current.set(clipId,control); else audioVoiceControls.current.delete(clipId);
  },[]);
  const storyAssetRefreshKey = `manhua-story-asset-refresh:${user?.id ?? "local"}`;
  const [storyAssetRefresh, setStoryAssetRefresh] = useState<ManhuaStoryAssetRefreshRunRecord | null>(null);
  const [storyAssetTaskResults, setStoryAssetTaskResults] = useState<Array<{jobId:string;status:string;url?:string}>>([]);
  const storyAssetRefreshLock = useRef(false);
  useEffect(() => {
    try { setStoryAssetRefresh(readManhuaStoryAssetRefreshRun(localStorage, storyAssetRefreshKey)); }
    catch (error) { toast.error(error instanceof Error ? error.message : "资产更新记录无法读取"); }
    setStoryAssetTaskResults([]);
  }, [storyAssetRefreshKey, voiceStoryboardScope]);

  async function refreshStoryAssetsAfterAdoption(plan: ReturnType<typeof prepareAdvisorRewriteAdoption>) {
    const scope = voiceStoryboardScope;
    const storyFingerprint = (pack: ManhuaWriterPack | null | undefined) => JSON.stringify(pack?.episodes.map(ep=>({index:ep.index,body:ep.body,endHook:ep.endHook})) ?? null);
    const sourceFingerprint = storyFingerprint(plan.writerPack);
    const assetTablesFingerprint = (pack: ManhuaWriterPack | null | undefined) => JSON.stringify([pack?.charactersMd,pack?.propsMd,pack?.locationsMd]);
    const oldTables = assetTablesFingerprint(plan.writerPack);
    const oldCanon = JSON.stringify(projectBible?.assetCanon ?? null);
    const isCurrent = () => currentVoiceStoryboardScope.current === scope && storyFingerprint(latestDraftSnapshotRef.current?.writerSession.writerPack) === sourceFingerprint;
    if (storyAssetRefreshLock.current) { toast.error("原资产更新仍在执行，请查询原任务。"); return; }
    storyAssetRefreshLock.current = true;
    setWriterBusy(true);
    setFactoryProgress("按已确认修改更新道具、服装与场景设定…");
    try {
      const record = await runManhuaStoryAssetRefresh({
        storage: localStorage, key: storyAssetRefreshKey, operationId: crypto.randomUUID(), scopeKey: scope, sourceFingerprint, isCurrent,
        generateSettings: async () => {
          const result = await optimizeCopyMutation.mutateAsync({
            sourceText: buildManhuaStoryAssetRefreshPrompt({pack:plan.writerPack,changedEpisodeIndexes:plan.changedEpisodeIndexes}),
            optimizationBrief: "只更新受已接受剧情影响的资产设定，严格保留其余集、原人物身份及旧资产，不输出剧情或分镜。",
            factoryTextStage: "assets", writerModel: manhuaWriterAuxModel(writerModel),
          });
          return result.result.optimizedMarkdown;
        },
        applySettingsAndGenerateImages: async (rawMarkdown, controls) => {
          controls.assertCurrent();
          const beforeSettings = latestDraftSnapshotRef.current?.writerSession;
          if (assetTablesFingerprint(beforeSettings?.writerPack)!==oldTables || JSON.stringify(beforeSettings?.projectBible?.assetCanon ?? null)!==oldCanon) throw new Error("生成期间资产设定已改变，完整模型原文保留，未覆盖新设定或继续出图。");
          const refresh = parseManhuaStoryAssetRefresh({rawMarkdown,pack:plan.writerPack,changedEpisodeIndexes:plan.changedEpisodeIndexes,previousCanon:projectBible?.assetCanon});
          const nextPack = {...plan.writerPack,...refresh.tables};
          nextPack.rawMarkdown = formatManhuaWriterPackMarkdown({...nextPack,rawMarkdown:""});
          const snapshot = latestDraftSnapshotRef.current;
          if (!snapshot) throw new Error("当前作品快照不可用，资产原文已保留，未出图。");
          const nextBible = snapshot.writerSession.projectBible ? {...snapshot.writerSession.projectBible,assetCanon:refresh.assetCanon} : null;
          const nextSession = buildManhuaWriterSession({...snapshot.writerSession,writerPack:nextPack,projectBible:nextBible,writerConfirmed:false,directorUnlocked:false});
          const before = localStorage.getItem(MANHUA_WRITER_SESSION_LS_KEY);
          const json = serializeManhuaWriterSession(nextSession);
          controls.assertCurrent();
          try {
            localStorage.setItem(MANHUA_WRITER_SESSION_LS_KEY,json);
            if (localStorage.getItem(MANHUA_WRITER_SESSION_LS_KEY)!==json) throw new Error("资产设定保存不完整，原文已保留，未出图。");
          } catch (error) {
            if (before!==null) { try { localStorage.setItem(MANHUA_WRITER_SESSION_LS_KEY,before); } catch { /* 原采用备份和模型原文仍保留。 */ } }
            throw error;
          }
          latestDraftSnapshotRef.current={...snapshot,writerSession:nextSession};
          setWriterPack(nextPack); setProjectBible(nextBible);
          const affected = new Set([...refresh.addedAnchorIds,...refresh.changedAnchorIds]);
          if (!affected.size) return {planned:0,completed:0};
          // 原采用事务已保留完整画布；另存旧设定图到原暂存区便于逐图找回。
          stashManhuaAssetBlocksBeforePurge(plan.canvas.blocks.filter(block=>affected.has(seedIdFromManhuaSheetBlockId(block.id))),projectBible?.assetCanon);
          let receipt: {planned:number;completed:number} | undefined;
          await confirmAssetsAndPrepareImages({
            assetCanonOverride:refresh.assetCanon,episodesOverride:nextPack.episodes,episodeIndexOverride:plan.focusEpisode,
            graphOverride:plan.canvas,onlyAnchorIds:refresh.addedAnchorIds,regenerateAnchorIds:refresh.changedAnchorIds,
            preserveCharacterFaceIds:refresh.characterIds,assertCurrent:controls.assertCurrent,isCurrent,onImageTaskCreated:controls.onImageTaskCreated,
            onReceipt:value=>{receipt={planned:value.planned,completed:value.completed};},
          });
          if (!receipt) throw new Error("资产图片未取得完整回执，请查看原任务记录；已保存的剧情、设定和旧图保留，不自动重提。");
          return receipt;
        },
      });
      if (currentVoiceStoryboardScope.current===scope) {
        setStoryAssetRefresh(record);
        toast.success(record.result?.planned ? "本次剧情涉及的资产设定与图片已更新，请核对新图。" : "资产设定已核对，本次没有需要重出的图片。");
      }
    } catch (error) {
      if (currentVoiceStoryboardScope.current===scope) {
        if (error instanceof ManhuaStoryAssetRefreshRunError && error.record) setStoryAssetRefresh(error.record);
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "资产更新未完成，原任务保留。");
      }
    } finally {
      storyAssetRefreshLock.current = false;
      if (currentVoiceStoryboardScope.current===scope) { setWriterBusy(false); setFactoryProgress(""); }
    }
  }

  const advisorRewriteAdoptionBusyRef = useRef(false);
  const advisorRewriteRuntimeBusyRef = useRef(false);
  advisorRewriteRuntimeBusyRef.current = storyAssetRefreshLock.current || writerBusy || factoryBusy || assembleBusy || burnSubtitleBusy || Boolean(segmentRefBusyId) || Boolean(assetStandardizeBusyId) || asset3dBusyIds.length > 0 || sceneWorldBusyIds.length > 0;
  function applyTemplateRewriteCandidate(input: AdvisorRewriteCandidate): Promise<boolean> { return applyTemplateRewriteCandidates([input]); }
  async function applyTemplateRewriteCandidates(inputs: AdvisorRewriteCandidate[], manualEdit?: ManualEpisodeEdit, options: { refreshAssets: boolean } = { refreshAssets: true }): Promise<boolean> {
    if (advisorRewriteAdoptionBusyRef.current) { toast.message("正文正在安全保存，请勿重复采用。"); return false; }
    advisorRewriteAdoptionBusyRef.current = true;
    try {
      let plan: ReturnType<typeof prepareAdvisorRewriteAdoption>;
      try {
        const input = { writerPack, projectBible, blocks, edges,
          overlays: directorBoardMotionOverlayBySegment,
          busy: storyAssetRefreshLock.current || writerBusy || factoryBusy || assembleBusy || burnSubtitleBusy || Boolean(segmentRefBusyId) || Boolean(assetStandardizeBusyId) || asset3dBusyIds.length > 0 || sceneWorldBusyIds.length > 0 };
        plan = manualEdit ? prepareManualEpisodeEditAdoption({...input,edit:manualEdit}) : prepareAdvisorRewriteBatchAdoption({...input,candidates:inputs});
        await persistAdvisorRewriteAdoptionWithSnapshot({ plan, beforeCommit: () => {
          if (advisorRewriteRuntimeBusyRef.current || storyAssetRefreshLock.current || advisorRewriteHasActiveWork(blocksRef.current)) throw new Error("备份期间已提交其他制作任务，旧稿保留，未采用改写。");
        }, original: { writerPack: writerPack!, projectBible, blocks, edges, overlays: directorBoardMotionOverlayBySegment },
          userId: String(user?.id ?? "local"), backupId: crypto.randomUUID(), createdAt: new Date().toISOString() });
      } catch (error) {
        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "改写未能安全保存，未采用。");
        return false;
      }
      const { candidate, writerPack: nextPack, canvas: cleaned, overlays } = plan;
      // Save succeeded and stale-candidate validation passed. Preserve this exact
      // adoption's voice session; imports/manual edits still invalidate the key.
      advisorMountContinuation.current = {
        draftKey: manhuaAdvisorMountKey(user?.id != null ? String(user.id) : undefined, projectBible?.confirmedAt, nextPack),
        mountedKey: advisorComponentKey,
      };
      setBlocks(cleaned.blocks);
      setEdges(cleaned.edges);
      bumpManhuaOutboundEpoch();
      setDirectorBoardMotionOverlayBySegment(overlays);
      materializedBoardIdsRef.current.clear();
      setWriterPackDiff(diffManhuaWriterPacks(writerPack, nextPack));
      setWriterPack(nextPack);
      setWriterConfirmed(false);
      setDirectorUnlocked(false);
      setWorkflowPhase("outline");
      setWriterFocusEpisode(candidate.episodeIndex);
      setWriterConfirmBlockers([]);
      setAdvisorFocusSection(null);
      // 先同步本轮已落盘快照，自动更新读取这份已接受正文，不读上一渲染的旧稿。
      if (latestDraftSnapshotRef.current) latestDraftSnapshotRef.current = {
        ...latestDraftSnapshotRef.current, blocks:cleaned.blocks, edges:cleaned.edges,
        writerSession:buildManhuaWriterSession({...latestDraftSnapshotRef.current.writerSession,writerPack:nextPack,writerConfirmed:false,directorUnlocked:false,workflowPhase:"outline"}),
      };
      blocksRef.current = cleaned.blocks;
      if (options.refreshAssets) void refreshStoryAssetsAfterAdoption(plan);
      // 套用不是关闭顾问；继续显示结果与备份入口。
      return true;
    } finally { advisorRewriteAdoptionBusyRef.current = false; }
  }

  function renderEpisodeTextEditor(episode: NonNullable<typeof writerPack>["episodes"][number]) {
    const busyReason = writerBusy || factoryBusy || advisorRewriteHasActiveWork(blocks) ? "制作任务仍在执行，可继续编辑草稿，待回执后再确认写回。" : undefined;
    return <div className="space-y-3"><ManhuaEpisodeTextEditor key={`${voiceStoryboardScope}:${episode.index}`} scopeKey={voiceStoryboardScope}
      episode={episode} busyReason={busyReason}
      onApplyEdit={(edit,options)=>applyTemplateRewriteCandidates([],edit,options)} />
      <ManhuaStoryboardImportEditor scopeKey={voiceStoryboardScope} episode={episode}
        capacityMode={getManhuaSegmentCapacityMode(segmentCapacityModeByEpisode, episode.index)}
        onChangeCapacityMode={mode => setSegmentCapacityModeForEpisode(episode.index, mode)}
        busyReason={busyReason || (!writerConfirmed ? "请先确认本集正文" : cloudConflict ? "请先处理云端版本冲突" : undefined)}
        onPrepare={text => prepareImportedStoryboard(episode.index, text)} />
    </div>;
  }

  const advisorInWorkflowRail = manhuaUiMode === "workbench" && !(immersiveWorkbench && immersiveExtrasOpen);
  const creativeAdvisorAction = (
    <div className="flex shrink-0 flex-wrap items-center gap-2" data-manhua-creative-tools>
    <button
      type="button"
      data-manhua-advisor-open
      data-manhua-advisor-header
      aria-expanded={advisorOpen}
      aria-label={`创作顾问${advisorNeedsAttention ? `，${advisorNeedsAttention} 项需处理` : ""}`}
      className="shrink-0 whitespace-nowrap rounded-lg border border-cyan-300/35 bg-cyan-400/10 px-3 py-2 text-[18px] font-bold text-cyan-100 hover:bg-cyan-400/20"
      onClick={() => { setAdvisorPrevisClipId(null); advisor3dOpenVersion.current += 1; setAdvisor3dContext(undefined); setAdvisorFocusSection(null); chooseAdvisorVisibility(true); setAdvisorNudge(null); }}
    >
      创作顾问<span aria-live="polite">{advisorNeedsAttention ? ` (${advisorNeedsAttention})` : ""}</span>
    </button>
    <ManhuaOverseasLibraryButton enabled={Boolean(user?.id)} onPrepareQuestion={prepareOverseasQuestion} />
    </div>
  );

  /** 1110 MV 多人互动镜头：打开顾问白模页（目标=镜头块），submit 时自动提问一次；额度、超额确认沿用面板，不另扣费。 */
  function openMvShotAdvisorPrevis(clipId: string, question: string, submit: boolean) {
    const unavailable = mvShotPrevisBridgeUnavailableZh({ userId: user?.id, factoryBusy: Boolean(factoryBusy) });
    if (unavailable) throw new Error(unavailable);
    if (factoryBusy) throw new Error("正在制作中，结束后再生成白模");
    const clip = blocksRef.current.find(b => b.id === clipId && !b.archivedFromPreviousScript);
    if (!clip?.musicMvShot || !clip.previsStudio?.advisorShotSource) throw new Error("本镜白模基线尚未保存，未打开顾问");
    advisor3dOpenVersion.current += 1; setAdvisor3dContext(undefined);
    setAdvisorPreviewSelection({ clipId });
    setAdvisorPrevisClipId(clipId); setAdvisorFocusSection(null); chooseAdvisorVisibility(true); setAdvisorNudge(null);
    setAdvisorQuestionSeed({ id: crypto.randomUUID(), question, projectKey: advisorComponentKey, ...(submit ? { submit: true } : {}) });
  }

  /** 交 FreeformCanvas → MV 参考选择的桥（MvPrevisBridge 形状）；预览宿主卸载时只回收 MV 自己挂的宿主。 */
  const mvPrevisBridge = isMvProject ? {
    open: openMvShotAdvisorPrevis,
    onPreviewHostChange: (host: HTMLDivElement | null) => setAdvisorPreviewHost(prev => host ?? (prev?.dataset.mvPrevisHost != null ? null : prev)),
    activeClipId: advisorPrevisClipId ?? undefined,
    ...(mvShotPrevisBridgeUnavailableZh({ userId: user?.id, factoryBusy: Boolean(factoryBusy) }) ? { unavailableZh: mvShotPrevisBridgeUnavailableZh({ userId: user?.id, factoryBusy: Boolean(factoryBusy) }) } : {}),
  } : undefined;

  function prepareOverseasQuestion(question: string) {
    setAdvisorPrevisClipId(null); advisor3dOpenVersion.current += 1; setAdvisor3dContext(undefined);
    setAdvisorFocusSection(null); chooseAdvisorVisibility(true); setAdvisorNudge(null);
    setAdvisorQuestionSeed({ id: crypto.randomUUID(), question, projectKey: advisorComponentKey });
  }

  const workspaceToolbar = (
            <div data-manhua-workspace-topbar={immersiveWorkbench ? "compact" : undefined} className={immersiveWorkbench ? "flex min-w-0 flex-1 items-center justify-between gap-3" : "flex shrink-0 flex-wrap items-center justify-between gap-3"}>
              {immersiveWorkbench ? (
                <nav aria-label="漫剧工厂工作区" className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto whitespace-nowrap py-1 text-xs sm:gap-4">
                  <button
                    type="button"
                    aria-current={immersiveWorkspaceView === "workbench" ? "page" : undefined}
                    className={`border-b pb-1 transition ${
                      immersiveWorkspaceView === "workbench"
                        ? "border-cyan-300 font-semibold text-cyan-50"
                        : "border-transparent text-white/55 hover:text-white"
                    }`}
                    onClick={closeClipDockToWorkbench}
                  >
                    工作台
                  </button>
                  <button
                    type="button"
                    aria-current={immersiveWorkspaceView === "topic" ? "page" : undefined}
                    className={`border-b pb-1 transition ${
                      immersiveWorkspaceView === "topic"
                        ? "border-cyan-300 font-semibold text-cyan-50"
                        : "border-transparent text-white/55 hover:text-white"
                    }`}
                    onClick={() => {
                      setImmersiveWorkspaceView("topic");
                      window.setTimeout(() => {
                        document
                          .getElementById("manhua-factory-zone")
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }, 40);
                    }}
                  >
                    编剧
                  </button>
                  <button
                    type="button"
                    aria-current={immersiveWorkspaceView === "clip_dock" ? "page" : undefined}
                    className={`border-b pb-1 transition ${
                      immersiveWorkspaceView === "clip_dock"
                        ? "border-cyan-300 font-semibold text-cyan-50"
                        : "border-transparent text-white/55 hover:text-white"
                    }`}
                    onClick={() => {
                      setImmersiveWorkspaceView("clip_dock");
                      window.setTimeout(() => {
                        document
                          .getElementById("manhua-clip-dock-zone")
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }, 40);
                    }}
                  >
                    成片与后期
                  </button>
                  <button
                    type="button"
                    className="border-b border-transparent pb-1 font-medium text-white/55 transition hover:text-white"
                    disabled={Boolean(factoryBusy || writerBusy || assembleBusy)}
                        onClick={() => selectCanvasMode("freeform")}
                    title="切到自由画布"
                  >
                    自由画布
                  </button>
                </nav>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs text-primary">
                  {/* 0903 用户令：模式互切钉在标题旁边显眼处，不藏边角 */}
                  {canvasMode === "manhua" ? (
                    <>
                      <Clapperboard className="h-3.5 w-3.5" />
                      漫剧创作
                      <button
                        type="button"
                        disabled={Boolean(factoryBusy || writerBusy || assembleBusy)}
                        onClick={() => selectCanvasMode("freeform")}
                        className="ml-1 rounded-full border border-white/25 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/85 hover:bg-white/20"
                        title="切到自由画布"
                      >
                        ⇄ 自由画布
                      </button>
                    </>
                  ) : canvasMode === "freeform" ? (
                    <>
                      <LayoutTemplate className="h-3.5 w-3.5" />
                      {isMvProject ? "MV 工作流" : "自由画布"}
                      {!isMvProject && <button
                        type="button"
                        disabled={Boolean(factoryBusy || writerBusy || assembleBusy)}
                        onClick={() => selectCanvasMode("manhua")}
                        className="ml-1 rounded-full border border-white/25 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/85 hover:bg-white/20"
                        title="切到漫剧工厂"
                      >
                        ⇄ 漫剧工厂
                      </button>}
                    </>
                  ) : (
                    <>
                      <Clapperboard className="h-3.5 w-3.5" />
                      创作画布
                    </>
                  )}
                </div>
              )}
              {canvasMode === "manhua" && !advisorInWorkflowRail ? creativeAdvisorAction : null}
              <details
                key={immersiveWorkbench ? "compact-tools" : "full-tools"}
                data-canvas-workspace-tools
                open={!immersiveWorkbench}
                className={immersiveWorkbench ? "relative shrink-0 text-xs" : ""}
              >
                <summary className={immersiveWorkbench ? "cursor-pointer list-none rounded-md border border-white/15 px-2 py-1.5 text-white/65" : "hidden"}>
                  工具
                </summary>
              <div className={immersiveWorkbench ? "absolute right-0 top-full z-40 flex w-64 overflow-y-auto flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-[#101821] p-3 shadow-xl" : "flex flex-wrap items-center gap-2"} style={immersiveWorkbench ? { marginTop: workspaceHeaderHeight, maxHeight: `calc(100dvh - ${workspaceHeaderHeight + 64}px)` } : undefined}>
                {canvasMode === "manhua" ? (
                  /* 备份中心(0820 用户拍板):备份/倒出/回填坐一起,随时可选;15 分钟自动增量备份兜底 */
                  <div className="relative" data-canvas-backup-menu>
                    <select
                      value=""
                      disabled={cloudBackupBusy != null || factoryBusy || writerBusy}
                      className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] text-white/70 hover:bg-white/10 disabled:opacity-40"
                      title="备份/回填中心:上传云端、回填云端、导出/导入本机文件;每 15 分钟自动检查,有新增图片或节点才自动备份"
                      onChange={(e) => {
                        const v = e.target.value;
                        e.target.value = "";
                        if (v === "upload") void uploadCloudBackupNow();
                        else if (v === "restore") void restoreCloudBackupNow();
                        else if (v === "export") void exportBackupFile();
                        else if (v === "import") {
                          const input = document.createElement("input");
                          input.type = "file";
                          input.accept = ".zip,application/zip,application/json";
                          input.onchange = () => {
                            const f = input.files?.[0];
                            if (f) void importBackupFile(f);
                          };
                          input.click();
                        }
                      }}
                    >
                      <option value="" disabled>
                        {cloudBackupBusy === "upload"
                          ? "备份中…"
                          : cloudBackupBusy === "restore"
                            ? "回填中…"
                            : cloudBackupBusy === "export"
                              ? "导出中…"
                              : cloudBackupBusy === "import"
                                ? "导入中…"
                                : "备份 / 回填"}
                      </option>
                      <option value="upload" disabled={!cloudSyncReady}>
                        立即备份到云端
                      </option>
                      <option value="restore" disabled={!cloudSyncReady}>
                        从云端回填(先对比确认)
                      </option>
                      <option value="export">导出备份文件到本机</option>
                      <option value="import">从本机备份文件导入</option>
                    </select>
                    {backupExportProgress && <p role="status" aria-live="polite" className="mt-1 max-w-56 text-[10px] text-white/70">{backupExportProgress} 请勿重复操作。</p>}
                  </div>
                ) : null}
                <OpenAiImageVariantSwitch compact hideModelNames />
                {canShowCanvasDebug ? (
                  <button
                    type="button"
                    onClick={() => setDebugMode((v) => !v)}
                    className={`rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] transition ${
                      debugMode
                        ? "border-[#49e6ff]/30 bg-[rgba(73,230,255,0.12)] text-[#8cefff]"
                        : "border-white/10 bg-white/5 text-[#b7add8] hover:bg-white/10"
                    }`}
                  >
                    {debugMode ? "Debug On" : "Debug Off"}
                  </button>
                ) : null}
                {canvasMode !== "pick" && !immersiveWorkbench ? (
                  <button
                    type="button"
                    onClick={() => selectCanvasMode("pick")}
                    className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white"
                  >
                    切换模式
                  </button>
                ) : null}
              </div>
              </details>
            </div>
  );

async function runAdvisorWriterTrial() {
    if (trialWriterMutation.isPending || writerBusy || factoryBusy) throw new Error("原试写尚在运行，未重复提交。");
    if (novelDraft?.enabled) throw new Error("小说底本不使用题材试写入口。");
    if (!selectedViralTemplate || (!factoryTopic.trim() && !writerBrief.trim())) throw new Error("请先确定题材与模板。");
    const topic = factoryTopic.trim(), brief = writerBrief.trim();
    const requestId = crypto.randomUUID();
    const scope = JSON.stringify(manhuaOutboundContextRef.current);
    setTrialWriterError(""); setTrialWriterDismissed(false);
    try {
      // 免费试写只走线路一 / 二（线路三成本高，不进免费额度）；选了线路三时明示用线路一试写
      const trialModel = manhuaWriterAuxModel(writerModel);
      const res = await trialWriterMutation.mutateAsync({ requestId, model: trialModel, publicTemplateId, topic: topic || undefined, brief: brief || undefined });
      if (JSON.stringify(manhuaOutboundContextRef.current) !== scope) throw new Error("试写已返回原作品历史，作品已切换，未覆盖当前对比区");
      setTrialWriterResult(res); setTrialWriterInput({ topic, brief, publicTemplateId, model: trialModel });
      void trialWriterQuotaQuery.refetch(); void trialWriterRecentQuery.refetch();
      window.requestAnimationFrame(() => {
        const comparison = document.querySelector<HTMLElement>("[data-manhua-template-trial-compare]");
        comparison?.scrollIntoView({ behavior: "smooth", block: "start" });
        comparison?.focus({ preventScroll: true });
      });
      return JSON.stringify({ status: "candidate_ready", requestId, templateFingerprint: res.templateFingerprint, note: "试写对比已展示，尚未扩写或覆盖正文。" });
    } catch (error) {
      if (JSON.stringify(manhuaOutboundContextRef.current) === scope) setTrialWriterError(maskMediaProviderDetails(error instanceof Error ? error.message : "试写未确认"));
      void trialWriterQuotaQuery.refetch(); void trialWriterRecentQuery.refetch(); throw error;
    }
  }

  function applyClipEditTrims(updates: Array<{ clipBlockId: string; trim: NonNullable<CanvasBlock["manhuaEditTrim"]> }>) {
    const current = blocksRef.current;
    if (factoryBusy || cloudConflict || !updates.length || updates.some(update => !current.some(block => block.id === update.clipBlockId && !block.archivedFromPreviousScript && !["running", "queued"].includes(block.videoTaskStatus || "") && block.status !== "running"))) return false;
    const trims = new Map(updates.map(update => [update.clipBlockId, update.trim]));
    const next = current.map(block => trims.has(block.id) ? { ...block, manhuaEditTrim: trims.get(block.id) } : block);
    if (!saveCanvasState(next, edges)) return false;
    blocksRef.current = next;
    if (latestDraftSnapshotRef.current) latestDraftSnapshotRef.current = { ...latestDraftSnapshotRef.current, blocks: next };
    setBlocks(next);
    return true;
  }
  function applyEditTransition(episode: number, next: "cut" | "fade") {
    const snapshot = latestDraftSnapshotRef.current;
    if (!snapshot || cloudConflict || factoryBusy) throw new Error("当前作品不能保存转场，原设置保留");
    const updated = { ...editTransitionByEpisode, [String(episode)]: next };
    const nextSession = buildManhuaWriterSession({ ...snapshot.writerSession, editTransitionByEpisode: updated });
    const json = serializeManhuaWriterSession(nextSession);
    localStorage.setItem(MANHUA_WRITER_SESSION_LS_KEY, json);
    if (localStorage.getItem(MANHUA_WRITER_SESSION_LS_KEY) !== json) throw new Error("转场未完整保存");
    latestDraftSnapshotRef.current = { ...snapshot, writerSession: nextSession };
    setEditTransitionByEpisode(updated);
  }

  const executeAdvisorWorkspaceAction = async (action: Parameters<NonNullable<React.ComponentProps<typeof ManhuaCreativeAdvisorPanel>["onVoiceProduction"]>>[0], signal: AbortSignal) => {
    if (action.action === "knowledge") {
      if (signal.aborted) throw new Error("请求已结束，未扫描");
      const state = action.operation === "refresh"
        ? await refreshAdvisorKnowledgeMutation.mutateAsync()
        : await trpcUtils.mvAnalysis.inspectAdvisorKnowledge.fetch();
      trpcUtils.mvAnalysis.inspectAdvisorKnowledge.setData(undefined, state);
      if (signal.aborted) throw new Error("请求已结束；目录读取结果保留，未修改作品");
      return JSON.stringify(state);
    }
          signal.throwIfAborted();
          const readOnly=action.action==="inspect" || ("operation" in action && action.operation==="inspect");
          if(!readOnly && (writerBusy || factoryBusy || cloudConflict))throw new Error("工作区忙或云稿冲突，未提交制作。");
          if (action.action === "writer") {
            if (action.operation === "inspect") return JSON.stringify({ topic: factoryTopic, brief: writerBrief, templateId: publicTemplateId, episodeCount: writerEpisodeCount, confirmed: writerConfirmed, templates: approvedViralTemplateCards.map(t=>({id:t.publicId,label:t.nameZh})), trialReady: Boolean(trialWriterResult), expandRequestId: writerExpandRetryRef.current?.requestId });
            if (action.operation !== "configure" && [action.topic,action.brief,action.templateId,action.episodeCount].some(value=>value!==undefined)) throw new Error("先确认并保存剧本配置，再执行生成，不能混用尚未写入的参数。");
            if (action.operation === "configure") {
              if (action.templateId && !approvedViralTemplateCards.some(t=>t.publicId===action.templateId)) throw new Error("模板不在当前已批准清单，未修改。");
              if (action.episodeCount!==undefined && (action.episodeCount<MANHUA_WRITER_GENERATION_MIN || action.episodeCount>MANHUA_WRITER_EPISODE_MAX)) throw new Error("集数不在原编剧入口允许范围，未修改。");
              if (!window.confirm("保存本次题材、补充条件、模板或集数？正文和已有素材暂不变。")) return "用户取消，未改配置。";
              if(writerPack) backupVoiceProduction();
              if(action.topic!==undefined)setFactoryTopic(action.topic);
              if(action.brief!==undefined)setWriterBrief(action.brief);
              if(action.templateId!==undefined)setPublicTemplateId(action.templateId);
              if(action.episodeCount!==undefined)setWriterEpisodeCount(action.episodeCount);
              return JSON.stringify({status:"configured",note:"已更新编剧入口配置；尚未试写、扩写或确认正文。下一步请重新读取配置。"});
            }
            if (action.operation === "trial") {
              if(!window.confirm("按当前题材与模板使用本次试写额度？结果先作对比，不覆盖正文。")) return "用户取消试写。";
              return runAdvisorWriterTrial();
            }
            if (action.operation === "expand") {
              if(writerPack) backupVoiceProduction();
              await expandWriterRoom(trialWriterResult ? {templateTrialFingerprint:trialWriterResult.templateFingerprint} : undefined);
              return JSON.stringify({status:"handled",requestId:writerExpandRetryRef.current?.requestId,note:"原扩写入口已处理；取消、失败及完整结果以原入口回执为准，未自动确认剧本。"});
            }
            if (!window.confirm("确认当前剧本并按原流程更新导演与资产设定？原入口仍执行完整门禁。")) return "用户取消剧本确认。";
            backupVoiceProduction();
            return await confirmWriterToDirector() ? "剧本已通过原入口确认，已进入后续工作流。" : "剧本未通过原门禁，原稿保留，请查看阻断项。";
          }
          if (action.action === "asset") {
            const anchor = [...(projectBible?.assetCanon?.characters||[]),...(projectBible?.assetCanon?.locations||[]),...(projectBible?.assetCanon?.props||[])].find(a=>a.id===action.anchorId);
            if(action.operation === "inspect") return JSON.stringify({ assets:latestCustomAssetRefs.current.map(r=>({id:r.id,labelZh:r.labelZh,role:r.role,refDuty:r.refDuty,claimedAnchorIds:r.claimedAnchorIds,primaryBindings:r.primaryBindings,reviewStatus:r.reviewStatus})), library:(libraryPickerQuery.data?.items||[]).map(item=>({id:item.publicId,role:item.role})) });
            if(["configure","claim","primary","acceptReview"].includes(action.operation)) {
              const ref=latestCustomAssetRefs.current.find(r=>r.id===action.assetId);
              if(!ref)throw new Error("所选参考图不属于当前作品，未修改");
              if(action.operation==="claim") {
                const options=ref.role==="character"?projectBible?.assetCanon?.characters:ref.role==="scene"?projectBible?.assetCanon?.locations:ref.role==="prop"?projectBible?.assetCanon?.props:undefined;
                if(!action.anchorIds || action.anchorIds.some(id=>!options?.some(a=>a.id===id)))throw new Error("认领锚点须来自当前剧本同类资产，未绑定");
              }
              if(action.operation==="primary" && (!anchor || ref.role!=="character" || ref.refDuty!==action.duty || ref.reviewStatus==="needs_review" || !projectBible?.assetCanon?.characters.some(a=>a.id===anchor.id)))throw new Error("只能把已核对的人物图选为对应锁脸或妆造参考，未采用");
              if(!window.confirm(`修改「${ref.labelZh||ref.id}」的${action.operation==="claim"?"剧本认领":action.operation==="primary"?"当前参考采用":action.operation==="acceptReview"?"人工审核状态":"分类、名称或参考职责"}？请先核对原图与本次方案，原版本先备份，不生成新图。`))return "用户取消资产管理操作。";
              backupVoiceProduction();
              if(action.operation==="configure") {
                if(!action.metadata)throw new Error("资产修改字段为空");
                if(action.metadata.role)setCustomAssetRole(ref.id,action.metadata.role);
                if(action.metadata.labelZh)setCustomAssetLabel(ref.id,action.metadata.labelZh);
                if(action.metadata.refDuty)setCustomAssetDuty(ref.id,action.metadata.refDuty);
              } else if(action.operation==="claim")setCustomAssetClaims(ref.id,action.anchorIds!);
              else if(action.operation==="acceptReview")acceptCustomAssetReview(ref.id);
              else {
                const group=latestCustomAssetRefs.current.filter(r=>r.role==="character" && r.refDuty===action.duty && customAssetRefClaimsAnchor(r,anchor!)).map(r=>r.id);
                setCharacterPrimaryRef(ref.id,anchor!.id,action.duty!,group);
              }
              return JSON.stringify({status:"handled",assetId:ref.id,note:"原资产管理入口已处理，旧图与改前备份保留；保存恢复与实际生成输入另行验收。"});
            }
            if(action.operation === "adopt") {
              if(!window.confirm("将当前集已生成的设定图采用到个人库？不会重新生成。")) return "用户取消资产采用。";
              await adoptEpisodeSheetsToMyLibrary(); return "原资产采用入口已处理，请查看个人库回执；未重新出图。";
            }
            if(!anchor)throw new Error("资产不在当前确认剧本，请读取真实anchorId。");
            if(action.operation === "select") {
              const library = (libraryPickerQuery.data?.items||[]).find(item=>String(item.publicId)===action.libraryId);
              if(!library)throw new Error("未找到所选库资产，请先打开资产库取得真实libraryId。");
              if(!window.confirm("以所选库资产替换本资产主设定图？沿原入口计费，原图先备份。"))return "用户取消，未换图。";
              backupVoiceProduction(); await swapManhuaAssetSheetFromLibrary(anchor.id,library.imageUrl);
              return "原库图替换入口已处理，以资产卡和原费用回执为准。";
            }
            if(!action.question)throw new Error("请说明本次资产需要怎样修改，未重新生成。");
            if(!window.confirm(`按以下要求修改这项设定图？原入口另核对费用。\n${action.question}`))return "用户取消设定图修改。";
            backupVoiceProduction(); let receipt: object|undefined;
            await confirmAssetsAndPrepareImages({regenerateAnchorIds:[anchor.id],regenerateNoteZh:action.question,onReceipt:value=>{receipt=value}});
            return receipt ? JSON.stringify(receipt) : "未取得新的出图回执，请查原资产卡，不能重复生成。";
          }
          if (action.action === "storyboardRecovery") {
            if(!voiceStoryboard || voiceStoryboard.episode!==action.episode || voiceStoryboard.scope!==voiceStoryboardScope) throw new Error("当前作品没有这集的可恢复分镜记录。");
            if(action.operation === "inspect") return JSON.stringify({id:voiceStoryboard.id,episode:voiceStoryboard.episode,status:voiceStoryboard.status,resultState:voiceStoryboardResultState(voiceStoryboard),hasFullText:Boolean(voiceStoryboard.text),taskId:voiceStoryboard.upstreamTaskId,error:voiceStoryboard.error});
            if(action.operation === "archive") {await archiveVoiceStoryboardCandidate();return "原分镜归档入口已处理，原请求保留，没有自动重新生成。";}
            return prepareVoiceStoryboard(action.episode,voiceStoryboard.question||"核对原分镜结果",signal,true,true);
          }
          if (action.action === "generate") {
            if(action.episode!==writerFocusEpisode)throw new Error("请先切到目标集再准备生成，未操作其他集。");
            const targets=blocksRef.current.filter(b=>!b.archivedFromPreviousScript && (getBlockEpisodeIndex(b)??1)===action.episode && (action.operation==="keyart" ? b.id.startsWith("keyart-") : isManhuaClipBlockId(b.id)));
            const selected=action.blockId ? targets.find(b=>b.id===action.blockId) : undefined;
            if(action.blockId && !selected)throw new Error("目标节点不属于当前集，未生成。");
            if(action.operation!=="keyart" && !selected)throw new Error("正式视频、重拍与版本采用必须指定真实片段blockId，不批量猜选。");
            if(selected?.manhuaGenerationHold)throw new Error("本段已保留，不生成或重拍。");
            if(selected && (selected.status==="running" || ["queued","running"].includes(selected.videoTaskStatus||"")))throw new Error("原片段任务仍在途，请读取原编号，不重新提交");
            if(action.operation==="clip" && (selected?.outputUrl || selected?.outputUrls?.length))throw new Error("本段已有成片；请采用已有版本或明确选择单项重拍，未重复生成");
            if(action.operation==="selectVersion") {
              const versions=Array.from(new Set([selected!.outputUrl,...(selected!.outputUrls||[])].filter((url):url is string=>Boolean(url))));
              const url=action.versionIndex!==undefined ? versions[action.versionIndex] : undefined;
              if(!url)throw new Error("请先读取版本列表并明确选择编号。");
              if(!window.confirm("采用此片段版本？其他版本保留，原质检按既有规则重新核对。"))return "用户取消版本采用。";
              backupVoiceProduction();handleSelectClipVersion(selected!.id,url);return "已沿原入口选择片段版本，须重新核对质检。";
            }
            if(!window.confirm(`执行当前集${action.operation==="keyart"?"缺失分镜静帧":action.operation==="retake"?"指定片段重拍":"指定片段正式生成"}？原工作流会核对素材、输入和费用；不会自动重试。`))return "用户取消，未生成。";
            backupVoiceProduction();
            if(action.operation==="retake") {
              if(!action.variable)throw new Error("重拍须指定原入口支持的单项变量，未重拍。");
              handleRetakeClip(selected!.id,action.variable,{maxRetries:0,stopOnError:true});
              return "已交原重拍入口处理，以该片段任务回执为准；未确认任务时不重投。";
            }
            await runFactory(action.operation==="keyart"?"keyart":"clip",{episodeIndexes:[action.episode],...(selected?{targetBlockIds:[selected.id],...(action.operation==="clip"?{fragmentShotIndex:resolveClipLocalSegmentIndex(selected.id,selected.prompt,action.episode)}:{forceFromStage:"keyart" as const,keyartShotIndex:resolveKeyartShotIndex(selected.id,selected.prompt)})}:{}),keyartOnlyFromConfirmedShots:true,maxRetries:0,stopOnError:true});
            return JSON.stringify({status:"handled",blocks:blocksRef.current.filter(b=>targets.some(t=>t.id===b.id)).map(b=>({id:b.id,status:b.status,taskId:b.videoTaskId,taskStatus:b.videoTaskStatus,hasOutput:Boolean(b.outputUrl),error:b.error})),note:"原生产入口回执，错误或无任务编号不能当作提交成功。"});
          }
          if (action.action === "deliver") {
            if(action.episode!==writerFocusEpisode)throw new Error("请先切到目标集，未合片或修改其他集。");
            const final=blocksRef.current.find(b=>b.id===`final-e${String(action.episode).padStart(2,"0")}`);
            const versions=normalizeManhuaFinalVersionIdentities(final?.manhuaFinalVersions);
            if(action.operation==="inspect")return JSON.stringify({episode:action.episode,hasVideo:Boolean(finalAssembleVideoUrl),finalBlockId:final?.id,status:final?.status,taskId:final?.videoTaskId,subtitleTask:final?.manhuaFinalPostProd?{jobId:final.manhuaFinalPostProd.jobId,status:final.manhuaFinalPostProd.status}:undefined,versions:versions.map((v,index)=>({index,origin:v.origin})),subtitleReady:Boolean(finalSubtitleTimeline),busy:assembleBusy||burnSubtitleBusy});
            if(assembleBusy || burnSubtitleBusy)throw new Error("原合片或字幕任务尚未结束，请查原任务。");
            if(action.operation==="export") {
              if(!finalAssembleVideoUrl)throw new Error("本集没有可导出的成片。");
              const link=document.createElement("a");link.href=finalAssembleVideoUrl;link.download=`第${action.episode}集.mp4`;link.rel="noopener";link.click();
              return "已打开当前成片原下载入口；是否保存成功以浏览器为准。";
            }
            if(action.operation==="selectVersion") {
              const version=action.versionIndex!==undefined?versions[action.versionIndex]:undefined;
              if(!version)throw new Error("请读取并选择当前成片版本编号。");
              if(!window.confirm("切换到所选整集成片版本？原版本保留。"))return "用户取消版本选择。";
              backupVoiceProduction();handleSelectFinalVideoVersion(version.url);return "已沿原入口选择整集版本。";
            }
            if(!window.confirm(action.operation==="subtitle"?"按当前成片的原字幕时间表提交字幕烧录？原片保留。":"按当前剪辑顺序合成本集？沿原入口计费与完整性门禁，不重新生成视频。"))return "用户取消交付处理。";
            backupVoiceProduction();
            if(action.operation==="subtitle") {
              if(!finalSubtitleTimeline)throw new Error("当前版本缺少原字幕时间表，未提交。");
              await handleBurnSubtitle(buildManhuaSubtitleBurnSrt(finalSubtitleTimeline.cues));
            } else {
              const items=collectManhuaClipDockItems(blocksRef.current).filter(item=>item.episodeIndex===action.episode);
              const clips=collectManhuaAssembleClipsFromDock(items,{blocks:blocksRef.current}).filter(clip=>clip.episodeIndex===action.episode && clip.clipUrl);
              if(action.clipIds && (action.clipIds.length!==clips.length || clips.some(c=>!c.blockId || !action.clipIds!.includes(c.blockId))))throw new Error("必须按原剪辑台完整片段集合合片，不能漏段或偷偷改顺序。");
              await assembleManhuaFinal(clips);
            }
            return "原交付入口已处理，请看成片或字幕任务回执；成功状态及最终播放器另行验收。";
          }
          if(action.action === "modelControl") {
            const ref=latestCustomAssetRefs.current.find(r=>r.id===action.assetId);
            const eligibility=ref?evaluateManhuaAsset3dEligibility(ref):undefined;
            if(!canBuildManhua3d || !ref || !eligibility?.eligible)throw new Error("当前人物没有可操作的3D参考，未提交。");
            if(action.operation==="inspect")return JSON.stringify({assetId:ref.id,modelTaskId:eligibility.currentModel3d?.taskId,modelStatus:eligibility.currentModel3d?.status,multiview:ref.multiviewDraft?.views.map(v=>({view:v.view,available:Boolean(v.url)}))});
            if(action.operation==="multiviewSubmit") {
              await backupSceneProduction(signal);let receipt:{taskId:string;status:string}|undefined;
              await submitManhua3dMultiview(ref.id,value=>{receipt=value});
              return receipt?JSON.stringify(receipt):"未取得多视图建模提交回执，请检查原资产卡，不重复提交。";
            }
            if(action.operation==="multiview") {
              await backupSceneProduction(signal);await generateManhua3dMultiviewViews(ref.id);
              return "原多视图入口已处理，请看人物资产卡回执；未自动建模。";
            }
            if(!canUseManhua3d)throw new Error("当前账户未开放绑骨操作，未提交。");
            if(eligibility.currentModel3d?.status!=="succeeded")throw new Error("当前人物模型尚未成功，不能绑骨。");
            setWorkflowPhase("assets");setManhuaUiMode("workbench");setImmersiveWorkspaceView("workbench");
            setAdvisorRigRequest({id:crypto.randomUUID(),assetId:ref.id});
            const scope=voiceStoryboardScope;
            for(let attempt=0;attempt<25;attempt++) {
              signal.throwIfAborted();if(currentVoiceStoryboardScope.current!==scope)throw new Error("作品已切换，未操作模型。");
              const control=advisorModelControls.current.get(ref.id);
              if(control){if(action.operation!=="rigInspect")await backupSceneProduction(signal);return control(action,signal);}
              await new Promise(resolve=>setTimeout(resolve,200));
            }
            throw new Error("原绑骨面板尚未就绪，未提交任务。");
          }
          if(action.action === "worldControl") {
            if(!canUseManhua3d)throw new Error("当前账户未开放3D场景操作。");
            if (action.operation === "inspect" && !action.assetId) {
              return JSON.stringify({ worlds: latestCustomAssetRefs.current.filter(ref => ref.role === "scene").map(ref => {
                const world = evaluateManhuaWorld3dEligibility(ref).currentWorld3d;
                return { assetId: ref.id, labelZh: ref.labelZh, status: world?.status || "not_generated", taskId: world?.taskId, hasPreview: Boolean(world?.assets?.spz500kUrl) };
              }), note: "指定当前清单中的assetId后读取该世界的视角状态；未打开或关闭预览，未提交生成。" });
            }
            if (action.operation === "inspect" && !latestCustomAssetRefs.current.some(ref => ref.id === action.assetId && evaluateManhuaWorld3dEligibility(ref).currentWorld3d?.status === "succeeded")) throw new Error("当前场景没有成功世界可检查，请先读取世界清单；未提交生成。");
            if(action.operation==="exportFrame" && !latestCustomAssetRefs.current.some(r=>r.id===action.assetId && evaluateManhuaWorld3dEligibility(r).currentWorld3d?.status==="succeeded"))throw new Error("所选世界没有成功产物，未导出。");
            if(action.clipId && !blocksRef.current.some(b=>b.id===action.clipId && (getBlockEpisodeIndex(b)??1)===writerFocusEpisode && !b.archivedFromPreviousScript))throw new Error("片段不属于当前集，请先切集。");
            setManhuaUiMode("workbench");setImmersiveWorkspaceView("workbench");setWorkflowPhase("storyboard");
            setAdvisorWorldRequest({id:crypto.randomUUID(),assetId:action.assetId||"",clipId:action.clipId});
            const scope=voiceStoryboardScope;
            for(let attempt=0;attempt<25;attempt++) {
              signal.throwIfAborted();if(currentVoiceStoryboardScope.current!==scope)throw new Error("作品已切换，未操作场景。");
              if(advisorWorldControl.current){if(action.operation!=="inspect")await backupSceneProduction(signal);return advisorWorldControl.current(action,signal);}
              await new Promise(resolve=>setTimeout(resolve,200));
            }
            throw new Error("原场景工作台尚未就绪，未导出或采用。");
          }
          // 视频局部修改：只打开对应面板并预填；报价与提交须用户在面板确认
          if (action.action === "videoEdit") return advisorVideoEditHub.control(action, signal);
          if (action.action === "edit") {
            if (action.episode !== writerFocusEpisode) throw new Error("请先切换到目标集，再读取剪辑清单");
            const scope = voiceStoryboardScope;
            setManhuaUiMode("workbench"); setImmersiveWorkspaceView("workbench"); setWorkflowPhase("edit");
            for (let attempt = 0; attempt < 25; attempt++) {
              signal.throwIfAborted();
              if (currentVoiceStoryboardScope.current !== scope) throw new Error("作品已切换，未操作剪辑");
              if (advisorEditControl.current) {
                if (action.operation !== "inspect") backupVoiceProduction();
                return advisorEditControl.current(action, signal);
              }
              await new Promise(resolve => setTimeout(resolve, 200));
            }
            throw new Error("原剪辑台尚未就绪，未保存剪辑");
          }
          if(action.action === "creativeStudio") {
            const current=blocksRef.current;
            const choices=current.filter(b=>action.tool==="artMotion"?b.artMotion:b.imageWorld);
            const selected=choices.find(b=>b.id===action.blockId);
            if(action.operation==="inspect")return JSON.stringify({tool:action.tool,plans:(selected?[selected]:choices).map(b=>({blockId:b.id,revision:creativeStudioRevision(action.tool==="artMotion"?b.artMotion:b.imageWorld),state:action.tool==="artMotion"?b.artMotion:b.imageWorld})),assets:current.flatMap(b=>b.uploadedAssets).filter(a=>a.gcsUri).map(a=>({id:a.id,name:a.fileName,kind:a.kind,gcsUri:a.gcsUri})),note:"只读方案，生成与采用在工作台明确确认。"});
            if(!selected)throw new Error("当前作品不存在这个方案，请先读取真实清单");
            const savedState=action.tool==="artMotion"?selected.artMotion:selected.imageWorld;
            if(action.operation==="configure"){
              if(action.revision!==creativeStudioRevision(savedState))throw new Error("方案已有新修改，请重新读取后再配置");
              signal.throwIfAborted();backupVoiceProduction();
              if(action.tool==="artMotion"){
                if(!action.spec||action.plan||!selected.artMotion)throw new Error("艺术动画需要完整动画方案");
                const own=new Set([...[...current.flatMap(b=>b.uploadedAssets),...creativeStudioAudioAssets(current)].map(a=>a.gcsUri),...(selected.artMotion.media??[]).map(a=>a.gcsUri)].filter(Boolean));
                if([action.spec.audioUri,...action.spec.cues.map(c=>c.imageUri)].filter(Boolean).some(uri=>!own.has(uri!)))throw new Error("动画引用须来自当前作品素材");
                const selectedUris=new Set([action.spec.audioUri,...action.spec.cues.map(c=>c.imageUri)]);
                const media=selected.artMotion.media??[];
                const additions=[...current.flatMap(b=>b.uploadedAssets),...creativeStudioAudioAssets(current)].filter(a=>a.gcsUri&&selectedUris.has(a.gcsUri)&&!media.some(m=>m.gcsUri===a.gcsUri)&&(a.kind==="image"||a.kind==="audio")).map(a=>({id:a.id,name:a.fileName,kind:a.kind as "image"|"audio",gcsUri:a.gcsUri!}));
                await persistArtMotionBlock(selected.id,{...selected.artMotion,spec:action.spec,media:[...media,...additions]},selected.artMotion);
              }else{
                if(!action.plan||action.spec||!selected.imageWorld)throw new Error("图片拆景需要完整拆景方案");
                await persistImageWorldBlocks([{expected:selected,next:{...selected,imageWorld:{...selected.imageWorld,plan:action.plan}}}]);
              }
              return "方案已保存，尚未生成、扣费或采用。请从工作台预览并确认下一步。";
            }
            if(canvasMode!=="freeform"){setManhuaUiMode("workbench");setImmersiveWorkspaceView("workbench");setWorkflowPhase("final");}
            const scope=voiceStoryboardScope;
            await new Promise(resolve=>setTimeout(resolve,100));signal.throwIfAborted();
            if(currentVoiceStoryboardScope.current!==scope)throw new Error("作品已切换，未打开旧方案");
            window.dispatchEvent(new CustomEvent(action.tool==="artMotion"?"art-motion-open":"image-world-open",{detail:{blockId:selected.id}}));
            return "已请求打开方案工作台；未生成或采用。";
          }
          if(action.action === "effects") {
            if(!vfxScopeKey)throw new Error("当前作品尚未就绪，未操作特效");
            const scope=voiceStoryboardScope;
            const effectsScope=currentVfxScopeRef.current;
            const epoch=manhuaOutboundEpochRef.current;
            if(action.tool === "scene" || action.tool === "generative") {
              const clips=blocksRef.current.filter(b=>!b.archivedFromPreviousScript&&isManhuaClipBlockId(b.id)&&(getBlockEpisodeIndex(b)??1)===writerFocusEpisode);
              if(!action.clipId&&action.operation==="inspect")return JSON.stringify({tool:action.tool,clips:clips.map(b=>({clipId:b.id,hasPrevis:Boolean(b.previsStudio),hasVideo:Boolean(b.outputUrl),...(action.tool==="scene"?{sceneEffects:b.previsStudio?.spec.sceneEffects||[]}:{})})),note:"指定clipId后读取该片段的sourceKey；不会建立新配置或提交任务"});
              const clip=clips.find(b=>b.id===action.clipId);
              if(!clip)throw new Error("当前集不存在目标片段，请重新读取清单");
              if(action.tool === "scene") {
                if(!clip.previsStudio)throw new Error("此片段尚无白模配置，请先从previs原入口打开");
                if(!canUseManhua3d)throw new Error("当前账户未开放白模操作");
              } else if(!clip.outputUrl)throw new Error("目标片段尚无原片，未打开生成式修改");
              setWorkflowPhase(action.tool==="scene"?"storyboard":"edit");
              setAdvisorPrevisRequest({id:crypto.randomUUID(),clipId:clip.id,episode:writerFocusEpisode,segment:resolveClipLocalSegmentIndex(clip.id,clip.prompt,writerFocusEpisode),tool:action.tool});
            } else setWorkflowPhase("final");
            setManhuaUiMode("workbench");setImmersiveWorkspaceView("workbench");
            const {executeAdvisorEffectsWhenReady}=await import("@/lib/manhuaAdvisorEffectsNavigation");
            return executeAdvisorEffectsWhenReady({action,signal,
              getControl:()=>advisorEffectsControls.current.get(`${vfxScopeKey}:${action.tool}`),
              isCurrent:()=>currentVoiceStoryboardScope.current===scope&&currentVfxScopeRef.current===effectsScope&&manhuaOutboundEpochRef.current===epoch,
              beforeMutation:backupVoiceProduction});
          }
          if(action.action === "scoring") {
            if(!postProdScopeKey)throw new Error("当前剧本尚未确认，未操作混音");
            const scope=voiceStoryboardScope;
            setManhuaUiMode("workbench");setImmersiveWorkspaceView("workbench");setWorkflowPhase("final");
            for(let attempt=0;attempt<25;attempt++) {
              signal.throwIfAborted();if(currentVoiceStoryboardScope.current!==scope)throw new Error("作品已切换，未操作混音");
              const control=advisorScoringControls.current.get(postProdScopeKey);
              if(control){if(action.operation!=="inspect")backupVoiceProduction();return control(action,signal);}
              await new Promise(resolve=>setTimeout(resolve,200));
            }
            throw new Error("原混音卡尚未就绪，未提交混音");
          }
          if (action.action === "bgm" || action.action === "audio") {
            const clip = blocksRef.current.find(b=>b.id===action.clipId && !b.archivedFromPreviousScript && isManhuaClipBlockId(b.id));
            if (!clip) throw new Error("当前作品不存在这个片段，请先读取真实片段清单。");
            if(clip.manhuaGenerationHold && action.operation!=="inspect")throw new Error("这段已保留，顾问不修改其配音或配乐；原片与原声保留。");
            const scope=voiceStoryboardScope;
            setWriterFocusEpisode(getBlockEpisodeIndex(clip) ?? 1);
            setManhuaUiMode("workbench"); setImmersiveWorkspaceView("workbench");
            setAudioVoiceClipId(clip.id);
            try {
              let control=audioVoiceControls.current.get(clip.id);
              for(let attempt=0;!control && attempt<25;attempt++) {
                if(signal.aborted || currentVoiceStoryboardScope.current!==scope) throw new Error("语音已结束或作品已切换，未操作配乐。");
                await new Promise(resolve=>setTimeout(resolve,200));
                control=audioVoiceControls.current.get(clip.id);
              }
              if(!control) throw new Error("本片段音轨区未就绪，请打开原片段音轨后继续，未提交生成。");
              if(action.action==="audio" && action.operation!=="inspect")backupVoiceProduction();
              return JSON.stringify(await control(action,signal));
            } finally { if(currentVoiceStoryboardScope.current===scope)setAudioVoiceClipId(undefined); }
          }
          if (action.action === "prepareStoryboard") return prepareVoiceStoryboard(action.episode, action.question, signal);
          if (action.action === "applyStoryboard") return applyVoiceStoryboard(action.episode);
          const assets = latestCustomAssetRefs.current;
          const canon = projectBible?.assetCanon;
          const anchors = [...(canon?.characters || []), ...(canon?.locations || []), ...(canon?.props || [])];
          if (action.action === "inspect") return JSON.stringify({
            episode: writerFocusEpisode,
            busy:writerBusy||factoryBusy,cloudConflict:Boolean(cloudConflict),
            writer:{topic:factoryTopic,brief:writerBrief,templateId:publicTemplateId,episodeCount:writerEpisodeCount,confirmed:writerConfirmed,templates:approvedViralTemplateCards.map(t=>({id:t.publicId,label:t.nameZh})),trialReady:Boolean(trialWriterResult)},
            operations:["writer","asset","modelControl","worldControl","generate","audio","scoring","edit","deliver","storyboardRecovery","effects","knowledge"],
            effects:{tools:["vfx","scene","title","transition","generative"],note:"用effects inspect读取当前素材、参数、sourceKey和候选；按原工作台提交、计费与采用"},
            scoring: advisorScoringControls.current.get(postProdScopeKey)
              ? JSON.parse(await advisorScoringControls.current.get(postProdScopeKey)!({action:"scoring",operation:"inspect"},signal))
              : {status:"unavailable",note:"原混音卡尚未就绪，先打开后读取scoring inspect；不能准备提交方案"},
            storyboard: voiceStoryboard?.scope === voiceStoryboardScope ? {episode:voiceStoryboard.episode,status:voiceStoryboard.status,error:voiceStoryboard.error,taskId:voiceStoryboard.upstreamTaskId} : null,
            anchors: anchors.map(a => ({id:a.id,name:a.nameZh})),
            assets: assets.map(a => ({id:a.id,name:a.labelZh,role:a.role,has2d:Boolean(a.url),model3d:a.model3d?.status,modelTaskId:a.model3d?.taskId,world3d:a.world3d?.status,worldTaskId:a.world3d?.taskId})),
            clips: blocksRef.current.filter(b => !b.archivedFromPreviousScript && isManhuaClipBlockId(b.id)).map(b=>({id:b.id,episode:getBlockEpisodeIndex(b) ?? 1,hasPrevis:Boolean(b.previsStudio),status:b.status,taskId:b.videoTaskId,taskStatus:b.videoTaskStatus,held:Boolean(b.manhuaGenerationHold),versions:Array.from(new Set([b.outputUrl,...(b.outputUrls||[])].filter(Boolean))).map((_,index)=>({index})),previsEligible:queuedManhuaClipBlocks(blocksRef.current,getBlockEpisodeIndex(b) ?? 1,activePilotVideoModel).some(current=>current.id===b.id)})),
            prerequisite:"人物建模前先生成或选择2D参考图；白模按已有片段配置渲染。",
          });
          if (action.action === "assets" || action.action === "image2d") {
            setWorkflowPhase("assets"); setManhuaUiMode("workbench"); setImmersiveWorkspaceView("workbench");
            if (action.action === "assets") return "已打开资产设定，可生成或选择2D人物与场景图；尚未提交付费任务。";
            if (!anchors.some(a=>a.id===action.anchorId)) throw new Error("该资产不在当前已确认剧本中，请重新读取资产清单。");
            if (!window.confirm(`生成「${anchors.find(a=>a.id===action.anchorId)?.nameZh}」缺失的2D设定图？人物可能包含脸部与全身两张；按画布出图计费：每个设定图节点首张 ${CANVAS_IMAGE_CREDITS_PER_SHOT} 积分，同节点批量后续每张 ${CANVAS_IMAGE_CREDITS_BATCH} 积分；开启双版本会分别生成并计费。管理者免扣平台积分，但上游仍有实际成本。现有图保留，不自动重出。`)) return "用户取消，未生成2D图。";
            backupVoiceProduction();
            let receipt: object | undefined;
            await confirmAssetsAndPrepareImages({onlyAnchorId:action.anchorId,onReceipt:value=>{receipt=value}});
            return receipt ? JSON.stringify({type:"image2d",...receipt}) : "未取得2D生成结果：可能已有图、取消或失败；请查看资产卡，不能声称完成，不自动重试。";
          }
          if (action.action === "model3d") {
            if (!canBuildManhua3d) throw new Error("当前账户未开放3D生成入口，未提交任务。");
            const ref = assets.find(a=>a.id===action.assetId);
            if (!ref) throw new Error("资产ID不存在，请重新inspect读取assets里的真实id；人物名称不能代替id，尚未提交。");
            if (!evaluateManhuaAsset3dEligibility(ref).eligible) {
              setWorkflowPhase("assets"); setImmersiveWorkspaceView("workbench");
              throw new Error("当前人物缺少可用2D参考图，已打开资产设定；先生成或选择2D人物图，再建立3D。");
            }
            setWorkflowPhase("assets"); setManhuaUiMode("workbench"); setImmersiveWorkspaceView("workbench");
            backupVoiceProduction();
            let receipt: {taskId:string;status:string} | undefined;
            await generateManhua3dAsset(ref.id, value=>{receipt=value});
            return receipt ? JSON.stringify({type:"model3d",...receipt,note:"实际任务回执；只有succeeded为完成，其他状态不可冒称已完成。"}) : "没有取得3D提交回执：可能取消、受阻或结果未确认；请查看人物卡，不重复提交。";
          }
          if (action.action === "retryWorld") {
            const ref = assets.find(a=>a.id===action.assetId && a.role==="scene");
            const current = ref ? evaluateManhuaWorld3dEligibility(ref).currentWorld3d : undefined;
            if (!canUseManhua3d || !current || current.status !== "failed") throw new Error("只可重试当前场景已明确失败的任务；运行中或结果未知请续查原任务。");
            backupVoiceProduction();
            let receipt: {taskId:string;status:string} | undefined;
            await retrySceneWorld(ref!.id,value=>{receipt=value});
            return receipt ? JSON.stringify({type:"worldRetry",previousTaskId:current.taskId,...receipt}) : "未取得重试回执，可能取消或提交未确认；请先核对场景卡，不重复下单。";
          }
          if (action.action === "world") {
            const ref = assets.find(a=>a.id===action.assetId && a.role==="scene");
            const eligibility = ref ? evaluateManhuaWorld3dEligibility(ref) : undefined;
            if (!ref || !eligibility?.eligible) { setWorkflowPhase("assets"); setImmersiveWorkspaceView("workbench"); throw new Error("本场景缺少可用于3DGS的2D参考图，已打开资产设定，请先准备场景图。"); }
            const sourceRevision=await advisorWorldSourceRevision(eligibility.sourceVersion);
            if(signal.aborted || evaluateManhuaWorld3dEligibility(latestCustomAssetRefs.current.find(a=>a.id===ref.id)||{}).sourceVersion!==eligibility.sourceVersion) throw new Error("场景在核对期间已变化，未采用旧参考图。");
            const worldTarget = {sceneRefId:ref.id,labelZh:ref.labelZh||"场景",sourceRevision,hintZh:ref.labelZh||"",...(eligibility.currentWorld3d?{previousTaskId:eligibility.currentWorld3d.taskId}:{})};
            setWorkflowPhase("assets"); setManhuaUiMode("workbench"); setImmersiveWorkspaceView("workbench");
            setAdvisorPrevisClipId(null);setAdvisor3dContext({worldTarget});setAdvisorFocusSection(null);
            return JSON.stringify({worldTarget,candidateReady:false,note:"仅已选择2D场景参考图，尚无可执行场景方案。需顾问生成方案再由用户确认，尚未生成3DGS。"});
          }
          const clip = blocksRef.current.find(b=>b.id===action.clipId && !b.archivedFromPreviousScript);
          if (!clip || !isManhuaClipBlockId(clip.id)) throw new Error("目标成片片段不存在，请重新读取片段清单。");
          if (!canUseManhua3d || clip.status === "running" || clip.videoTaskStatus === "queued") throw new Error("目标片段正在制作或当前账户未开放白模，未修改配置。");
          const episode = getBlockEpisodeIndex(clip) ?? writerFocusEpisode;
          if (!queuedManhuaClipBlocks(blocksRef.current,episode,activePilotVideoModel).some(current=>current.id===clip.id)) throw new Error("这个旧片段未绑定当前分段计划，不能打开本轮白模；请读取previsEligible为true的当前片段。未建立配置或提交任务。");
          if (voicePrevisReceipt.current) throw new Error("白模入口正在处理，请等待实际回执。");
          backupVoiceProduction();
          setWriterFocusEpisode(episode); setManhuaUiMode("workbench"); setImmersiveWorkspaceView("workbench"); setWorkflowPhase("storyboard");
          setAdvisorSelection({episodeIndex:episode,shot:null,segmentIndex:resolveClipLocalSegmentIndex(clip.id,clip.prompt,episode)});
          setAdvisor3dContext(undefined); setAdvisorFocusSection(null);
          return await new Promise<string>((resolve,reject)=>{
            const id=crypto.randomUUID();
            const finish=(opened:boolean,reason?:string)=>{
              clearTimeout(timer); signal.removeEventListener("abort",abort);
              if(voicePrevisReceipt.current?.id!==id) return;
              voicePrevisReceipt.current=null;
              setAdvisorPrevisRequest(r=>r?.id===id?null:r);
              if(opened) resolve(JSON.stringify({clipId:clip.id,opened:true,configurationSaved:true,renderSubmitted:false,note:"白模配置已保存并打开；尚未提交渲染。"}));
              else reject(new Error(reason || "白模配置未能打开，未提交渲染；请检查当前分段计划或页面错误，不重复开同一片段。"));
            };
            const abort=()=>finish(false);
            const timer=setTimeout(()=>finish(false),20000);
            voicePrevisReceipt.current={id,finish};
            signal.addEventListener("abort",abort,{once:true});
            if(signal.aborted) {finish(false);return;}
            setAdvisorPrevisRequest({id,clipId:clip.id,episode,segment:resolveClipLocalSegmentIndex(clip.id,clip.prompt,episode)});
          });
        };

  // 恢复尚未确定时不开放编辑，避免产生无法保存的改动；读取失败可重试，原稿不动。
  if (projectScope && !cloudSyncReady) {
    const waitingForConfirmation = localRecoveryViewed && !allowViewedDraftReplacement && !cloudDraftQuery.isError && !cloudDraftQuery.isFetching && Boolean(cloudDraftQuery.data);


  return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <section role="status" aria-live="polite" className="max-w-md space-y-4 rounded-2xl border bg-background p-6 text-foreground">
          <h1 className="text-xl font-semibold">{waitingForConfirmation ? "云端已可读取，本机副本仍保留" : cloudDraftQuery.isError ? "作品恢复暂未完成" : "正在恢复作品"}</h1>
          <p>{waitingForConfirmation ? "你正在查看的本机内容没有替换或上传。可先导出，再确认继续恢复。" : cloudDraftQuery.isError ? "暂时无法读取云端作品，本机原稿已保留。请重新读取后继续编辑。" : "正在核对本机与云端的保存版本，请稍候。"}</p>
          {cloudDraftQuery.isError && (
            <button type="button" data-testid="manhua-cloud-retry" className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50" disabled={cloudDraftQuery.isFetching} onClick={() => void cloudDraftQuery.refetch()}>
              {cloudDraftQuery.isFetching ? "正在重新读取…" : "重新读取作品"}
            </button>
          )}
          {(cloudDraftQuery.isError || localRecoveryViewed) && <ManhuaLocalRecovery onView={() => setLocalRecoveryViewed(true)} />}
          {waitingForConfirmation && <button type="button" data-testid="manhua-confirm-recovery" className="rounded border px-3 py-2" onClick={() => {
            if (window.confirm("继续恢复可能替换当前查看的本机内容，请先导出需要保留的副本。确认继续？")) setAllowViewedDraftReplacement(true);
          }}>确认继续恢复</button>}
          <a href={isMvProject ? "/mv-projects" : "/manhua-projects"} className="block text-sm underline">{isMvProject ? "返回我的 MV" : "返回我的漫剧"}</a>
        </section>
      </main>
    );
  }

  return (
    <div
      data-manhua-theme={canvasMode === "manhua" ? "cream" : undefined}
      data-advisor-sidebar={(canvasMode === "manhua" || Boolean(advisorPrevisClip?.musicMvShot)) && advisorOpen && !effectiveAdvisorDockHost ? "open" : undefined}
      className={
        immersiveWorkbench
          ? "flex h-dvh flex-col overflow-hidden bg-transparent text-white"
          : "min-h-dvh bg-transparent text-white"
      }
    >
      <Navbar compact={immersiveWorkbench} workspaceNavigation={immersiveWorkbench ? workspaceToolbar : undefined} />
      {/* 1111 拉片 → 自由画布：与上一行爆款复刻同一交接方式（?from=lapian）；只追加方块、切到自由画布，不生成。 */}
      <VideoBreakdownCanvasImport userId={user?.id} disabled={writerBusy || factoryBusy || Boolean(cloudConflict)} onApply={make => { setBlocks(prev => [...prev, ...make(prev)]); selectCanvasMode("freeform"); toast.success("已放入自由画布，未生成", { description: VIDEO_BREAKDOWN_CANVAS_NEXT_STEP, duration: 12000 }); }} />
      <RemixProductionImport userId={user?.id} format="video" disabled={writerBusy || factoryBusy || Boolean(cloudConflict)} onApply={draft => {
        const source = remixToNovelDraft(draft);
        if ((novelDraft?.text || writerBrief.trim()) && !window.confirm("采用会替换当前编剧室原文与补充条件，已有剧本不变。确认已备份当前输入？")) return false;
        setNovelDraft(source); setWriterBrief(""); setWriterConfirmed(false); setCanvasMode("manhua"); setImmersiveWorkspaceView("topic");
        toast.success("已载入完整复刻稿，请选择本次镜头范围并核对引擎；尚未生成"); return true;
      }} />
      {assetConfirmationDialog}
      {cloudConflict && <section role="alert" data-testid="manhua-cloud-conflict" className="z-50 mt-14 max-h-[50vh] shrink-0 overflow-auto border border-amber-500 bg-background p-4 text-foreground">
        <p>云端作品已有其他版本或缺少版本凭据，自动同步已暂停，本机内容保留。先导出副本，再读取云端版本；不会自动合并或覆盖。</p>
        <ManhuaLocalRecovery />
        <button type="button" data-testid="manhua-conflict-restore" className="rounded border px-3 py-2" disabled={Boolean(cloudBackupBusy)} onClick={() => void restoreCloudBackupNow()}>读取云端版本（需确认替换本机）</button>
      </section>}
      <main
        className={
          immersiveWorkbench
            ? "flex min-h-0 flex-1 flex-col overflow-hidden px-0 pb-0 pt-12"
            : "px-4 pb-10 pt-24 md:px-6"
        }
      >
        <div
          className={
            immersiveWorkbench
              ? "mx-auto flex min-h-0 w-full max-w-none flex-1 flex-col"
              : "mx-auto max-w-[1920px]"
          }
        >
          <div
            className={
              immersiveWorkbench
                ? "mb-0 flex min-h-0 flex-1 flex-col px-3 py-1 md:px-4"
                : "mb-5"
            }
          >
            {!immersiveWorkbench ? workspaceToolbar : null}
            {canShowCanvasDebug && debugMode ? (
              immersiveWorkbench ? (
                <ManhuaFactoryDebugPanel
                  overlay
                  enabled={debugMode}
                  entries={debugLog}
                  injectSummary={debugInjectSummary}
                  onClear={() => setDebugLog([])}
                />
              ) : (
                <div className="mt-4">
                  <ManhuaFactoryDebugPanel
                    enabled={debugMode}
                    entries={debugLog}
                    injectSummary={debugInjectSummary}
                    onClear={() => setDebugLog([])}
                  />
                </div>
              )
            ) : null}
            {!immersiveWorkbench ? (
              <>
                <h1 className="mt-3 text-3xl font-black tracking-tight md:text-4xl">
                  {canvasMode === "manhua"
                    ? "漫剧创作"
                    : canvasMode === "freeform"
                      ? (isMvProject ? "MV 工作流" : "自由画布")
                      : "创作画布"}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-white/65">
                  {canvasMode === "pick"
                    ? "先选工作方式：连载短剧走漫剧工作流；单次图/视频/文案任务走自由画布。"
                    : canvasMode === "manhua"
                      ? "引导路径：题材 → 编剧确认 → 自动套造型 → 工作台 → 多镜静帧 → 成片 → 成片坞合成。"
                      : isMvProject ? "从一首歌开始，把视觉方案、分镜、镜头与剪辑保存在同一部作品中。" : "文生图 / 文生视频 / 图生视频、提文字、文案整理等简单任务，多节点自由接线，不铺漫剧流水线。"}
                </p>
              </>
            ) : null}

            {/* 沉浸工作台：去掉路径轨，避免仍像引导长页 */}
            {canvasMode === "manhua" && !immersiveWorkbench ? (
              <ManhuaGuidedPathRail
                variant={
                  writerConfirmed && manhuaUiMode === "workbench" ? "compact" : "full"
                }
                progress={{
                  hasTopic: Boolean(factoryTopic.trim()),
                  hasWriterPack: Boolean(writerPack),
                  writerConfirmed: Boolean(writerConfirmed),
                  hasCast: Boolean(
                    selectedCharacterIds.length ||
                      factoryAncientArchetypeIds.length ||
                      customAssetRefs.some((r) => r.role === "character") ||
                      writerConfirmed,
                  ),
                  assetsReady: evaluateManhuaAssetImageGate({
                    characterIds: selectedCharacterIds,
                    ancientArchetypeIds: factoryAncientArchetypeIds,
                    sceneId:
                      projectBible?.assetCanon?.episodeMainSceneId[writerFocusEpisode] ||
                      factorySceneId ||
                      recommendedScene?.id ||
                      "",
                    artStyleId: factoryArtStyleId,
                    topic: factoryTopic,
                    customRefs: consumableCustomAssetRefs,
                    assetCanon: projectBible?.assetCanon,
                    episodeIndex: writerFocusEpisode,
                    assetBlocks: blocks.filter(
                      (b) => b.id.startsWith("charsheet-") || b.id.startsWith("sceneplate-"),
                    ),
                  }).ready,
                  hasFactoryChain: blocks.some((b) =>
                    MANHUA_FACTORY_STAGE_ORDER.some((s) => b.id.startsWith(`${s}-`)),
                  ),
                  hasKeyart: blocks.some(
                    (b) =>
                      stageKeyFromBlockId(b.id) === "keyart" &&
                      Boolean(b.outputUrl || b.outputUrls?.[0]),
                  ),
                  hasClip: blocks.some(
                    (b) =>
                      (stageKeyFromBlockId(b.id) === "clip" ||
                        stageKeyFromBlockId(b.id) === "omni_edit") &&
                      Boolean(b.outputUrl || b.outputUrls?.[0]),
                  ),
                  hasFinalVideo: Boolean(finalAssembleVideoUrl),
                }}
                onStepClick={(stepId) => {
                  if (stepId === "card" || stepId === "cast") setManhuaAssetDrawer("characters");
                  if (stepId === "wb" || stepId === "keyart" || stepId === "clip") {
                    setManhuaUiMode("workbench");
                  }
                }}
                onNextActionClick={async (stepId) => {
                  // 剧情包已出未确认：下一步直接确认并滚到工作台（少一次找按钮）
                  if (stepId === "writer" && writerPack && !writerConfirmed) {
                    // 失败时函数已切开 extras 展示门禁红字——这里绝不能再关（会盖回 display:none）
                    if (!await confirmWriterToDirector()) return;
                    // 成功路径函数内部已切 workbench + 关 extras；这里只负责滚动
                    window.setTimeout(() => {
                      document.querySelector("#manhua-workbench-shell")?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                    }, 80);
                    return;
                  }
                  if (stepId === "card" || stepId === "cast") setManhuaAssetDrawer("characters");
                  if (stepId === "wb" || stepId === "keyart" || stepId === "clip") {
                    setManhuaUiMode("workbench");
                  }
                  if (stepId === "preview" || stepId === "clip") {
                    /* scroll handled by rail */
                  }
                }}
                busyLabel={
                  assembleBusy
                    ? "正在合成长片与配乐"
                    : factoryBusy
                      ? "工厂出片进行中"
                      : writerBusy
                        ? "编剧室扩写中"
                        : null
                }
                onStopBusy={factoryBusy ? stopFactory : undefined}
              />
            ) : null}

            {canvasMode === "pick" ? (
              <div className="mt-6 grid max-w-3xl gap-4 md:grid-cols-2">
                <button
                  type="button"
                  onClick={() => selectCanvasMode("manhua")}
                  className="rounded-2xl border border-emerald-400/35 bg-gradient-to-b from-emerald-500/15 to-transparent p-5 text-left transition hover:border-emerald-300/50 hover:from-emerald-500/25"
                >
                  <div className="flex items-center gap-2 text-base font-semibold text-emerald-50">
                    <Clapperboard className="h-5 w-5" />
                    漫剧创作
                  </div>
                  <p className="mt-3 text-[13px] leading-6 text-white/60">
                    引导式路径：题材 → 编剧确认 → 自动套造型 → 工作台出片 → 成片坞合成。适合竖屏连载短剧。
                  </p>
                  <span className="mt-4 inline-block text-[12px] font-medium text-emerald-200/90">进入引导式漫剧 →</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectCanvasMode("freeform")}
                  className="rounded-2xl border border-sky-400/35 bg-gradient-to-b from-sky-500/15 to-transparent p-5 text-left transition hover:border-sky-300/50 hover:from-sky-500/25"
                >
                  <div className="flex items-center gap-2 text-base font-semibold text-sky-50">
                    <LayoutTemplate className="h-5 w-5" />
                    自由画布
                  </div>
                  <p className="mt-3 text-[13px] leading-6 text-white/60">
                    不展开漫剧流水线。文本 / 图片 / 视频节点自由连线，按任务跑——文生图、文生视频、图生视频、提文字、文案整理等。
                  </p>
                  <span className="mt-4 inline-block text-[12px] font-medium text-sky-200/90">打开自由画布 →</span>
                </button>
              </div>
            ) : null}

            {canvasMode === "manhua" || (canvasMode === "freeform" && workflowPhase === "edit") ? (
            <div className={canvasMode === "freeform" ? "hidden" : "contents"}>
            {/* 工作台主屏：沉浸三栏；编剧入口保留在紧凑顶栏。 */}
            {(manhuaUiMode === "workbench" || (canvasMode === "freeform" && workflowPhase === "edit")) &&
            !(immersiveWorkbench && immersiveExtrasOpen) ? (
              <div
                id="manhua-workbench-zone"
                className={
                  immersiveWorkbench
                    ? // 吃满页头以下剩余视口，禁止再用 100dvh 死高与上方 Debug/工具条叠算
                      "relative min-h-0 w-full flex-1 overflow-hidden"
                    : "-mx-3 scroll-mt-24 overflow-x-auto px-3"
                }
              >
                <ManhuaScriptWorkbench
                  advisorRigRequest={advisorRigRequest}
                  onAdvisorRigControl={registerAdvisorModelControl}
                  advisorWorldRequest={advisorWorldRequest}
                  onAdvisorWorldControl={registerAdvisorWorldControl}
                  onAdvisorEditControl={registerAdvisorEditControl}
                  audioVoiceClipId={audioVoiceClipId}
                  onAudioVoiceControl={registerAudioVoiceControl}
                  advisorAction={canvasMode === "manhua" ? creativeAdvisorAction : undefined}
                  episodeEditor={writerPack?.episodes.find(ep=>ep.index===writerFocusEpisode) ? renderEpisodeTextEditor(writerPack.episodes.find(ep=>ep.index===writerFocusEpisode)!) : undefined}
                  onPreviewClipOutbound={previewClipOutbound}
                  onConfirmClipOutbound={confirmClipOutbound}
                  outboundConfirmedAtByBlock={outboundConfirmedAtByBlock}
                  outboundConfirmedSnapshotByBlock={Object.fromEntries(Object.entries(outboundConfirmationsRef.current).map(([id, confirmation]) => [id, confirmation.fingerprint]))}
                  immersive={immersiveWorkbench}
                  onAdvisorStudioChange={reportWorkbenchStudio}
                  onAdvisorSelectionChange={setAdvisorSelection}
                  onAdvisorSignalsChange={setAdvisorSignals}
                  advisorTopIssue={advisorTopIssue}
                  advisorIssues={advisorProject.issues}
                  canvasSelectedBlockId={canvasSelectedBlockId}
                  finalCutStaleReasonZh={finalCutStale.reasonZh}
                  finalCutStale={finalCutStale.stale}
                  finalCutVerified={finalCutStale.verified}
                  onOpenAdvisorIssue={(issueId) => {
                    setAdvisorPrevisClipId(null); advisor3dOpenVersion.current += 1; setAdvisor3dContext(undefined);
                    // 点阻断卡里某一条就定位那一条；点阶段条旁的那行仍然定位顶部项
                    const picked = issueId
                      ? advisorProject.issues.find((i) => i.id === issueId) || advisorTopIssue
                      : advisorTopIssue;
                    if (picked) locateAdvisorIssue(picked);
                    setAdvisorFocusSection(null);
                    chooseAdvisorVisibility(true);
                  }}
                  onOpenAdvisor3d={canUseManhua3d ? async (clipId, sceneRefId, mode = "world") => {
                    const openVersion = ++advisor3dOpenVersion.current;
                    const clip = blocks.find(b => b.id === clipId && !b.archivedFromPreviousScript);
                    const direction = resolveManhuaDirectionCard(activeDirectionCanon, "storyboard", classifyManhuaDirectionSceneType(clip?.prompt || ""), { episodeIndex: writerFocusEpisode, ...(clip ? { segmentIndex: resolveClipLocalSegmentIndex(clip.id, clip.prompt, writerFocusEpisode) } : {}) });
                    const eligibleScenes = customAssetRefs.filter(ref => ref.role === "scene" && evaluateManhuaWorld3dEligibility(ref).eligible);
                    const scene = mode !== "world" ? undefined : sceneRefId ? customAssetRefs.find(ref => ref.id === sceneRefId && ref.role === "scene") : eligibleScenes.length === 1 ? eligibleScenes[0] : undefined;
                    const eligibility = scene ? evaluateManhuaWorld3dEligibility(scene) : undefined;
                    const worldTarget = scene && eligibility?.eligible ? { sceneRefId: scene.id, labelZh: scene.labelZh || "当前场景", sourceRevision: await advisorWorldSourceRevision(eligibility.sourceVersion), hintZh: (projectBible?.assetCanon?.locations.find(anchor => anchor.id === scene.seedLibraryId || anchor.nameZh === scene.labelZh)?.lookZh || scene.labelZh || "").slice(0, 2000), ...(eligibility.currentWorld3d ? { previousTaskId: eligibility.currentWorld3d.taskId } : {}) } : undefined;
                    if (openVersion !== advisor3dOpenVersion.current || (scene && evaluateManhuaWorld3dEligibility(latestCustomAssetRefs.current.find(ref => ref.id === scene.id) || {}).sourceVersion !== eligibility?.sourceVersion)) return;
                    setAdvisorPrevisClipId(null);
                    setAdvisor3dContext({ ...(direction ? { directionCardId: direction.card.id, directionCardVersion: direction.card.version } : {}), ...(worldTarget ? { worldTarget } : {}) });
                    setAdvisorFocusSection(null); chooseAdvisorVisibility(true);
                  } : undefined}
                  advisorOpen={advisorOpen}
                  advisorPrevisActiveClipId={advisorPrevisClipId}
                  advisorPrevisRequest={advisorPrevisRequest}
                  onAdvisorPrevisRequestHandled={(id,opened,reason)=>{
                    if(voicePrevisReceipt.current?.id===id) voicePrevisReceipt.current.finish(opened,reason);
                    setAdvisorPrevisRequest(r=>r?.id===id?null:r);
                  }}
                  advisorAudioRequest={advisorAudioRequest}
                  onAdvisorAudioRequestHandled={id => setAdvisorAudioRequest(current => current?.id === id ? null : current)}
                  onAdvisorDockChange={setAdvisorDockHost}
                  onAdvisorPreviewHostChange={setAdvisorPreviewHost}
                  onOpenAdvisorPrevis={canUseManhua3d ? (clipId, requestId) => { setAdvisorSelection({ episodeIndex: writerFocusEpisode, shot: null, segmentIndex: resolveClipLocalSegmentIndex(clipId, blocksRef.current.find(b => b.id === clipId)?.prompt, writerFocusEpisode) }); setAdvisorPreviewSelection({ clipId, requestId }); advisor3dOpenVersion.current += 1; setAdvisor3dContext(undefined); setAdvisorPrevisClipId(clipId); setAdvisorFocusSection(null); chooseAdvisorVisibility(true); } : undefined}
                  onOpenAdvisorTemplates={() => {
                    setAdvisorPrevisClipId(null); advisor3dOpenVersion.current += 1; setAdvisor3dContext(undefined);
                    setAdvisorFocusSection("templates");
                    chooseAdvisorVisibility(true);
                  }}
                  rewriteWorkspace={<ManhuaOutlineTemplateRewrite
                    key={advisorComponentKey}
                    userId={user?.id != null ? String(user.id) : undefined}
                    confirmedProjectVersion={projectBible?.confirmedAt}
                    project={advisorProject}
                    templates={approvedViralTemplateCards}
                    onApplyRewrite={applyTemplateRewriteCandidate}
                    onOpenFreePreview={(publicId) => {
                      setPublicTemplateId(publicId);
                      setManhuaUiMode("workbench");
                      setImmersiveWorkspaceView("topic");
                      setWorkflowPhase("outline");
                    }}
                  />}
                  blocks={blocks}
                  videoModel={activePilotVideoModel}
                  directorStrategyContract={directorStrategyContract}
                  directionCanon={activeDirectionCanon}
                  directionLocked={Boolean(projectBible)}
                  onDirectionOverridesChange={(scopedOverrides) => {
                    if (!activeDirectionCanon) return;
                    const selection = { mainCardId: activeDirectionCanon.mainCardId, sceneOverrides: activeDirectionCanon.sceneOverrides, scopedOverrides };
                    const canon = buildManhuaDirectionCanonFromSelection(selection);
                    if (!canon) return;
                    setDirectionSelection(selection);
                    setProjectBible(previous => previous ? { ...previous, directionCanon: canon } : previous);
                  }}
                  onSelectDirectionCard={(mainCardId) => setDirectionSelection(mainCardId ? { mainCardId } : null)}
                  onSelectDirectionSceneCard={(scene, cardId) =>
                    setDirectionSelection((prev) => {
                      if (!prev?.mainCardId) return prev;
                      const overrides = { ...(prev.sceneOverrides || {}) };
                      if (cardId && cardId !== prev.mainCardId) overrides[scene] = { cardId };
                      else delete overrides[scene];
                      return { mainCardId: prev.mainCardId, ...(Object.keys(overrides).length ? { sceneOverrides: overrides } : {}) };
                    })
                  }
                  topic={factoryTopic}
                  bgmModels={BGM_BRIEF_MODELS.map(model => ({ model, labelZh: BGM_BRIEF_MODEL_LABEL_ZH[model] }))}
                  shotContinuity={shotContinuity}
                  onShotContinuityChange={(next) => {
                    const saved = saveManhuaShotContinuityPrefs(next);
                    setShotContinuity(saved);
                  }}
                  seriesTitle={writerPack?.seriesTitle || projectBible?.seriesTitle}
                  logline={writerPack?.logline || projectBible?.logline}
                  outlineEpisodes={(writerPack?.episodes || []).map((ep) => ({
                    index: ep.index,
                    title: ep.title || `第${ep.index}集`,
                    body: ep.body,
                    endHook: ep.endHook,
                  }))}
                  episodeCount={writerEpisodeCount}
                  focusEpisode={writerFocusEpisode}
                  onFocusEpisode={setWriterFocusEpisode}
                  manhuaActionPlan={manhuaActionPlanForEpisode(manhuaActionPlans, writerFocusEpisode)}
                  manhuaActionPlanBindingContext={manhuaActionPlanBindingContext}
                  onChangeManhuaActionPlan={setManhuaActionPlanForEpisode}
                  characterIds={selectedCharacterIds}
                  ancientArchetypeIds={factoryAncientArchetypeIds}
                  sceneId={factorySceneId || recommendedScene?.id}
                  propIds={factoryPropIds}
                  artStyleLabelZh={getManhuaArtStylePreset(factoryArtStyleId).labelZh}
                  projectBibleSummary={summarizeManhuaProjectBible(projectBible)}
                  storyEmotion={projectBible?.storyEmotion ?? null}
                  storyEmotionScriptVersionKey={storyEmotionScriptVersionKey}
                  onChangeStoryEmotion={
                    projectBible
                      ? (next) => setProjectBible({ ...projectBible, storyEmotion: next })
                      : undefined
                  }
                  assetCanon={projectBible?.assetCanon}
                  bibleBoundEpisodes={projectBible?.cast.boundEpisodeIndexes}
                  pathTrackLabelZh={pathTrackLabelZh}
                  narrativeLightingLabelZh={narrativeLightingLabelZh}
                  pathRecipeId={factoryPathRecipeId}
                  actionRecipeId={factoryActionRecipeId}
                  onPathRecipeIdChange={(id) => {
                    setPathRecipeManual(true);
                    setFactoryPathRecipeId(id);
                  }}
                  onActionRecipeIdChange={(id) => {
                    setActionRecipeManual(true);
                    setFactoryActionRecipeId(id);
                  }}
                  onGenerateCurrentVersion={(episodeIndex) => {
                    const items = collectManhuaClipDockItems(blocks).filter(item => item.episodeIndex === episodeIndex);
                    const clips = collectManhuaAssembleClipsFromDock(items, { blocks }).filter(clip => clip.episodeIndex === episodeIndex && clip.clipUrl);
                    void assembleManhuaFinal(clips);
                  }}
                  currentVersionCredits={user?.role === "admin" || user?.role === "supervisor" ? 0 : CREDIT_COSTS.workflowFinalRender}
                  finalVideoUrl={finalAssembleVideoUrl}
                  onBurnSubtitle={handleBurnSubtitle}
                  finalSubtitleTimeline={finalSubtitleTimeline}
                  burnSubtitleBusy={burnSubtitleBusy}
                  burnSubtitleResultUrl={burnSubtitleResultUrl}
                  burnSubtitleRecoveryError={burnSubtitleRecoveryError}
                  finalVideoVersions={finalVideoVersions}
                  onSelectFinalVideoVersion={handleSelectFinalVideoVersion}
                  factoryBusy={factoryBusy || assembleBusy}
                  factoryProgress={
                    assembleBusy ? "正在合成长片与配乐…" : factoryProgress || undefined
                  }
                  onStopFactory={factoryBusy ? stopFactory : undefined}
                  canRun={Boolean(directorUnlocked || writerConfirmed)}
                  outlineConfirmed={writerConfirmed}
                  writerPackReady={Boolean(writerPack && writerPackLooksReady(writerPack))}
                  onConfirmOutline={() => {
                    void confirmWriterToDirector();
                  }}
                  onRestoreOutlineConfirmation={!writerConfirmed && focusEpisodeHasPaidChain ? restoreWriterConfirmation : undefined}
                  onOpenWriterEditor={() => {
                    setImmersiveWorkspaceView("topic");
                    window.setTimeout(() => {
                      const editor = document.getElementById("manhua-writer-import-editor");
                      if (editor instanceof HTMLDetailsElement) editor.open = true;
                      editor?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }, 60);
                  }}
                  artStyleId={factoryArtStyleId}
                  onArtStyleChange={(id) => {
                    setFactoryArtStyleId(id);
                    setArtStyleManual(true);
                  }}
                  assetsSkipped={assetsSkipped}
                  onAssetsSkippedChange={setAssetsSkipped}
                  segmentCastMismatchHintZh={
                    segmentCastMismatch
                      ? `第 ${segmentCastMismatch.segmentIndexes.join("、")} 段的${
                          segmentCastMismatch.castNames.length
                            ? `「${segmentCastMismatch.castNames.slice(0, 4).join("、")}」`
                            : "角色"
                        }在已有资产里找不到对应的图，现在出片会拿别人的脸顶上。请先在资产设定按剧本重出角色图`
                      : null
                  }
                  segmentNoFaceLockHintZh={
                    segmentNoFaceLock
                      ? `第 ${segmentNoFaceLock.segmentIndexes.join("、")} 段还没绑上任何角色定妆图${
                          segmentNoFaceLock.castNames.length
                            ? `（本段有「${segmentNoFaceLock.castNames.slice(0, 4).join("、")}」出场）`
                            : ""
                        }，现在出片不锁脸，每段都会换一张脸。请先在资产设定点「生成全部」出齐定妆图`
                      : null
                  }
                  onConfirmAssetsAndPrepareImages={confirmAssetsAndPrepareImages}
                  assetStashCount={assetStashCount}
                  onRestoreAssetStash={restoreManhuaAssetsFromStash}
                  onAdoptEpisodeSheets={() => void adoptEpisodeSheetsToMyLibrary()}
                  unadoptedSheetCount={unadoptedSheetCount}
                  onClearAssetStash={clearManhuaAssetStash}
                  onGenerateCanonAssetSheet={({ anchorId }) =>
                    confirmAssetsAndPrepareImages({ onlyAnchorId: anchorId })
                  }
                  onFillPendingSheets={(anchorIds) =>
                    confirmAssetsAndPrepareImages({ onlyAnchorIds: anchorIds })
                  }
                  libraryPickerItems={libraryPickerQuery.data?.items || []}
                  onRequestLibraryPicker={(role) =>
                    setLibraryPickerRole(role === "wardrobe" ? "prop" : role)
                  }
                  onRegenerateSheets={async ({ anchorIds, noteZh, mode, libraryImageUrl }) => {
                    if (mode === "library") {
                      await swapManhuaAssetSheetFromLibrary(anchorIds[0] || "", libraryImageUrl);
                      return;
                    }
                    await confirmAssetsAndPrepareImages({
                      regenerateAnchorIds: anchorIds,
                      regenerateNoteZh: noteZh,
                    });
                  }}
                  onRegenerateAssetsFromScript={() =>
                    void confirmAssetsAndPrepareImages({ forceRegenerate: true })
                  }
                  onPurgeStaleAssets={() => {
                    const canon = projectBible?.assetCanon;
                    if (!canon) {
                      toast.error("请先确认剧本，再清理旧图");
                      return;
                    }
                    const purged = purgeStaleCustomAssetRefsForCanon(customAssetRefs, canon);
                    setCustomAssetRefs(purged.refs);
                    toast.success(
                      `已清掉 ${purged.removedCount} 张旧生成图（未生成新图、不扣费）；手动上传的参考已保留`,
                    );
                  }}
                  assetScriptStaleHintZh={assetScriptAlign.hintZh}
                  canonWriterDriftHintZh={canonWriterDriftHintZh}
                  stylePack={stylePack}
                  onStylePackChange={setStylePack}
                  customAssetRefs={customAssetRefs}
                  onGenerateAsset3d={canBuildManhua3d ? generateManhua3dAsset : undefined}
                  onImportAsset3d={canBuildManhua3d ? importExistingManhua3dAsset : undefined}
                  onGenerateAsset3dMultiview={canBuildManhua3d ? generateManhua3dMultiviewViews : undefined}
                  onSubmitAsset3dMultiview={canBuildManhua3d ? submitManhua3dMultiview : undefined}
                  onGenerateSceneWorld={canUseManhua3d ? generateSceneWorld : undefined}
                  onRetrySceneWorld={canUseManhua3d ? retrySceneWorld : undefined}
                  onRemoveSceneWorld={canUseManhua3d ? removeSceneWorld : undefined}
                  onExportSceneStageFrame={canUseManhua3d ? exportSceneStageFrame : undefined}
                  onSubmitLayoutSceneWorld={canUseManhua3d ? submitLayoutSceneWorld : undefined}
                  sceneWorldBusyIds={sceneWorldBusyIds}
                  onApplyRiggedModel={canUseManhua3d ? (task, expectedTaskId) => {
                    if (factoryBusy || asset3dBusyIds.includes(task.assetRef)) return false;
                    const current = customAssetRefs.find(ref => ref.id === task.assetRef);
                    if (!current || current.model3d?.taskId !== expectedTaskId) return false;
                    const next = normalizeManhuaCustomAssetRefs(applyManhua3dBinding(customAssetRefs, task.assetRef, toManhuaAsset3dRef(task), expectedTaskId));
                    if (next.find(ref => ref.id === task.assetRef)?.model3d?.taskId !== task.taskId) return false;
                    setCustomAssetRefs(next);
                    return true;
                  } : undefined}
                  asset3dBusyIds={asset3dBusyIds}
                  characterLookSets={characterLookSets}
                  onCharacterLookSetsChange={setCharacterLookSets}
                  segmentLookBindings={segmentLookBindings}
                  onSegmentLookBindingsChange={setSegmentLookBindings}
                  editTransitionByEpisode={editTransitionByEpisode}
                  onEditTransitionChange={(episode, next) => { try { applyEditTransition(episode, next); return true; } catch (error) { toast.error(error instanceof Error ? error.message : "转场保存失败"); return false; } }}
                  segmentCapacityModeByEpisode={segmentCapacityModeByEpisode}
                  onSegmentCapacityModeChange={setSegmentCapacityModeForEpisode}
                  episodeLengthTierId={writerLengthTierId}
                  characterVoiceLocks={characterVoiceLocks}
                  audioReferenceLock={audioReferenceLock}
                  onAudioReferenceLockChange={(next) =>
                    setAudioReferenceLock(normalizeManhuaAudioReferenceLock(next))
                  }
                  onExtractCharacterVoice={async ({
                    clipId,
                    characterTag,
                    labelZh,
                    startSec,
                    durationSec,
                  }) => {
                    const clip = blocks.find((b) => b.id === clipId);
                    const videoUrl = String(
                      clip?.outputUrl || clip?.outputUrls?.[0] || "",
                    ).trim();
                    if (!clip || !/^https:\/\//i.test(videoUrl)) {
                      toast.message("请先选出片成功的段成片");
                      return;
                    }
                    try {
                      toast.message("正在提取声线…", {
                        description: `${characterTag} · 约数秒`,
                      });
                      const out = await extractManhuaClipAudio({
                        videoUrl,
                        startSec,
                        durationSec,
                      });
                      const lock: ManhuaCharacterVoiceLock = {
                        id: makeManhuaCharacterVoiceLockId(),
                        characterTag,
                        labelZh: labelZh || "",
                        audioUrl: out.audioUrl,
                        sourceVideoUrl: videoUrl,
                        sourceClipId: clipId,
                        startSec: out.startSec,
                        durationSec: out.durationSec,
                        createdAt: Date.now(),
                      };
                      setCharacterVoiceLocks((prev) =>
                        normalizeManhuaCharacterVoiceLocks([
                          ...prev.filter((x) => x.characterTag !== characterTag),
                          lock,
                        ]),
                      );
                      toast.message("声线已锁定", {
                        description: `${characterTag} 已挂参考音，后续成片自动带入`,
                      });
                    } catch (e) {
                      toast.message(
                        e instanceof Error ? maskMediaProviderDetails(e.message) : "声线提取失败",
                      );
                    }
                  }}
                  onRemoveCharacterVoice={(id) => {
                    setCharacterVoiceLocks((prev) =>
                      prev.filter((x) => x.id !== id),
                    );
                  }}
                  onUploadCustomAssets={uploadCustomAssetFiles}
                  onImportPropSheetFile={importPropSheetFile}
                  onCustomAssetRoleChange={setCustomAssetRole}
                  onCustomAssetDutyChange={setCustomAssetDuty}
                  onToggleStageFrameAdoption={(refId, shotId) =>
                    setCustomAssetRefs((prev) =>
                      normalizeManhuaCustomAssetRefs(
                        prev.map((r) =>
                          r.id === refId
                            ? { ...r, stageFrameAdoptions: toggleManhuaStageFrameAdoption(r.stageFrameAdoptions, shotId, Date.now()) }
                            : r,
                        ),
                      ),
                    )
                  }
                  onCustomAssetRigSourceChange={(characterRefId, rigSourceRefId) =>
                    setCustomAssetRefs((prev) =>
                      normalizeManhuaCustomAssetRefs(
                        prev.map((r) => (r.id === characterRefId ? { ...r, rigSourceRefId: rigSourceRefId || undefined } : r)),
                      ),
                    )
                  }
                  onCustomAssetSceneSpaceChange={(id, sceneSpace) => setCustomAssetRefs(previous => normalizeManhuaCustomAssetRefs(previous.map(ref => ref.id === id && ref.role === "scene" ? { ...ref, sceneSpace } : ref)))}
                  onCustomAssetLabelChange={setCustomAssetLabel}
                  onDetextCustomAsset={detextCustomAsset}
                  onEditCustomAsset={editCustomAsset}
                  onCropCustomAsset={cropCustomAssetToFile}
                  onCustomAssetClaimsChange={setCustomAssetClaims}
                  onSetCharacterPrimaryRef={setCharacterPrimaryRef}
                  onCustomAssetReviewAccept={acceptCustomAssetReview}
                  onStandardizeCustomAsset={standardizeCustomAsset}
                  assetStandardizeBusyId={assetStandardizeBusyId}
                  onSegmentIntentChange={handleSegmentIntentChange}
                  onSegmentCastChange={handleSegmentCastChange}
                  deliveryPackage={deliveryPackage}
                  onDeliveryPackageChange={(next) =>
                    setDeliveryPackage(
                      normalizeManhuaDeliveryPackage(next, {
                        seriesTitle: writerPack?.seriesTitle || factoryTopic,
                      }),
                    )
                  }
                  cineVocabLocale={factoryCineVocabLocale}
                  onCineVocabLocaleChange={setFactoryCineVocabLocale}
                  onRetakeClip={handleRetakeClip}
                  onRemoveCustomAsset={removeCustomAssetRef}
                  onClearAllCustomAssets={() => setCustomAssetRefs([])}
                  onRemoveEpisodeSheet={removeEpisodeSheetBlock}
                  onRemoveEpisodeSheets={removeEpisodeSheetBlocks}
                  onGenerateCustomAssetFromLibrary={generateCustomAssetFromLibrary}
                  shareAssetToLibrary={shareAssetToLibrary}
                  onShareAssetToLibraryChange={setShareAssetToLibrary}
                  assetShareBilling={assetShareBillingUi}
                  workflowPhase={workflowPhase}
                  fineCutInCanvas={canvasMode === "freeform" && workflowPhase === "edit"}
                  onOpenFineCutCanvas={() => {
                    setManhuaUiMode("workbench");
                    setWorkflowPhase("edit");
                    setImmersiveWorkspaceView("workbench");
                    selectCanvasMode("freeform");
                  }}
                  onReturnFineCutReview={() => {
                    selectCanvasMode("manhua");
                    setManhuaUiMode("workbench");
                    setWorkflowPhase("final");
                  }}
                  onWorkflowPhaseChange={setWorkflowPhase}
                  onOpenCharacterCard={() => setManhuaAssetDrawer("characters")}
                  onOpenAssetWall={() => setManhuaAssetDrawer("assets")}
                  onOpenClipDock={() => {
                    if (workflowPhase === "final") { document.getElementById("manhua-final-delivery-host")?.scrollIntoView({ behavior: "smooth" }); return; }
                    // 坞是独立视图；沉浸态必须先切换再滚，对 display:none 滚动无效
                    setImmersiveWorkspaceView("clip_dock");
                    window.setTimeout(() => {
                      document
                        .getElementById("manhua-clip-dock-zone")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }, 60);
                  }}
                  onUpdateShotTiming={(shotIndex, durationSec, segmentBreakBefore) => {
                    if (factoryBusy) throw new Error("当前任务运行中，请完成后再调整时长。");
                    const current = blocksRef.current;
                    const ep = writerFocusEpisode;
                    const sameEpisode = (b: CanvasBlock) => (getBlockEpisodeIndex(b) ?? 1) === ep;
                    if (current.some(b => sameEpisode(b) && (b.status === "running" || b.videoTaskStatus === "queued" || b.audioStudio?.pendingOperations.length))) throw new Error("本集仍有在途任务，请完成后再调整时长。");
                    if (!writerPack?.episodes.some(item => item.index === ep)) throw new Error("当前集剧本不存在，未保存。");
                    const segmentModel = explicitWriterVideoModel || undefined;
                    const edited = applyManhuaShotTimingEdit({
                      blocks: current, edges, writerPack, episodeIndex: ep, shotIndex, durationSec, segmentBreakBefore,
                      // 字段与 runFactory 的 ensureOptions 一致；改一处须同改。
                      ensureOptions: {
                        storyEmotionLineByEpisodeSegment,
                        directionCanon: activeDirectionCanon,
                        assetCanon: projectBible?.assetCanon,
                        characterSheetUrlById: collectManhuaCharacterSheetUrlById(current, projectBible?.assetCanon),
                        propImageUrlById: collectManhuaPropImageUrlById(customAssetRefs, projectBible?.assetCanon),
                        customRefs: consumableCustomAssetRefs,
                        characterLookSets,
                        lookRefs: customAssetRefs,
                        segmentLookBindings,
                        directorBoardUrlByEpisode,
                        directorBoardUrlByEpisodeSegment,
                        directorBoardMotionOverlayByEpisodeSegment: directorBoardMotionOverlayBySegment,
                        videoModel: segmentModel,
                        segmentCapacityMode: getManhuaSegmentCapacityMode(segmentCapacityModeByEpisode, ep),
                        lengthTierId: writerLengthTierId,
                      },
                      confirmArchive: count => window.confirm(`第${ep}集有 ${count} 段已出片的成片与新分段不一致。继续会把它们停放到历史，按新分段需重新出片；取消则本次时长不改。继续？`),
                    });
                    saveManhuaShotTimingDraft(edited.blocks, edited.edges, { writerPack: edited.writerPack });
                    blocksRef.current=edited.blocks;setBlocks(edited.blocks);
                    if (edited.edges !== edges) setEdges(edited.edges);
                    setWriterPack(edited.writerPack);
                    bumpManhuaOutboundEpoch();
                    if (edited.resegmentError) toast.error(`第${shotIndex}镜时长已保存，但分段未能重排：${edited.resegmentError}`);
                    else toast.message(`第${shotIndex}镜时长已保存并重排分段；静帧与已出片原地保留，新拆出的段需重新采用对白。`);
                  }}
                  onUpsertShotAngles={(angles) => {
                    const ep = writerFocusEpisode;
                    handleBlocksChange((prev) =>
                      prev.map((b) => {
                        if ((getBlockEpisodeIndex(b) ?? 1) !== ep) return b;
                        const stage = stageKeyFromBlockId(b.id);
                        if (stage !== "reverse" && stage !== "beats") return b;
                        const base = b.outputText || b.prompt || "";
                        return {
                          ...b,
                          outputText: upsertShotAngleSection(base, angles),
                          status: "done" as const,
                        };
                      }),
                    );
                  }}
                  onUpsertShotDialogues={(dialogues, segmentIndex, segmentShots, segmentDurationSec) => {
                    const ep = writerFocusEpisode;
                    // writerPack 是刷新/云草稿后的剧本文本真源；只写画布节点会在恢复后复活旧台词。
                    setWriterPack((prev) =>
                      prev
                        ? {
                            ...prev,
                            episodes: prev.episodes.map((episode) =>
                              episode.index === ep
                                ? {
                                    ...episode,
                                    body: patchShotDialogueSection(episode.body || "", dialogues),
                                  }
                                : episode,
                            ),
                          }
                        : prev,
                    );
                    handleBlocksChange((prev) =>
                      prev.map((b) => {
                        if ((getBlockEpisodeIndex(b) ?? 1) !== ep) return b;
                        if (isManhuaClipBlockId(b.id) && b.audioStudio && resolveClipLocalSegmentIndex(b.id, b.prompt, ep) === segmentIndex) {
                          return { ...b, audioStudio: syncEditedShotDialoguesToAudio(b.audioStudio, segmentShots, segmentDurationSec, dialogues) };
                        }
                        const stage = stageKeyFromBlockId(b.id);
                        if (
                          stage !== "story" &&
                          stage !== "reverse" &&
                          stage !== "beats"
                        ) {
                          return b;
                        }
                        const base = String(b.outputText || "");
                        // 台词编辑也不能把仅有提示词的失败/未生成节点标成已完成。
                        if (!base.trim()) return b;
                        return {
                          ...b,
                          outputText: patchShotDialogueSection(base, dialogues),
                        };
                      }),
                    );
                  }}
                  onUpsertShotDescriptions={(descriptions) => {
                    const ep = writerFocusEpisode;
                    setWriterPack(prev => prev ? {
                      ...prev,
                      episodes: prev.episodes.map(episode => episode.index === ep
                        ? { ...episode, body: patchShotDescriptionSection(episode.body || "", descriptions) }
                        : episode),
                    } : prev);
                    handleBlocksChange(prev => prev.map(block => {
                      if ((getBlockEpisodeIndex(block) ?? 1) !== ep) return block;
                      const stage = stageKeyFromBlockId(block.id);
                      if (stage !== "story" && stage !== "reverse" && stage !== "beats") return block;
                      // 既有正文优先；旧工作流把已确认分镜放在 idle 节点的 prompt，
                      // 描述必须写回实际分镜源，但保持 idle 状态，不能伪装成生成完成。
                      const sourceText = String(block.outputText || "");
                      if (sourceText.trim()) return {
                        ...block,
                        outputText: patchShotDescriptionSection(sourceText, descriptions),
                      };
                      const prompt = String(block.prompt || "");
                      if (block.status !== "idle" || !hasExplicitManhuaShotStructure(prompt)) return block;
                      return { ...block, prompt: patchShotDescriptionSection(prompt, descriptions) };
                    }));
                    toast.success("本镜描述已存本机，旧图保留；云端备份请用顶部入口。");
                  }}
                  onFocusBlock={(id) => {
                    // 选镜只同步选中节点；高级模式由工作台显式操作打开。
                    setFocusBlockId(null);
                    window.setTimeout(() => setFocusBlockId(id), 0);
                  }}
                  onEditImageBlock={async ({ blockId, prompt }) => {
                    /**
                     * 0903 用户令：工厂内原地 image-2 改图——不跳画布节点。
                     * 走与自由画布同一条 canvas_gpt_image2 任务管线（worker 计费幂等），
                     * 成图后旧图进 outputUrls 历史位，卡面即时换新。
                     */
                    if (!user?.id) throw new Error("请先登录后再改图");
                    const block = blocks.find((b) => b.id === blockId);
                    const ref = String(
                      block?.outputUrl || block?.outputUrls?.[0] || block?.refImageUrl || "",
                    ).trim();
                    if (!ref) throw new Error("这张卡还没有可编辑的图片");
                    // 审查修1：不钉官方单供应商（0812 P0 旧案），走 EvoLink 优先的便宜链
                    // 审查修2：比例跟卡走，场景空镜 16:9 不被硬掰成 9:16
                    const url = await runGptImage2(
                      prompt,
                      block?.aspectRatio === "16:9" ? "16:9" : "9:16",
                      {
                        refImageUrl: ref,
                        imageLane: resolveOpenAiImageLaneForBlockId(blockId),
                        userId: user?.id ? String(user.id) : "",
                      },
                    );
                    handleBlocksChange((prev) =>
                      prev.map((b) =>
                        b.id === blockId
                          ? {
                              ...b,
                              outputUrl: url,
                              // 审查修5：显式把被编辑的旧 outputUrl 押进历史位，不依赖它已在 outputUrls 的隐含前提
                              outputUrls: capManhuaMediaHistory(
                                [
                                  url,
                                  ...[b.outputUrl, ...(b.outputUrls || [])].filter(
                                    (u): u is string => Boolean(u) && u !== url,
                                  ),
                                ],
                                url,
                              ),
                              status: "done" as const,
                            }
                          : b,
                      ),
                    );
                    return url;
                  }}
                  previewCanvasToolbar={
                    <label className="inline-flex items-center gap-1 text-[10px] text-white/45">
                      呈现
                      <select
                        value={manhuaCanvasPresentation}
                        onChange={(e) =>
                          setManhuaCanvasPresentation(e.target.value as "media" | "image" | "video" | "all")
                        }
                        className="rounded-md border border-white/12 bg-black/40 px-1.5 py-0.5 text-[10px] text-white/85"
                      >
                        <option value="media">静帧与成片</option>
                        <option value="image">静帧与资产</option>
                        <option value="video">成片</option>
                        <option value="all">全部节点</option>
                      </select>
                    </label>
                  }
                  previewCanvas={
                    <CreativeStudioCanvasLayout tools={<>
                      {user?.id && <ImageWorldStudio key={`image-world:${artMotionScopeKey}`} scopeKey={artMotionScopeKey} blocks={blocks} enabled={canUseManhua3d} onSave={persistImageWorldBlocks} onRun={runImageWorldBlock} onAudioChange={persistClipAudioStudio} />}
                      {user?.id && <ArtMotionStudio key={artMotionScopeKey} scopeKey={artMotionScopeKey} blocks={blocks} onCreate={createArtMotionBlock} onSave={persistArtMotionBlock} />}
</>}>
          <FreeformCanvas
            onAdvisorVideoEditControl={advisorVideoEditHub.register("canvas-1")}
            projectId={projectScope?.projectId}
                        onSelectedBlockIdChange={setCanvasSelectedBlockId}
                        resolveManhuaOutboundGate={(blockId) => ({
                          currentScope: manhuaOutboundScope(blockId),
                          confirmation: outboundConfirmationsRef.current[blockId],
                confirmOnGenerate: true,
                        })}
                        prepareManhuaClipRun={prepareManhuaClipRunInput}
                        projectAssetRefs={customAssetRefs}
                        fillContainer
                        blocks={blocks}
                        edges={edges}
                        onBlocksChange={handleBlocksChange}
                        onPersistAudioStudio={persistClipAudioStudio}
                        onEdgesChange={handleEdgesChange}
                        runDeps={runDeps}
                        focusBlockId={focusBlockId}
                        onFocusBlockConsumed={() => setFocusBlockId(null)}
                        presentation={manhuaCanvasPresentation === "all" ? "full" : manhuaCanvasPresentation}
                        focusEpisode={writerFocusEpisode}
                        spawnKinds={
                          manhuaCanvasPresentation !== "all" ? ["image", "video"] : undefined
                        }
                        characterVoiceLocks={characterVoiceLocks}
                        onReplaceCharacterVoiceAudio={handleReplaceCharacterVoiceAudio}
                        manhuaMention={manhuaCanvasMention}
                        compileManhuaRerun={compileManhuaRerun}
                      />
                    </CreativeStudioCanvasLayout>
                  }
                  onSpawnAndRunClip={() => {
                    setFactoryRunScope("focus");
                    ensureStudioSpawned(factoryTopic);
                    void runFactory("clip", { episodeIndexes: [writerFocusEpisode] });
                  }}
                  onGenerateAllEpisodeKeyarts={() => {
                    const sceneId =
                      projectBible?.assetCanon?.episodeMainSceneId[writerFocusEpisode] ||
                      factorySceneId ||
                      recommendedScene?.id ||
                      "";
                    const gate = evaluateManhuaAssetImageGate({
                      characterIds: selectedCharacterIds,
                      ancientArchetypeIds: factoryAncientArchetypeIds,
                      sceneId,
                      artStyleId: factoryArtStyleId,
                      customRefs: consumableCustomAssetRefs,
                      assetCanon: projectBible?.assetCanon,
                      episodeIndex: writerFocusEpisode,
                      assetBlocks: blocks.filter(
                        (b) => b.id.startsWith("charsheet-") || b.id.startsWith("sceneplate-"),
                      ),
                    });
                    if (!gate.ready) {
                      toast.message(gate.hintZh || "请先准备人物与场景参考", {
                        description: gate.viaWriterCanon
                          ? "请先出齐剧本表角色图与本集主场景图。"
                          : "可上传勾选或基于库参考生成；库内仅为参考。",
                      });
                      setWorkflowPhase("assets");
                      setManhuaAssetDrawer(!gate.castLocked ? "characters" : "assets");
                      return;
                    }
                    setFactoryRunScope("focus");
                    // 补图读取已确认分镜，不在点击时重铺画布或改写现有镜头。
                    const epKeys = queuedManhuaKeyartBlocks(blocks, writerFocusEpisode, explicitWriterVideoModel || undefined);
                    const already = epKeys.filter((b) => Boolean(b.outputUrl || b.outputUrls?.[0])).length;
                    const expected = countExpectedManhuaKeyartShots(blocks, writerFocusEpisode, explicitWriterVideoModel || undefined);
                    if (already > 0) toast.message(
                      expected > already
                        ? `已出 ${already}/${expected} 张将跳过，本次只补缺失静帧`
                        : `已出 ${already}/${expected} 张将跳过；本集静帧已齐`,
                      { description: "要从头覆盖全部静帧，请用「重出静帧」。" },
                    );
                    void runFactory("keyart", {
                      episodeIndexes: [writerFocusEpisode],
                      keyartOnlyFromConfirmedShots: true,
                      // 批量付费补图不自动重交失败镜；成功镜逐张保留，失败镜由用户核任务后再补。
                      maxRetries: 0,
                    });
                  }}
                  onGenerateFragment={({ shotIndex, pilotRun = false }) => {
                    if (blocksRef.current.some(block => block.manhuaGenerationHold &&
                      (getBlockEpisodeIndex(block) ?? 1) === writerFocusEpisode &&
                      resolveClipLocalSegmentIndex(block.id, block.prompt, writerFocusEpisode) === shotIndex)) {
                      toast.message("本段保留，不生成"); return;
                    }
                    if (pilotRun && shotIndex !== 1) {
                      toast.message("试片只支持首段");
                      return;
                    }
                    const pad = String(shotIndex).padStart(2, "0");
                    toast.message(pilotRun ? `生成首段 ${pilotDurationSec} 秒试片` : `生成第 ${pad} 段成片`, {
                      description: pilotRun
                        ? "可选试片只提交一次，不自动重试；不会替换正式成片。"
                        : `本次 1 段 ${manhuaSegmentClipCredits({ blocks: blocksRef.current, episodeIndex: writerFocusEpisode, segmentIndexes: [shotIndex], videoModel: activePilotVideoModel })} 积分；缺静帧时只补本段。`,
                    });
                    setFactoryRunScope("focus");
                    ensureStudioSpawned(factoryTopic);
                    void runFactory("clip", {
                      episodeIndexes: [writerFocusEpisode],
                      fragmentShotIndex: shotIndex,
                      pilotRun,
                      pilotDurationSec,
                      maxRetries: 0,
                      stopOnError: true,
                    });
                  }}
                  pilotGate={{
                    status: activePilotGateEntry?.status || "not_started",
                    videoModel: activePilotVideoModel,
                    durationSec: pilotDurationSec,
                    outputDurationSec: activePilotGateEntry?.durationSec ?? 10,
                    ...(activePilotGateEntry?.outputUrl
                      ? { outputUrl: activePilotGateEntry.outputUrl }
                      : {}),
                    taskId: activePilotGateEntry?.taskId,
                    reviewKey: pilotReview.key,
                    error: pilotReview.error,
                    busy: pilotReview.busy,
                  }}
                  onReviewPilot={handleReviewPilot}
                  onRefreshPilot={pilotReview.refresh}
                  onPilotDurationChange={setSelectedPilotDurationSec}
                  directorBoardMainUrl={
                    directorBoardMainByEpisode[writerFocusEpisode]?.url ||
                    directorBoardUrlByEpisode[writerFocusEpisode] ||
                    null
                  }
                  directorBoardBusy={
                    cropDirectorBoardMutation.isPending || assetZipBusy
                  }
                  directorBoardSegUrls={
                    directorBoardUrlByEpisodeSegment[writerFocusEpisode] || null
                  }
                  directorBoardMotionOverlays={
                    directorBoardMotionOverlayBySegment[writerFocusEpisode] || null
                  }
                  onDirectorBoardMotionOverlayChange={(segmentIndex, overlay) =>
                    setDirectorBoardMotionOverlayForSegment(
                      writerFocusEpisode,
                      segmentIndex,
                      overlay,
                    )
                  }
                  onIngestDirectorBoardFile={async (file, segIndex) => {
                    await ingestDirectorBoardFile(writerFocusEpisode, file, segIndex);
                  }}
                  onClearDirectorBoard={() =>
                    setDirectorBoardMainForEpisode(writerFocusEpisode, null)
                  }
                  onCopyDirectorBoardPrompt={() => copyDirectorBoardPrompt()}
                  onImportAssetZipFile={async (file) => {
                    await importAssetZipFile(file);
                  }}
                  assetZipBusy={assetZipBusy}
                  onEnsureSegmentClips={() => {
                    setBlocks((prev) => {
                      try {
                      const sheetUrls = collectManhuaCharacterSheetUrlById(
                        prev,
                        projectBible?.assetCanon,
                      );
                      const epBody =
                        writerPack?.episodes.find((e) => e.index === writerFocusEpisode)?.body ||
                        "";
                      const segmentPlan = parseManhuaEpisodeSegmentPlanFromMarkdown(epBody);
                      const layoutOpts = {
                        // 段成片提示词吃「本段戏核」：生产者在剧本页折叠区，这里是唯一的喂入口
                        storyEmotionLineByEpisodeSegment,
                        directionCanon: activeDirectionCanon,
                        assetCanon: projectBible?.assetCanon,
                        characterSheetUrlById: sheetUrls,
                        propImageUrlById: collectManhuaPropImageUrlById(
                          customAssetRefs,
                          projectBible?.assetCanon,
                        ),
                        customRefs: consumableCustomAssetRefs,
                        segmentPlan: segmentPlan.segments.length ? segmentPlan : null,
                        characterLookSets,
                        lookRefs: customAssetRefs,
                        segmentLookBindings,
                        directorBoardUrlByEpisode,
                        directorBoardUrlByEpisodeSegment,
                        directorBoardMotionOverlayByEpisodeSegment:
                          directorBoardMotionOverlayBySegment,
                        videoModel: explicitWriterVideoModel || undefined,
                        segmentCapacityMode: getManhuaSegmentCapacityMode(
                          segmentCapacityModeByEpisode,
                          writerFocusEpisode,
                        ),
                        lengthTierId: writerLengthTierId,
                      };
                      const ensured = ensureManhuaFragmentClips(
                        prev,
                        edges,
                        writerFocusEpisode,
                        layoutOpts,
                      );
                      setSegmentCastMismatch(ensured.assetMismatch);
                      setSegmentNoFaceLock(ensured.assetNoFaceLock);
                      const next = layoutManhuaEpisodeReadableChain(
                        ensured.blocks,
                        writerFocusEpisode,
                        layoutOpts,
                      );
                      setEdges(() => {
                        saveCanvasState(next, ensured.edges);
                        return ensured.edges;
                      });
                      return next;
                      } catch (error) {
                        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "造型参考检查失败，请检查本段选图");
                        return prev;
                      }
                    });
                  }}
                  onReviewClipPromptsOnCanvas={(opts) => {
                    const wantSeg = Math.max(1, opts?.segmentIndex ?? 1);
                    let focusId = "";
                    let compileFailed = false;
                    setBlocks((prev) => {
                      try {
                      const sheetUrls = collectManhuaCharacterSheetUrlById(
                        prev,
                        projectBible?.assetCanon,
                      );
                      const epBody =
                        writerPack?.episodes.find((e) => e.index === writerFocusEpisode)?.body ||
                        "";
                      const segmentPlan = parseManhuaEpisodeSegmentPlanFromMarkdown(epBody);
                      const layoutOpts = {
                        // 段成片提示词吃「本段戏核」：生产者在剧本页折叠区，这里是唯一的喂入口
                        storyEmotionLineByEpisodeSegment,
                        directionCanon: activeDirectionCanon,
                        assetCanon: projectBible?.assetCanon,
                        characterSheetUrlById: sheetUrls,
                        propImageUrlById: collectManhuaPropImageUrlById(
                          customAssetRefs,
                          projectBible?.assetCanon,
                        ),
                        customRefs: consumableCustomAssetRefs,
                        segmentPlan: segmentPlan.segments.length ? segmentPlan : null,
                        characterLookSets,
                        lookRefs: customAssetRefs,
                        segmentLookBindings,
                        directorBoardUrlByEpisode,
                        directorBoardUrlByEpisodeSegment,
                        directorBoardMotionOverlayByEpisodeSegment:
                          directorBoardMotionOverlayBySegment,
                        videoModel: explicitWriterVideoModel || undefined,
                        segmentCapacityMode: getManhuaSegmentCapacityMode(
                          segmentCapacityModeByEpisode,
                          writerFocusEpisode,
                        ),
                        lengthTierId: writerLengthTierId,
                      };
                      const ensured = ensureManhuaFragmentClips(
                        prev,
                        edges,
                        writerFocusEpisode,
                        layoutOpts,
                      );
                      setSegmentCastMismatch(ensured.assetMismatch);
                      setSegmentNoFaceLock(ensured.assetNoFaceLock);
                      const next = layoutManhuaEpisodeReadableChain(
                        ensured.blocks,
                        writerFocusEpisode,
                        layoutOpts,
                      );
                      setEdges(() => {
                        saveCanvasState(next, ensured.edges);
                        return ensured.edges;
                      });
                      const epClips = next.filter(
                        (b) =>
                          String(b.id || "").startsWith("clip-") &&
                          (getBlockEpisodeIndex(b) ?? 1) === writerFocusEpisode,
                      );
                      focusId =
                        epClips.find(
                          (b) => resolveClipSegmentIndex(b.id, b.prompt) === wantSeg,
                        )?.id ||
                        epClips[0]?.id ||
                        "";
                      return next;
                      } catch (error) {
                        compileFailed = true;
                        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "造型参考检查失败，请检查本段选图");
                        return prev;
                      }
                    });
                    // 等 layout 写入后再 focus，才能滚到真实坐标并高亮
                    window.setTimeout(() => {
                      if (compileFailed || opts?.revealCanvas === false) return;
                      if (focusId) openManhuaFactoryCanvas(focusId);
                      else openManhuaFactoryCanvas();
                    }, 120);
                  }}
                  onSaveFullClipPrompt={(clipId, text) => {
                    text = text === null ? null : normalizeManhuaPromptSeconds(text).trim();
                    const current = blocksRef.current.find(block => block.id === clipId);
                    if (factoryBusy || !current?.manhuaAutoSegment?.revision || (text !== null && (!text.trim() || text.length > 120_000))) {
                      toast.error("无法保存全文", { description: factoryBusy ? "请等待当前任务结束" : "本段原稿身份未就绪或提示词为空/过长" });
                      return false;
                    }
                    const saved = persistCanvasAudioBlock(blocksRef, clipId, block => ({ ...block,
                      prompt: text === null ? block.prompt : text.trim(),
                      manhuaPromptEdit: text === null ? undefined : { text: text.trim(), sourceRevision: current.manhuaAutoSegment!.revision } }),
                      next => {
                        const fromIds = resolveManhuaClipRelatedAssetNodeIds({ clipPrompt: text ?? current.prompt, blocks: next, registry: manhuaAssetMaps.registry });
                        const synced = syncManhuaClipAssetEdges(edges, clipId, fromIds);
                        if (!saveCanvasState(next, synced)) return false;
                        setEdges(synced);
                        return true;
                      }, setBlocks);
                    if (!saved) toast.error("本段全文未保存，请保留编辑内容后重试");
                    return saved;
                  }}
                  onSetClipGenerationHold={(clipId, hold) => {
                    if (factoryBusy) { toast.message("请等待当前任务结束后设置保留"); return; }
                    persistCanvasAudioBlock(blocksRef, clipId,
                      block => ({ ...block, manhuaGenerationHold: hold || undefined }),
                      next => saveCanvasState(next, edges), setBlocks);
                  }}
                  onUseOnlyBoundPrevis={(clipId) => {
                    const current = blocksRef.current.find(block => block.id === clipId);
                    if (factoryBusy || !current?.manhuaSegmentRefs?.previs || current.status === "running" || current.videoTaskStatus === "queued") return false;
                    return persistCanvasAudioBlock(blocksRef, clipId,
                      block => ({ ...block, seedance25RefVideoUrls: [], refVideoUrl: undefined }),
                      next => saveCanvasState(next, edges), setBlocks);
                  }}
                  onUpdateClipPrompt={(clipId, prompt) => {
                    setBlocks((prev) => {
                      const next = prev.map((b) =>
                        b.id === clipId ? { ...b, prompt, error: undefined,
                          manhuaPromptEdit: b.manhuaPromptEdit ? { ...b.manhuaPromptEdit, text: prompt } : undefined } : b,
                      );
                      // 工作台敲 @ 锁人/场/道时，同步把对应资产节点接到这段成片
                      const fromIds = resolveManhuaClipRelatedAssetNodeIds({
                        clipPrompt: prompt,
                        blocks: next,
                        registry: manhuaAssetMaps.registry,
                      });
                      setEdges((eds) => {
                        const synced = syncManhuaClipAssetEdges(eds, clipId, fromIds);
                        saveCanvasState(next, synced);
                        return synced;
                      });
                      return next;
                    });
                  }}
                  onSetClipSegmentReference={(clipId, slot, entry) => {
                    const saved = persistCanvasAudioBlock(blocksRef, clipId,
                      block => setManhuaSegmentReference(block, slot, entry),
                      next => saveCanvasState(next, edges), setBlocks);
                    if (!saved) return false;
                    toast.message("预混母轨已挂到本段", {
                      description: `${entry.durationSec ? `${entry.durationSec.toFixed(1)} 秒，` : ""}下次出片作为唯一音轨 @音频1；逐句配音不再并列送。`,
                    });
                    return true;
                  }}
                  onUpdateClipAudioStudio={persistClipAudioStudio}
                  onUpdateClipPrevisStudio={canUseManhua3d ? persistClipPrevisStudio : undefined}
                  onRenderStageAnimation={canUseManhua3d ? renderStageAnimation : undefined}
                  onLayoutReadableChain={() => {
                    setBlocks((prev) => {
                      try {
                      const sheetUrls = collectManhuaCharacterSheetUrlById(
                        prev,
                        projectBible?.assetCanon,
                      );
                      const epBody =
                        writerPack?.episodes.find((e) => e.index === writerFocusEpisode)?.body ||
                        "";
                      const segmentPlan = parseManhuaEpisodeSegmentPlanFromMarkdown(epBody);
                      const layoutOpts = {
                        // 段成片提示词吃「本段戏核」：生产者在剧本页折叠区，这里是唯一的喂入口
                        storyEmotionLineByEpisodeSegment,
                        directionCanon: activeDirectionCanon,
                        assetCanon: projectBible?.assetCanon,
                        characterSheetUrlById: sheetUrls,
                        propImageUrlById: collectManhuaPropImageUrlById(
                          customAssetRefs,
                          projectBible?.assetCanon,
                        ),
                        customRefs: consumableCustomAssetRefs,
                        segmentPlan: segmentPlan.segments.length ? segmentPlan : null,
                        characterLookSets,
                        lookRefs: customAssetRefs,
                        segmentLookBindings,
                        directorBoardUrlByEpisode,
                        directorBoardUrlByEpisodeSegment,
                        directorBoardMotionOverlayByEpisodeSegment:
                          directorBoardMotionOverlayBySegment,
                        videoModel: explicitWriterVideoModel || undefined,
                        segmentCapacityMode: getManhuaSegmentCapacityMode(
                          segmentCapacityModeByEpisode,
                          writerFocusEpisode,
                        ),
                        lengthTierId: writerLengthTierId,
                      };
                      const ensured = ensureManhuaFragmentClips(
                        prev,
                        edges,
                        writerFocusEpisode,
                        layoutOpts,
                      );
                      setSegmentCastMismatch(ensured.assetMismatch);
                      setSegmentNoFaceLock(ensured.assetNoFaceLock);
                      const next = layoutManhuaEpisodeReadableChain(
                        ensured.blocks,
                        writerFocusEpisode,
                        layoutOpts,
                      );
                      setEdges(() => {
                        saveCanvasState(next, ensured.edges);
                        return ensured.edges;
                      });
                      return next;
                      } catch (error) {
                        toast.error(error instanceof Error ? maskMediaProviderDetails(error.message) : "造型参考检查失败，请检查本段选图");
                        return prev;
                      }
                    });
                  }}
                  onGenerateMissingFragments={(segmentIndexes, sourceIdentity) => {
                    const currentSegments = groupShotsIntoSegments(resolveShotsForEpisodeKeyarts(blocks, writerFocusEpisode), {
                      videoModel: activePilotVideoModel,
                    });
                    const currentIdentity = manhuaSegmentSelectionIdentity(writerFocusEpisode, activePilotVideoModel, currentSegments);
                    if (sourceIdentity !== currentIdentity || segmentIndexes.some((index) => !currentSegments.some((segment) => segment.index === index))) {
                      toast.message("原稿分段已变化，请重新选择并确认费用；本次未提交生成。");
                      return;
                    }
                    const plannedSegments = Array.from(new Set(segmentIndexes)).filter(index => !blocksRef.current.some(block =>
                      block.manhuaGenerationHold && (getBlockEpisodeIndex(block) ?? 1) === writerFocusEpisode &&
                      resolveClipLocalSegmentIndex(block.id, block.prompt, writerFocusEpisode) === index)).sort((a, b) => a - b);
                    if (!plannedSegments.length) {
                      toast.message("本集段成片已齐，无需补跑");
                      return;
                    }
                    const credits = manhuaSegmentClipCredits({
                      blocks: blocksRef.current,
                      episodeIndex: writerFocusEpisode,
                      segmentIndexes: plannedSegments,
                      videoModel: activePilotVideoModel,
                    });
                    if (
                      !window.confirm(
                        `将依次生成第${writerFocusEpisode}集 ${plannedSegments.length} 段：${plannedSegments
                          .map((n) => String(n).padStart(2, "0"))
                          .join("、")}，共 ${credits} 积分。继续？`,
                      )
                    ) {
                      return;
                    }
                    setFactoryRunScope("focus");
                    ensureStudioSpawned(factoryTopic);
                    void runFactory("clip", {
                      episodeIndexes: [writerFocusEpisode],
                      fragmentShotIndexes: plannedSegments,
                    });
                  }}
                  segmentReferenceBusy={Boolean(segmentRefBusyId)}
                  segmentReferenceProgress={segmentRefProgress}
                  onGenerateSelectedClips={(clipIds) => {
                    const targets = blocks.filter(b => clipIds.includes(b.id) && b.kind === "video" && !b.manhuaGenerationHold && (getBlockEpisodeIndex(b) ?? 1) === writerFocusEpisode);
                    if (!targets.length || targets.length !== clipIds.length) { toast.error("所选段无效或已保留，本次未提交"); return; }
                    if (!window.confirm(`将生成所选 ${targets.length} 段，最多三路并发，每段按当前生成档计费；已有版本保留。继续？`)) return;
                    void runFactory("clip", { episodeIndexes: [writerFocusEpisode], targetBlockIds: targets.map(b => b.id),
                      preparedTargetBlocks: targets, preservePreparedTargetBlocks: true, forceFromStage: "clip", maxRetries: 0, stopOnError: false });
                  }}
                  onRegisterStockEmptyShot={handleRegisterStockEmptyShot}
                  stockEmptyShotCreditBySegment={stockEmptyShotCreditBySegment}
                  onAdoptStockSceneReference={handleAdoptStockSceneReference}
                  onRegisterSegmentClip={(segmentIndex, file) => {
                    void handleSegmentReferenceUpload(
                      `clip-e${String(writerFocusEpisode).padStart(2, "0")}-g${String(segmentIndex).padStart(2, "0")}-planned`,
                      "registered",
                      file,
                    );
                  }}
                  effectsScopeKey={vfxScopeKey}
                  onAdvisorEffectsControl={registerAdvisorEffectsControl}
                  onVideoEditClip={handleVideoEditClip}
                  onSelectClipVersion={handleSelectClipVersion}
                  onResumeFromFailure={() => {
                    const onCanvas = Array.from(
                      new Set(
                        blocks
                          .map((b) => getBlockEpisodeIndex(b))
                          .filter((n): n is number => n != null),
                      ),
                    ).sort((a, b) => a - b);
                    const resumeEpisodes = onCanvas.length ? onCanvas : [writerFocusEpisode];
                    if (hasFailedManhuaVideoEdit(blocks, resumeEpisodes)) {
                      toast.message(MANHUA_EDIT_RESUME_HINT_ZH);
                      return;
                    }
                    const forceFromStageByEpisode: Partial<Record<number, ManhuaFactoryStageKey>> =
                      {};
                    const toRun: number[] = [];
                    for (const ep of resumeEpisodes) {
                      const stage = resolveFactoryResumeStage(blocks, ep);
                      if (!stage) continue;
                      forceFromStageByEpisode[ep] = stage;
                      toRun.push(ep);
                    }
                    if (!toRun.length) {
                      toast.message("各集链路都已完成，无需续跑");
                      return;
                    }
                    toast.message(
                      `按集续跑：${toRun
                        .map(
                          (ep) =>
                            `第${ep}集·${MANHUA_FACTORY_STAGE_LABEL_ZH[forceFromStageByEpisode[ep]!]}`,
                        )
                        .join("；")}`,
                    );
                    void runFactory("clip", { forceFromStageByEpisode, episodeIndexes: toRun });
                  }}
                  onRerunKeyartsFromReverse={() => {
                    if (
                      !window.confirm(
                        `将从编导反推重跑第${writerFocusEpisode}集静帧（覆盖右栏旧图）。继续？`,
                      )
                    ) {
                      return;
                    }
                    setFactoryRunScope("focus");
                    ensureStudioSpawned(factoryTopic);
                    toast.message(`第${writerFocusEpisode}集 · 从反推覆盖重出全部静帧`);
                    void runFactory("keyart", {
                      forceFromStage: "reverse",
                      episodeIndexes: [writerFocusEpisode],
                      overwriteKeyarts: true,
                    });
                  }}
                  onGenerateKeyartShot={({ episodeIndex, shotIndex, blockId }) => {
                    if (episodeIndex !== writerFocusEpisode || factoryBusy || abortRef.current) return;
                    const existing = blockId ? blocks.find((block) => block.id === blockId) : undefined;
                    if (existing?.outputUrl || existing?.outputUrls?.length) {
                      if (!window.confirm(`只重出第${episodeIndex}集第${shotIndex}镜静帧；旧图保留为版本，其他镜头不变；按顶部档位生成，双档两张分别计费。继续？`)) return;
                    }
                    void runFactory("keyart", {
                      forceFromStage: "keyart",
                      episodeIndexes: [episodeIndex],
                      keyartShotIndex: shotIndex,
                      targetBlockIds: blockId ? [blockId] : undefined,
                      maxRetries: 0,
                      stopOnError: true,
                    });
                  }}
                  dockSelectedIds={dockSelectedIds}
                  onDockSelectedIdsChange={setDockSelectedIds}
                  onAcceptClipDespiteQc={(clipBlockId) => {
                    setBlocks((prev) => {
                      const next = prev.map((b) => {
                        if (b.id !== clipBlockId || !b.manhuaClipQuality) return b;
                        return {
                          ...b,
                          manhuaClipQuality: {
                            ...b.manhuaClipQuality,
                            userAcceptedDespiteQc: true,
                          },
                          error: (() => {
                            // unverified 段的措辞要如实：是「没检成」不是「检了没过」
                            const wording =
                              b.manhuaClipQuality.status === "unverified"
                                ? "未质检放行"
                                : "已采用（质检未过）";
                            return b.manhuaClipQuality.summary
                              ? `${wording}：${b.manhuaClipQuality.summary}`
                              : wording;
                          })(),
                        };
                      });
                      setEdges((eds) => {
                        saveCanvasState(next, eds);
                        return eds;
                      });
                      return next;
                    });
                    toast.message("已采用此片", {
                      description: "可在成片坞勾选并参与长片合成。",
                    });
                  }}
                  onApplyClipEditTrims={applyClipEditTrims}
                />
                {!immersiveWorkbench ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-white/40">
                    <button
                      type="button"
                      className="underline underline-offset-2 hover:text-white/70"
                      onClick={() =>
                        document
                          .getElementById("manhua-factory-zone")
                          ?.scrollIntoView({ behavior: "smooth", block: "start" })
                      }
                    >
                      改题材 / 编剧室
                    </button>
                    <button
                      type="button"
                      className="underline underline-offset-2 hover:text-white/70"
                      onClick={() => {
                        closeClipDockToWorkbench();
                        setManhuaUiMode("form");
                      }}
                    >
                      切经典表单编导
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 沉浸主屏时默认藏长页；点「编剧/成片坞」再展开。 */}
            <div
              id="manhua-post-workbench"
              className={
                immersiveWorkbench && !immersiveExtrasOpen
                  ? "hidden"
                  : immersiveWorkbench
                    ? "min-h-0 flex-1 overflow-y-auto border-t border-white/10 bg-[#070a10] px-4 py-4 md:px-6"
                    : undefined
              }
            >
            {immersiveWorkbench && immersiveExtrasOpen ? (
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-[12px] text-white/55">
                  {immersiveWorkspaceView === "topic" ? "编剧" : "成片与后期"}
                </span>
                <button
                  type="button"
                  className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/5"
                  onClick={closeClipDockToWorkbench}
                >
                  回到剧本工作室
                </button>
              </div>
            ) : null}

            <div
              className={
                immersiveWorkbench && immersiveWorkspaceView !== "topic" ? "hidden" : undefined
              }
            >
            {/* ① 题材 + 编剧室（确认后默认收起；沉浸工作台时压到主屏下方） */}
            <div
              id="manhua-factory-zone"
              className={`mt-2 scroll-mt-44 rounded-2xl border border-cyan-400/15 bg-gradient-to-b from-[#0c1520] via-[#0a0e18]/90 to-transparent p-4 md:p-5 ${
                writerConfirmed && manhuaUiMode === "workbench"
                  ? "max-w-3xl opacity-80"
                  : "max-w-3xl"
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white/90">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-cyan-400/90 text-[11px] font-bold text-black">
                    1–2
                  </span>
                  题材 · 编剧室
                  {writerConfirmed ? (
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-100">
                      已确认
                    </span>
                  ) : null}
                </div>
                <span className="text-[11px] text-white/40">
                  {writerConfirmed
                    ? "已收起 · 点下方展开可改题材"
                    : "主路径：题材扩写 · 次要：导入已有剧本"}
                </span>
              </div>
              <details className="mt-2" open={!writerConfirmed}>
                <summary
                  className={
                    writerConfirmed
                      ? "cursor-pointer list-none [&::-webkit-details-marker]:hidden"
                      : "list-none text-[0px] leading-none [&::-webkit-details-marker]:hidden"
                  }
                >
                  {/* 0902 用户实测「藏得太深」：收起态从 11px 文字链升级成真按钮 */}
                  {writerConfirmed ? (
                    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-cyan-300/45 bg-cyan-500/12 px-3 py-2 text-xs font-semibold text-cyan-50 hover:bg-cyan-500/20">
                      ✍️ 改剧情 / 重新扩写
                      <span className="font-normal text-cyan-100/65">
                        题材 · 补充条件 · 改写范围（全部 / 第N集第N段起）· 档位
                      </span>
                    </span>
                  ) : (
                    "\u00a0"
                  )}
                </summary>
                <div className={writerConfirmed ? "mt-3" : "mt-1"}>
              <label className="block text-[11px] text-white/45">剧名 / 题材</label>
              <input
                value={factoryTopic}
                onChange={(e) => {
                  setFactoryTopic(e.target.value);
                  setWriterConfirmed(false);
                }}
                disabled={writerBusy || factoryBusy}
                placeholder="例：女主权谋翻盘的情感连载，宫墙内外步步为营"
                className="mt-1 w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-3 text-[15px] text-white placeholder:text-white/30 outline-none focus:border-emerald-400/55 focus:ring-1 focus:ring-emerald-400/25 disabled:opacity-50"
              />
              <div
                className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2.5"
                data-manhua-series-switch-gate
              >
                <div className="text-[11px] font-semibold text-amber-50">
                  项目备份与清空（可选）
                </div>
                <p className="mt-1 text-[10px] leading-relaxed text-amber-50/75">
                  改写自动读取上方最新剧名，不要求先下载备份。改名沿用当前作品；需要另建作品或清空时再使用对应入口。
                </p>
                <button
                  type="button"
                  disabled={writerBusy || factoryBusy}
                  onClick={() => void backupCurrentSeriesProject()}
                  className="mt-2 inline-flex items-center rounded-lg border border-amber-300/40 bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-medium text-amber-50 hover:bg-amber-500/30 disabled:opacity-50"
                >
                  下载当前作品备份
                </button>
                <button
                  type="button"
                  disabled={writerBusy || factoryBusy}
                  onClick={() => setShowClearSeriesConfirm((v) => !v)}
                  className="mt-2 ml-1.5 inline-flex items-center rounded-lg border border-white/20 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-white/75 hover:bg-white/[0.1] disabled:opacity-50"
                >
                  一键清空当前专案
                </button>
                {showClearSeriesConfirm ? (
                  <div className="mt-2 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2.5">
                    <p className="text-[10px] leading-relaxed text-red-50/85">
                      将清空旧人物/场景/道具设定与工厂链，用来消掉残留的旧占位符或换一批全新设定。此操作不可撤销（除非先备份）。
                    </p>
                    <label className="mt-2 flex items-center gap-1.5 text-[11px] text-white/75">
                      <input
                        type="checkbox"
                        checked={clearSeriesWithBackup}
                        onChange={(e) => setClearSeriesWithBackup(e.target.checked)}
                        className="h-3.5 w-3.5 accent-red-400"
                      />
                      清空前先下载备份（默认勾选，建议保留）
                    </label>
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        disabled={writerBusy || factoryBusy}
                        onClick={() => void clearCurrentSeriesProject(clearSeriesWithBackup)}
                        className="inline-flex items-center rounded-lg border border-red-300/40 bg-red-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-red-50 hover:bg-red-500/35 disabled:opacity-50"
                      >
                        确认清空
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowClearSeriesConfirm(false)}
                        className="inline-flex items-center rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-white/60 hover:bg-white/[0.06]"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
              <div className="mt-3" data-manhua-seedance-layout>
                <label className="block text-[11px] text-white/45">成片引擎（必选）</label>
                <p className="mt-0.5 text-[10px] leading-4 text-white/35">
                  先选再扩写：新写作按参考目标组织；已有原稿按秒位自动分段，不裁尾、不补假镜。
                </p>
                <div className="mt-2">
                  {/* 下拉式选单(用户 0820 拍板):替换旧卡片按钮组,选项一眼看全 */}
                  <select
                    value={hasManhuaSeedanceLayoutChoice(writerVideoModel) ? writerVideoModel : ""}
                    disabled={writerBusy || factoryBusy}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (!next) return;
                      if (isSeedanceFiveModeVideoModel(next) && !canUseSeedance25) {
                        toast.error(seedance25Gate.message || SEEDANCE_25_PAID_ONLY_LABEL_ZH);
                        return;
                      }
                      // 0916 PR-14 双引擎重铺：段长变了（15s ↔ 30s）且本集已有可拍表 → 先给用户看重铺说明，确认才改稿
                      {
                        const toProfile = resolveManhuaSeedanceLayoutProfile(next, writerLengthTierId);
                        const ep = writerPack?.episodes.find((e) => e.index === writerFocusEpisode);
                        const plan = ep && !ep.storyboardNeedsReview ? parseManhuaEpisodeSegmentPlanFromMarkdown(ep.body || "") : null;
                        if (plan && plan.segments.length && toProfile.durationSecPerSegment !== writerLayoutProfile.durationSecPerSegment) {
                          const relayout = relayoutManhuaSegmentPlanForEngine(plan, {
                            fromDurationSec: writerLayoutProfile.durationSecPerSegment,
                            toDurationSec: toProfile.durationSecPerSegment,
                            toSegmentMax: toProfile.segmentMax,
                          });
                          const apply =
                            relayout.dialoguePreserved &&
                            window.confirm(
                              `切到「${toProfile.labelZh}」需要重铺第 ${writerFocusEpisode} 集可拍表：\n${relayout.notesZh.join("\n")}\n\n对白句子一句不改，只重排段落。确定＝重铺并切换；取消＝只切引擎、可拍表不动（成片时会按新段长拦）。`,
                            );
                          if (apply) {
                            setWriterPack((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    episodes: prev.episodes.map((e) =>
                                      e.index === writerFocusEpisode ? { ...e, body: replaceManhuaEpisodeSegmentPlanInMarkdown(e.body || "", relayout.plan) } : e,
                                    ),
                                  }
                                : prev,
                            );
                            toast.success(`第 ${writerFocusEpisode} 集可拍表已重铺为 ${relayout.plan.segments.length} 段×${toProfile.durationSecPerSegment}s，请回剧本工作室确认后再出片`);
                          } else if (!relayout.dialoguePreserved) {
                            toast.error("重铺后对白句集合不一致，已放弃自动重铺，只切换引擎");
                          }
                        }
                      }
                      setWriterVideoModel(next as (typeof writerLayoutChoices)[number]["videoModel"]);
                      setWriterVideoModelPicked(true);
                      setWriterConfirmed(false);
                    }}
                    className="w-full rounded-lg border border-white/12 bg-black/40 px-2.5 py-2 text-[12px] text-white disabled:opacity-50"
                  >
                    <option value="" disabled>
                      请选择成片引擎…
                    </option>
                    {writerLayoutChoices.map((c) => {
                      return (
                        <option key={c.videoModel} value={c.videoModel}>
                          {c.labelZh} · 单段最多 {manhuaClipMaxDurationSecForVideoModel(c.videoModel)} 秒 ·{" "}
                          {canvasVideoClipCredits({
                            isEpisodeSegment: true,
                            videoModel: c.videoModel,
                          })}
                          积分/段 · 解析后显示实际段数与总价
                        </option>
                      );
                    })}
                  </select>
                </div>
                {hasManhuaSeedanceLayoutChoice(writerVideoModel) ? (
                  <p className="mt-1.5 text-[10px] text-cyan-100/70">
                    已选「{writerLayoutProfile.labelZh}」· 新写作参考目标 {writerLayoutProfile.layoutHintZh}；已有稿按实际秒位分段
                  </p>
                ) : (
                  <p className="mt-1.5 text-[10px] text-amber-100/70">
                    尚未选择成片引擎，无法扩写或按集铺板。
                  </p>
                )}
              </div>
              <ManhuaNovelSourcePanel value={novelDraft} onChange={setNovelDraft} disabled={writerBusy || factoryBusy} episodes={writerPack?.episodes} saveError={novelSaveError} />
              <label className="mt-3 block text-[11px] text-white/45">补充条件（三到五句）</label>
              <textarea
                value={writerBrief}
                onChange={(e) => {
                  setWriterBrief(e.target.value);
                  setWriterConfirmed(false);
                }}
                disabled={writerBusy || factoryBusy}
                rows={4}
                placeholder={"例：\n主角隐忍多年后归来\n对手是旧日盟友\n每集结尾必须留下未揭的局"}
                className="mt-1 w-full resize-y rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm leading-6 text-white placeholder:text-white/30 outline-none focus:border-emerald-400/55 disabled:opacity-50"
              />
              <div className="mt-3 rounded-xl border border-cyan-300/15 bg-cyan-500/[0.05] p-3">
                <label className="block text-[11px] font-semibold text-cyan-50/80">
                  剧情增强（可选）
                </label>
                {recommendedViralTemplate && recommendedViralTemplate.publicId !== publicTemplateId ? (
                  <button
                    type="button"
                    disabled={writerBusy || factoryBusy}
                    onClick={() => {
                      setPublicTemplateId(recommendedViralTemplate.publicId);
                    }}
                    className="mt-1.5 rounded-lg border border-amber-300/25 bg-amber-400/10 px-2.5 py-1.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-400/15 disabled:opacity-50"
                  >
                    适合这个题材：{recommendedViralTemplate.storyPreview?.teaserTitleZh || recommendedViralTemplate.nameZh || "剧情增强方案"}
                  </button>
                ) : null}
                {templateCatalogConnected === false && <p className="mt-2 text-xs text-amber-100">模板即时更新连接中断，正在重连；已有模板保留。<button type="button" className="ml-2 underline" onClick={() => void manhuaViralTemplatesQuery.refetch()}>读取最新模板</button></p>}
                {manhuaViralTemplatesQuery.isError && <p role="alert" className="mt-2 text-xs text-amber-100">模板目录读取失败，已有选择保留。<button type="button" className="ml-2 underline" onClick={() => void manhuaViralTemplatesQuery.refetch()}>重试读取</button></p>}
                <ManhuaTemplatePicker
                  cards={approvedViralTemplateCards}
                  value={publicTemplateId}
                  disabled={writerBusy || factoryBusy || manhuaViralTemplatesQuery.isLoading}
                  onChange={(id) => { setPublicTemplateId(id); }}
                  onWrite={() => {
                    if (writerImportEditorRef.current) writerImportEditorRef.current.open = true;
                    requestAnimationFrame(() => {
                      writerImportEditorRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
                      writerImportTextRef.current?.focus({ preventScroll: true });
                    });
                  }}
                  onAskAdvisor={(card) => {
                    advisor3dOpenVersion.current += 1;
                    setAdvisor3dContext(undefined);
                    setAdvisorPrevisClipId(null);
                    setAdvisorFocusSection(null);
                    setPublicTemplateId(card.publicId);
                    setAdvisorFocusSection("templates");
                    chooseAdvisorVisibility(true);
                  }}
                />
                {manhuaViralTemplatesQuery.isSuccess && approvedViralTemplateCards.length === 0 ? (
                  <p className="mt-1.5 text-[10px] text-white/35">暂无可用的剧情增强方案；待审和已拒绝内容不会显示。</p>
                ) : null}
                {novelDraft?.enabled ? <p className="mt-2 text-xs text-white/55">本次按所选小说原文改编，请使用下方扩写；题材模板试写不读取小说原文。</p> : null}
                <div ref={setOptimizationComparisonHost} data-episode-optimization-comparison />
                {/* 尚无整集原稿时保留题材大纲试写；已有剧本统一走顾问的整集对比。 */}
                {selectedViralTemplate && !writerPack?.episodes.length ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={writerBusy || factoryBusy || trialWriterMutation.isPending || Boolean(novelDraft?.enabled)}
                      onClick={() => { void runAdvisorWriterTrial().catch(error => toast.error(error instanceof Error ? error.message : "试写未完成")); }}
                      className="rounded-lg border border-emerald-300/30 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-500/20 disabled:opacity-50"
                    >
                      {trialWriterMutation.isPending
                        ? "试写生成中…（约半分钟）"
                        : "用这个模板试写一集（免费）"}
                    </button>
                    {trialWriterQuotaQuery.data ? (
                      <span className="text-[10px] text-white/40">
                        今日剩余 {trialWriterQuotaQuery.data.trialsLeftToday} 次
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {!writerPack?.episodes.length && <>
                {trialWriterError ? (
                  <p role="alert" className="mt-2 rounded-lg border border-rose-300/30 bg-rose-500/10 p-3 text-xs text-rose-100">
                    {/Unexpected token|not valid JSON|\[object Object\]|object_object/i.test(trialWriterError) ? "连接未返回有效结果，请先查看已保存的试写，不要重复生成" : trialWriterError}。{trialWriterResult ? "已生成的对照仍保留。" : "可先取回已保存的试写，不会重新生成。"}
                    <button type="button" onClick={() => void trialWriterRecentQuery.refetch()} className="ml-2 underline">取回已保存试写</button>
                  </p>
                ) : null}
                {trialWriterResult && trialWriterInput && (
                  trialWriterInput.topic !== factoryTopic.trim() ||
                  trialWriterInput.brief !== writerBrief.trim() ||
                  trialWriterInput.publicTemplateId !== publicTemplateId ||
                  Boolean(trialWriterInput.model && migrateManhuaWriterModel(trialWriterInput.model) !== manhuaWriterAuxModel(writerModel)) ||
                  trialWriterResult.appliedTemplate.publicId !== publicTemplateId
                ) ? <p className="mt-2 text-xs text-amber-100" role="status">题材、补充条件、模型或模板已改变，请核对后再套用全集。</p> : null}
                {trialWriterResult && trialWriterInput && trialWriterDismissed &&
                  trialWriterInput.topic === factoryTopic.trim() &&
                  trialWriterInput.brief === writerBrief.trim() &&
                  trialWriterInput.publicTemplateId === publicTemplateId && (!trialWriterInput.model || migrateManhuaWriterModel(trialWriterInput.model) === manhuaWriterAuxModel(writerModel)) ? (
                  <button type="button" className="mt-2 rounded-lg border border-cyan-300/30 px-3 py-1.5 text-xs text-cyan-100" onClick={() => setTrialWriterDismissed(false)}>重新打开已保存的试写对比</button>
                ) : null}
                {trialWriterResult && trialWriterInput &&
                  !trialWriterDismissed &&
                  trialWriterInput.topic === factoryTopic.trim() &&
                  trialWriterInput.brief === writerBrief.trim() &&
                  trialWriterInput.publicTemplateId === publicTemplateId && (!trialWriterInput.model || migrateManhuaWriterModel(trialWriterInput.model) === manhuaWriterAuxModel(writerModel)) &&
                  trialWriterResult.appliedTemplate.publicId === publicTemplateId ? (
                  <ManhuaTemplateTrialCompare
                    result={trialWriterResult}
                    applying={writerBusy}
                    stale={staleTrialFingerprint === trialWriterResult.templateFingerprint}
                    onApply={() => {
                      // 「套用到全集」原路走现有付费扩写：模板 id 已在 publicTemplateId state，
                      // 不新造计费，确认与扣费口径都在 expandWriterRoom 内部
                      void expandWriterRoom({ templateTrialFingerprint: trialWriterResult.templateFingerprint });
                    }}
                    onClose={() => setTrialWriterDismissed(true)}
                  />
                ) : null}
                </>}
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-2.5">
                <div>
                  <label className="block text-[11px] text-white/45">批次集数 · 至少3集</label>
                  <select
                    value={writerEpisodeCount}
                    onChange={(e) => setWriterEpisodeCount(Math.max(MANHUA_WRITER_GENERATION_MIN, clampWriterEpisodeCount(e.target.value)))}
                    disabled={writerBusy || factoryBusy}
                    className="mt-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                  >
                    {Array.from(
                      { length: MANHUA_WRITER_EPISODE_MAX - MANHUA_WRITER_GENERATION_MIN + 1 },
                      (_, i) => MANHUA_WRITER_GENERATION_MIN + i,
                    ).map((n) => (
                      <option key={n} value={n}>
                        {n} 集{n === MANHUA_WRITER_EPISODE_DEFAULT ? "（默认）" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                {manhuaSeedanceLayoutPinsSegmentTable(writerVideoModel) ? (
                  <div>
                    <label className="block text-[11px] text-white/45">新写作参考目标</label>
                    <div className="mt-1 rounded-lg border border-cyan-300/25 bg-cyan-500/10 px-2.5 py-2 text-xs text-cyan-50/90">
                      {writerLayoutProfile.layoutHintZh}；实际出片按原稿秒位自动分段
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] text-white/45">新写作参考时长</label>
                    <select
                      value={writerLengthTierId}
                      onChange={(e) =>
                        setWriterLengthTierId(e.target.value as ManhuaEpisodeLengthTierId)
                      }
                      disabled={writerBusy || factoryBusy || !hasManhuaSeedanceLayoutChoice(writerVideoModel)}
                      className="mt-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                    >
                      {MANHUA_EPISODE_LENGTH_TIERS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.labelZh}（参考 {t.segmentMin}–{t.segmentMax} 段）
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-[11px] text-white/45">改写范围</label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <select
                      value={writerFromEpisode}
                      onChange={(e) => {
                        setWriterFromEpisode(Number(e.target.value) || 0);
                        setWriterFromSegment(1);
                      }}
                      disabled={writerBusy || factoryBusy || !writerPack}
                      className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                    >
                      <option value={0}>全部重写</option>
                      {Array.from({ length: writerEpisodeCount }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          第 {n} 集起
                        </option>
                      ))}
                    </select>
                    {writerFromEpisode > 0 ? (
                      <select
                        value={writerFromSegment}
                        onChange={(e) => setWriterFromSegment(Number(e.target.value) || 1)}
                        disabled={writerBusy || factoryBusy}
                        className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                      >
                        {Array.from(
                          { length: writerLayoutProfile.segmentMax },
                          (_, i) => i + 1,
                        ).map((n) => (
                          <option key={n} value={n}>
                            第 {n} 段起
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap gap-1">
                    {MANHUA_WRITER_MODELS.map((t) => {
                      const on = writerModel === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={writerBusy || factoryBusy}
                          title={`${t.label} · ${MANHUA_WRITER_MODEL_HINTS[t.id]} · 每集${manhuaWriterEpisodeCredits(t.id) > manhuaWriterEpisodeCredits(manhuaWriterCheapestModel()) ? "最多" : ""} ${manhuaWriterEpisodeCredits(t.id)} 积分`}
                          onClick={() => setWriterModel(t.id)}
                          className={`rounded-md border px-2 py-1 text-[10px] font-semibold disabled:opacity-50 ${
                            on
                              ? "border-cyan-300/45 bg-cyan-500/20 text-cyan-50"
                              : "border-white/12 bg-white/[0.03] text-white/60 hover:bg-white/[0.06]"
                          }`}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>
                  {(() => {
                    // 送出前是所选线路的报价；服务端按实际完成的线路结算（不高于报价），可能降档时写「最多」
                    const max = manhuaWriterExpansionQuote(writerEpisodeCount, writerFromEpisode, writerModel).credits;
                    const min = manhuaWriterExpansionQuote(writerEpisodeCount, writerFromEpisode, writerModel, manhuaWriterCheapestModel()).credits;
                    return (
                      <p className="text-[10px] leading-snug text-white/40">
                        本次{min < max ? "最多" : ""}扣 {max} 积分{manhuaWriterSettleNote(max, min)}
                      </p>
                    );
                  })()}
                  {manhuaWriterAuxModel(writerModel) !== writerModel ? (
                    <p className="text-[10px] leading-snug text-white/40">
                      {manhuaWriterModelLabel(writerModel)}：{MANHUA_WRITER_MODEL_HINTS[writerModel]}（每集最多 {manhuaWriterEpisodeCredits(writerModel)} 积分）；免费试写、资产与分镜文字等其他步骤改用{manhuaWriterModelLabel(manhuaWriterAuxModel(writerModel))}。暂不可用时自动接续到其他线路，按实际完成的线路结算，不会多扣。
                    </p>
                  ) : null}
                  <button
                    type="button"
                    disabled={
                      writerBusy ||
                      factoryBusy ||
                      !hasManhuaSeedanceLayoutChoice(writerVideoModel)
                    }
                    onClick={() => void expandWriterRoom()}
                    title={
                      !hasManhuaSeedanceLayoutChoice(writerVideoModel)
                        ? "请先选择成片引擎"
                        : writerPack
                          ? "重新扩写将覆盖本机与云端旧剧情包，不再保留旧备份"
                          : undefined
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:opacity-50 ${
                      writerPack
                        ? "border-white/15 bg-white/[0.05] text-white/70 hover:bg-white/[0.08]"
                        : "border-cyan-300/45 bg-gradient-to-b from-cyan-400/30 to-cyan-600/25 text-cyan-50"
                    }`}
                  >
                    {writerBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    {writerPack ? "重新扩写" : "扩写剧情"}
                  </button>
                  {writerPack ? (
                    <p className="max-w-[16rem] text-[10px] leading-snug text-white/40">
                      重扩写以新剧本为准，旧稿不再备份。
                    </p>
                  ) : null}
                  {writerPackDiff ? (
                    <button
                      type="button"
                      onClick={() => setWriterPackDiffOpen(true)}
                      className="rounded-lg border border-emerald-300/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-50 hover:bg-emerald-500/15"
                    >
                      对比上一版：{writerPackDiff.summaryZh}
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={writerBusy || factoryBusy || !writerPack}
                  onClick={async () => {
                    // 失败时函数已切开 extras 展示门禁红字——这里绝不能再关
                    if (!await confirmWriterToDirector()) return;
                    // 成功路径函数内部已切 workbench + 关 extras；这里只负责滚动
                    window.setTimeout(() => {
                      document.querySelector("#manhua-workbench-zone")?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                    }, 80);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:opacity-50 ${
                    writerPack && !writerConfirmed
                      ? "border-cyan-300/50 bg-gradient-to-b from-cyan-400/35 to-cyan-600/30 text-cyan-50 shadow-[0_0_18px_rgba(34,211,238,0.12)]"
                      : "border-sky-400/35 bg-sky-500/15 text-sky-50 hover:bg-sky-500/25"
                  }`}
                >
                  {writerConfirmed ? "已确认 · 先调资产" : "确认并进入资产设定"}
                </button>
                {writerFromEpisode > 0 ? (
                  <div
                    data-manhua-partial-rewrite-note
                    className="basis-full rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-[11px] leading-relaxed text-sky-50/90"
                  >
                    局部改写：第 {writerFromEpisode} 集第 {writerFromSegment} 段之前的剧本、静帧、成片全部保留不动。
                    {writerFromSegment > 1
                      ? `会把第 ${writerFromEpisode} 集旧正文交回作为约束，要求前 ${writerFromSegment - 1} 段剧情不变；模型偶有出入，改完请核对这一集前段与已有成片是否还对得上。`
                      : "起点之后已出片的段落只归档、不删除，随时可在画布上找回。"}
                    {" "}剧本若新增了人物或场景，进资产设定时会按名点出缺图的那几个。
                  </div>
                ) : null}
                {writerConfirmBlockers.length > 0 && !writerConfirmed ? (
                  <div
                    data-manhua-writer-confirm-blockers
                    className="basis-full rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-2 text-[11px] leading-relaxed text-amber-50/95"
                  >
                    <div className="font-semibold text-amber-50">
                      卡在「编剧确认」· 请先处理下列问题再点确认
                    </div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-50/80">
                      {writerConfirmBlockers.map((err) => (
                        <li key={err}>{err}</li>
                      ))}
                    </ul>
                    <p className="mt-1.5 text-[10px] text-amber-100/55">
                      常见原因：对白未用直角引号「」或可拍表缺「对白」行。可点「重新扩写」后再确认。
                    </p>
                    {writerConfirmAssetTablesEmpty && writerPack ? (
                      <div
                        data-manhua-asset-tables-empty
                        className="mt-2 flex flex-wrap items-center gap-2 border-t border-amber-400/20 pt-2"
                      >
                        <span className="text-[10px] text-amber-50/85">
                          人物表为空，门禁不会自己放行：可按对白说话人／场景行／道具行从剧本一键提取资产表
                          （外形句留「待补」，出定妆图前请补一句；不花积分）。
                        </span>
                        <button
                          type="button"
                          data-manhua-action="extract-asset-tables"
                          disabled={writerBusy || factoryBusy}
                          onClick={() => {
                            const derived = deriveWriterAssetTablesFromScript({
                              episodes: writerPack.episodes,
                              charactersMd: writerPack.charactersMd,
                              propsMd: writerPack.propsMd,
                              locationsMd: writerPack.locationsMd,
                            });
                            const n = derived.added.characters.length;
                            if (!n) {
                              toast.error("剧本正文里没找到可识别的说话人", {
                                description:
                                  "请把对白写成「姓名：「台词」」，或在人物表手填至少 1 名出场角色（- 姓名｜外形｜动机）。",
                              });
                              return;
                            }
                            setWriterPack({
                              ...writerPack,
                              charactersMd: derived.charactersMd,
                              propsMd: derived.propsMd,
                              locationsMd: derived.locationsMd,
                            });
                            setWriterConfirmAssetTablesEmpty(false);
                            toast.success(`已从剧本提取 ${n} 名角色`, {
                              description: `${derived.added.characters.slice(0, 6).join("、")}${
                                derived.added.locations.length
                                  ? `；场景 ${derived.added.locations.length} 个`
                                  : ""
                              }${
                                derived.added.props.length
                                  ? `；道具 ${derived.added.props.length} 件`
                                  : ""
                              }。请再点「确认并进入资产设定」。`,
                            });
                          }}
                          className="rounded-lg border border-amber-300/45 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-50 hover:bg-amber-400/25 disabled:opacity-45"
                        >
                          从剧本提取资产表
                        </button>
                      </div>
                    ) : null}
                    {writerGateFailEpisodes.length > 0 && writerPack ? (() => {
                      const minFailing = writerGateFailEpisodes[0];
                      const rewriteCount = Math.max(
                        1,
                        writerPack.episodes.length - minFailing + 1,
                      );
                      const perEpisode =
                        manhuaWriterEpisodeCredits(writerModel);
                      const perEpisodeFloor = Math.min(perEpisode, manhuaWriterEpisodeCredits(manhuaWriterCheapestModel()));
                      const tierLabel =
                        manhuaWriterModelLabel(writerModel);
                      return (
                        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-amber-400/20 pt-2">
                          <span className="text-[10px] text-amber-50/85">
                            不足的集（第 {writerGateFailEpisodes.join("、")} 集）可一键付费扩写补密度：
                            从第 {minFailing} 集起局部改写 {rewriteCount} 集 ·{" "}
                            {tierLabel} · {perEpisodeFloor < perEpisode ? "最多 " : ""}{perEpisode} 分/集 · 预计{perEpisodeFloor < perEpisode ? "最多" : ""} {perEpisode * rewriteCount} 积分{manhuaWriterSettleNote(perEpisode, perEpisodeFloor)}。
                            之前的集与已出片资产保留；扩写失败不动原稿，成功后自动重检门禁。
                          </span>
                          <button
                            type="button"
                            data-manhua-action="expand-fix-density"
                            disabled={writerBusy || factoryBusy}
                            onClick={() =>
                              void expandWriterRoom({ fromEpisodeOverride: minFailing })
                            }
                            className="rounded-lg border border-amber-300/45 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-50 hover:bg-amber-400/25 disabled:opacity-45"
                          >
                            {writerBusy ? "正在扩写…" : "一键扩写补密度"}
                          </button>
                        </div>
                      );
                    })() : null}
                  </div>
                ) : null}
                <button
                  type="button"
                  disabled={
                    writerBusy ||
                    factoryBusy ||
                    !writerPack ||
                    !hasManhuaSeedanceLayoutChoice(writerVideoModel)
                  }
                  onClick={confirmWriterSeriesSpawn}
                  title={
                    !hasManhuaSeedanceLayoutChoice(writerVideoModel)
                      ? "请先选择成片引擎"
                      : undefined
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/60 hover:bg-white/[0.08] disabled:opacity-50"
                >
                  按集铺板（最多 {MANHUA_SERIES_SPAWN_MAX}）
                </button>
                <button
                  type="button"
                  disabled={writerBusy || factoryBusy}
                  onClick={() => {
                    setDirectorUnlocked(true);
                    setWriterConfirmed(false);
                    toast.message("已解锁编导区（未带连载剧情包）");
                  }}
                  className="text-[11px] text-white/35 underline-offset-2 hover:text-white/65 hover:underline"
                >
                  跳过连载扩写
                </button>
              </div>

              <details
                ref={writerImportEditorRef}
                id="manhua-writer-import-editor"
                className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2"
              >
                <summary className="cursor-pointer list-none text-[11px] font-medium text-white/55 marker:content-none [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-1.5">
                    <FileUp className="h-3.5 w-3.5 text-white/40" />
                    自己写 / 导入已有剧本
                  </span>
                </summary>
                <div className="mt-2 border-t border-white/8 pt-2">
                  <p className="text-[10px] leading-5 text-white/40">
                    可按选定模板的开篇方向自己写，也可粘贴已有剧本。正文需含「第1集」「第2集」等分集标记。写好后导入为剧情包，再确认采用。
                  </p>
                  {selectedViralTemplate ? <p className="mt-2 text-[11px] leading-relaxed text-amber-100/85">
                    写作参考 · {selectedViralTemplate.publicId.replace(/^mt_/i, "").toUpperCase()} · {selectedViralTemplate.storyPreview?.teaserTitleZh || selectedViralTemplate.nameZh}
                    {selectedViralTemplate.storyPreview ? `：${selectedViralTemplate.storyPreview.premiseZh}` : ""}
                  </p> : null}
                  <textarea
                    ref={writerImportTextRef}
                    value={writerImportDraft}
                    onChange={(e) => setWriterImportDraft(e.target.value)}
                    disabled={writerBusy || factoryBusy}
                    rows={5}
                    placeholder={"例：\n# 剧名\n\n第1集 标题\n本集剧情…\n片尾钩子：…\n\n第2集 标题\n…"}
                    className="mt-2 w-full resize-y rounded-xl border border-white/12 bg-black/45 px-3 py-2 text-[12px] leading-5 text-white placeholder:text-white/28 outline-none focus:border-white/25 disabled:opacity-50"
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={writerBusy || factoryBusy || !writerImportDraft.trim()}
                      onClick={() => void importWriterRoomFromText(writerImportDraft)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-semibold text-white/80 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      导入为剧情包
                    </button>
                    <button
                      type="button"
                      disabled={writerBusy || factoryBusy}
                      onClick={() => writerImportFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-1.5 text-[11px] text-white/60 hover:bg-white/[0.06] disabled:opacity-50"
                    >
                      选择文件
                    </button>
                    <input
                      ref={writerImportFileRef}
                      type="file"
                      accept=".txt,.md,.markdown,text/plain,text/markdown"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        e.target.value = "";
                        void onWriterImportFile(file);
                      }}
                    />
                    {writerImportDraft.trim() ? (
                      <button
                        type="button"
                        disabled={writerBusy || factoryBusy}
                        onClick={() => setWriterImportDraft("")}
                        className="text-[10px] text-white/35 underline-offset-2 hover:text-white/60 hover:underline"
                      >
                        清空粘贴区
                      </button>
                    ) : null}
                  </div>
                </div>
              </details>

              {writerBusy ? (
                <div className="mt-3 rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-3 py-2.5">
                  <div className="flex items-center gap-2 text-[11px] font-medium text-cyan-50">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    正在扩写连载剧情包…
                  </div>
                  {writerPack ? (
                    <p className="mt-1.5 text-[10px] leading-relaxed text-cyan-50/70">
                      下方仍是旧稿，完整结果返回后才会替换；模型按实际输出检查失联，请勿重复提交。
                    </p>
                  ) : null}
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-cyan-400/70 to-teal-300/80" />
                  </div>
                </div>
              ) : null}

              {writerPack ? (
                <div
                  className={`mt-4 rounded-xl border p-3 ${
                    writerConfirmed
                      ? "border-emerald-400/25 bg-emerald-500/[0.06]"
                      : "border-cyan-400/25 bg-cyan-500/[0.07]"
                  }`}
                >
                  {!writerConfirmed ? (
                    <div className="mb-2 rounded-lg border border-cyan-400/30 bg-cyan-500/12 px-2.5 py-1.5 text-[10px] font-medium text-cyan-50">
                      剧情包已就绪 · 请点上方主按钮「确认并进入资产设定」
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-sm font-semibold text-white">{writerPack.seriesTitle}</div>
                    {writerPack.logline ? (
                      <div className="text-[11px] text-white/50">{writerPack.logline}</div>
                    ) : null}
                    {writerConfirmed ? (
                      <span className="rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-100">
                        已确认
                      </span>
                    ) : (
                      <span className="rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[10px] text-amber-50">
                        待确认
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {writerPack.episodes.map((ep) => (
                      <button
                        key={ep.index}
                        type="button"
                        onClick={() => setWriterFocusEpisode(ep.index)}
                        className={`rounded-md border px-2 py-0.5 text-[10px] ${
                          writerFocusEpisode === ep.index
                            ? "border-sky-400/40 bg-sky-500/15 text-sky-50"
                            : "border-white/10 text-white/55 hover:border-white/25"
                        }`}
                      >
                        第{ep.index}集
                      </button>
                    ))}
                  </div>
                  {(() => {
                    const ep =
                      writerPack.episodes.find((e) => e.index === writerFocusEpisode) ||
                      writerPack.episodes[0];
                    if (!ep) return null;
                    return (
                      <div className="mt-3 space-y-2 text-xs leading-6 text-white/75">
                        <div className="font-medium text-white/90">
                          第{ep.index}集 · {ep.title}
                        </div>
                        {renderEpisodeTextEditor(ep)}
                        <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-2 text-amber-50/90">
                          <span className="font-semibold">片尾钩子 · </span>
                          {ep.endHook || "（未解析到，请重新扩写）"}
                        </div>
                      </div>
                    );
                  })()}
                  <details className="mt-3">
                    <summary className="cursor-pointer text-[11px] text-white/40 hover:text-white/65">
                      人物 / 道具 / 场景表
                    </summary>
                    <div className="mt-2 max-h-48 space-y-2 overflow-y-auto whitespace-pre-wrap text-[11px] leading-5 text-white/60">
                      <div>{writerPack.charactersMd}</div>
                      <div>{writerPack.propsMd}</div>
                      <div>{writerPack.locationsMd}</div>
                    </div>
                  </details>
                </div>
              ) : null}
                </div>
              </details>
            </div>

            {/* 工作台模式下资产进左栏「本案资产」，不再叠一条 CastStrip 占屏 */}
            {manhuaUiMode !== "workbench" || !writerConfirmed ? (
              <ManhuaCastStrip
                characterIds={selectedCharacterIds}
                ancientArchetypeIds={factoryAncientArchetypeIds}
                sceneId={factorySceneId || recommendedScene?.id}
                propIds={factoryPropIds}
                writerConfirmed={writerConfirmed}
                artStyleLabelZh={getManhuaArtStylePreset(factoryArtStyleId).labelZh}
                onOpenCharacters={() => setManhuaAssetDrawer("characters")}
                onOpenAssets={() => setManhuaAssetDrawer("assets")}
              />
            ) : null}

            {/* 未确认编剧时：仍显示模式切换；确认后工作台已提到路径下方主屏 */}
            {!(writerConfirmed && manhuaUiMode === "workbench") ? (
              <div className="mt-3 flex max-w-[1920px] flex-wrap items-center gap-2">
                <span className="text-[11px] text-white/45">生产主界面</span>
                <div className="inline-flex rounded-lg border border-white/10 bg-black/35 p-0.5">
                  <button
                    type="button"
                    onClick={() => setManhuaUiMode("workbench")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      manhuaUiMode === "workbench"
                        ? "bg-cyan-500/25 text-cyan-50"
                        : "text-white/50 hover:text-white/75"
                    }`}
                  >
                    剧本工作台
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeClipDockToWorkbench();
                      setManhuaUiMode("form");
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      manhuaUiMode === "form"
                        ? "bg-white/15 text-white/90"
                        : "text-white/50 hover:text-white/75"
                    }`}
                  >
                    经典表单编导
                  </button>
                </div>
              </div>
            ) : null}

            {/* sticky 推进条：集×阶段即时可见；节点画布默认收起，排错时展开 */}
            <div className="mt-3 max-w-[1920px]">
              <ManhuaLiveProgressBoard
                blocks={blocks}
                focusEpisode={writerFocusEpisode}
                // 分母口径必须与工厂队列一致：自动预选不算数，否则历史 2.5 画布会按 mini 算张数
                videoModel={explicitWriterVideoModel || undefined}
                factoryBusy={factoryBusy || assembleBusy}
                factoryProgress={
                  assembleBusy ? "正在合成长片与配乐…" : factoryProgress || undefined
                }
                onStopFactory={factoryBusy ? stopFactory : undefined}
                onOpenClipDock={() => {
                  document
                    .getElementById("manhua-clip-dock-zone")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                onFocusEpisode={(ep) => {
                  setWriterFocusEpisode(ep);
                  setManhuaUiMode("workbench");
                }}
                onFocusBlock={(id) => openManhuaFactoryCanvas(id)}
              />
              {/* 沉浸三栏右栏已挂画布时不再挂第二份，避免双实例状态分裂 */}
              {!(immersiveWorkbench && !immersiveExtrasOpen) ? (
                <details
                  id="manhua-factory-canvas-details"
                  className="mt-3 overflow-hidden rounded-2xl border border-white/12 bg-[#080b12]"
                >
                  <summary className="cursor-pointer list-none px-3 py-2 text-[12px] font-semibold text-white/75 marker:content-none [&::-webkit-details-marker]:hidden">
                    <span className="inline-flex flex-wrap items-center gap-2">
                      本集静帧 / 成片画布
                      <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] font-normal text-white/40">
                        第{writerFocusEpisode}集 · 默认只看图视频
                      </span>
                      {factoryBusy ? (
                        <span className="text-[11px] font-normal text-amber-100/85">
                          {factoryProgress || "运行中…"}
                        </span>
                      ) : null}
                    </span>
                  </summary>
                  <div id="freeform-canvas-zone" className="scroll-mt-44 border-t border-white/10">
                    <div className="flex flex-wrap items-center gap-2 border-b border-white/8 px-3 py-2">
                      <label className="text-[10px] text-white/45">
                        呈现
                        <select
                          value={manhuaCanvasPresentation}
                          onChange={(e) =>
                            setManhuaCanvasPresentation(e.target.value as "media" | "image" | "video" | "all")
                          }
                          className="ml-1.5 rounded-md border border-white/12 bg-black/40 px-2 py-1 text-[11px] text-white/85"
                        >
                          <option value="media">静帧与成片</option>
                          <option value="image">静帧与资产</option>
                          <option value="video">成片</option>
                          <option value="all">全部节点（含文本链）</option>
                        </select>
                      </label>
                      <span className="text-[10px] text-white/30">
                        文本大纲 / 节拍仍在工厂后台跑，不占主画布
                      </span>
                    </div>
                    <div className="min-h-[360px] md:min-h-[480px]">
                      {user?.id && <ImageWorldStudio key={`image-world:${artMotionScopeKey}`} scopeKey={artMotionScopeKey} blocks={blocks} enabled={canUseManhua3d} onSave={persistImageWorldBlocks} onRun={runImageWorldBlock} onAudioChange={persistClipAudioStudio} />}
          {user?.id && <ArtMotionStudio key={artMotionScopeKey} scopeKey={artMotionScopeKey} blocks={blocks} onCreate={createArtMotionBlock} onSave={persistArtMotionBlock} />}
          <FreeformCanvas
            onAdvisorVideoEditControl={advisorVideoEditHub.register("canvas-2")}
            projectId={projectScope?.projectId}
                        onSelectedBlockIdChange={setCanvasSelectedBlockId}
                        resolveManhuaOutboundGate={(blockId) => ({
                          currentScope: manhuaOutboundScope(blockId),
                          confirmation: outboundConfirmationsRef.current[blockId],
                confirmOnGenerate: true,
                        })}
                        prepareManhuaClipRun={prepareManhuaClipRunInput}
                        projectAssetRefs={customAssetRefs}
                        blocks={blocks}
                        edges={edges}
                        onBlocksChange={handleBlocksChange}
                        onPersistAudioStudio={persistClipAudioStudio}
                        onEdgesChange={handleEdgesChange}
                        runDeps={runDeps}
                        focusBlockId={focusBlockId}
                        onFocusBlockConsumed={() => setFocusBlockId(null)}
                        presentation={manhuaCanvasPresentation === "all" ? "full" : manhuaCanvasPresentation}
                        focusEpisode={writerFocusEpisode}
                        spawnKinds={
                          manhuaCanvasPresentation !== "all" ? ["image", "video"] : undefined
                        }
                        characterVoiceLocks={characterVoiceLocks}
                        onReplaceCharacterVoiceAudio={handleReplaceCharacterVoiceAudio}
                        manhuaMention={manhuaCanvasMention}
                        compileManhuaRerun={compileManhuaRerun}
                      />
                    </div>
                  </div>
                </details>
              ) : null}
            </div>


            {/* ③ 编导工厂：经典表单（工作台模式下收起，专家控件仍可切回） */}
            {manhuaUiMode === "form" ? (
            <div
              className={`mt-4 max-w-3xl rounded-2xl border p-4 md:p-5 ${
                directorUnlocked || writerConfirmed
                  ? "border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent"
                  : "border-white/5 bg-white/[0.02] opacity-70"
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-sm font-semibold text-white/90">③ 编导分镜</div>
                <span className="text-[11px] text-white/40">
                  {directorUnlocked || writerConfirmed
                    ? "节拍 · 灯光运镜 · 静帧 · 成片"
                    : "请先在编剧室确认，或点「跳过连载扩写」"}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:max-w-md">
                <div>
                  <label className="block text-[11px] text-white/45">剧种（已铺板可同步）</label>
                  <select
                    value={factoryGenreId}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFactoryGenreId(next);
                      if (!sceneManual) {
                        const rec = recommendManhuaSceneIdFromTopic({
                          genreId: next || undefined,
                          topic: factoryTopic,
                        });
                        setFactorySceneId(rec.sceneId || "");
                      }
                    }}
                    disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none focus:border-white/25 disabled:opacity-50"
                  >
                    <option value="">自动</option>
                    {genreOptions.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.labelZh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-white/45">
                    场景（推荐单一）
                    {sceneManual ? (
                      <button
                        type="button"
                        className="ml-2 text-emerald-300/90 underline-offset-2 hover:underline"
                        onClick={() => setSceneManual(false)}
                      >
                        恢复自动推荐
                      </button>
                    ) : null}
                  </label>
                  <select
                    value={factorySceneId}
                    onChange={(e) => {
                      setSceneManual(true);
                      setFactorySceneId(e.target.value);
                    }}
                    disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none focus:border-white/25 disabled:opacity-50"
                  >
                    <option value="">
                      {recommendedScene
                        ? `推荐 · ${String(recommendedScene.no).padStart(2, "0")} ${recommendedScene.nameZh}`
                        : "按题材自动推荐一条"}
                    </option>
                    {sceneOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {String(s.no).padStart(2, "0")} {s.nameZh}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {recommendedScene ? (
                <p className="mt-1.5 text-[10px] text-emerald-200/75">
                  场景推荐：{String(recommendedScene.no).padStart(2, "0")} {recommendedScene.nameZh}
                  {sceneAutoApplied ? " ·自动" : sceneManual ? " ·手选" : ""}
                </p>
              ) : null}

              <div className="max-w-md">
                <ManhuaOverseasMethodReference category="运镜" onPrepareQuestion={prepareOverseasQuestion} disabled={!user?.id} />
                <ManhuaOverseasMethodReference category="人物动作" onPrepareQuestion={prepareOverseasQuestion} disabled={!user?.id} />
              </div>
              {/* 主区只留：手法 + 运镜工作台；其余进折叠，降低侧栏密度 */}
              <div className="mt-3 max-w-md space-y-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="block text-[11px] text-white/45">拍摄手法</label>
                    {craftAutoApplied ? (
                      <span className="rounded-md border border-emerald-400/35 bg-emerald-500/12 px-1.5 py-0.5 text-[10px] text-emerald-100">
                        已自动
                      </span>
                    ) : null}
                    {craftShotManual ? (
                      <button
                        type="button"
                        disabled={factoryBusy}
                        onClick={() => setCraftShotManual(false)}
                        className="text-[10px] text-sky-200/80 underline-offset-2 hover:underline disabled:opacity-40"
                      >
                        恢复推荐
                      </button>
                    ) : null}
                  </div>
                  <select
                    value={factoryCraftShotId}
                    onChange={(e) => {
                      setCraftShotManual(true);
                      setFactoryCraftShotId(e.target.value);
                    }}
                    disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                    className="mt-1 w-full rounded-lg border border-violet-400/25 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none focus:border-violet-300/40 disabled:opacity-50"
                  >
                    <option value="">不指定</option>
                    {craftShotGrouped.map((g) => (
                      <optgroup key={g.category} label={g.label}>
                        {g.items.map((e) => (
                          <option key={e.id} value={e.id}>
                            {String(e.no).padStart(2, "0")} {e.nameZh}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <ManhuaPathRecipePicker
                  pathRecipeId={factoryPathRecipeId}
                  actionRecipeId={factoryActionRecipeId}
                  disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                  onPathRecipeIdChange={(id) => {
                    setPathRecipeManual(true);
                    setFactoryPathRecipeId(id);
                  }}
                  onActionRecipeIdChange={(id) => {
                    setActionRecipeManual(true);
                    setFactoryActionRecipeId(id);
                  }}
                />
                <p className="text-[10px] text-white/35">
                  {!pathRecipeManual || !actionRecipeManual
                    ? "已按题材/本集剧情自动带入运镜与动作轨迹（打斗、比赛、多人、肢体移位等，可改）。"
                    : ""}
                  {recommendedPath.reasonZh}
                  {recommendedAction.reasonZh ? ` · ${recommendedAction.reasonZh}` : ""}
                </p>

                <div className="rounded-lg border border-white/10 bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={() => setFactoryAdvancedOpen((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-medium text-white/70 hover:bg-white/[0.04]"
                  >
                    <span>进阶（灯光·造型·宣发·词条·动效）</span>
                    <span className="text-white/40">{factoryAdvancedOpen ? "收起" : "展开"}</span>
                  </button>
                  {factoryAdvancedOpen ? (
                    <div className="space-y-3 border-t border-white/8 px-3 py-3">
                      <div>
                        <label className="block text-[11px] text-white/45">叙事灯光与出场氛围</label>
                        <ManhuaOverseasMethodReference category="灯光氛围" onPrepareQuestion={prepareOverseasQuestion} disabled={!user?.id} />
                        <select
                          value={factoryNarrativeLightingId}
                          onChange={(e) => {
                            setNarrativeLightingManual(true);
                            setFactoryNarrativeLightingId(e.target.value);
                          }}
                          disabled={factoryBusy || writerBusy}
                          className="mt-1 w-full rounded-lg border border-amber-400/25 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                        >
                          <option value="">不指定</option>
                          {listNarrativeLighting().map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.groupZh ? "出场" : "叙事"} {String(e.no).padStart(2, "0")} {e.nameZh}
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 text-[10px] text-amber-100/60">
                          {getNarrativeLightingById(factoryNarrativeLightingId)?.whenToUseZh || recommendedNarrativeLighting.reasonZh}
                        </p>
                        {factoryNarrativeLightingId ? <p className="mt-1 text-[10px] leading-relaxed text-white/60">{getNarrativeLightingById(factoryNarrativeLightingId)?.craftSummaryZh}</p> : null}
                        <details className="mt-2 rounded-lg border border-white/10 p-2">
                          <summary className="cursor-pointer text-[11px] text-white/70">七核心镜头手法参考</summary>
                          <p className="mt-2 text-[10px] text-white/50">按本镜剧情选用。锁定的天气、人物、对白与音轨优先；转场须接住动作和空间关系。</p>
                          <div className="mt-2 max-h-64 space-y-2 overflow-auto">
                            {MANHUA_SHOT_CORE_BANK.map(entry => <div key={entry.id} className="text-[10px] leading-relaxed text-white/60"><span className="text-white/85">{entry.categoryZh} · {entry.nameZh}</span>：{entry.instructionZh}</div>)}
                          </div>
                        </details>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] text-white/45">男发</label>
                          <select
                            value={factoryMaleHairstyleId}
                            onChange={(e) => setFactoryMaleHairstyleId(e.target.value)}
                            disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                            className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                          >
                            <option value="">不指定</option>
                            {listMaleHairstylePresets().map((e) => (
                              <option key={e.id} value={e.id}>
                                {String(e.no).padStart(2, "0")} {e.nameZh}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-white/45">微表情</label>
                          <select
                            value={factoryMaleMicroId}
                            onChange={(e) => {
                              setMaleMicroManual(true);
                              setFactoryMaleMicroId(e.target.value);
                            }}
                            disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                            className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                          >
                            <option value="">不指定</option>
                            {listMaleMicroExpressions().map((e) => (
                              <option key={e.id} value={e.id}>
                                {String(e.no).padStart(2, "0")} {e.nameZh}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-white/45">宣发封面</label>
                        <select
                          value={factoryPromoLayoutId}
                          onChange={(e) => setFactoryPromoLayoutId(e.target.value)}
                          disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                          className="mt-1 w-full rounded-lg border border-fuchsia-400/25 bg-black/40 px-2.5 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                        >
                          <option value="">不铺宣发封面</option>
                          {listPromoCoverLayouts().map((e) => (
                            <option key={e.id} value={e.id}>
                              {String(e.no).padStart(2, "0")} {e.nameZh}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] text-white/45">运镜词条</label>
                          <select
                            value={factoryCineVocabId}
                            onChange={(e) => setFactoryCineVocabId(e.target.value)}
                            disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                            className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                          >
                            <option value="">不指定</option>
                            {MANHUA_CINE_VOCAB_BANK.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.zh}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-white/45">词条语言</label>
                          <select
                            value={factoryCineVocabLocale}
                            onChange={(e) =>
                              setFactoryCineVocabLocale(e.target.value as ManhuaCineVocabLocale)
                            }
                            disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                            className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                          >
                            {(
                              Object.keys(MANHUA_CINE_VOCAB_LOCALE_LABEL_ZH) as ManhuaCineVocabLocale[]
                            ).map((loc) => (
                              <option key={loc} value={loc}>
                                {MANHUA_CINE_VOCAB_LOCALE_LABEL_ZH[loc]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-white/45">服装道具连续</label>
                          <select
                            value={factoryWardrobeId}
                            onChange={(e) => {
                              setWardrobeManual(true);
                              setFactoryWardrobeId(e.target.value);
                            }}
                            disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                            className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                          >
                            <option value="">不指定</option>
                            {listWardrobePropContinuity().map((e) => (
                              <option key={e.id} value={e.id}>
                                {String(e.no).padStart(2, "0")} {e.nameZh}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] text-white/45">反推档</label>
                          <select
                            value={factoryReverseMode}
                            onChange={(e) =>
                              setFactoryReverseMode(e.target.value as VideoReverseOutputMode)
                            }
                            disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                            className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-xs text-white/90 outline-none disabled:opacity-50"
                          >
                            <option value="zh">完整中文八维</option>
                            <option value="compact">精简档</option>
                            <option value="en">English</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-white/8 pt-3">
                {stageChipStatus.map((s) => (
                  <span
                    key={s.stage}
                    className={`rounded-md border px-2 py-0.5 text-[10px] tracking-wide ${
                      s.status === "done"
                        ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-100"
                        : s.status === "running"
                          ? "border-sky-400/35 bg-sky-500/12 text-sky-100"
                          : s.status === "error"
                            ? "border-red-400/35 bg-red-500/12 text-red-100"
                            : "border-white/10 bg-white/[0.03] text-white/45"
                    }`}
                  >
                    {s.label}
                  </span>
                ))}
                {factoryProgress ? (
                  <span className="ml-auto text-[11px] text-sky-200/85">{factoryProgress}</span>
                ) : null}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-white/55">
                <span>运行范围</span>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="factory-run-scope"
                    checked={factoryRunScope === "focus"}
                    onChange={() => setFactoryRunScope("focus")}
                    className="accent-sky-400"
                  />
                  当前焦点集（第{writerFocusEpisode}集）
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="factory-run-scope"
                    checked={factoryRunScope === "dock"}
                    onChange={() => setFactoryRunScope("dock")}
                    className="accent-amber-400"
                  />
                  成片坞已勾选集
                </label>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-50 hover:bg-rose-500/25 disabled:opacity-50"
                  onClick={() => {
                    const continuity = writerPack
                      ? resolveManhuaEpisodeSpawnContinuity(writerPack.episodes, writerFocusEpisode)
                      : {
                          episodeIndex: writerFocusEpisode,
                          episodeTitle: undefined as string | undefined,
                          endingHook: undefined as string | undefined,
                          previousEndingHook: undefined as string | undefined,
                          previouslyOnRecap: undefined as string | undefined,
                        };
                    const focusCtx =
                      writerPack && writerConfirmed
                        ? composeWriterPackFactoryContext(writerPack, continuity.episodeIndex)
                        : writerContext;
                    const spawned = spawnManhuaDramaStudio({
                      originX: 60,
                      originY: 80 + Math.max(0, continuity.episodeIndex - 1) * 420,
                      topic: factoryTopic,
                      seriesTitle: writerPack?.seriesTitle,
                      genreId: factoryGenreId || undefined,
                      sceneId: factorySceneId || undefined,
                      propIds: factoryPropIds,
                      characterIds: selectedCharacterIds,
                      ancientArchetypeIds: factoryAncientArchetypeIds,
                      identityLockZh: factoryIdentityLockZh || castBundle.identityLockZh,
                      artStyleId: factoryArtStyleId,                      craftShotIds: selectedCraftShotIds,
                      pathCameraRecipeIds: selectedPathRecipeIds,
                      narrativeLightingIds: selectedNarrativeLightingIds,
                      maleHairstyleIds: selectedMaleHairstyleIds,
                      maleMicroExpressionIds: selectedMaleMicroIds,
                      promoCoverLayoutIds: selectedPromoLayoutIds,
                      actionCameraRecipeIds: selectedActionRecipeIds,
                      cineVocabIds: selectedCineVocabIds,
            cineVocabLocale: factoryCineVocabLocale,
                      wardrobePropContinuityIds: selectedWardrobeIds,
                      videoReverseOutputMode: factoryReverseMode,
                      customRefs: consumableCustomAssetRefs,
                      assetCanon: projectBible?.assetCanon,
                      writerContext: focusCtx,
                      includeDirectorCraft: true,
                      directionCanon: activeDirectionCanon,
                      episodeIndex: continuity.episodeIndex,
                      episodeTitle: continuity.episodeTitle,
                      endingHook: continuity.endingHook,
                      previousEndingHook: continuity.previousEndingHook,
                      previouslyOnRecap: continuity.previouslyOnRecap,
                    });
                    if (spawned.genreInferred && spawned.resolvedGenreId && !factoryGenreId) {
                      setFactoryGenreId(spawned.resolvedGenreId);
                    }
                    if (spawned.resolvedSceneId && !factorySceneId) {
                      setFactorySceneId(spawned.resolvedSceneId);
                    }
                    const hasOtherEpisodes = blocks.some((b) => {
                      const ep = getBlockEpisodeIndex(b);
                      return ep != null && ep !== continuity.episodeIndex;
                    });
                    if (hasOtherEpisodes) {
                      const merged = replaceManhuaEpisodeChain(
                        blocks,
                        edges,
                        spawned,
                        continuity.episodeIndex,
                      );
                      setBlocks(merged.blocks);
                      setEdges(merged.edges);
                      saveCanvasState(merged.blocks, merged.edges);
                      remapDockSelectionAfterSpawn(merged.blocks, continuity.episodeIndex);
                      toast.success(`已重铺第${continuity.episodeIndex}集节点（其它集保留）`);
                    } else {
                      const merged = replaceManhuaEpisodeChain(blocks, edges, spawned, continuity.episodeIndex);
                      setBlocks(merged.blocks);
                      setEdges(merged.edges);
                      saveCanvasState(merged.blocks, merged.edges);
                      remapDockSelectionAfterSpawn(merged.blocks, continuity.episodeIndex);
                      toast.success("已铺好编导节点（含视频改写）");
                    }
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  铺节点
                </button>
                <button
                  type="button"
                  disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-50 hover:bg-emerald-500/30 disabled:opacity-50"
                  onClick={() => void runFactory("reverse")}
                >
                  {factoryBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  自动跑到反推
                </button>
                <button
                  type="button"
                  disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-50 hover:bg-cyan-500/25 disabled:opacity-50"
                  onClick={() => void runFactory("keyart")}
                >
                  {factoryBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  跑到静帧
                </button>
                <button
                  type="button"
                  disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-semibold text-white/80 hover:bg-white/10 disabled:opacity-50"
                  onClick={() => void runFactory("clip", { forceFromStage: "reverse" })}
                >
                  从反推续跑
                </button>
                <button
                  type="button"
                  disabled={factoryBusy || !(directorUnlocked || writerConfirmed)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/35 bg-orange-500/15 px-3 py-2 text-xs font-semibold text-orange-50 hover:bg-orange-500/25 disabled:opacity-50"
                  onClick={resumeFromFailure}
                >
                  从失败处续跑
                </button>
                {factoryBusy ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-100 hover:bg-red-500/25"
                    onClick={stopFactory}
                    title="立刻中断，不必跑完整条链"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    中断生成
                  </button>
                ) : null}
              </div>
            </div>
            ) : null}
            </div>

            <div
              id="manhua-clip-dock-zone"
              className={`mt-4 w-full scroll-mt-44 ${
                immersiveWorkbench && immersiveWorkspaceView !== "clip_dock" ? "hidden" : ""
              }`}
            >
              <nav aria-label="成片与后期工具" className="mb-3 flex flex-wrap gap-2">
                <button type="button" className="rounded-lg border border-cyan-300/30 px-3 py-2 text-sm text-cyan-50" onClick={() => document.getElementById("manhua-post-production")?.scrollIntoView({block:"start"})}>后期任务与预览</button>
                <button type="button" className="rounded-lg border border-cyan-300/30 px-3 py-2 text-sm text-cyan-50" onClick={() => document.getElementById("manhua-delivery-export")?.scrollIntoView({block:"start"})}>成片与导出</button>
              </nav>
              {user?.id && <ImageWorldStudio key={`image-world:${artMotionScopeKey}`} scopeKey={artMotionScopeKey} blocks={blocks} enabled={canUseManhua3d} onSave={persistImageWorldBlocks} onRun={runImageWorldBlock} onAudioChange={persistClipAudioStudio} />}
                      {user?.id && <ArtMotionStudio key={artMotionScopeKey} scopeKey={artMotionScopeKey} blocks={blocks} onCreate={createArtMotionBlock} onSave={persistArtMotionBlock} />}
              {/* 后期工坊(蓝图二):三件套已上线,卡内只挂真实工序;按用户挂载防串单 */}
              {user?.id ? (
                <PostProdWorkshopCard
                  onAdvisorVideoEditControl={advisorVideoEditHub.register("postprod")}
                  advisorOpen={advisorOpen}
                  onVfxAdvisorDockChange={setVfxAdvisorDockHost}
                  onStudioFocus={reportPostprodStudio}
                  onOpenAdvisor={() => {setAdvisorDockHost(null);chooseAdvisorVisibility(true);}}
                  onAdvisorControl={registerAdvisorScoringControl}
                  onAdvisorEffectsControl={registerAdvisorEffectsControl}
                  key={`${user.id}:${postProdScopeKey}`}
                  blocks={blocks}
                  advisorContext={advisorProject?.context}
                  userId={String(user.id)}
                  projectScopeKey={postProdScopeKey}
                  vfxScopeKey={vfxScopeKey}
                  vfxState={currentVfxState}
                  vfxEnvironments={manhuaVfxEnvironmentOptions(customAssetRefs)}
                  onVfxStateChange={persistManhuaVfxState}
                  userRole={userRole}
                  bgmSeedNoteZh={audioReferenceLock?.bgmNoteZh || ""}
                  storyEmotion={storyEmotionForDownstream}
                  sceneSpaceRefs={customAssetRefs}
                  focusEpisode={writerFocusEpisode}
                  spatialContexts={selectCurrentManhuaSpatialContexts(blocks, writerFocusEpisode, explicitWriterVideoModel)}
                />
              ) : null}
              <div id="manhua-delivery-export" className="scroll-mt-24" />
              <ManhuaFinalDeliverySurface inReview={workflowPhase === "final" && manhuaUiMode === "workbench" && !(immersiveWorkbench && immersiveExtrasOpen)}>
              <ManhuaClipDock
                videoModel={activePilotVideoModel}
                reviewMode={workflowPhase === "final" && manhuaUiMode === "workbench"}
                blocks={blocks}
                currentEpisodeIndex={writerFocusEpisode}
                topic={factoryTopic}
                seriesTitle={writerPack?.seriesTitle}
                characterIds={selectedCharacterIds}
                artStyleId={factoryArtStyleId}
                sceneId={factorySceneId || recommendedScene?.id}
                writerPackMarkdown={writerConfirmed ? writerPack?.rawMarkdown : undefined}
                selectedIds={dockSelectedIds}
                onSelectedIdsChange={setDockSelectedIds}
                assembleBusy={assembleBusy}
                assembleReceipts={assembleReceipts.filter(row => row.ownerId === String(user?.id || ""))}
                assembleCredits={user?.role === "admin" || user?.role === "supervisor" ? 0 : undefined}
                finalVideoUrl={finalAssembleVideoUrl}
                onAssembleFinal={(clips) => void assembleManhuaFinal(clips)}
                deliveryPackage={deliveryPackage}
                cineVocabIds={selectedCineVocabIds}
                factoryBusy={factoryBusy}
                onRetakeClip={handleRetakeClip}
                segmentRefBusyId={segmentRefBusyId}
                segmentRefProgress={segmentRefProgress}
                onPrepareDeliveryAudio={async (finals, onProgress, format = "m4a") => {
                  // 交付包：每集整集成片先跑 audio_extract（免费）；单集失败不拦整包，清单里写明
                  const out: Record<string, { url: string; ext: "m4a" | "wav" }> & { __timedOutEpisodes?: number[] } = {};
                  const timedOutEpisodes: number[] = [];
                  // 整包总时限 15 分钟：worker 停摆时不让按钮转半小时；到点的集记成超时进弹窗
                  const packDeadline = Date.now() + 15 * 60_000;
                  let done = 0;
                  for (const f of finals) {
                    onProgress?.(done, finals.length, f.episodeIndex);
                    if (Date.now() >= packDeadline) {
                      timedOutEpisodes.push(f.episodeIndex);
                      done += 1;
                      continue;
                    }
                    try {
                      const { jobId } = await queueBurnSubtitleMutation.mutateAsync({
                        action: "audio_extract",
                        params: { videoUri: f.gcsUri || f.url, format },
                      });
                      const deadline = Math.min(Date.now() + 10 * 60_000, packDeadline);
                      let settled = false;
                      while (Date.now() < deadline) {
                        await new Promise((r) => setTimeout(r, 4000));
                        // 单次查询抖动不放弃本集：继续轮到期限
                        let job: Awaited<ReturnType<typeof trpcUtils.mvAnalysis.getPostProdJob.fetch>> | null = null;
                        try {
                          job = await trpcUtils.mvAnalysis.getPostProdJob.fetch({ jobId });
                        } catch {
                          continue;
                        }
                        if (job?.status === "succeeded") {
                          const output = (job.output ?? {}) as { url?: unknown; format?: unknown };
                          const url = String(output.url || "").trim();
                          if (/^https:\/\//i.test(url)) out[f.url] = { url, ext: output.format === "wav" ? "wav" : "m4a" };
                          settled = true;
                          break;
                        }
                        if (job?.status === "failed") {
                          settled = true;
                          break;
                        }
                      }
                      if (!settled) timedOutEpisodes.push(f.episodeIndex);
                    } catch (error) {
                      console.warn(`[交付包] 第${f.episodeIndex}集抽音轨失败`, error);
                    }
                    done += 1;
                  }
                  if (timedOutEpisodes.length) out.__timedOutEpisodes = timedOutEpisodes;
                  return out;
                }}
                onSegmentReferenceUpload={handleSegmentReferenceUpload}
                onSegmentReferenceClear={handleSegmentReferenceClear}
                onAcceptClipDespiteQc={(clipBlockId) => {
                  setBlocks((prev) => {
                    const next = prev.map((b) => {
                      if (b.id !== clipBlockId || !b.manhuaClipQuality) return b;
                      return {
                        ...b,
                        manhuaClipQuality: {
                          ...b.manhuaClipQuality,
                          userAcceptedDespiteQc: true,
                        },
                        error: (() => {
                          const wording =
                            b.manhuaClipQuality.status === "unverified"
                              ? "未质检放行"
                              : "已采用（质检未过）";
                          return b.manhuaClipQuality.summary
                            ? `${wording}：${b.manhuaClipQuality.summary}`
                            : wording;
                        })(),
                      };
                    });
                    setEdges((eds) => {
                      saveCanvasState(next, eds);
                      return eds;
                    });
                    return next;
                  });
                  setDockSelectedIds((prev) => {
                    const next = new Set(prev);
                    next.add(clipBlockId);
                    return next;
                  });
                  toast.message("已采用此片", {
                    description: "可参与长片合成。",
                  });
                }}
                onGoWorkbench={() => {
                  setManhuaUiMode("workbench");
                  closeClipDockToWorkbench();
                  window.setTimeout(() => {
                    document.querySelector("#manhua-workbench-zone")?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }, 60);
                }}
                onSelectEpisode={(ep) => {
                  setWriterFocusEpisode(ep);
                  // 换集必须离开 final：新集大概率还没合成，留在 final 就是空面板
                  setWorkflowPhase("storyboard");
                  setManhuaUiMode("workbench");
                  setImmersiveWorkspaceView("workbench");
                }}
                onFocusBlock={(id) => {
                  const hit = blocks.find((b) => b.id === id);
                  const ep = hit ? getBlockEpisodeIndex(hit) : null;
                  if (ep != null) setWriterFocusEpisode(ep);
                  setImmersiveWorkspaceView("clip_dock");
                  openManhuaFactoryCanvas(id);
                }}
              />
              </ManhuaFinalDeliverySurface>
            </div>
            </div>
            </div>
            ) : null}
          </div>

          {canvasMode === "freeform" ? (
          <div id="freeform-canvas-zone" className="scroll-mt-24">
            {workflowPhase === "edit" && <div id="manhua-freeform-finecut" data-manhua-finecut-episode={writerFocusEpisode} className="mb-4 flex max-h-[70vh] min-h-0 flex-col overflow-auto rounded-xl border border-white/15 bg-slate-950 text-white" />}
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-sm font-semibold text-white/85">{isMvProject ? "MV 制作工作区" : "自由画布"}</div>
              <span className="text-[11px] text-white/40">
                {isMvProject ? "沿用所选歌曲与原任务，逐步完成镜头和成片" : "多任务节点自由接线 · 图片 / 视频 / 音乐与 MV / 文案"}
              </span>
            </div>
            {isMvProject && <section data-mv-workflow-header className="mb-5 rounded-2xl border border-white/15 bg-slate-950/80 p-5 text-white">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div><p className="text-xs tracking-widest text-amber-200">音乐影像</p><h1 className="mt-2 text-2xl font-semibold">{factoryTopic || "MV 工作流"}</h1></div>
                <div className="flex flex-wrap gap-3">
                  <button className="rounded-lg bg-amber-200 px-4 py-3 text-sm font-semibold text-slate-950" disabled={Boolean(cloudBackupBusy) || !cloudSyncReady} onClick={() => void uploadCloudBackupNow()}>{cloudBackupBusy ? "正在保存…" : "保存作品"}</button>
                  <a className="rounded-lg border border-white/25 px-4 py-3 text-sm" href="/mv-projects" onClick={event => {
                    if (!cloudSyncReady || cloudBackupBusy || document.querySelector('[data-mv-studio][aria-busy="true"]') || !saveCanvasState(blocksRef.current, edges)) {
                      event.preventDefault(); toast.error("请先等当前作品保存与恢复完成，再切换作品。");
                    }
                  }}>我的 MV · 切换作品</a>
                </div>
              </div>
              <p className="mt-4 text-sm leading-7 text-white/65">先创作歌词、歌曲与专辑封面；需要推广时，再选30–60秒高光制作抖音MV，引流至汽水音乐。已有作品和任务会保留，每次生成仍需你确认。</p>
            </section>}
          <FreeformCanvas
            onAdvisorVideoEditControl={advisorVideoEditHub.register("canvas-3")}
            projectId={projectScope?.projectId}
            musicWorkflow={isMvProject}
            mvPrevis={mvPrevisBridge}
            resolveManhuaOutboundGate={(blockId) => ({
              currentScope: manhuaOutboundScope(blockId),
              confirmation: outboundConfirmationsRef.current[blockId],
                confirmOnGenerate: true,
            })}
            prepareManhuaClipRun={prepareManhuaClipRunInput}
            projectAssetRefs={customAssetRefs}
            blocks={blocks}
            edges={edges}
            onBlocksChange={handleBlocksChange}
            onPersistAudioStudio={persistClipAudioStudio}
            onEdgesChange={handleEdgesChange}
            runDeps={runDeps}
            focusBlockId={focusBlockId}
            onFocusBlockConsumed={() => setFocusBlockId(null)}
            characterVoiceLocks={characterVoiceLocks}
            onReplaceCharacterVoiceAudio={handleReplaceCharacterVoiceAudio}
            manhuaMention={manhuaCanvasMention}
            compileManhuaRerun={compileManhuaRerun}
          />
          </div>
          ) : null}

          {/* 扩写对比弹层：逐集逐行高亮（绿=新增、红=删除） */}
          {writerPackDiffOpen && writerPackDiff ? (
            <div className="fixed inset-0 z-[85] bg-black/60 backdrop-blur-[2px]">
              <button
                type="button"
                className="absolute inset-0 cursor-default"
                aria-label="关闭扩写对比"
                onClick={() => setWriterPackDiffOpen(false)}
              />
              <div
                className="z-[86] flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0c1118] shadow-2xl"
                style={anchoredPanelStyle(getLastPointerAnchor(), 860, 760)}
              >
                <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
                  <div className="text-sm font-semibold text-white/90">
                    扩写对比 · {writerPackDiff.summaryZh}
                  </div>
                  <button
                    type="button"
                    onClick={() => setWriterPackDiffOpen(false)}
                    className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-white/70 hover:bg-white/10"
                  >
                    关闭
                  </button>
                </div>
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                  {writerPackDiff.episodes.map((ep) => (
                    <div
                      key={ep.episodeIndex}
                      className="rounded-lg border border-white/10 bg-black/30 p-2.5"
                    >
                      <div className="flex items-center gap-2 text-[12px] font-semibold text-white/85">
                        第{ep.episodeIndex}集 · {ep.titleZh || "（无题）"}
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${
                            ep.status === "unchanged"
                              ? "border-white/15 text-white/45"
                              : ep.status === "added"
                                ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-100"
                                : ep.status === "removed"
                                  ? "border-red-400/40 bg-red-500/10 text-red-100"
                                  : "border-amber-400/40 bg-amber-500/10 text-amber-100"
                          }`}
                        >
                          {ep.status === "unchanged"
                            ? "未动"
                            : ep.status === "added"
                              ? "新增"
                              : ep.status === "removed"
                                ? "已删"
                                : `改写 +${ep.addedLineCount} / -${ep.removedLineCount}`}
                        </span>
                      </div>
                      {ep.status === "changed" && !ep.tooLargeForLineDiff ? (
                        <div className="mt-1.5 max-h-72 overflow-auto rounded bg-black/40 p-2 text-[11px] leading-5">
                          {ep.lines.map((line, lineIndex) => (
                            <div
                              key={lineIndex}
                              className={
                                line.kind === "add"
                                  ? "bg-emerald-500/15 text-emerald-100"
                                  : line.kind === "del"
                                    ? "bg-red-500/15 text-red-200/75 line-through"
                                    : "text-white/50"
                              }
                            >
                              {line.kind === "add" ? "＋ " : line.kind === "del" ? "－ " : "　 "}
                              {line.text || " "}
                            </div>
                          ))}
                        </div>
                      ) : ep.tooLargeForLineDiff ? (
                        <div className="mt-1 text-[10px] text-white/40">
                          本集过长（超 400 行），不做逐行对比，按整集改写处理
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          {/* 角色库 / 资产墙：锚定弹层——宽屏贴右缘抽屉离触发点太远，用户以为没反应（0902 拍板） */}
          {manhuaAssetDrawer ? (
            <div className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px]">
              <button
                type="button"
                className="absolute inset-0 cursor-default"
                aria-label="关闭资产抽屉"
                onClick={() => setManhuaAssetDrawer(null)}
              />
              <aside
                className="z-[81] flex flex-col overflow-hidden rounded-xl border border-cyan-400/20 bg-gradient-to-b from-[#0c1520] to-[#0a0e18] shadow-2xl"
                style={anchoredPanelStyle(manhuaAssetDrawerAnchor, 768, 760)}
              >
                <div className="flex items-center justify-between border-b border-cyan-400/15 px-4 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white/90">
                      {manhuaAssetDrawer === "characters" ? "角色库 · 画风" : "资产墙 · 场景道具"}
                      <span className="rounded-full border border-cyan-400/30 bg-cyan-500/12 px-1.5 py-0.5 text-[9px] font-medium text-cyan-100/85">
                        步骤 3–4
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-white/40">
                      手选始终覆盖自动推荐；确认编剧后写入专案设定并绑定各集
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManhuaAssetDrawer(null)}
                    className="rounded-lg border border-white/15 p-1.5 text-white/70 hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {manhuaAssetDrawer === "characters" ? (
                    <ManhuaCharacterGallery
                      femaleId={factoryFemaleId}
                      maleId={factoryMaleId}
                      femaleAutoApplied={femaleAutoApplied}
                      maleAutoApplied={maleAutoApplied}
                      artStyleId={factoryArtStyleId}
                      artStyleAutoApplied={artStyleAutoApplied}
                      disabled={factoryBusy}
                      topicHint={[factoryGenreLabel, factoryTopic].filter(Boolean).join(" ")}
                      ancientArchetypeIds={factoryAncientArchetypeIds}
                      castLane={castBundle.lane}
                      reasonZh={`${castBundle.reasonZh}；画风可自选仿真人或 CG（题材仅软推荐）${
                        castHardApplyReady
                          ? selectedCharacterIds.length || factoryAncientArchetypeIds.length
                            ? "；角色/场景/道具已按剧本预填，点选可改。"
                            : "；已确认编剧，可改角色与画风后再进分镜。"
                          : "；先扩写并确认剧本后，会预填造型（当前为软预览）。"
                      }`}
                      onSelectFemale={(id) => {
                        setFemaleLeadManual(true);
                        setFactoryFemaleId(id);
                      }}
                      onSelectMale={(id) => {
                        setMaleLeadManual(true);
                        setFactoryMaleId(id);
                      }}
                      onSelectArtStyle={(id) => {
                        setArtStyleManual(true);
                        setFactoryArtStyleId(id);
                      }}
                      onGenerateSameLayout={spawnSameLayoutSheet}
                      onToggleAncientArchetype={(id) => {
                        setAncientManual(true);
                        setFactoryAncientArchetypeIds((prev) => {
                          if (prev.includes(id)) return prev.filter((x) => x !== id);
                          return [...prev, id].slice(-2);
                        });
                      }}
                      onClearManual={() => {
                        setFemaleLeadManual(false);
                        setMaleLeadManual(false);
                        setArtStyleManual(false);
                        setAncientManual(false);
                        setWardrobeManual(false);
                        setPropManual(false);
                      }}
                    />
                  ) : (
                    <ManhuaAssetWall
                      femaleId={factoryFemaleId}
                      maleId={factoryMaleId}
                      sceneId={factorySceneId || recommendedScene?.id}
                      propIds={factoryPropIds}
                      topic={factoryTopic}
                      genreId={factoryGenreId}
                      artStyleId={factoryArtStyleId}
                      disabled={factoryBusy}
                      onSelectFemale={(id) => {
                        setFemaleLeadManual(true);
                        setFactoryFemaleId(id);
                      }}
                      onSelectMale={(id) => {
                        setMaleLeadManual(true);
                        setFactoryMaleId(id);
                      }}
                      onSelectScene={(id) => {
                        setSceneManual(true);
                        setFactorySceneId(id);
                      }}
                      onToggleProp={(id) => {
                        setPropManual(true);
                        setFactoryPropIds((prev) => {
                          if (prev.includes(id)) return prev.filter((x) => x !== id);
                          return [...prev, id].slice(-4);
                        });
                      }}
                    />
                  )}
                </div>
              </aside>
            </div>
          ) : null}
        </div>
      </main>

      {/* 阶段提醒保留，顾问唯一入口常驻工作区顶栏。 */}
      {canvasMode === "manhua" && !advisorOpen && !immersiveWorkbench ? (
        <div className="pointer-events-none fixed top-[4.5rem] right-4 z-[59] flex flex-col items-end gap-2">
          {advisorNudge && manhuaUiMode !== "workbench" ? (
            <div
              role="status"
              data-manhua-advisor-nudge
              className="pointer-events-auto flex max-w-[280px] items-start gap-2 rounded-lg border border-amber-300/40 bg-[#161a10]/95 px-3 py-2 text-[11px] leading-5 text-amber-50 shadow-xl backdrop-blur"
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left hover:underline"
                onClick={() => {
                  if (advisorTopIssue) locateAdvisorIssue(advisorTopIssue);
                  setAdvisorFocusSection(null);
                  chooseAdvisorVisibility(true);
                  setAdvisorNudge(null);
                }}
              >
                {advisorNudge}
              </button>
              <button type="button" aria-label="关闭" onClick={() => setAdvisorNudge(null)} className="shrink-0 text-amber-200/70 hover:text-amber-50">×</button>
            </div>
          ) : null}
        </div>
      ) : null}
      {storyAssetRefresh?.scopeKey === voiceStoryboardScope && storyAssetRefresh.status !== "done" && <details className="fixed bottom-4 left-4 z-40 max-w-lg rounded border border-amber-300/40 bg-slate-950 p-3 text-sm text-white">
        <summary>剧情修改后的资产更新 · {storyAssetRefresh.status === "failed" ? "需要核对原任务" : "处理中"}</summary>
        <p>{storyAssetRefresh.error || "设定与图片沿原流程更新；请勿重复提交。"}</p>
        <p>已保留 {storyAssetRefresh.imageTasks.length} 个图片任务编号。</p>
        {storyAssetRefresh.imageTasks.length > 0 && <button type="button" onClick={()=>{
          const scope=voiceStoryboardScope;
          void Promise.all(storyAssetRefresh.imageTasks.map(async task=>{
            try { const job=await getJob(task.jobId);const output=job.output as {imageUrl?:string;imageUrls?:string[]}|undefined;
              return {jobId:task.jobId,status:job.status,url:output?.imageUrl||output?.imageUrls?.[0]};
            } catch { return {jobId:task.jobId,status:"暂未查到，原编号保留"}; }
          })).then(rows=>{if(currentVoiceStoryboardScope.current===scope)setStoryAssetTaskResults(rows);});
        }}>查询原图片任务（不重新生成）</button>}
        {storyAssetTaskResults.map(row=><p key={row.jobId}>{row.jobId} · {row.status}{row.url && <a className="ml-2 underline" href={row.url} target="_blank" rel="noreferrer">查看已生成图片</a>}</p>)}
        {storyAssetRefresh.settingsText && <details><summary>查看已保存资产设定</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap">{storyAssetRefresh.settingsText}</pre></details>}
      </details>}
      {voiceStoryboard?.scope === voiceStoryboardScope && <>
        {!voiceStoryboardVisible && <button type="button" className="fixed bottom-4 left-4 z-40 rounded bg-cyan-800 px-4 py-2 text-white" onClick={()=>setVoiceStoryboardVisible(true)}>查看分镜候选</button>}
        {voiceStoryboardVisible && <div role="dialog" aria-modal="true" aria-label="文字分镜候选" className="fixed inset-8 z-[100] flex flex-col rounded-xl border border-cyan-300/40 bg-slate-950 p-5 text-white shadow-xl">
          <div className="flex justify-between"><strong>第{voiceStoryboard.episode}集 · 文字分镜候选</strong><button type="button" onClick={()=>setVoiceStoryboardVisible(false)}>收起</button></div>
          <p className="my-2 text-sm">{voiceStoryboard.status === "pending" ? voiceStoryboard.error || "正在生成，原稿保留；请勿重复提交。" : voiceStoryboard.status === "failed" ? voiceStoryboard.error : "完整候选已保存。确认采用后才写回；旧画布完整备份可从顾问改前备份下载，并经导入备份恢复。"}</p>
          <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap text-sm">{voiceStoryboard.text || ""}</pre>
          {voiceStoryboard.status === "pending" && voiceStoryboard.upstreamTaskId && <button type="button" disabled={factoryBusy || writerBusy} onClick={()=>{void prepareVoiceStoryboard(voiceStoryboard.episode,voiceStoryboard.question||"恢复原分镜结果",new AbortController().signal,true).catch(error=>toast.error(error instanceof Error?error.message:"续查失败"));}}>续查原分镜任务（不重新生成）</button>}
          {voiceStoryboard.text?.trim() && voiceStoryboardResultState(voiceStoryboard) === "returned" && <button type="button" disabled={factoryBusy || writerBusy || Boolean(cloudConflict)} onClick={()=>{void prepareVoiceStoryboard(voiceStoryboard.episode,voiceStoryboard.question||"核对原分镜结果",new AbortController().signal,true,true).catch(error=>toast.error(error instanceof Error?error.message:"核对失败"));}}>按当前画布核对原结果（不生成、不扣费）</button>}
          {voiceStoryboardResultState(voiceStoryboard) !== "unknown" && <button type="button" disabled={factoryBusy || writerBusy || voiceStoryboardLock.current || Boolean(cloudConflict)} onClick={()=>{void archiveVoiceStoryboardCandidate().catch(error=>toast.error(error instanceof Error?error.message:"原记录未保存，不能归档"));}}>保留记录并归档候选</button>}
          {voiceStoryboard.status === "ready" && <div className="mt-3 flex gap-4"><button type="button" disabled={factoryBusy || writerBusy || Boolean(cloudConflict)} onClick={()=>{void applyVoiceStoryboard(voiceStoryboard.episode).then(result=>toast.success(result)).catch(error=>toast.error(error instanceof Error?error.message:"未采用"));}}>确认采用完整分镜</button></div>}
        </div>}
      </>}
      <ManhuaCreativeAdvisorPanel
        knowledgePanel={prepareQuestion => <ManhuaAdvisorKnowledgePanel enabled={Boolean(user?.id)} onPrepareQuestion={prepareQuestion} />}
        key={advisorComponentKey}
        userId={user?.id != null ? String(user.id) : undefined}
        projectId={projectScope?.projectId}
        automaticMonitoring={canvasMode === "manhua" && advisorEnabled && !writerBusy && !factoryBusy && !cloudConflict}
        confirmedProjectVersion={projectBible?.confirmedAt}
        workflowRevision={advisorActionRevision}
        project={advisorProject}
        onTemplateReferences={saveEpisodeTemplateReferences}
        episodeWorkspace={writerPack?.episodes.length ? { episodes: writerPack.episodes, model: manhuaWriterAuxModel(writerModel), comparisonHost: optimizationComparisonHost, onFocusEpisode: setWriterFocusEpisode, onApplyCandidates: applyTemplateRewriteCandidates } : undefined}
        mediaWorkspace={{ sources: advisorMediaSourceList(), disabled: Boolean(factoryBusy || writerBusy || cloudConflict),
          validate: validateAdvisorMediaEdit,
          applyImage: (plan, url) => {
            validateAdvisorMediaEdit(plan);
            if (plan.kind !== "image" || !/^https?:\/\//i.test(url)) throw new Error("图片结果无效");
            backupVoiceProduction();
            const previous = blocksRef.current;
            const next = previous.map(b => b.id === plan.blockId ? { ...b, outputUrl: url, outputUrls: capManhuaMediaHistory([url, plan.source.url, ...(b.outputUrls || [])], url), status: "done" as const, error: undefined } : b);
            // Persist before mutating active canvas; a failed save cannot replace the original.
            if (!saveCanvasState(next, edges)) throw new Error("画布保存失败，未采用图片；结果仍保留在顾问区"); blocksRef.current = next; setBlocks(next);
          },
          videoVersions: blockId => {
            const b = blocksRef.current.find(x=>x.id===blockId && x.kind==="video" && !x.archivedFromPreviousScript);
            if (!b) return [];
            const url = (v:string) => resolveUrlForCloudSync(v) || v;
            return Array.from(new Set([b.outputUrl,...(b.outputUrls||[])].filter((v):v is string=>Boolean(v)).map(url)))
              .map(v=>({url:v,current:v===url(b.outputUrl||""),taskId:b.videoTaskId}));
          },
          applyVideo: (blockId,url,taskId) => {
            const b = blocksRef.current.find(x=>x.id===blockId && x.kind==="video" && !x.archivedFromPreviousScript);
            if (factoryBusy || writerBusy || cloudConflict || !b || b.manhuaGenerationHold || b.status==="running" || b.videoTaskStatus==="queued" || b.videoTaskStatus==="running" || b.videoTaskId!==taskId) throw new Error("素材或任务已变化，请重新核对版本，未采用。");
            const selected = [b.outputUrl,...(b.outputUrls||[])].find(v=>v && (resolveUrlForCloudSync(v)||v)===url);
            if (!selected) throw new Error("该候选不属于当前片段，未采用。");
            backupVoiceProduction();
            const next = blocksRef.current.map(x=>x.id===blockId ? {...x,outputUrl:selected,outputUrls:Array.from(new Set([selected,x.outputUrl,...(x.outputUrls||[])].filter((v):v is string=>Boolean(v)))),manhuaClipQuality:undefined,lastFrameUrl:undefined,error:undefined,status:"done" as const} : x);
            if (!saveCanvasState(next,edges)) throw new Error("保存失败，未采用视频，候选与备份保留。");
            blocksRef.current=next;setBlocks(next);
          },
          editVideo: async plan => { validateAdvisorMediaEdit(plan); if (plan.kind !== "video") throw new Error("请选择视频"); backupVoiceProduction(); return await handleVideoEditClip(plan.blockId, plan.instruction) || "未提交"; },
        }}
        voiceTargets={(writerPack?.episodes || []).flatMap(e => [
          { episode: e.index, label: e.title },
          ...blocks.filter(b => !b.archivedFromPreviousScript && b.id.startsWith("keyart-") && (getBlockEpisodeIndex(b) ?? 1) === e.index)
            .map(b => ({ episode: e.index, shot: resolveKeyartShotIndex(b.id, b.prompt), label: b.id })),
        ])}
        onVoiceProduction={executeAdvisorWorkspaceAction}
        onVoiceNavigate={target => {
          if (writerBusy || factoryBusy || cloudConflict) throw new Error("工作区正在处理任务或有云端冲突，未切换。");
          if (!writerPack?.episodes.some(e => e.index === target.episode)) throw new Error("该集不存在，未切换。");
          const block = target.shot ? blocks.find(b => !b.archivedFromPreviousScript && b.id.startsWith("keyart-") && (getBlockEpisodeIndex(b) ?? 1) === target.episode && resolveKeyartShotIndex(b.id, b.prompt) === target.shot) : undefined;
          if (target.shot && !block) throw new Error("该镜头已变化，请重新查看。");
          setWriterFocusEpisode(target.episode); setAdvisorSelection(null); setAdvisorPrevisClipId(null); setAdvisor3dContext(undefined); setManhuaUiMode("workbench");
          setWorkflowPhase(block ? "storyboard" : "outline"); setImmersiveWorkspaceView(block ? "workbench" : "topic");
          if (block) { setCanvasSelectedBlockId(block.id); setFocusBlockId(block.id); }
          return JSON.stringify({episode: writerPack.episodes.find(e => e.index === target.episode), shot: block ? {id:block.id,prompt:block.prompt} : null, note:"以本集当前正文为准，不沿用之前集数的内容；未改正文。"});
        }}
        dockHost={effectiveAdvisorDockHost}
        previewHost={advisorPreviewHost}
        studio3d={advisor3dContext}
        worldTarget={advisor3dContext?.worldTarget}
        worldTaskState={advisor3dContext?.worldTarget ? evaluateManhuaWorld3dEligibility(customAssetRefs.find(ref => ref.id === advisor3dContext.worldTarget?.sceneRefId) || {}).currentWorld3d?.status : undefined}
        onGenerateWorld={async (candidate: AdvisorWorldCandidate) => {
          if (!canUseManhua3d || factoryBusy) throw new Error("当前不能生成3D场景。");
          const ref = customAssetRefs.find(ref => ref.id === candidate.target.sceneRefId && ref.role === "scene");
          if (!ref) throw new Error("场景已不存在，未生成。");
          const eligibility = evaluateManhuaWorld3dEligibility(ref);
          if (!eligibility.eligible || await advisorWorldSourceRevision(eligibility.sourceVersion) !== candidate.target.sourceRevision || eligibility.currentWorld3d?.taskId !== candidate.target.previousTaskId) throw new Error("场景参考图或任务已变化，请重新咨询；未提交新任务。");
          const latest = latestCustomAssetRefs.current.find(row => row.id === ref.id && row.role === "scene");
          const latestEligibility = latest ? evaluateManhuaWorld3dEligibility(latest) : undefined;
          if (!latestEligibility?.eligible || latestEligibility.sourceVersion !== eligibility.sourceVersion || latestEligibility.currentWorld3d?.taskId !== candidate.target.previousTaskId) throw new Error("核对期间场景已变化，未生成。");
          if (eligibility.currentWorld3d && eligibility.currentWorld3d.status !== "failed") throw new Error("当前场景已有任务或产物，请保留原结果；不会重复付费生成。");
          if (candidate.plan.sceneRefId !== ref.id) throw new Error("方案目标不一致，未生成。");
          await backupSceneProduction();
          const afterBackup = latestCustomAssetRefs.current.find(row => row.id === ref.id && row.role === "scene");
          const checkedAfterBackup = afterBackup ? evaluateManhuaWorld3dEligibility(afterBackup) : undefined;
          if (!checkedAfterBackup?.eligible || checkedAfterBackup.sourceVersion !== eligibility.sourceVersion || checkedAfterBackup.currentWorld3d?.taskId !== candidate.target.previousTaskId) throw new Error("备份期间场景已变化，未生成；原方案与备份保留。");
          let receipt: {taskId:string;status:string} | undefined;
          await generateSceneWorld(ref.id, { model: "marble-1.1", textPrompt: candidate.plan.textPrompt }, value=>{receipt=value});
          return receipt ? JSON.stringify({type:"world",...receipt}) : "未取得3DGS提交回执：可能取消或未提交，请查看场景卡，不自动重试。";
        }}
        previsTarget={advisorPrevisEditing.target}
        previsIssue={advisorPrevisEditing.issue}
        previsLabel={advisorPrevisClip?.previsStudio ? advisorPrevisClip.musicMvShot ? `MV 镜头 ${advisorPrevisClip.musicMvShot.shotId} · ${advisorPrevisClip.previsStudio.spec.durationSec}秒` : `第${writerFocusEpisode}集 · 第${resolveClipLocalSegmentIndex(advisorPrevisClip.id, advisorPrevisClip.prompt, writerFocusEpisode)}段 · ${advisorPrevisClip.previsStudio.spec.durationSec}秒` : undefined}
        previsLaunchIssue={advisorPrevisClipId ? checkAdvisorPrevisReady() : undefined}
        onCheckPrevisReady={candidate => checkAdvisorPrevisReady(candidate)}
        previsAudioControls={advisorPrevisClip?.previsStudio ? <ManhuaPrevisAudioControls compact block={advisorPrevisClip} disabled={!canUseAdvisorPrevisFor({ canUseManhua3d, userId: user?.id, clip: advisorPrevisClip }) || Boolean(factoryBusy) || advisorPrevisClip.status === "running" || advisorPrevisClip.videoTaskStatus === "queued"} onChange={studio => { if (!persistClipPrevisStudio(advisorPrevisClip.id, studio)) toast.error("本段白模音轨选择未保存，原设置保留。"); }} onOpenAudio={() => setAdvisorAudioRequest({ id: crypto.randomUUID(), clipId: advisorPrevisClip.id, scopeId: advisorPrevisClip.previsStudio!.scopeId })}/> : null}
        onLeavePrevis={() => setAdvisorPrevisClipId(null)}
        onPreparePrevis={prepareAdvisorPrevis}
        onApplyPrevis={applyAdvisorPrevis}
        focusSection={advisorFocusSection}
        questionSeed={advisorQuestionSeed?.projectKey === advisorComponentKey ? advisorQuestionSeed : null}
        onQuestionSeedApplied={() => setAdvisorQuestionSeed(null)}
        onApplyRewrite={applyTemplateRewriteCandidate}
        onRestoreAdvisorBackup={restoreAdvisorBackup}
        onLocate={(issue) => {
          setAdvisorFocusSection(null);
          setAdvisorOpen(false);
          locateAdvisorIssue(issue);
        }}
        open={(canvasMode === "manhua" || Boolean(advisorPrevisClip?.musicMvShot)) && advisorOpen}
        onClose={() => { advisor3dOpenVersion.current += 1; chooseAdvisorVisibility(false); setAdvisorFocusSection(null); }}
        stageZh={MANHUA_ADVISOR_STAGE_LABELS[workflowPhase]}
        selectedTemplate={selectedViralTemplate}
        templates={approvedViralTemplateCards}
        onRequestTrial={(tpl) => {
          // 落点：替用户选中该模板并领到剧情增强区——那里有「试写一集（免费）」按钮。
          // 不在这里直接发试写：题材/补充条件要用户过目，且免费额度该由用户亲手花。
          setPublicTemplateId(tpl.publicId);
          // 查看试写入口只改变候选模板与视图，不撤销当前剧本确认或重铺资产。
          // 正式稿变更仍须在试写对照里显式“套用到全集”，走 expandWriterRoom。
          setAdvisorFocusSection(null);
          setAdvisorOpen(false);
          setManhuaUiMode("workbench");
          // 审查 P1：装着试写按钮的 factory 区在沉浸态下只在 topic 视图可见，
          // 不切视图则 toast 指的按钮是隐藏的——交棒必须落在看得见的地方
          setImmersiveWorkspaceView("topic");
          setWorkflowPhase("outline");
          toast.success(`已选中「${tpl.nameZh}」`, {
            description: "到「剧情增强」区点「用这个模板试写一集（免费）」，两版对比看效果。",
          });
        }}
      />
    </div>
  );
}
