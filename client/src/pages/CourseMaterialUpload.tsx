import { useCallback, useEffect, useRef, useState } from "react";
import { TRPCClientError } from "@trpc/client";
import { AlertTriangle, CheckCircle2, FolderUp, Loader2, Lock, Pause, Play, RotateCcw, Trash2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { putVideoBreakdownFile } from "@/lib/videoBreakdownApi";
import {
  COURSE_MATERIAL_CONTENT_TYPES,
  COURSE_MATERIAL_MAX_BYTES,
  courseMaterialCourseSchema,
  courseMaterialSafeFileName,
} from "@shared/courseMaterial";

type CourseMaterialContentType = (typeof COURSE_MATERIAL_CONTENT_TYPES)[number];
type ItemStatus = "pending" | "active" | "done" | "skipped" | "failed" | "rejected";

type UploadItem = {
  id: number;
  file: File;
  safeName: string;
  contentType: CourseMaterialContentType | null;
  status: ItemStatus;
  reason?: string;
  attempt: number;
  loaded: number;
};

type Verification = { present: number; total: number; missing: string[] } | { error: string };

const CONCURRENCY = 3;
const MAX_ATTEMPTS = 3;
const LIST_DISPLAY_LIMIT = 200;
const ACCEPT = ".mp4,.pdf,.png,.jpg,.jpeg,video/mp4,application/pdf,image/png,image/jpeg";

const EXTENSION_TYPES: Record<string, CourseMaterialContentType> = {
  mp4: "video/mp4",
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

function detectContentType(file: File): CourseMaterialContentType | null {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (EXTENSION_TYPES[ext]) return EXTENSION_TYPES[ext];
  return (COURSE_MATERIAL_CONTENT_TYPES as readonly string[]).includes(file.type) ? (file.type as CourseMaterialContentType) : null;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

/** 签发阶段的参数/权限错误重试无意义，直接判失败。 */
function isNonRetryable(error: unknown): boolean {
  if (!(error instanceof TRPCClientError)) return false;
  const code = (error.data as { code?: string } | undefined)?.code;
  return code === "BAD_REQUEST" || code === "FORBIDDEN" || code === "UNAUTHORIZED";
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>(resolve => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });

export default function CourseMaterialUpload() {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const isAdmin = isAuthenticated && user?.role === "admin";
  const utils = trpc.useUtils();
  const createUpload = trpc.courseMaterial.createUpload.useMutation();

  const [course, setCourse] = useState("bazi44");
  const [courseError, setCourseError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [prepareError, setPrepareError] = useState("");
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [, setTick] = useState(0);

  const itemsRef = useRef<UploadItem[]>([]);
  const activeRef = useRef(0);
  const pausedRef = useRef(false);
  const runningRef = useRef(false);
  const courseRef = useRef(course);
  const abortRef = useRef<AbortController>(new AbortController());
  const frameRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /** 进度事件很密，按帧合并重绘。 */
  const refresh = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      setTick(t => t + 1);
    });
  }, []);

  useEffect(() => {
    const controller = abortRef.current;
    return () => {
      controller.abort();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const verify = useCallback(async () => {
    const selected = itemsRef.current.filter(item => item.status !== "rejected");
    if (!selected.length) return;
    setVerifying(true);
    try {
      const { fileNames } = await utils.courseMaterial.list.fetch({ course: courseRef.current }, { staleTime: 0 });
      const existing = new Set(fileNames);
      const missing = selected.filter(item => !existing.has(item.safeName)).map(item => item.safeName);
      setVerification({ present: selected.length - missing.length, total: selected.length, missing });
    } catch (error) {
      setVerification({ error: errorMessage(error, "核对失败，请稍后重试") });
    } finally {
      setVerifying(false);
    }
  }, [utils]);

  const uploadOne = useCallback(async (item: UploadItem) => {
    const signal = abortRef.current.signal;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (signal.aborted) return;
      item.attempt = attempt;
      item.loaded = 0;
      item.reason = undefined;
      refresh();
      try {
        // 每次尝试重新签发直传地址，避免旧链接过期或被占用。
        const signed = await createUpload.mutateAsync({
          course: courseRef.current,
          fileName: item.safeName,
          contentType: item.contentType!,
          bytes: item.file.size,
        });
        await putVideoBreakdownFile({
          uploadUrl: signed.uploadUrl,
          file: item.file,
          contentType: signed.contentType,
          requiredHeaders: signed.requiredHeaders,
          signal,
          onProgress: fraction => { item.loaded = Math.round(fraction * item.file.size); refresh(); },
        });
        item.loaded = item.file.size;
        item.status = "done";
        refresh();
        return;
      } catch (error) {
        item.loaded = 0;
        if (signal.aborted) return;
        // 签发错误带服务端原因；直传错误统一为中性说明（共用函数的文案针对视频）。
        item.reason = error instanceof TRPCClientError ? errorMessage(error, "签发上传地址失败") : "上传中断或未完成";
        if (isNonRetryable(error) || attempt === MAX_ATTEMPTS) break;
        refresh();
        await sleep(1500 * attempt, signal);
      }
    }
    item.status = "failed";
    item.reason = `${item.reason || "上传未完成"}（已尝试 ${item.attempt} 次）`;
    refresh();
  }, [createUpload, refresh]);

  const pump = useCallback(() => {
    if (!runningRef.current) return;
    while (!pausedRef.current && activeRef.current < CONCURRENCY) {
      const next = itemsRef.current.find(item => item.status === "pending");
      if (!next) break;
      next.status = "active";
      activeRef.current += 1;
      void uploadOne(next).finally(() => {
        activeRef.current -= 1;
        if (next.status === "active") next.status = abortRef.current.signal.aborted ? "pending" : "failed";
        pump();
      });
    }
    refresh();
    if (activeRef.current === 0 && (pausedRef.current || !itemsRef.current.some(item => item.status === "pending"))) {
      if (pausedRef.current) return; // 暂停：进行中的文件已传完，等待继续。
      runningRef.current = false;
      setRunning(false);
      void verify();
    }
  }, [refresh, uploadOne, verify]);

  const start = useCallback(() => {
    if (runningRef.current || !itemsRef.current.some(item => item.status === "pending")) return;
    setVerification(null);
    pausedRef.current = false;
    setPaused(false);
    runningRef.current = true;
    setRunning(true);
    pump();
  }, [pump]);

  const togglePause = useCallback(() => {
    const nextPaused = !pausedRef.current;
    pausedRef.current = nextPaused;
    setPaused(nextPaused);
    if (!nextPaused) pump();
    else refresh();
  }, [pump, refresh]);

  const retryFailed = useCallback(() => {
    for (const item of itemsRef.current) {
      if (item.status !== "failed") continue;
      item.status = "pending";
      item.reason = undefined;
      item.attempt = 0;
      item.loaded = 0;
    }
    refresh();
    if (runningRef.current) pump();
    else start();
  }, [pump, refresh, start]);

  const clearAll = useCallback(() => {
    if (runningRef.current) return;
    itemsRef.current = [];
    setVerification(null);
    setPrepareError("");
    refresh();
  }, [refresh]);

  const handleFiles = useCallback(async (fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!files.length || runningRef.current) return;
    const parsedCourse = courseMaterialCourseSchema.safeParse(course.trim());
    if (!parsedCourse.success) {
      setCourseError(parsedCourse.error.issues[0]?.message || "课程标识无效");
      return;
    }
    setCourseError("");
    setPrepareError("");
    setVerification(null);
    setPreparing(true);
    try {
      const { fileNames } = await utils.courseMaterial.list.fetch({ course: parsedCourse.data }, { staleTime: 0 });
      const existing = new Set(fileNames);
      courseRef.current = parsedCourse.data;
      const seen = new Map<string, string>();
      // 同一课程下继续追加时保留已在列表里的文件，按转换后的文件名去重。
      for (const item of itemsRef.current) if (item.status !== "rejected") seen.set(item.safeName, item.file.name);
      let nextId = itemsRef.current.reduce((max, item) => Math.max(max, item.id), 0) + 1;
      const added: UploadItem[] = files.map(file => {
        const base = { id: nextId++, file, attempt: 0, loaded: 0 };
        const contentType = detectContentType(file);
        let safeName = "";
        try {
          safeName = courseMaterialSafeFileName(file.name);
        } catch (error) {
          return { ...base, safeName: file.name, contentType, status: "rejected", reason: errorMessage(error, "文件名无效") };
        }
        if (!contentType) return { ...base, safeName, contentType, status: "rejected", reason: "格式不支持：仅限 mp4 / pdf / png / jpg" };
        if (file.size <= 0) return { ...base, safeName, contentType, status: "rejected", reason: "空文件" };
        if (file.size > COURSE_MATERIAL_MAX_BYTES) return { ...base, safeName, contentType, status: "rejected", reason: `超过 300MB 上限（${formatBytes(file.size)}）` };
        const clash = seen.get(safeName);
        if (clash !== undefined) return { ...base, safeName, contentType, status: "rejected", reason: `与「${clash}」转换后同名，已跳过此文件` };
        seen.set(safeName, file.name);
        if (existing.has(safeName)) return { ...base, safeName, contentType, status: "skipped", reason: "已上传", loaded: file.size };
        return { ...base, safeName, contentType, status: "pending" };
      });
      itemsRef.current = [...itemsRef.current, ...added];
      refresh();
    } catch (error) {
      setPrepareError(errorMessage(error, "读取已上传列表失败，请稍后重试"));
    } finally {
      setPreparing(false);
    }
  }, [course, refresh, utils]);

  if (authLoading) {
    return (
      <div className="min-h-dvh bg-transparent flex items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-[#FF6B6B]" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-dvh bg-transparent flex flex-col items-center justify-center p-6 text-center">
        <Lock className="h-12 w-12 text-gray-500" />
        <p className="mt-4 text-lg font-semibold text-[#F7F4EF]">仅限管理员</p>
      </div>
    );
  }

  // 队列是可变数组，按帧重绘时整表重算（800 项量级，开销可忽略）。
  const items = itemsRef.current;
  const counts: Record<ItemStatus, number> = { pending: 0, active: 0, done: 0, skipped: 0, failed: 0, rejected: 0 };
  let totalBytes = 0;
  let uploadedBytes = 0;
  for (const item of items) {
    counts[item.status] += 1;
    if (item.status === "skipped" || item.status === "rejected") continue;
    totalBytes += item.file.size;
    uploadedBytes += item.status === "done" ? item.file.size : item.status === "active" ? item.loaded : 0;
  }
  const percent = totalBytes > 0 ? Math.min(100, (uploadedBytes / totalBytes) * 100) : 0;
  const activeItems = items.filter(item => item.status === "active");
  const failedItems = items.filter(item => item.status === "failed");
  const rejectedItems = items.filter(item => item.status === "rejected");
  const hasItems = items.length > 0;

  return (
    <div className="min-h-dvh bg-transparent px-4 py-10 text-white">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#F7F4EF]">课程素材批量上传</h1>
          <p className="mt-1 text-sm text-gray-400">
            支持 mp4 / pdf / png / jpg，单个文件不超过 300MB；已上传过的同名文件会自动跳过，可随时中断后重新选择继续。
          </p>
        </div>

        <div className="bg-[#1C1C1E] p-6 rounded-lg border border-white/10 space-y-4">
          <div>
            <label className="text-sm font-medium text-gray-300" htmlFor="course-material-course">课程标识</label>
            <input
              id="course-material-course"
              className="mt-2 w-full bg-[#0A0A0C] border border-white/10 rounded-md px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-[#FF6B6B] disabled:opacity-60"
              value={course}
              disabled={hasItems || preparing}
              onChange={event => { setCourse(event.target.value); setCourseError(""); }}
              placeholder="例如 bazi44"
            />
            {hasItems && <p className="mt-1 text-xs text-gray-500">列表中已有文件，清空后才能更换课程。</p>}
            {courseError && <p className="mt-1 text-sm text-red-400">{courseError}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={event => void handleFiles(event.target.files)}
            />
            <button
              type="button"
              disabled={running || preparing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-gray-800 text-white rounded-md hover:bg-gray-700 transition-colors disabled:opacity-50"
            >
              {preparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderUp className="h-4 w-4" />}
              {preparing ? "正在核对已上传文件…" : "选择文件"}
            </button>
            <button
              type="button"
              disabled={running || preparing || counts.pending === 0}
              onClick={start}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#FF6B6B] text-white rounded-md hover:bg-[#ff5252] transition-colors disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              开始上传
            </button>
            {running && (
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-2 px-4 py-2 bg-gray-800 text-white rounded-md hover:bg-gray-700 transition-colors"
              >
                {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                {paused ? "继续" : "暂停"}
              </button>
            )}
            {counts.failed > 0 && (
              <button
                type="button"
                onClick={retryFailed}
                className="inline-flex items-center gap-2 px-4 py-2 bg-gray-800 text-white rounded-md hover:bg-gray-700 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                重试失败项（{counts.failed}）
              </button>
            )}
            {hasItems && !running && (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-2 px-4 py-2 text-gray-300 rounded-md hover:bg-white/5 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
                清空列表
              </button>
            )}
          </div>
          {prepareError && <p className="text-sm text-red-400">{prepareError}</p>}
        </div>

        {hasItems && (
          <div className="bg-[#1C1C1E] p-6 rounded-lg border border-white/10 space-y-4">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold text-white">总进度 {percent.toFixed(1)}%</span>
              <span className="text-gray-400">{formatBytes(uploadedBytes)} / {formatBytes(totalBytes)}</span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[#0A0A0C]">
              <div className="h-full bg-[#FF6B6B] transition-[width] duration-200" style={{ width: `${percent}%` }} />
            </div>
            <div className="grid grid-cols-3 gap-3 text-center sm:grid-cols-6">
              {([
                ["待传", counts.pending, "text-gray-300"],
                ["进行中", counts.active, "text-blue-400"],
                ["已完成", counts.done, "text-green-500"],
                ["已跳过", counts.skipped, "text-gray-400"],
                ["失败", counts.failed, "text-red-400"],
                ["不可上传", counts.rejected, "text-orange-400"],
              ] as const).map(([label, value, color]) => (
                <div key={label} className="rounded-md bg-[#0A0A0C] border border-white/10 px-2 py-3">
                  <div className={`text-xl font-bold ${color}`}>{value}</div>
                  <div className="mt-1 text-xs text-gray-400">{label}</div>
                </div>
              ))}
            </div>
            {running && paused && (
              <p className="text-sm text-yellow-400">
                已暂停：不再开始新文件{counts.active > 0 ? `，正在等待 ${counts.active} 个进行中的文件传完` : ""}。
              </p>
            )}
            {!running && counts.pending > 0 && <p className="text-sm text-gray-400">共 {counts.pending} 个文件待上传，点「开始上传」。</p>}

            {activeItems.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-sm font-semibold text-gray-300">进行中</h2>
                {activeItems.map(item => {
                  const itemPercent = item.file.size > 0 ? (item.loaded / item.file.size) * 100 : 0;
                  return (
                    <div key={item.id} className="rounded-md bg-[#0A0A0C] border border-white/10 px-3 py-2">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="truncate text-white" title={item.file.name}>{item.safeName}</span>
                        <span className="shrink-0 text-gray-400">
                          {itemPercent.toFixed(0)}% · {formatBytes(item.file.size)}
                          {item.attempt > 1 ? ` · 第 ${item.attempt} 次尝试` : ""}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
                        <div className="h-full bg-blue-400 transition-[width] duration-200" style={{ width: `${itemPercent}%` }} />
                      </div>
                      {item.reason && <p className="mt-1 text-xs text-yellow-400">上次失败：{item.reason}</p>}
                    </div>
                  );
                })}
              </div>
            )}

            {failedItems.length > 0 && (
              <IssueList title="失败" color="text-red-400" items={failedItems} />
            )}
            {rejectedItems.length > 0 && (
              <IssueList title="不可上传（未计入进度）" color="text-orange-400" items={rejectedItems} />
            )}
          </div>
        )}

        {(verifying || verification) && (
          <div className="bg-[#1C1C1E] p-6 rounded-lg border border-white/10">
            <h2 className="text-lg font-bold text-white">入库核对</h2>
            {verifying ? (
              <p className="mt-2 inline-flex items-center gap-2 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" />正在重新读取已上传列表…</p>
            ) : verification && "error" in verification ? (
              <p className="mt-2 text-sm text-red-400">{verification.error}</p>
            ) : verification ? (
              <div className="mt-2 space-y-2 text-sm">
                <p className={`inline-flex items-center gap-2 ${verification.present === verification.total ? "text-green-500" : "text-yellow-400"}`}>
                  {verification.present === verification.total ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                  本次所选 {verification.total} 个有效文件中，已确认入库 {verification.present} 个
                  {verification.missing.length > 0 ? `，缺 ${verification.missing.length} 个` : ""}。
                </p>
                {verification.missing.length > 0 && (
                  <ul className="max-h-48 overflow-y-auto rounded-md bg-[#0A0A0C] border border-white/10 p-3 text-xs text-gray-300 space-y-1">
                    {verification.missing.map(name => <li key={name} className="truncate">{name}</li>)}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

function IssueList({ title, color, items }: { title: string; color: string; items: UploadItem[] }) {
  const shown = items.slice(0, LIST_DISPLAY_LIMIT);
  return (
    <div className="space-y-2">
      <h2 className={`text-sm font-semibold ${color}`}>{title}（{items.length}）</h2>
      <ul className="max-h-72 overflow-y-auto rounded-md bg-[#0A0A0C] border border-white/10 divide-y divide-white/5">
        {shown.map(item => (
          <li key={item.id} className="px-3 py-2 text-xs">
            <div className="truncate text-white" title={item.file.name}>{item.file.name}</div>
            <div className="mt-0.5 text-gray-400">{item.reason}</div>
          </li>
        ))}
      </ul>
      {items.length > shown.length && <p className="text-xs text-gray-500">另有 {items.length - shown.length} 项未展开显示（计数已含）。</p>}
    </div>
  );
}
