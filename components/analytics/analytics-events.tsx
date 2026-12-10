"use client";
import Script from "next/script";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname, useSearchParams } from "next/navigation";
import { captureSignupCampaign, captureAnalyticsContext, GA_ENABLED, GA_MEASUREMENT_ID, hasAnalyticsConsent, setTagDisabled, syncAnalyticsBrowserBlock, trackAdsSignUp, trackPageView } from "@/lib/analytics";
import { allowedAnalyticsHost, safePage } from "@/lib/analytics-policy";
import { ACCOUNT_SCOPE_HEADER, getAccountScope } from "@/lib/account-scope";
import { bindAdvertisingAccount, configureAdvertisingDefault, ensureDefaultAdvertising, refreshAdvertisingConsent } from "@/lib/advertising-consent";

export function AnalyticsEvents({ measurementAllowed }: { measurementAllowed: boolean }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const { data: session, status } = useSession();
  const scope = getAccountScope(session?.user);
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const lastPage = useRef<string | null>(null);

  useLayoutEffect(() => {
    configureAdvertisingDefault(true);
    bindAdvertisingAccount(scope);
    void refreshAdvertisingConsent();
  }, [scope]);

  useEffect(() => {
    const allowed = measurementAllowed && GA_ENABLED && !!GA_MEASUREMENT_ID &&
      allowedAnalyticsHost(GA_MEASUREMENT_ID, window.location.hostname) && hasAnalyticsConsent();
    syncAnalyticsBrowserBlock();
    setTagDisabled(!allowed);
    setEnabled(allowed);
    if (!allowed) {
      lastPage.current = null;
      return;
    }
    if (window.gtag) {
      window.gtag("consent", "update", { analytics_storage: "granted", ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
      return;
    }
    window.dataLayer = window.dataLayer || [];
    // gtag.js consumes the official arguments object; plain arrays are ignored.
    window.gtag = function () { window.dataLayer!.push(arguments); };
    window.gtag("consent", "default", { analytics_storage: "granted", ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID, {
      send_page_view: false,
      ...safePage(window.location.href, window.location.origin, document.referrer),
    });
  }, [measurementAllowed]);

  useEffect(() => {
    if (!enabled || !ready || lastPage.current === pathname) return;
    window.gtag?.("config", GA_MEASUREMENT_ID, { send_page_view: false, ...safePage(window.location.href, window.location.origin, document.referrer) });
    if (trackPageView(window.location.href)) lastPage.current = pathname;
  }, [pathname, ready, enabled]);

  useEffect(() => {
    if (!enabled || !ready) return;
    const abort = new AbortController();
    const sync = async () => {
      const context = await captureAnalyticsContext();
      if (context && !abort.signal.aborted && hasAnalyticsConsent()) {
        const response = await fetch("/api/analytics/context", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(scope ? { [ACCOUNT_SCOPE_HEADER]: scope } : {}) },
          body: JSON.stringify(context),
          signal: abort.signal,
        }).catch(() => undefined);
        if (response?.ok && !abort.signal.aborted && hasAnalyticsConsent()) await ensureDefaultAdvertising();
      }
    };
    void sync();
    const timer = window.setInterval(() => { void sync(); }, 60_000);
    return () => { abort.abort(); window.clearInterval(timer); };
  }, [scope, enabled, ready]);

  useEffect(() => {
    if (!measurementAllowed || status !== "unauthenticated") return;
    void captureSignupCampaign();
  }, [measurementAllowed, pathname, search, status]);

  useEffect(() => {
    if (!enabled || !ready || status !== "authenticated" || !scope || !session?.user?.accountCreatedAt) return;
    trackAdsSignUp(scope, session.user.accountCreatedAt);
  }, [enabled, ready, status, scope, session?.user?.accountCreatedAt]);

  return enabled && GA_MEASUREMENT_ID ? (
    <Script
      id="flownana-google-tag"
      src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
      strategy="afterInteractive"
      onReady={() => setReady(true)}
    />
  ) : null;
}
