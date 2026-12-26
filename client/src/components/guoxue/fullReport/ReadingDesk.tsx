import {
  qimenMethods,
  qimenLabels,
  type QimenMethod,
} from "@shared/qimenMethod";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Download,
  RefreshCw,
  MessagesSquare,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { GuoxueBirthFields } from "../GuoxueBirthFields";
import { initialGuoxueForm, resolvePlace } from "../guoxueForm";
import {
  readingDeniedMessage,
  reportProfile,
  type Library,
  type Product,
  type Purchase,
} from "@shared/fullReportOrder";
import type { ChatReference } from "@shared/fullReportChat";
import {
  readingLogin,
  readingPosition,
  writeReadingPosition,
} from "./readingLink";
import { Reader } from "./Reader";
import {
  MealPreferences,
  type MealDraft,
  purchaseMeal,
} from "./MealPreferences";
import { WeeklyPlanPanel } from "./WeeklyPlan";
import { Exchange, ReadingChat } from "./ReadingChat";
import "./ReadingDesk.css";

export type DeskClient = ReturnType<
  typeof trpc.useUtils
>["client"]["bazi"]["fullReport"];
export type OpenReading = Awaited<ReturnType<DeskClient["read"]["mutate"]>>;
type AccountRefresh = { refreshCredits?: () => void };
export function ReadingDesk({ refreshCredits }: AccountRefresh) {
  const api = trpc.useUtils().client.bazi.fullReport;
  return <Desk api={api} refreshCredits={refreshCredits} />;
}
const label = { book: "五年大势", wellness: "个性化养生" };
const cost = (v: number) => (v ? v + " 积分" : "免扣积分");
export function Desk({
  api,
  refreshCredits,
}: { api: DeskClient } & AccountRefresh) {
  const [library, setLibrary] = useState<Library>();
  const [reading, setReading] = useState<OpenReading>();
  const [initialMonth, setInitialMonth] = useState<number>();
  const [preview, setPreview] = useState<string>();
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );
  const [useChart, setUseChart] = useState(false);
  const [product, setProduct] = useState<Product>();
  const [qimenMethod, setQimenMethod] = useState<QimenMethod>("yinpan");
  const [order, setOrder] = useState<Purchase>();
  const [mealDraft, setMealDraft] = useState<MealDraft>({});
  const [mealIssue, setMealIssue] = useState("");
  function resetMeal() {
    setMealDraft({});
    setMealIssue("");
  }
  const [edition, setEdition] = useState<
    "ordinary" | "personal" | "commission"
  >("ordinary");
  const year = new Date().getFullYear();
  const [form, setForm] = useState(() => initialGuoxueForm(year));
  const [weekTarget, setWeekTarget] = useState<{ date: string }>();
  const [chat, setChat] = useState<ChatReference>();
  const [loginLink, setLoginLink] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function handleDenied(error: unknown) {
    const code = (error as { data?: { code?: string } } | null)?.data?.code;
    const expired = code === "UNAUTHORIZED";
    if (
      !expired &&
      code !== "FORBIDDEN" &&
      !(error instanceof Error && error.message === readingDeniedMessage)
    )
      return false;
    if (!mounted.current) return true;
    if (expired) setLoginLink(loginLink ?? readingLogin(window.location.hash));
    back();
    if (expired) setLibrary(undefined);
    setError(expired ? "请重新登录查看个人书架。" : readingDeniedMessage);
    return true;
  }
  const refresh = async () => {
    const l = await api.library.mutate();
    if (!mounted.current) return l;
    if (reading && !l.items.some(v => v.id === reading.id)) back();
    setLoginLink(undefined);
    setLibrary(l);
    return l;
  };
  const open = async (id: string, month?: number) => {
    if (!mounted.current) return;
    const data = await api.read.mutate({ id });
    if (!mounted.current) return;
    if (!reading || reading.id !== id) {
      const restored =
        month && data.view?.months[month - 1] ? month : undefined;
      setInitialMonth(restored);
      setWeekTarget(undefined);
      setPreview(undefined);
      writeReadingPosition(id, restored);
    }
    setReading(data);
    setProduct(undefined);
    resetMeal();
    setOrder(undefined);
    setChat(undefined);
    setForm(initialGuoxueForm(year));
    setEdition("ordinary");
  };
  async function run(title: string, fn: () => Promise<void>, rethrow = false) {
    if (lock.current) {
      if (rethrow) throw Error("请稍候");
      return;
    }
    lock.current = true;
    setBusy(title);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (!mounted.current || handleDenied(e)) {
        if (rethrow) throw e;
        return;
      }
      setError(
        e instanceof Error && /^[\u3400-\u9fff]/.test(e.message)
          ? e.message
          : "结果尚未确认，请刷新书架核对原记录。"
      );
      await refresh().catch(handleDenied);
      if (rethrow) throw e;
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    void run("读取书架", async () => {
      const list = await refresh();
      if (!mounted.current) return;
      const target = readingPosition(window.location.hash);
      if (!target) return;
      if (!list.items.some(v => v.id === target.id)) {
        writeReadingPosition();
        setError("当前账号没有这份记录，请核对登录账号。");
        return;
      }
      await open(target.id, target.month);
    });
  }, []);
  const item = library?.items.find(v => v.id === reading?.id);
  const originalOnly = item?.product === "book" && !reading?.view;
  const pending = library?.pending;
  const valid = library?.items.find(
    v => v.start <= library.today && library.today < v.endExclusive
  );
  function prepare(skipMeal = false) {
    if (!library || !product) return;
    setError("");
    const meal =
      product === "book" ? purchaseMeal(mealDraft, skipMeal) : undefined;
    if (product === "book" && !meal) {
      setMealIssue("请分别回答过敏和忌口问题，也可直接跳过饮食问卷。");
      return;
    }
    setMealIssue("");
    const common = {
      confirm: true as const,
      requestId: crypto.randomUUID(),
      confirmedPoints: library.prices[product],
    };
    if (product === "wellness" && !useChart) {
      setOrder({ ...common, product });
      return;
    }
    const location = resolvePlace(form.place);
    if (location.invalidZh) {
      setError(location.invalidZh);
      return;
    }
    const { year, month, day, hour, minute, gender } = form;
    const profile = reportProfile.safeParse({
      gender,
      birth: { year, month, day, hour, minute },
      bornInMainlandChina: location.bornInMainlandChina,
      birthplace: location.birthplace,
    });
    if (!profile.success) {
      setError("请完整填写性别、公历出生日期和时分。");
      return;
    }
    setOrder(
      product === "book"
        ? {
            ...common,
            product,
            edition,
            qimenMethod,
            profile: profile.data,
            meal,
          }
        : { ...common, product, profile: profile.data }
    );
  }
  const reload = () =>
    run("刷新中", async () => {
      const l = await refresh();
      if (reading && l.items.some(v => v.id === reading.id))
        await open(reading.id);
    });
  async function checkout() {
    if (!order) return;
    const result = await api.purchase.mutate(order).finally(refreshCredits);
    setOrder(undefined);
    setProduct(undefined);
    resetMeal();
    await refresh();
    await open(result.id);
  }
  async function download(show = false) {
    if (!reading) return;
    const { file } = await api.download.mutate({ id: reading.id });
    if (!mounted.current) return;
    const bytes = Uint8Array.from(atob(file), x => x.charCodeAt(0));
    const url = URL.createObjectURL(
      new Blob([bytes], { type: "application/pdf" })
    );
    if (show) {
      setPreview(url);
      return;
    }
    const link = document.createElement("a");
    link.href = url;
    link.download = "五年大势与两年逐月-" + item?.start + ".pdf";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  function back() {
    setPreview(undefined);
    setInitialMonth(undefined);
    writeReadingPosition();
    setReading(undefined);
    setChat(undefined);
    setProduct(undefined);
    resetMeal();
    setOrder(undefined);
    setUseChart(false);
    setError("");
    setForm(initialGuoxueForm(year));
    setEdition("ordinary");
  }
  return (
    <section
      className="rd"
      lang="zh-Hans"
      style={
        reading?.view
          ? ({
              "--fr-main": reading.view.palette.main,
              "--fr-accent": reading.view.palette.accent,
            } as React.CSSProperties)
          : undefined
      }
    >
      <header className="rd-head">
        <div>
          <small>个人书架　{library?.today}</small>
          <h2>
            {reading && item
              ? label[item.product]
              : product
                ? label[product]
                : "命书与养生"}
          </h2>
        </div>
        <div className="rd-actions">
          {(reading || product) && (
            <button className="rd-btn" disabled={!!busy} onClick={back}>
              回书架
            </button>
          )}
          <button
            aria-label="刷新书架"
            className="rd-btn"
            disabled={!!busy}
            onClick={reload}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </header>
      {busy && <p role="status">{busy}…</p>}
      {error && (
        <p className="rd-error" role="alert">
          {error}
          {loginLink && (
            <a className="rd-btn" href={loginLink}>
              重新登录
            </a>
          )}
        </p>
      )}
      {pending && (
        <div className="rd-card">
          <p>
            {label[pending.product]} · {cost(pending.amount)} ·{" "}
            {pending.phase === "charging" ? "待核对开通" : "待核对退款"}
          </p>
          <button
            className="rd-btn"
            disabled={!!busy}
            onClick={() =>
              run("核对原订单", async () => {
                await api.resume
                  .mutate({ id: pending.id })
                  .finally(refreshCredits);
                await refresh();
                await open(pending.id);
              })
            }
          >
            核对原订单
          </button>
        </div>
      )}
      {library && !reading && !product && (
        <>
          <div className="rd-offers">
            {(["book", "wellness"] as const).map(key => {
              const included = key === "wellness" && valid;
              return (
                <button
                  className="rd-offer"
                  key={key}
                  disabled={!!busy || !!pending}
                  onClick={() =>
                    included
                      ? run("读取方案", () => open(included.id))
                      : setProduct(key)
                  }
                >
                  {key === "book" ? <BookOpen /> : <CalendarDays />}
                  <h3>{label[key]}</h3>
                  <p>
                    {key === "book"
                      ? "逐年看大势，逐月看两年。含个人命书、日历与一年个性化养生。"
                      : "按周安排饮食、起居、运动与情志。执行有困难时，可调整本周方案。"}
                  </p>
                  <strong>
                    {included
                      ? "查看已开通方案"
                      : cost(library.prices[key]) +
                        (key === "wellness" ? " / 年" : "")}{" "}
                    <ArrowRight size={17} />
                  </strong>
                </button>
              );
            })}
          </div>
          <h3>我的记录</h3>
          {!library.items.length && <p>开通后可从这里继续阅读或重新下载。</p>}
          {library.items.map((v, index) => (
            <button
              className="rd-row"
              disabled={!!busy}
              key={v.id}
              onClick={() => run("读取记录", () => open(v.id))}
            >
              <span>
                {label[v.product]} · {library.items.length - index}
                {v.language === "zh-Hant"
                  ? "　繁体"
                  : v.language
                    ? "　简体"
                    : ""}
                <small>
                  {v.start} 开通　·　养生
                  {library.today >= v.endExclusive
                    ? "已到期"
                    : "有效至 " +
                      new Date(Date.parse(v.endExclusive) - 86400000)
                        .toISOString()
                        .slice(0, 10)}
                </small>
              </span>
              <ArrowRight size={19} />
            </button>
          ))}
        </>
      )}
      {product && library && !reading && (
        <div className="rd-card">
          {product === "wellness" && (
            <label>
              <input
                type="checkbox"
                disabled={!!order || !!busy}
                checked={useChart}
                onChange={e => {
                  setUseChart(e.target.checked);
                  setForm(initialGuoxueForm(year));
                  setError("");
                }}
              />
              参考我的命盘安排每周日程（选填）
              <p>
                方案保留开通年龄、节月主题与各节气的食材与衣色搭配，不保存生辰原文。年龄用于预防提醒，命盘只作文化参考。不填也能按时令和问卷安排。
              </p>
            </label>
          )}
          {(product === "book" || useChart) && (
            <fieldset disabled={!!order || !!busy} className="space-y-4">
              <GuoxueBirthFields
                value={form}
                hideName
                onPatch={patch => setForm(prev => ({ ...prev, ...patch }))}
                currentYear={year}
              />
              {product === "book" && (
                <label>
                  生时奇门排法{" "}
                  <select
                    value={qimenMethod}
                    onChange={e =>
                      setQimenMethod(e.target.value as QimenMethod)
                    }
                  >
                    {qimenMethods.map(method => (
                      <option key={method} value={method}>
                        {qimenLabels[method]}
                      </option>
                    ))}
                  </select>
                  <small className="block">
                    {qimenMethod === "yinpan"
                      ? "取年支、农历月日和时支定局，提前五分钟换时辰。"
                      : qimenMethod === "zhirun"
                        ? "按符头排连续三元，芒种或大雪超九日置闰。"
                        : "按实际交节时刻换局，依当天符头定三元。"}
                    仅作大运、流年补充，不改变八字分数。
                  </small>
                </label>
              )}
              {product === "book" && library.owner && (
                <label>
                  本次命书语言{" "}
                  <select
                    value={edition}
                    onChange={e => setEdition(e.target.value as typeof edition)}
                  >
                    <option value="ordinary">普通订单 · 简体</option>
                    <option value="personal">本人 · 繁体</option>
                    <option value="commission">指定本单 · 繁体</option>
                  </select>
                </label>
              )}
            </fieldset>
          )}
          {product === "book" && !order && (
            <fieldset className="rd-meal" disabled={!!busy || !!pending}>
              <MealPreferences
                draft={mealDraft}
                purchase
                onChange={next => {
                  setMealDraft(next);
                  setMealIssue("");
                }}
              />
            </fieldset>
          )}
          {order?.product === "book" && (
            <p className="rd-meal-confirm">
              {order.meal?.restrictFood === "yes"
                ? "已记录饮食限制，本单隐藏菜谱。"
                : order.meal?.supplement || order.meal?.menuStyle
                  ? "将按所选饮食偏好搭配。"
                  : "未指定饮食偏好，将按节气搭配。"}
              {order.meal?.restrictFood !== "yes" && order.meal?.supplement && (
                <span>{order.meal.supplement.split("\n").join("　")}</span>
              )}
            </p>
          )}
          <p>
            {product === "book"
              ? "从出书日开始，含五个流年、24 个节月及一年周方案。已有相同订单会打开原件，修改偏好不会重印原 PDF。"
              : "从开通日起一年，提供每周方案和执行回访。"}
          </p>
          <p>
            独立 AI 问答每次成功回答{cost(library.chatPoints)}
            ，发送前单独确认。周方案回访不另扣积分。
          </p>
          {order?.profile && (
            <p>
              请核对　{order.profile.gender === "male" ? "男" : "女"}　
              {order.profile.birth.year}年{order.profile.birth.month}月
              {order.profile.birth.day}日 {order.profile.birth.hour}时
              {order.profile.birth.minute}分　
              {order.profile.birthplace?.label ?? "默认中国大陆时间"}
              {order.product === "book" &&
                "　生时奇门 · " + qimenLabels[order.qimenMethod ?? "yinpan"]}
            </p>
          )}
          {mealIssue && (
            <p role="alert" className="rd-error">
              {mealIssue}
            </p>
          )}
          <div className="rd-actions">
            {order ? (
              <>
                <button
                  className="rd-btn primary"
                  disabled={!!busy || !!pending}
                  onClick={() => run("开通中，请勿重复购买", checkout)}
                >
                  确认开通 · {cost(order.confirmedPoints)}
                </button>
                <button
                  className="rd-btn"
                  disabled={!!busy}
                  onClick={() => setOrder(undefined)}
                >
                  返回修改
                </button>
              </>
            ) : (
              <button
                className="rd-btn primary"
                disabled={!!busy || !!pending}
                onClick={() => prepare()}
              >
                核对订单 · {cost(library.prices[product])}
              </button>
            )}
            {!order && product === "book" && (
              <button
                type="button"
                className="rd-btn"
                disabled={!!busy || !!pending}
                onClick={() => prepare(true)}
              >
                跳过饮食问卷，核对订单
              </button>
            )}
          </div>
        </div>
      )}
      {reading && library && item && (
        <>
          <div className="rd-actions">
            {item.product === "book" && (
              <button
                className="rd-btn"
                disabled={!!busy}
                onClick={() =>
                  preview
                    ? setPreview(undefined)
                    : run("读取原件", () => download(true))
                }
              >
                <BookOpen size={16} />
                {preview ? "收起原件" : "预览原件"}
              </button>
            )}
            {item.product === "book" && (
              <button
                className="rd-btn"
                disabled={!!busy}
                onClick={() => run("读取原件", download)}
              >
                <Download size={16} />
                下载原版 PDF
              </button>
            )}
            {(reading.view || reading.plan) && (
              <button
                className="rd-btn primary"
                disabled={!!busy}
                onClick={() => setChat({})}
              >
                <MessagesSquare size={16} />
                AI 问答
              </button>
            )}
          </div>
          {preview && item.product === "book" && (
            <div>
              <object
                aria-label="命书原件"
                type="application/pdf"
                data={preview}
                style={{ width: "100%", height: "70vh" }}
              >
                当前浏览器无法内嵌预览，请选择上方的下载原版 PDF。
              </object>
            </div>
          )}
          {reading.pendingAnswer && (
            <button
              className="rd-btn"
              disabled={!!busy}
              onClick={() =>
                run("核对问答", async () => {
                  const a = reading.pendingAnswer!;
                  await api.settle
                    .mutate({
                      id: reading.id,
                      requestId: a.requestId,
                      confirmedPoints: a.points,
                    })
                    .finally(refreshCredits);
                  await open(reading.id);
                  if (!originalOnly) setChat({});
                })
              }
            >
              恢复上次回答 · 原价 {cost(reading.pendingAnswer.points)}
            </button>
          )}
          {reading.view && (
            <Reader
              key={"reader-" + reading.id}
              view={reading.view}
              initialMonth={initialMonth}
              printedPages={reading.pages}
              weekly={
                reading.plan
                  ? {
                      start: reading.plan.start,
                      endExclusive: reading.plan.endExclusive,
                      open: date => {
                        if (!lock.current) setWeekTarget({ date });
                      },
                    }
                  : undefined
              }
              onMonth={month => writeReadingPosition(reading.id, month)}
              today={reading.today}
              onAsk={ref => {
                if (!lock.current) setChat(ref);
              }}
            />
          )}
          {reading.plan ? (
            <WeeklyPlanPanel
              key={"weekly-" + reading.id}
              today={reading.today}
              plan={reading.plan}
              target={weekTarget}
              onAsk={week => {
                if (!lock.current) setChat({ week });
              }}
              busy={!!busy}
              onEvent={event =>
                run(
                  "更新周方案",
                  async () => {
                    await api.week.mutate({ id: reading.id, event });
                    await open(reading.id);
                  },
                  true
                )
              }
            />
          ) : (
            <div className="rd-card">
              {originalOnly ? (
                <>
                  <p role="status">
                    部分日期缺少评分依据，在线重算和新问答暂不可用。您可以预览或下载购买时的原件。
                  </p>
                  {reading.recent.length > 0 && (
                    <details>
                      <summary>查看已有问答</summary>
                      {reading.recent.map((line, i) => (
                        <Exchange key={i} line={line} />
                      ))}
                    </details>
                  )}
                </>
              ) : (
                "养生权益已到期。"
              )}
              <button
                className="rd-btn"
                disabled={!!busy}
                onClick={() => {
                  if (window.confirm("确认清除问卷、日程、调整及问答记录？"))
                    void run("清除记录", async () => {
                      await api.week.mutate({
                        id: reading.id,
                        event: {
                          week: 1,
                          revision: reading.revision,
                          type: "clear",
                        },
                      });
                      await open(reading.id);
                    });
                }}
              >
                清除个人记录
              </button>
            </div>
          )}
          {chat && !originalOnly && (
            <ReadingChat
              api={api}
              handleDenied={handleDenied}
              reading={reading}
              points={library.chatPoints}
              initial={chat}
              refreshCredits={refreshCredits}
              close={() => {
                setChat(undefined);
                void reload();
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
