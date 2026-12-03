import { TopicDigestBell } from "./TopicDigestBell";
import React, { useState, useRef, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { useIsBelowXl } from "@/hooks/useMobile";
import { Menu } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const nav = [
  ["首页", "Home", "/"],
  ["影像工坊", "Studio", "/#image-workshop"],
  ["平台创作与营销指南", "Creation & Marketing", "/platform?mode=create"],
  ["拉片复刻爆款", "Recreate", "/lapian"],
  // 国学传统（八字诊断）：独立一类，紧跟拉片之后；名称与路由取自 shared/baziDiagnosis.ts
  ["国学传统", "Tradition", "/guoxue"],
  // 竞品调研内测中：首页导航暂不给链接（标注见 HomeHero 卡片）
  // 原为「Omini，Seedance 2.X画布」：Omni 拼错，且导航挂模型版本号会随版本过期，
  // 对普通访客也没有意义。「一战成片」取一站式与一战成名的双关（用户 2026-08-05 定名）。
  ["一战成片", "Canvas", "/canvas"],
  ["小说改编", "Novel", "/novel-projects"],
  // 静态站点（scripts/build-blog.mts 产出），不是 SPA 路由，故整页跳转
  ["技术与实测", "Blog", "/blog/"],
];

export default function HomeNavbar() {
  const { user, isAuthenticated, loading, logout } = useAuth({ autoFetch: true });
  const [, navigate] = useLocation();
  const isBelowXl = useIsBelowXl();
  const [menuOpen, setMenuOpen] = useState(false); // desktop dropdown
  const [sheetOpen, setSheetOpen] = useState(false); // mobile drawer
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const isSupervisor = user?.role === "supervisor";
  const isAdmin = user?.role === "admin";
  const displayName = isAdmin
    ? "Admin"
    : isSupervisor
    ? "Supervisor"
    : user?.name || "用户";
  const avatarLetter = (isAdmin || isSupervisor) ? "S" : displayName.charAt(0).toUpperCase();

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 50,
        backdropFilter: "blur(16px)",
        background: "var(--hp-nav)",
        borderBottom: "1px solid var(--hp-line)",
      }}
    >
      <div
        style={{
          maxWidth: 1240,
          margin: "0 auto",
          padding: isBelowXl ? "12px 16px" : "14px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: isBelowXl ? 12 : 18,
          flexWrap: isBelowXl ? "nowrap" : "wrap",
        }}
      >
        <a href="/" style={{ textDecoration: "none" }}>
          <div style={{ fontSize: isBelowXl ? 20 : 22, fontWeight: 650, color: "var(--hp-ink)" }}>
            MV Studio <span style={{ color: "var(--hp-accent)" }}>Pro</span>
          </div>
        </a>

        {isAuthenticated && user && <TopicDigestBell key={String(user.id)} userId={String(user.id)} />}

        {isBelowXl ? (
          // ─── 移动分支 (< 1280px)：汉堡 + Sheet 右侧抽屉 ───
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label={sheetOpen ? "关闭菜单" : "打开菜单"}
                aria-expanded={sheetOpen}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 12,
                  border: "1px solid var(--hp-line)",
                  background: "var(--hp-card)",
                  color: "var(--hp-ink)",
                  cursor: "pointer",
                }}
              >
                <Menu size={20} />
              </button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="home-product-portal w-[85vw] sm:max-w-sm flex flex-col p-0 border-l-0 text-[var(--hp-ink)]"
              style={{
                background: "var(--hp-card)",
                backdropFilter: "blur(16px)",
              }}
            >
              <SheetTitle className="sr-only">主菜单</SheetTitle>
              <SheetDescription className="sr-only">站点导航与用户操作</SheetDescription>

              {/* 顶部品牌 + 用户卡 */}
              <div
                style={{
                  padding: "20px 18px 16px",
                  borderBottom: "1px solid var(--hp-line)",
                }}
              >
                <div
                  style={{
                    fontSize: 22,
                    fontWeight: 900,
                    color: "var(--hp-ink)",
                    marginBottom: isAuthenticated || loading ? 14 : 0,
                  }}
                >
                  MV Studio <span style={{ color: "var(--hp-accent)" }}>Pro</span>
                </div>
                {loading ? (
                  <div
                    style={{
                      width: "100%",
                      height: 36,
                      borderRadius: 10,
                      background: "var(--hp-card)",
                      animation: "pulse 1.5s infinite",
                    }}
                  />
                ) : isAuthenticated && user ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        background: "linear-gradient(135deg, var(--hp-peach), var(--hp-blush))",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 14,
                        fontWeight: 900,
                        flexShrink: 0,
                      }}
                    >
                      {avatarLetter}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {displayName}
                      </div>
                      {user.credits != null && (
                        <div style={{ fontSize: 11, color: "var(--hp-accent)" }}>
                          积分：{user.credits}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>

              {/* 导航 */}
              <nav style={{ flex: 1, overflowY: "auto", padding: "8px 8px" }}>
                {nav.map(([zh, en, href]) => (
                  <a
                    key={zh}
                    href={href}
                    onClick={() => setSheetOpen(false)}
                    className="min-h-11"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      padding: "12px 14px",
                      borderRadius: 10,
                      color: "var(--hp-ink)",
                      textDecoration: "none",
                      fontWeight: 700,
                      fontSize: 14,
                      gap: 10,
                    }}
                  >
                    <span style={{ flex: 1 }}>{zh}</span>
                    <span style={{ fontSize: 11, opacity: 0.55 }}>{en}</span>
                  </a>
                ))}

                {isAuthenticated && user && (
                  <>
                    <div
                      style={{
                        height: 1,
                        background: "var(--hp-card)",
                        margin: "8px 4px",
                      }}
                    />
                    <a
                      href="/pricing"
                      onClick={() => setSheetOpen(false)}
                      className="min-h-11"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        padding: "12px 14px",
                        borderRadius: 10,
                        color: "var(--hp-accent)",
                        textDecoration: "none",
                        fontWeight: 800,
                        fontSize: 14,
                        background: "var(--hp-card)",
                        border: "1px solid var(--hp-line)",
                      }}
                    >
                      充值 · Top up
                    </a>
                    <a
                      href="/my-works"
                      onClick={() => setSheetOpen(false)}
                      className="min-h-11"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        padding: "12px 14px",
                        borderRadius: 10,
                        color: "var(--hp-accent)",
                        textDecoration: "none",
                        fontWeight: 700,
                        fontSize: 14,
                        marginTop: 4,
                      }}
                    >
                      📁 我的作品
                    </a>
                  </>
                )}
              </nav>

              {/* 底部：登录 / 退出 */}
              <div
                style={{
                  padding: "12px 14px 16px",
                  borderTop: "1px solid var(--hp-line)",
                }}
              >
                {!isAuthenticated || !user ? (
                  <button
                    onClick={() => {
                      setSheetOpen(false);
                      navigate("/login");
                    }}
                    className="min-h-11"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "12px 16px",
                      borderRadius: 12,
                      border: "1px solid var(--hp-line)",
                      background: "linear-gradient(135deg, var(--hp-peach), var(--hp-blush))",
                      color: "var(--hp-ink)",
                      fontWeight: 900,
                      textDecoration: "none",
                      fontSize: 14,
                      width: "100%",
                    }}
                  >
                    登录
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      setSheetOpen(false);
                      await logout();
                      window.location.href = "/";
                    }}
                    className="min-h-11"
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      borderRadius: 10,
                      background: "transparent",
                      border: "1px solid var(--hp-line)",
                      color: "var(--hp-danger)",
                      fontSize: 14,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    退出登录
                  </button>
                )}
              </div>
            </SheetContent>
          </Sheet>
        ) : (
          // ─── 桌面分支 (≥ 1280px)：保留原 inline style 不动 ───
          <>
            <nav
              style={{
                display: "flex",
                gap: 18,
                alignItems: "center",
                flexWrap: "wrap",
                justifyContent: "center",
              }}
            >
              {nav.map(([zh, en, href]) => (
                <a
                  key={zh}
                  href={href}
                  style={{
                    color: "var(--hp-ink)",
                    textDecoration: "none",
                    fontWeight: 700,
                    fontSize: 14,
                    opacity: 0.92,
                    display: "grid",
                    lineHeight: 1.2,
                    textAlign: "center",
                  }}
                >
                  <span>{zh}</span>
                  <span style={{ fontSize: 10, opacity: 0.55 }}>{en}</span>
                </a>
              ))}
              {isAuthenticated && user ? (
                <a
                  href="/pricing"
                  style={{
                    color: "var(--hp-accent)",
                    textDecoration: "none",
                    fontWeight: 800,
                    fontSize: 14,
                    display: "grid",
                    lineHeight: 1.2,
                    textAlign: "center",
                    padding: "4px 10px",
                    borderRadius: 12,
                    background: "var(--hp-card)",
                    border: "1px solid var(--hp-line)",
                  }}
                >
                  <span>充值</span>
                  <span style={{ fontSize: 10, opacity: 0.75 }}>Top up</span>
                </a>
              ) : null}
            </nav>

            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              {!isAuthenticated || !user ? (
                <button
                  onClick={() => navigate("/login")}
                  style={{
                    padding: "10px 16px",
                    borderRadius: 12,
                    border: "1px solid var(--hp-line)",
                    background: "linear-gradient(135deg, var(--hp-peach), var(--hp-blush))",
                    color: "var(--hp-ink)",
                    fontWeight: 900,
                    cursor: "pointer",
                    textDecoration: "none",
                  }}
                >
                  登录
                </button>
              ) : (
                <div ref={menuRef} style={{ position: "relative" }}>
                  <button
                    onClick={() => setMenuOpen((v) => !v)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 12px",
                      borderRadius: 12,
                      border: "1px solid var(--hp-line)",
                      background: "var(--hp-card)",
                      color: "var(--hp-ink)",
                      cursor: "pointer",
                      fontWeight: 700,
                      fontSize: 14,
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 999,
                        background: "linear-gradient(135deg, var(--hp-peach), var(--hp-blush))",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 13,
                        fontWeight: 900,
                        flexShrink: 0,
                      }}
                    >
                      {avatarLetter}
                    </span>
                    <span style={{ maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {displayName}
                    </span>
                    <span style={{ fontSize: 10, opacity: 0.5 }}>{menuOpen ? "▲" : "▼"}</span>
                  </button>

                  {menuOpen && (
                    <div
                      style={{
                        position: "absolute",
                        right: 0,
                        top: "calc(100% + 8px)",
                        minWidth: 180,
                        borderRadius: 14,
                        background: "var(--hp-card)",
                        border: "1px solid var(--hp-line)",
                        boxShadow: "0 16px 40px rgba(82,50,29,0.10)",
                        overflow: "hidden",
                        zIndex: 100,
                      }}
                    >
                      <div
                        style={{
                          padding: "12px 14px",
                          borderBottom: "1px solid var(--hp-line)",
                        }}
                      >
                        <div style={{ fontSize: 12, color: "var(--hp-muted)", marginBottom: 2 }}>已登录</div>
                        <div style={{ fontSize: 13, color: "var(--hp-ink)", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis" }}>
                          {displayName}
                        </div>
                        {user.credits != null && (
                          <div style={{ marginTop: 4, fontSize: 11, color: "var(--hp-accent)" }}>
                            积分：{user.credits}
                          </div>
                        )}
                      </div>

                      <a
                        href="/dashboard"
                        style={{ display: "block", padding: "11px 14px", color: "var(--hp-ink)", fontSize: 13, textDecoration: "none", fontWeight: 800, background: "var(--hp-card)" }}
                        onClick={() => setMenuOpen(false)}
                      >
                        个人中心
                      </a>
                      <a
                        href="/my-works"
                        style={{ display: "block", padding: "11px 14px", color: "var(--hp-accent)", fontSize: 13, textDecoration: "none", fontWeight: 700, background: "var(--hp-card)" }}
                        onClick={() => setMenuOpen(false)}
                      >
                        📁 我的作品
                      </a>
                      <a
                        href="/platform?mode=create"
                        style={{ display: "block", padding: "11px 14px", color: "var(--hp-accent)", fontSize: 13, textDecoration: "none", fontWeight: 600 }}
                        onClick={() => setMenuOpen(false)}
                      >
                        平台创作与营销指南
                      </a>
                      {/* 竞品调研内测中：暂不给链接 */}
                      <a
                        href="/canvas"
                        style={{ display: "block", padding: "11px 14px", color: "var(--hp-accent)", fontSize: 13, textDecoration: "none", fontWeight: 600 }}
                        onClick={() => setMenuOpen(false)}
                      >
                        一战成片
                      </a>

                      <div style={{ borderTop: "1px solid var(--hp-line)" }}>
                        <button
                          onClick={async () => { setMenuOpen(false); await logout(); window.location.href = "/"; }}
                          style={{
                            display: "block",
                            width: "100%",
                            padding: "11px 14px",
                            background: "transparent",
                            border: "none",
                            color: "var(--hp-danger)",
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          退出登录
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  );
}
