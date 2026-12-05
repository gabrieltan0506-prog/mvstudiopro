/**
 * 国学传统 · 合婚深度档流式入口：POST /api/bazi-match/stream（body { jobId }，SSE）。
 * 事件：charts / stage / done / error（见 server/services/baziMatchServer BaziMatchStreamEvent），15 秒心跳。
 * 只读本人任务；断线重连同一 jobId 从存档补发。前台零技术泄漏：错误只给业务句，原始错误进服务端日志。
 * 写法照 server/routers/baziStream.ts。
 */
import type { Express } from "express";
import { createContext } from "../_core/context";
import { BAZI_MATCH_JOB_ID_RE, BaziMatchError, getBaziMatchDeep, streamBaziMatchDeep } from "../services/baziMatchServer";

export function registerBaziMatchStream(app: Express) {
  app.post("/api/bazi-match/stream", async (req, res) => {
    const ctx = await createContext({ req, res, info: undefined as never });
    if (!ctx.user) {
      res.status(ctx.authUnavailable ? 503 : 401).json({ message: ctx.authUnavailable ? "登录服务暂时不可用，请稍后重试" : "请先登录" });
      return;
    }
    const jobId = String(req.body?.jobId ?? "");
    if (!req.is("application/json") || !BAZI_MATCH_JOB_ID_RE.test(jobId)) {
      res.status(400).json({ message: "请从合婚页面发起" });
      return;
    }
    const user = ctx.user;
    try {
      await getBaziMatchDeep(user, { jobId });
    } catch (error) {
      if (error instanceof BaziMatchError && error.code === "NOT_FOUND") {
        res.status(404).json({ message: error.message });
        return;
      }
      console.error("[baziMatch] stream_precheck_error", error instanceof Error ? error.name : "error");
      res.status(500).json({ message: "合婚暂不可用，请稍后重试" });
      return;
    }
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    const closed = new AbortController();
    res.once("close", () => closed.abort());
    const writable = () => !closed.signal.aborted && !res.destroyed && !res.writableEnded;
    const heartbeat = setInterval(() => {
      if (writable()) res.write(": heartbeat\n\n");
    }, 15_000);
    try {
      // 断开浏览器只停止推送；任务在后台继续，重连同一 jobId 补发。
      await streamBaziMatchDeep(user, jobId, (e) => {
        if (writable()) res.write(`event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`);
      }, { signal: closed.signal });
    } catch (error) {
      console.error("[baziMatch] stream_error", error instanceof Error ? `${error.name}: ${error.message.slice(0, 300)}` : "error");
      if (writable()) res.write(`event: error\ndata: ${JSON.stringify({ messageZh: "连接中断，请刷新后查看结果", refunded: false })}\n\n`);
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) res.end();
    }
  });
}
