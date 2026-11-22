"use client";

import { useLocale, useTranslation } from "@/components/layout/locale-provider";

import { PublicCampaignLink as Link } from "@/components/analytics/public-campaign-link";
import { LanguageSelect } from "@/components/layout/language-select";
import { localizePath } from "@/lib/locales";
import { usePricingModal } from "@/components/pricing/pricing-modal-provider";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { useToast } from "@/components/blocks/app-toast-provider";
import { signInForCurrentEnvironment } from "@/lib/auth-sign-in";
import { AccountScopeBoundary } from "@/components/auth/account-scope-boundary";
import { useAccountOperation } from "@/lib/use-account-operation";
import { isAccountOperationCancelled } from "@/lib/account-operation";
import { useState } from "react";
import type { VerifiedPurchase } from "@/lib/verified-purchase-display";

export type BillingSummary = {
  subscription: {
    planType: string;
    billingCycle: string;
    status: string;
    resolution: string;
    creditsPerMonth: number;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
  } | null;
  paymentIssue: { status: string; plan: string | null } | null;
  credits: {
    current: number;
    expiringSoon: number;
    expiringInDays: number | null;
  };
};

export type UpgradeInfo = {
  success: boolean;
  toLabel: string | null;
  creditCents: number;
  payableCents: number;
  currency: string;
};

type BillingClientProps = {
  initialAccountScope: string | null;
  signedIn: boolean;
  summary: BillingSummary | null;
  error?: string | null;
  isNewCheckout: boolean;
  upgradeInfo: UpgradeInfo;
  paymentNotice: "missing_session" | "unpaid" | "syncing" | "unconfirmed" | null;
  verifiedPurchase: VerifiedPurchase | null;
};

export function BillingClient(props: BillingClientProps) {
  return <AccountScopeBoundary scope={props.initialAccountScope}><ScopedBillingClient key={props.initialAccountScope} {...props} /></AccountScopeBoundary>;
}

function ScopedBillingClient({
  signedIn,
  summary,
  error,
  isNewCheckout,
  upgradeInfo,
  paymentNotice,
  verifiedPurchase,
}: BillingClientProps) {
  const locale = useLocale();
  const t = useTranslation();
  const { showToast } = useToast();
  const { openPricing } = usePricingModal();
  const { capture } = useAccountOperation();
  const [openingPortal, setOpeningPortal] = useState(false);
  const [openingPayment, setOpeningPayment] = useState(false);

  const formatMoney = (amountCents: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: upgradeInfo.currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amountCents / 100);

  const openPortal = async () => {
    if (openingPortal) return;
    setOpeningPortal(true);
    try {
      const operation = capture();
      const response = await fetch(`/api/stripe/portal?${new URLSearchParams({ returnTo: localizePath("/account/billing", locale) })}`, { method: "POST", headers: operation.headers, signal: operation.signal });
      const data = await response.json();
      operation.assertCurrent();
      if (!response.ok || !data.url) throw new Error(data.error || "Billing portal unavailable");
      window.location.href = data.url;
    } catch (error) {
      if (!isAccountOperationCancelled(error)) showToast({ title: t("Billing portal unavailable"), message: t("Please try again."), variant: "error" });
    } finally { setOpeningPortal(false); }
  };

  const recoverPayment = async () => {
    if (openingPayment) return;
    setOpeningPayment(true);
    try {
      const operation = capture();
      const response = await fetch("/api/stripe/payment-recovery", { method: "POST", headers: operation.headers, signal: operation.signal });
      const data = await response.json();
      operation.assertCurrent();
      if (!response.ok || !data.url) throw new Error(data.error || "Payment page unavailable");
      window.location.href = data.url;
    } catch (error) {
      if (!isAccountOperationCancelled(error)) showToast({ title: t("Payment page unavailable"), message: t("Use Manage billing to update your payment method, or contact support if no payable invoice is available."), variant: "error" });
    } finally { setOpeningPayment(false); }
  };

  if (!signedIn) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-8">
        <LanguageSelect />
        <p className="mb-4 text-stone-700">{t("Sign in to view billing.")}</p>
        <Button onClick={() => signInForCurrentEnvironment()}>{t("Sign in")}</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center justify-between border-b border-border bg-background px-6 py-4">
        <Link href="/" className="flex items-center gap-2">
          <Logo size="sm" />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSelect />
          <Button onClick={openPricing} variant="outline" size="sm">{t("Pricing")}</Button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-6 py-12">
        <h1 className="mb-2 text-3xl font-bold text-stone-900">{t("Billing")}</h1>
        <p className="mb-8 text-stone-600">
          {t("Manage subscription and view credits. Credits expire 30 days after each grant (FIFO usage).")}
        </p>

        {/* New subscription success */}
        {isNewCheckout && (
          <div className="mb-6 rounded-2xl border border-stone-200/50 bg-gradient-to-br from-stone-50 to-zinc-50 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="mb-1 text-lg font-bold text-stone-900">
                  {t("🎉 You're all set!")}
                </p>
                <p className="text-sm text-stone-700">
                  {t("Your subscription is active. Your plan includes {monthly} credits each month, and your current balance is {balance}. Start creating whenever you're ready.", { monthly: summary?.subscription?.creditsPerMonth ?? 0, balance: summary?.credits.current ?? 0 })}
                </p>
              </div>
            </div>
            <Link href="/image" className="mt-4 inline-flex">
              <Button className="rounded-xl border-0 bg-stone-800 text-white shadow-sm transition-all duration-300 hover:bg-stone-800/90 active:scale-[0.98]">
                {t("Start Creating →")}
              </Button>
            </Link>
          </div>
        )}

        {/* Upgrade success */}
        {upgradeInfo.success && (
          <div className="mb-6 rounded-2xl border border-stone-200/50 bg-gradient-to-br from-stone-50 to-zinc-50 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="mb-1 text-lg font-bold text-stone-900">
                  {t("✨ Plan upgraded!")}
                </p>
                <p className="text-sm text-stone-700">
                  {t("Upgraded to {plan}.", { plan: upgradeInfo.toLabel || t("your new plan") })}{ " " }
                  {upgradeInfo.payableCents > 0 && <>{t(upgradeInfo.creditCents > 0 ? t("Paid {amount} ({credit} credit applied).") : t("Paid {amount}."), {
                    amount: formatMoney(upgradeInfo.payableCents), credit: formatMoney(upgradeInfo.creditCents),
                  })}{ " " }</>}
                  {t("Your subscription and credit balance are up to date.")}
                </p>
              </div>
            </div>
            <Link href="/image" className="mt-4 inline-flex">
              <Button className="rounded-xl border-0 bg-stone-800 text-white shadow-sm transition-all duration-300 hover:bg-stone-800/90 active:scale-[0.98]">
                {t("Start Creating →")}
              </Button>
            </Link>
          </div>
        )}

        {paymentNotice && (
          <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <p className="mb-1 text-lg font-bold text-stone-900">
              {paymentNotice === "missing_session" ? t("No payment to verify") :
                paymentNotice === "unpaid" ? t("Payment not completed") :
                paymentNotice === "syncing" ? t("Payment received — updating your plan") :
                t("We could not confirm this payment yet")}
            </p>
            <p className="text-sm text-stone-700">
              {paymentNotice === "missing_session"
                ? t("This link does not include a Checkout session. Check your subscription below or return to your original checkout.")
                : paymentNotice === "unpaid"
                  ? t("No payment was confirmed for this Checkout. Check the subscription below to complete an outstanding invoice, or choose a plan again if there is none.")
                  : paymentNotice === "syncing"
                    ? t("Your payment is confirmed. Your plan and credits are still updating. Refresh shortly; if this persists, contact support with your payment receipt.")
                    : t("We could not verify this Checkout. Check your subscription below; if you have a payment receipt, contact support.")}
            </p>
          </div>
        )}

        {error && (
          <p className="text-red-600 text-sm mb-4">{t(error)}</p>
        )}

        {summary && (
          <div className="space-y-8">
            <section className="rounded-xl border border-stone-200/50 bg-white p-6">
              <h2 className="mb-4 font-semibold text-stone-900">{t("Credits")}</h2>
              <p className="text-stone-800">
                {t("Current credits:")}{" "}
                <strong>{summary.credits.current}</strong>
              </p>
              {summary.credits.expiringInDays !== null &&
                summary.credits.expiringSoon > 0 && (
                  <p className="text-sm text-amber-800 mt-2">
                    {t("Next expiration: {count} credits (in {days} days)", { count: summary.credits.expiringSoon.toLocaleString(locale), days: summary.credits.expiringInDays })}
                  </p>
                )}
              {summary.subscription?.planType === "starter" && (
                <p className="mt-4 text-sm text-stone-700">
                  {t("Upgrade to Pro to get 800 credits instantly")}
                </p>
              )}
              {summary.subscription?.planType === "pro" && (
                <p className="mt-4 text-sm text-stone-700">
                  {t("Upgrade to Max to get 2,400 credits instantly")}
                </p>
              )}
            </section>

            <section className="rounded-xl border border-stone-200/50 bg-white p-6">
              <h2 className="mb-4 font-semibold text-stone-900">{t("Subscription")}</h2>
              {summary.paymentIssue && (
                <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4" role="status">
                  <p className="font-semibold text-foreground">{t("Payment needs attention")}</p>
                  <p className="mt-1 text-sm text-text-secondary">
                    {summary.paymentIssue.status === "paused"
                      ? t("This subscription is paused. Open billing to review its status and payment method.")
                      : <>{summary.paymentIssue.plan ? t("{plan} is waiting for payment.", { plan: summary.paymentIssue.plan.replace("_", " ") }) : t("A subscription is waiting for payment.")}{" "}
                        {t("No credits are added until the invoice is paid.")}</>}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {summary.paymentIssue.status !== "paused" && (
                      <Button onClick={recoverPayment} disabled={openingPayment}>
                        {openingPayment ? t("Opening payment…") : t("Complete payment")}
                      </Button>
                    )}
                    <Button variant="outline" onClick={openPortal} disabled={openingPortal}>
                      {openingPortal ? t("Opening billing…") : t("Manage billing")}
                    </Button>
                  </div>
                </div>
              )}
              {summary.subscription ? (
                <>
                  <p className="text-stone-800">
                    {t("Plan:")}{" "}
                    <strong className="capitalize">
                      {summary.subscription.planType}
                    </strong>{" "}
                    ({t(summary.subscription.billingCycle === "yearly" ? t("Yearly") : t("Monthly"))})
                  </p>
                  <p className="mt-1 text-sm text-stone-600">
                    {t("Output: {resolution}", { resolution: summary.subscription.resolution })} ·{" "}
                    {t("{count} credits / month", { count: summary.subscription.creditsPerMonth.toLocaleString(locale) })}
                  </p>
                  <p className="mt-2 text-sm text-stone-600">
                    {t("Renews / period ends:")}{" "}
                    {new Date(
                      summary.subscription.currentPeriodEnd
                    ).toLocaleDateString(locale)}
                  </p>
                  {summary.subscription.cancelAtPeriodEnd && (
                    <p className="text-amber-700 text-sm mt-2">
                      {t("Cancellation scheduled at period end.")}
                    </p>
                  )}
                  <Button className="mt-4" variant="outline" onClick={openPortal}>
                    {t("Manage subscription")}
                  </Button>
                </>
              ) : !summary.paymentIssue ? (
                <>
                  <p className="mb-4 text-stone-600">{t("No active subscription.")}</p>
                  <Button onClick={openPricing}>{t("View plans")}</Button>
                </>
              ) : null}
            </section>

            <p className="text-xs text-stone-500">
              {t("All payments are non-refundable. Yearly plans are prepaid; credits are issued each month.")}{" "}
              <button type="button" onClick={openPricing} className="text-text-secondary underline transition-all duration-300 hover:text-foreground active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t("See pricing details")}
              </button>
              .
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
