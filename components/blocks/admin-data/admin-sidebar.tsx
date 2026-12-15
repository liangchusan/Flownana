"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CreditCard,
  LayoutDashboard,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  X,
} from "lucide-react";
import { Logo } from "@/components/ui/logo";
import type { AdminDataTab } from "./types";

export type AdminNavItem = {
  id: AdminDataTab;
  label: string;
  subtitle: string;
};

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { id: "overview", label: "经营总览", subtitle: "漏斗与核心趋势" },
  { id: "ads", label: "广告投放", subtitle: "系列、搜索词与落地页" },
  { id: "product", label: "产品与创作", subtitle: "队列、模型与旅程" },
  { id: "revenue", label: "变现与账单", subtitle: "MRR、套餐与交易" },
];

const NAV_ICONS: Record<AdminDataTab, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  ads: Megaphone,
  product: Sparkles,
  revenue: CreditCard,
};

interface AdminSidebarProps {
  activeTab: AdminDataTab;
  collapsed: boolean;
  mobileOpen: boolean;
  healthy: boolean;
  onSelectTab: (tab: AdminDataTab) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenSyncDrawer: () => void;
}

function SidebarContent({
  activeTab,
  collapsed,
  isMobile,
  healthy,
  onSelectTab,
  onToggleCollapse,
  onCloseMobile,
  onOpenSyncDrawer,
}: {
  activeTab: AdminDataTab;
  collapsed: boolean;
  isMobile: boolean;
  healthy: boolean;
  onSelectTab: (tab: AdminDataTab) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenSyncDrawer: () => void;
}) {
  const compact = !isMobile && collapsed;

  return (
    <div className="flex h-full flex-col">
      <div
        className={`flex h-16 shrink-0 items-center border-b border-border/70 px-3 ${
          compact ? "justify-center" : "justify-between gap-2"
        }`}
      >
        {compact ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="展开侧边栏"
            aria-label="展开侧边栏"
            className="flex h-10 w-10 items-center justify-center rounded-ui text-foreground transition-all duration-300 hover:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo size="compact" showText={false} />
          </button>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-2">
              <Logo size="compact" />
              <span className="shrink-0 rounded-full bg-surface-strong px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                内部决策
              </span>
            </div>
            {isMobile ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="关闭导航菜单"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-ui text-muted-foreground transition-all duration-300 hover:bg-surface-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="收起侧边栏"
                aria-label="收起侧边栏"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-ui text-muted-foreground transition-all duration-300 hover:bg-surface-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
          </>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-4">
        {compact ? (
          <div className="mb-2 flex justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="展开侧边栏"
              aria-label="展开侧边栏"
              className="flex h-9 w-9 items-center justify-center rounded-ui text-muted-foreground transition-all duration-300 hover:bg-surface-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <p className="mb-2 px-2.5 text-xs font-medium text-muted-foreground">
            分析视图
          </p>
        )}

        <nav aria-label="后台导航" className="space-y-1">
          {ADMIN_NAV_ITEMS.map((item) => {
            const Icon = NAV_ICONS[item.id];
            const selected = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={selected ? "page" : undefined}
                aria-label={item.label}
                title={compact ? `${item.label} · ${item.subtitle}` : undefined}
                onClick={() => {
                  onSelectTab(item.id);
                  if (isMobile) onCloseMobile();
                }}
                className={`group flex w-full items-center rounded-ui border text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  compact
                    ? "justify-center px-2 py-2.5"
                    : "gap-3 px-3 py-2.5"
                } ${
                  selected
                    ? "border-border bg-background font-medium text-foreground shadow-soft"
                    : "border-transparent text-text-secondary hover:bg-surface-strong/70 hover:text-foreground active:bg-surface-strong"
                }`}
              >
                <Icon
                  className={`shrink-0 transition-colors duration-300 ${
                    compact ? "h-5 w-5" : "h-4 w-4"
                  } ${
                    selected
                      ? "text-foreground"
                      : "text-muted-foreground group-hover:text-foreground"
                  }`}
                />
                {!compact && (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm leading-tight">
                      {item.label}
                    </span>
                    <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
                      {item.subtitle}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto space-y-1.5 border-t border-border/70 p-2.5">
        <button
          type="button"
          onClick={() => {
            if (isMobile) onCloseMobile();
            onOpenSyncDrawer();
          }}
          title={compact ? (healthy ? "四源正常" : "同步异常") : undefined}
          aria-label={healthy ? "查看数据源状态：四源正常" : "查看数据源状态：同步异常"}
          className={`flex w-full items-center rounded-ui border border-border/80 bg-background/80 text-sm text-text-secondary transition-all duration-300 hover:bg-background hover:text-foreground active:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            compact ? "justify-center px-2 py-2.5" : "gap-2.5 px-3 py-2"
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              healthy ? "bg-success" : "bg-warning"
            }`}
          />
          {!compact && (
            <span className="truncate font-medium">
              {healthy ? "四源正常" : "同步异常"}
            </span>
          )}
        </button>

        <Link
          href="/"
          title={compact ? "返回 Flownana" : undefined}
          aria-label="返回 Flownana"
          className={`flex w-full items-center rounded-ui text-sm text-muted-foreground transition-all duration-300 hover:bg-surface-strong/70 hover:text-foreground active:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            compact ? "justify-center px-2 py-2.5" : "gap-2.5 px-3 py-2"
          }`}
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          {!compact && <span className="truncate">返回 Flownana</span>}
        </Link>
      </div>
    </div>
  );
}

export function AdminSidebar({
  activeTab,
  collapsed,
  mobileOpen,
  healthy,
  onSelectTab,
  onToggleCollapse,
  onCloseMobile,
  onOpenSyncDrawer,
}: AdminSidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-surface-soft transition-all duration-300 lg:flex ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        <SidebarContent
          activeTab={activeTab}
          collapsed={collapsed}
          isMobile={false}
          healthy={healthy}
          onSelectTab={onSelectTab}
          onToggleCollapse={onToggleCollapse}
          onCloseMobile={onCloseMobile}
          onOpenSyncDrawer={onOpenSyncDrawer}
        />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="关闭导航遮罩"
            className="absolute inset-0 bg-surface-dark/40 transition-opacity duration-300"
            onClick={onCloseMobile}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="后台导航菜单"
            className="relative flex h-full w-64 max-w-[85vw] flex-col border-r border-border bg-surface-soft shadow-float"
          >
            <SidebarContent
              activeTab={activeTab}
              collapsed={false}
              isMobile={true}
              healthy={healthy}
              onSelectTab={onSelectTab}
              onToggleCollapse={onToggleCollapse}
              onCloseMobile={onCloseMobile}
              onOpenSyncDrawer={onOpenSyncDrawer}
            />
          </aside>
        </div>
      )}
    </>
  );
}
