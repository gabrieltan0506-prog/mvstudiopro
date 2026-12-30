import { answerPoints } from "../../../shared/fullReportOrder";
import type { WeeklyEvent } from "../../../shared/fullReportWeekly";
import { weeklyEvent } from "../../../shared/fullReportWeekly";
import {
  type ChatRequest,
  type ChatReply,
  type ChatTurn,
  readingAlert,
  chatLocalReply,
  chatRequestSchema,
  chatReferenceSchema,
} from "../../../shared/fullReportChat";
import {
  ledger,
  isActive,
  sha,
  type Member,
  type Credits,
  type Prepare,
  type RecordItem,
} from "./access";
import { type Vault, denied, encode, ReadingError } from "./vault";
import { MissingScoreError } from "./period";
import { interactiveView } from "./interactive";
import { libraries, reportFor, pdfKey } from "./issue";
import {
  confirmedWeekLimits,
  hideMenu,
  weeklyView,
  updateWeeklyPlan,
  type WeeklyAdvisor,
} from "./weekly";
import { applyWeekLimits } from "./weekRanges";
import { bookSequence } from "./book/sequence";
import { readingFromIssueDay } from "./issueRange";
import type { Report } from "./report";

export type Dependencies = {
  vault: Vault;
  billing: Credits;
  prepare: Prepare;
  clock?: () => number;
  advisor: WeeklyAdvisor;
  ask: (
    request: ChatRequest,
    ctx: {
      report?: Report;
      plan?: RecordItem["plan"];
      history: ChatTurn[];
      points: number;
      allowDay: boolean;
    }
  ) => Promise<ChatReply>;
};
const layouts = new Map<
  string,
  { legacyPages: boolean; printedBirthPage: boolean }
>();
// 节月选择器与该月原书页共用问答。日答也可能只引用月页，不能单凭引用编号续接。
function calendarReferences(
  req: ChatRequest,
  data: Report | undefined,
  pages: string[]
) {
  const r = req.reference;
  if (!data || req.scope !== "report" || !pages.length) return;
  const { date } = r;
  const key = r.page ? pages[r.page - 1] : undefined;
  if (r.page && !key?.startsWith("m-")) return;
  const month = data.months.find(m =>
    date
      ? m.start <= date && date < m.endExclusive
      : m.id === (r.month ?? key?.slice(2))
  );
  if (!month) return;
  const page = pages.indexOf("m-" + month.id) + 1;
  if (
    !page ||
    (r.page && r.page !== page) ||
    (r.month && r.month !== month.id) ||
    (r.year && r.year !== month.year)
  )
    return;
  // 统一按入库时的字段顺序复核旧请求。按日查时所有候选都必须有同一日期。
  return [undefined, month.year]
    .flatMap(year => [
      ...(date ? [{ year, date }] : []),
      { year, month: month.id, date },
      { year, date, page },
      { year, month: month.id, date, page },
    ])
    .map(ref => chatReferenceSchema.parse(ref));
}

export function workspace(member: Member, dep: Dependencies) {
  const clock = dep.clock ?? Date.now;
  const account = ledger(member, dep.vault, dep.billing, dep.prepare, clock);
  const active = (entry: RecordItem) => isActive(entry, account.today());
  const report = (entry: RecordItem) =>
    entry.product === "book" ? reportFor(member, entry) : undefined;
  // 旧订单未单独保存页序。按原件中的目录目标区分版式，缓存只留散列和判定结果。
  async function printedLayout(entry: RecordItem) {
    if (!entry.pdf) denied();
    const key = pdfKey(member.id, entry.pdf);
    const cached = layouts.get(key);
    if (cached !== undefined) return cached;
    const file = await dep.vault.read(key);
    if (
      !file ||
      sha(file.bytes) !== entry.pdf ||
      !file.bytes.includes("/Dest /working-map")
    )
      throw new ReadingError("无法核对原书目录，请稍后重试。");
    const layout = {
      legacyPages: !file.bytes.includes("/Dest /pattern"),
      printedBirthPage: file.bytes.includes("/Dest /birth-grid"),
    };
    if (layouts.size >= 256) layouts.clear();
    layouts.set(key, layout);
    return layout;
  }
  async function read(id: string) {
    const { item } = await account.lookup(id);
    // 可變問卷與日程只影響線上安排。原單排印沒有後填的日程附頁。
    let data: (Report & Awaited<ReturnType<typeof printedLayout>>) | undefined;
    if (item.product === "book") {
      try {
        const layout = await printedLayout(item);
        data = {
          ...reportFor(
            member,
            layout.legacyPages ? { ...item, start: undefined } : item,
            active(item) ? item.plan.answers : undefined
          ),
          ...layout,
        };
      } catch (error) {
        // 旧单仅在确实缺分时保留原件和已有记录，不展示未经核对的新版。
        if (!(error instanceof MissingScoreError)) throw error;
        await printedLayout(item);
      }
    }
    const originalOnly = item.product === "book" && !data;
    const plan =
      !originalOnly && active(item) ? weeklyView(item.plan, libraries()) : null;
    const view = data ? interactiveView(data, { issueDay: item.start }) : null;
    if (view) {
      // 同一份問卷對週方案和閱讀日曆生效，不把私密補充文字交給前端。
      const suppressed = hideMenu(item.plan.answers);
      const weeks = plan?.weeks ?? [];
      for (const month of view.months) {
        month.terms = applyWeekLimits(
          month.terms,
          weeks,
          confirmedWeekLimits,
          (term, week, limits) => {
            if (limits.diet) delete term.menu;
            const { sleep, activity, diet } = week.actions;
            term.label = "本周已调整";
            term.advice = [
              sleep,
              limits.activity && activity,
              limits.diet && diet,
            ]
              .filter(Boolean)
              .join("");
            term.alternative = "如仍有困难，可在本周回访中重新选择。";
            term.track = week.review;
          }
        );
      }
      view.wellness = view.months.flatMap(m => m.terms);
      for (const term of view.wellness) {
        const guide = plan?.guides?.find(
          g => g.start < term.endExclusive && term.start < g.endExclusive
        );
        if (suppressed) delete term.menu;
        if (guide) term.clothing = guide.clothing;
      }
    }
    return {
      id,
      revision: item.plan.revision,
      pendingAnswer: item.pendingAnswer
        ? {
            requestId: item.pendingAnswer.message.requestId,
            points: item.pendingAnswer.amount,
          }
        : undefined,
      recent: (item.messages ?? [])
        .filter(m => m.scope === "report" || active(item))
        .map(({ question, reply, conversationId, scope }) => ({
          question,
          reply,
          conversationId,
          scope,
        })),
      pages: data
        ? bookSequence({
            ...data,
            months: data.months.map(m => ({ ...m, appointments: undefined })),
          }).length
        : 0,
      view,
      plan,
      today: account.today(),
    };
  }
  async function download(id: string) {
    const { item } = await account.lookup(id);
    if (item.product !== "book" || !item.pdf) denied();
    const pdf = await dep.vault.read(pdfKey(member.id, item.pdf));
    if (
      !pdf ||
      sha(pdf.bytes) !== item.pdf ||
      pdf.bytes.subarray(0, 5).toString() !== "%PDF-"
    )
      throw new ReadingError("原文件暂不可用，未再次扣费。");
    return { file: pdf.bytes.toString("base64"), language: item.language };
  }
  // 请求内容中的答案和会话不经过 URL。模型调用前先占用版本，结束时重查权限和本次操作。
  async function reserve(id: string, key: string, revision?: number) {
    const { item, state, version } = await account.lookup(id);
    if (item.pendingAnswer) throw new ReadingError("请先核对上次问答。");
    if (state.pending) throw new ReadingError("请先在书架核对待处理订单。");
    if (revision !== undefined && item.plan.revision !== revision)
      throw new ReadingError("方案已更新，请重新读取。");
    if (item.operation && item.operation.expires > clock())
      throw new ReadingError("上一条请求还在处理，请稍后再试。");
    item.operation = { key, expires: clock() + 180000 };
    await account.save(state, version);
    return item;
  }
  async function finish(
    id: string,
    key: string,
    apply?: (item: RecordItem) => void
  ) {
    const { item, state, version } = await account.lookup(id);
    if (
      item.operation?.key !== key ||
      (apply && item.operation.expires <= clock())
    )
      throw new ReadingError("操作状态已改变，请重新读取。");
    delete item.operation;
    apply?.(item);
    await account.save(state, version);
  }
  async function week(id: string, raw: WeeklyEvent) {
    const event = weeklyEvent.parse(raw);
    const { item, state, version } = await account.lookup(id);
    if (item.plan.revision !== event.revision)
      throw new ReadingError("方案已更新，请重新读取。");
    if (item.pendingAnswer) throw new ReadingError("请先核对上次问答。");
    if (event.type === "clear") {
      // 清除同时撤销在途回写。即使年期已满也可清理。
      let months: Report["months"] | undefined;
      try {
        months = report(item)?.months;
      } catch (error) {
        if (!(error instanceof MissingScoreError) || item.product !== "book")
          throw error;
        // 只允许已核原件的旧单清除。缺分时不复用旧问卷、日程或厨房资料。
        await printedLayout(item);
      }
      delete item.messages;
      delete item.schedule;
      delete item.operation;
      item.plan = await updateWeeklyPlan({
        subjectId: id,
        plan: item.plan,
        lib: libraries(),
        event,
        months,
      });
      await account.save(state, version);
      if (item.product === "book" && !months) return null;
      return active(item) ? weeklyView(item.plan, libraries()) : null;
    }
    if (!active(item)) denied();
    const key = crypto.randomUUID();
    const current = await reserve(id, key, event.revision);
    try {
      if (!active(current)) denied();
      const next = await updateWeeklyPlan({
        subjectId: id,
        plan: current.plan,
        lib: libraries(),
        event,
        months: report(current)?.months ?? current.schedule,
        advisor: dep.advisor,
      });
      await finish(id, key, fresh => {
        if (!active(fresh) || fresh.plan.revision !== event.revision) denied();
        fresh.plan = next;
        // 既有回答保留供本人查閱。新版方案不沿用舊版問答作為模型上下文。
      });
      return weeklyView(next, libraries());
    } catch (e) {
      await finish(id, key).catch(() => {});
      throw e;
    }
  }
  const answerPrice = member.privileged ? 0 : answerPoints;
  const billingKeys = (id: string, requestId: string) => {
    const hash = sha(encode([member.id, id, requestId]));
    return {
      key: "fullReportAnswer/" + hash,
      reverse: "fullReportAnswerRefund/" + hash,
    };
  };
  // 回答先留在私有記錄。扣費回執不明時，核對同一筆，不重新請求模型。
  async function settle(
    id: string,
    requestId: string,
    confirmedPoints: number
  ) {
    let { item, state, version } = await account.lookup(id);
    const prior = item.messages?.find(m => m.requestId === requestId);
    if (prior && (prior.scope === "report" || active(item))) return prior.reply;
    const pending = item.pendingAnswer;
    if (
      !pending ||
      pending.message.requestId !== requestId ||
      confirmedPoints !== pending.amount
    )
      denied();
    const { message, amount } = pending;
    const { key, reverse } = billingKeys(id, requestId);
    const release = async (text: string): Promise<never> => {
      delete item.pendingAnswer;
      await account.save(state, version);
      throw new ReadingError(text);
    };
    const valid = () => message.scope === "report" || active(item);
    let receipt = await dep.billing.state(member.id, key, reverse);
    if (!receipt.charged) {
      // 已扣費時只讀原單，未扣費時先以條件寫入取得核帳權。
      if (pending.lease && pending.lease > clock())
        throw new ReadingError("正在核对原问答，请稍后重试。");
      pending.lease = clock() + 120000;
      await account.save(state, version);
      const locked = await account.lookup(id);
      if (
        locked.item.pendingAnswer?.message.requestId !== requestId ||
        locked.item.pendingAnswer.lease !== pending.lease
      )
        throw new ReadingError("问答已更新，请刷新核对。");
      // 同帳號的其他訂單可能剛好改動，不能用舊快照覆蓋。
      if (locked.item.plan.revision !== item.plan.revision) denied();
      ({ item, state, version } = locked);
      if (!valid() || amount !== answerPrice)
        return release("权益或报价已变化，未扣积分。");
      const result = await dep.billing.charge(member.id, amount, key);
      if (!result.success) return release("积分不足，本次问答未扣积分。");
      receipt = await dep.billing.state(member.id, key, reverse);
      if (!receipt.charged && result.cost === 0)
        return release("权限已变化，请刷新核对，本次未扣积分。");
      if (!receipt.charged)
        throw new ReadingError("积分结果尚未确认，请核对原问答。");
    }
    if (receipt.settled) return release("原问答已退款，请重新提问。");
    if (receipt.charged !== amount || !valid()) {
      await dep.billing.refund(member.id, key, reverse);
      const after = await dep.billing.state(member.id, key, reverse);
      if (!after.settled) throw new ReadingError("退款待核对，请查看原问答。");
      return release("问答未交付，积分已退回。");
    }
    item.messages = [...(item.messages ?? []).slice(-23), message];
    delete item.pendingAnswer;
    try {
      await account.save(state, version);
    } catch {
      const latest = await account.lookup(id);
      const delivered = latest.item.messages?.find(
        m => m.requestId === requestId
      );
      if (delivered) return delivered.reply;
      throw new ReadingError("请核对原问答，不要重新提问。");
    }
    return message.reply;
  }
  async function chat(id: string, raw: ChatRequest) {
    const req = chatRequestSchema.parse(raw);
    const alert = readingAlert(req.scope, req.question);
    if (alert !== "none") return chatLocalReply(alert);
    const { item } = await account.lookup(id);
    const check = (entry: RecordItem) => {
      if (
        (req.scope !== "weekly" && entry.product !== "book") ||
        (req.scope !== "report" && !active(entry))
      )
        denied();
      if (req.confirmedPoints !== answerPrice)
        throw new ReadingError("问答报价已变化，请重新确认。");
    };
    check(item);
    const fingerprint = sha(encode(req));
    const prior = item.messages?.find(m => m.requestId === req.requestId);
    if (prior) {
      if (prior.fingerprint !== fingerprint) denied();
      return prior.reply;
    }
    if (item.pendingAnswer?.message.requestId === req.requestId) {
      if (item.pendingAnswer.message.fingerprint !== fingerprint) denied();
      return settle(id, req.requestId, req.confirmedPoints);
    }
    if (answerPrice) {
      const { key, reverse } = billingKeys(id, req.requestId);
      if ((await dep.billing.state(member.id, key, reverse)).charged)
        throw new ReadingError("原问答已处理，本次未重复扣费。");
      if (!(await dep.billing.canPay(member.id, answerPrice)))
        throw new ReadingError("积分不足，未提交问答。");
    }
    const key = crypto.randomUUID();
    const current = await reserve(id, key, item.plan.revision);
    try {
      check(current);
      const seen = current.messages?.find(m => m.requestId === req.requestId);
      if (seen) {
        if (seen.fingerprint !== fingerprint) denied();
        await finish(id, key);
        return seen.reply;
      }
      const hasPlan = active(current);
      // 原书按页问答只读取有效期内的饮食选择，避免后填预约改变原书页序。
      const { menuStyle, restrictFood, supplement } = current.plan.answers;
      const preferences =
        req.scope === "wellness"
          ? current.plan.answers
          : hasPlan && req.scope === "report" && req.reference.page
            ? { menuStyle, restrictFood, supplement }
            : undefined;
      const layout =
        current.product === "book" && req.scope !== "weekly"
          ? await printedLayout(current)
          : { legacyPages: false };
      const data =
        current.product === "book"
          ? {
              ...reportFor(
                member,
                layout.legacyPages ? { ...current, start: undefined } : current,
                preferences
              ),
              ...layout,
            }
          : undefined;
      if (
        data &&
        !data.legacyPages &&
        req.reference.date &&
        req.reference.date < current.start
      )
        throw new ReadingError("所选日期早于命书起始日，未扣积分。");
      const pages =
        data &&
        (req.reference.page || req.reference.month || req.reference.date)
          ? bookSequence(data)
          : [];
      const page = req.reference.page
        ? pages[req.reference.page - 1]
        : undefined;
      const medical = page === "medical";
      // 年度总览、行动、整页与单年可能引用同一个 year 编号。
      const annual =
        page === "annual" ||
        page === "annual-actions" ||
        (!req.reference.page &&
          req.reference.year &&
          !req.reference.month &&
          !req.reference.date);
      const calendar = calendarReferences(req, data, pages);
      // 原書回答仍可回看。問卷換版後不再轉送舊內容，預防對照也不能混進一般章節。
      const history = (current.messages ?? [])
        .filter(
          m =>
            m.conversationId === req.conversationId &&
            m.scope === req.scope &&
            m.planRevision === current.plan.revision &&
            (req.scope !== "report" ||
              !m.reply.sources.some(
                s =>
                  s.id.startsWith("topic-") ||
                  s.id.startsWith("personal-") ||
                  s.url
              ) ||
              (hasPlan && medical))
        )
        .filter(m => {
          if (req.scope !== "report") return true;
          // 以原请求号和原问题复核引用范围。生时同年不同运段还须匹配段首日。
          if (
            calendar ||
            req.reference.date ||
            page === "birth-grid" ||
            annual ||
            page === "months"
          )
            return (calendar ?? [req.reference]).some(
              reference =>
                m.fingerprint ===
                sha(
                  encode({
                    ...req,
                    requestId: m.requestId,
                    reference,
                    question: m.question,
                  })
                )
            );
          return !m.reply.sources.some(s => s.id.startsWith("birth-"));
        })
        .slice(-6)
        .map(m => ({ question: m.question, answer: m.reply.answer }));
      const reply = await dep.ask(req, {
        report:
          data && !data.legacyPages && req.scope !== "weekly"
            ? readingFromIssueDay(data, current.start)
            : data,
        plan: hasPlan ? current.plan : undefined,
        history,
        points: answerPrice,
        allowDay: current.product === "book",
      });
      await finish(id, key, fresh => {
        check(fresh);
        if (reply.status === "answered") {
          if (
            !reply.answer.trim() ||
            !reply.sources.length ||
            reply.sources.some(s => !s.id.trim() || !s.title.trim()) ||
            reply.alert !== "none" ||
            reply.provider === "local"
          )
            throw new ReadingError("回答不完整，未扣积分。");
          const message = {
            planRevision: fresh.plan.revision,
            requestId: req.requestId,
            fingerprint,
            conversationId: req.conversationId,
            scope: req.scope,
            question: req.question,
            reply,
          };
          if (answerPrice)
            fresh.pendingAnswer = { amount: answerPrice, message };
          else fresh.messages = [...(fresh.messages ?? []).slice(-23), message];
        }
      });
      if (reply.status === "answered" && answerPrice)
        return settle(id, req.requestId, answerPrice);
      return reply;
    } catch (e) {
      await finish(id, key).catch(() => {});
      throw e;
    }
  }
  return {
    library: account.library,
    purchase: account.purchase,
    resume: account.resume,
    read,
    download,
    week,
    chat,
    settle,
  };
}
