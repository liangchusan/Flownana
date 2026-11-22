"use client";

import { useLocale, useTranslation } from "@/components/layout/locale-provider";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { localizePath } from "@/lib/locales";
import { signOut, useSession } from "next-auth/react";
import { usePricingModal } from "@/components/pricing/pricing-modal-provider";
import { getAccountScope } from "@/lib/account-scope";
import { PrivacySettingsTrigger } from "@/components/analytics/privacy-settings-trigger";
import { CreditCard, LogOut, UserRound, Tags, Mail, ShieldCheck, FileText } from "lucide-react";
import {
  clearCachedBillingSummary,
  fetchBillingSummary,
  getCachedBillingSummary,
  type ClientBillingSummary,
} from "@/lib/billing-summary-client";

interface UserMenuProps {
  user: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  };
  align?: "left" | "right";
  compact?: boolean;
  variant?: "default" | "sidebar";
}

const PLAN_LABELS: Record<string, string> = {
  starter: "Starter",
  pro: "Pro",
  max: "Max",
};

function AccountAvatar({
  image,
  label,
  size = "sm",
}: {
  image?: string | null;
  label: string;
  size?: "sm" | "lg";
}) {
  const dimension = size === "lg" ? 44 : 32;
  const className = size === "lg" ? "h-11 w-11 text-sm" : "h-8 w-8 text-xs";
  const initial = label.trim().charAt(0).toUpperCase() || "U";

  if (image) {
    return (
      <span className={`relative block shrink-0 overflow-hidden rounded-full bg-surface-strong ${className}`}>
        <Image
          src={image}
          alt={label}
          fill
          sizes={`${dimension}px`}
          className="object-cover"
        />
      </span>
    );
  }

  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-surface-dark font-semibold text-background ${className}`}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

export function UserMenu({
  align = "right",
  compact = false,
  variant = "default",
}: UserMenuProps) {
  const { data: session } = useSession();
  const accountScope = getAccountScope(session?.user);
  if (!accountScope) return null;
  return <ScopedUserMenu key={accountScope} user={session!.user!} align={align} compact={compact} variant={variant} accountScope={accountScope} />;
}

function ScopedUserMenu({ user, align, compact, variant, accountScope }: UserMenuProps & { accountScope: string | null }) {
  const locale = useLocale();
  const t = useTranslation();
  const { openPricing } = usePricingModal();
  const [isOpen, setIsOpen] = useState(false);
  const [summary, setSummary] = useState<ClientBillingSummary | null>(() =>
    getCachedBillingSummary(accountScope)
  );
  const [summaryLoading, setSummaryLoading] = useState(!summary);
  const [mounted, setMounted] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const desktopMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let active = true;
    setSummaryLoading(!getCachedBillingSummary(accountScope));
    fetchBillingSummary(accountScope)
      .then((data) => {
        if (active) setSummary(data);
      })
      .finally(() => {
        if (active) setSummaryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accountScope, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        !desktopMenuRef.current?.contains(target) &&
        !mobileMenuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const displayName = user.name?.trim() || t("Account");
  const planLabel = summary?.subscription?.planType
    ? PLAN_LABELS[summary.subscription.planType] || t("Member")
    : summary ? t("Free") : t("Plan unavailable");
  const creditsLabel = summaryLoading
    ? t("Loading credits")
    : summary ? t("{count} credits", { count: summary.credits.current.toLocaleString(locale) }) : t("Credits unavailable");

  const menuContents = (
    <>
      <div className="flex items-center gap-3 border-b border-border px-4 py-4">
        <AccountAvatar image={user.image} label={displayName} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {displayName}
          </p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {user.email || "No email connected"}
          </p>
        </div>
      </div>

      <div className="space-y-1 p-2">
        <Link
          href="/account/profile"
          role="menuitem"
          className="flex min-h-11 items-center rounded-ui px-3 text-sm text-foreground transition-all duration-300 hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          onClick={() => setIsOpen(false)}
        >
          <UserRound className="mr-3 h-4 w-4 text-muted-foreground" />
          {locale === "en" ? t("Account Profile") : t("{label} (English)", { label: t("Account Profile") })}
        </Link>
        <button type="button" role="menuitem" className="flex min-h-11 w-full items-center rounded-ui px-3 text-sm text-foreground transition-all duration-300 hover:bg-surface-soft active:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40" onClick={() => { setIsOpen(false); openPricing(); }}>
          <Tags className="mr-3 h-4 w-4 text-muted-foreground" />
          {t("Pricing")}
        </button>
        <Link
          href={localizePath("/account/billing", locale)}
          role="menuitem"
          className="flex min-h-11 items-center rounded-ui px-3 text-sm text-foreground transition-all duration-300 hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          onClick={() => setIsOpen(false)}
        >
          <CreditCard className="mr-3 h-4 w-4 text-muted-foreground" />
          {t("Plans and Billing")}
        </Link>
        <a href="mailto:support@flownana.com" role="menuitem" className="flex min-h-11 w-full items-center rounded-ui px-3 text-sm text-foreground transition-all duration-300 hover:bg-surface-soft active:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40" onClick={() => setIsOpen(false)}>
          <Mail className="mr-3 h-4 w-4 text-muted-foreground" />
          {t("Contact Us")}
        </a>
        <PrivacySettingsTrigger role="menuitem" className="flex min-h-11 w-full items-center rounded-ui px-3 text-sm text-foreground transition-all duration-300 hover:bg-surface-soft active:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40" onClick={() => setIsOpen(false)}>
          <ShieldCheck className="mr-3 h-4 w-4 text-muted-foreground" />
          {t("Privacy settings")}
        </PrivacySettingsTrigger>
        <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" role="menuitem" className="flex min-h-11 w-full items-center rounded-ui px-3 text-sm text-foreground transition-all duration-300 hover:bg-surface-soft active:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40" onClick={() => setIsOpen(false)}>
          <ShieldCheck className="mr-3 h-4 w-4 text-muted-foreground" />
          {locale === "en" ? t("Privacy Policy") : t("{label} (English)", { label: t("Privacy Policy") })}
        </a>
        <a href="/terms-of-service" target="_blank" rel="noopener noreferrer" role="menuitem" className="flex min-h-11 w-full items-center rounded-ui px-3 text-sm text-foreground transition-all duration-300 hover:bg-surface-soft active:bg-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40" onClick={() => setIsOpen(false)}>
          <FileText className="mr-3 h-4 w-4 text-muted-foreground" />
          {locale === "en" ? t("Terms of Service") : t("{label} (English)", { label: t("Terms of Service") })}
        </a>
        <button
          type="button"
          role="menuitem"
          className="flex min-h-11 w-full items-center rounded-ui px-3 text-sm text-destructive transition-all duration-300 hover:bg-destructive/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          onClick={async () => {
            setIsOpen(false);
            clearCachedBillingSummary();
            await signOut({ callbackUrl: localizePath("/", locale) });
          }}
        >
          <LogOut className="mr-3 h-4 w-4" />
          {t("Sign Out")}
        </button>
      </div>
    </>
  );

  return (
    <div
      className={`relative ${variant === "sidebar" ? "w-full" : ""}`}
      ref={menuRef}
    >
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className={`flex items-center text-left transition-all duration-300 hover:bg-background active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
          compact ? "justify-center" : "gap-2.5"
        } ${
          variant === "sidebar"
            ? `min-h-12 w-full rounded-ui ${compact ? "px-0" : "px-2 py-1.5"}`
            : "rounded-ui px-2 py-1.5"
        }`}
        aria-label={t("Open account menu")}
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        <AccountAvatar image={user.image} label={displayName} />
        {!compact && variant === "sidebar" && (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-foreground">
              {displayName}
            </span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
              {planLabel} · {creditsLabel}
            </span>
          </span>
        )}
        {!compact && variant === "default" && (
          <span className="hidden max-w-40 truncate text-sm font-medium text-foreground sm:block">
            {displayName}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          ref={desktopMenuRef}
          role="menu"
          aria-label={t("Account menu")}
          className={`absolute z-[60] hidden max-h-[calc(100dvh-2rem)] w-72 overflow-y-auto rounded-ui-lg border border-border bg-popover shadow-float lg:block ${
            align === "left"
              ? "bottom-0 left-[calc(100%+0.75rem)]"
              : "right-0 top-full mt-2"
          }`}
        >
          {menuContents}
        </div>
      )}
      {isOpen &&
        mounted &&
        createPortal(
          <div
            ref={mobileMenuRef}
            role="menu"
            aria-label={t("Account menu")}
            className="fixed inset-x-3 bottom-3 z-[80] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-ui-lg border border-border bg-popover shadow-float lg:hidden"
          >
            {menuContents}
          </div>,
          document.body
        )}
    </div>
  );
}
