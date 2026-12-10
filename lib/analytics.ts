import { ANALYTICS_SESSION_HEADER, ANALYTICS_BLOCK_COOKIE, PRODUCTION_ADS_SIGNUP_SEND_TO, PRODUCTION_GA_ID, allowedAnalyticsHost, isValidAdsSendTo, safePage, validContext, type AnalyticsContext, type CommerceEvent } from "./analytics-policy";
import { type AnalyticsCollectionPolicy } from "./analytics-collection-policy";
import { rememberSignupCampaign } from "./signup-campaign-browser";
import { configureAdvertisingDefault } from "./advertising-consent";
export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
export const GA_ENABLED = process.env.NEXT_PUBLIC_GA_ENABLED === "true";
export const ADS_SIGNUP_MAX_AGE_MS = 5 * 60_000;
export type AnalyticsEventName = "page_view" | "pricing_view" | "begin_checkout";
type EventParams = Record<string, unknown>;
declare global { interface Window { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; [key: `ga-disable-${string}`]: boolean | undefined; } }
const checkoutReported = new Set<string>();
const adsSignUpReported = new Set<string>();
let collectionPolicy: AnalyticsCollectionPolicy | null = null;

export function analyticsChoice(): string | null {
  return "granted";
}
export function configureAnalyticsCollection(policy: AnalyticsCollectionPolicy) {
  collectionPolicy = policy;
  configureAdvertisingDefault(true);
  syncAnalyticsBrowserBlock();
  window.dispatchEvent(new Event("flownana:analytics-consent"));
}
export function hasAnalyticsConsent() {
  if (typeof window === "undefined" || !GA_ENABLED || !GA_MEASUREMENT_ID) return false;
  return allowedAnalyticsHost(GA_MEASUREMENT_ID, window.location.hostname);
}
export function syncAnalyticsBrowserBlock() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  try {
    document.cookie = `${ANALYTICS_BLOCK_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${window.location.protocol === "https:" ? "; Secure" : ""}`;
  } catch { /* Ignore cookie storage failures. */ }
}
export function setTagDisabled(disabled: boolean) {
  if (GA_MEASUREMENT_ID && typeof window !== "undefined") window[`ga-disable-${GA_MEASUREMENT_ID}`] = disabled;
}
export function reconcileAnalyticsRevocation(): Promise<boolean> {
  return Promise.resolve(true);
}
export function analyticsRevocationPending() { return false; }
export function setAnalyticsConsent(_granted: boolean) {
  configureAdvertisingDefault(true);
  syncAnalyticsBrowserBlock();
  const allowed = hasAnalyticsConsent();
  setTagDisabled(!allowed);
  const state = allowed ? "granted" : "denied";
  window.gtag?.("consent", "update", { analytics_storage: state, ad_storage: state, ad_user_data: state, ad_personalization: state });
  window.dispatchEvent(new Event("flownana:analytics-consent"));
}
function signupCampaignPermission() {
  if (!hasAnalyticsConsent()) return null;
  return { basis: "regional_default" as const, country: collectionPolicy?.country ?? null };
}
export async function captureSignupCampaign() {
  if (!signupCampaignPermission()) return false;
  await rememberSignupCampaign(signupCampaignPermission);
  return !!signupCampaignPermission();
}
export function canTrack() {
  return hasAnalyticsConsent() && typeof window.gtag === "function";
}
export function trackEvent(name: AnalyticsEventName, params: EventParams = {}) {
  if (!canTrack() || !["page_view", "pricing_view", "begin_checkout"].includes(name)) return false;
  window.gtag!("event", name, { ...params, ...safePage(window.location.href, window.location.origin, document.referrer),
    send_to: GA_MEASUREMENT_ID });
  return true;
}
export function trackPageView(path: string) { return trackEvent("page_view", safePage(path, window.location.origin, document.referrer)); }
export function trackCheckout(checkout: { id?: string; url?: string; event?: CommerceEvent }) {
  if (!checkout.id || !checkout.event || !checkout.url || checkoutReported.has(checkout.id)) return false;
  try { const url = new URL(checkout.url); if (url.hostname !== "checkout.stripe.com" || url.protocol !== "https:") return false; } catch { return false; }
  let stored = false;
  try { stored = window.localStorage.getItem(`flownana:checkout:${checkout.id}`) === "1"; } catch { /* Memory fallback. */ }
  if (stored || !trackEvent("begin_checkout", checkout.event)) return false;
  checkoutReported.add(checkout.id);
  try { window.localStorage.setItem(`flownana:checkout:${checkout.id}`, "1"); } catch { /* Memory fallback. */ }
  return true;
}
export function trackAdsSignUp(
  accountScope: string | null | undefined,
  accountCreatedAt: string | undefined,
  now = Date.now()
): boolean {
  if (!canTrack() || GA_MEASUREMENT_ID !== PRODUCTION_GA_ID) return false;
  if (typeof accountScope !== "string" || !accountScope.trim()) return false;
  if (typeof accountCreatedAt !== "string" || !accountCreatedAt.trim()) return false;
  const createdAtMs = Date.parse(accountCreatedAt);
  if (!Number.isFinite(createdAtMs)) return false;
  const ageMs = now - createdAtMs;
  if (ageMs < -60_000 || ageMs > ADS_SIGNUP_MAX_AGE_MS) return false;
  if (adsSignUpReported.has(accountScope)) return false;
  const storageKey = `flownana:ads-signup:${accountScope}`;
  let stored = false;
  try { stored = window.localStorage.getItem(storageKey) === "1"; } catch { /* Memory fallback. */ }
  if (stored) {
    adsSignUpReported.add(accountScope);
    return false;
  }
  const envSendTo = process.env.NEXT_PUBLIC_GOOGLE_ADS_SIGNUP_SEND_TO;
  const sendTo = isValidAdsSendTo(envSendTo) ? envSendTo : PRODUCTION_ADS_SIGNUP_SEND_TO;
  window.gtag!("event", "conversion", { send_to: sendTo, transaction_id: accountScope });
  adsSignUpReported.add(accountScope);
  try { window.localStorage.setItem(storageKey, "1"); } catch { /* Memory fallback. */ }
  return true;
}
export function analyticsPreparationState(): "disabled" | "pending" | "denied" | "ready" {
  return hasAnalyticsConsent() ? "ready" : "disabled";
}
export async function captureAnalyticsContext(signal?: AbortSignal): Promise<AnalyticsContext | null> {
  if (!canTrack() || signal?.aborted) return null;
  const get = (field: string) => new Promise<unknown>((resolve) => {
    const finish = (value: unknown) => { clearTimeout(timer); signal?.removeEventListener("abort", abort); resolve(value); };
    const abort = () => finish(null);
    const timer = setTimeout(abort, 1500);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    try { window.gtag!("get", GA_MEASUREMENT_ID, field, finish); } catch { finish(null); }
  });
  const initial = await Promise.all([get("client_id"), get("session_id")]);
  if (signal?.aborted || !canTrack() || typeof initial[0] !== "string" || !Number.isSafeInteger(Number(initial[1])) || Number(initial[1]) <= 0) return null;
  // During initial SDK startup, session initialization can replace a provisional client ID.
  // Read the pair again through the official API, rather than sending the early identifier.
  const [clientId, sessionId] = await Promise.all([get("client_id"), get("session_id")]);
  if (signal?.aborted || !canTrack() || typeof clientId !== "string" || !Number.isSafeInteger(Number(sessionId))) return null;
  return validContext({ clientId, sessionId: Number(sessionId), capturedAt: Date.now(), measurementId: GA_MEASUREMENT_ID!,
    collectionBasis: "regional_default" }, GA_MEASUREMENT_ID!);
}

export type AnalyticsSyncResult = "synced" | "context_unavailable" | "network_error" | "retryable_http" | "http_rejected" | "cancelled";
export async function syncAnalyticsContextAttempt(headers: Record<string, string> = {}, signal?: AbortSignal, captured?: AnalyticsContext): Promise<AnalyticsSyncResult> {
  const context = captured ?? await captureAnalyticsContext(signal);
  if (signal?.aborted || !hasAnalyticsConsent()) return "cancelled";
  if (!context) return "context_unavailable";
  const request = new AbortController();
  const abort = () => request.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 2000);
  try {
    const response = await fetch("/api/analytics/context", {
      method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(context), signal: request.signal,
    });
    if (signal?.aborted || !hasAnalyticsConsent()) return "cancelled";
    if (response.ok) return "synced";
    return response.status === 408 || response.status === 429 || response.status >= 500 ? "retryable_http" : "http_rejected";
  } catch { return signal?.aborted ? "cancelled" : "network_error"; }
  finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
}
export async function syncAnalyticsContext(headers: Record<string, string> = {}) {
  return await syncAnalyticsContextAttempt(headers) === "synced";
}

// Synchronize only the session that actually initiated this operation. A failed capture
// explicitly suppresses any older cookie without blocking generation or checkout.
export async function measurementHeaders(headers: Record<string, string>, signal?: AbortSignal) {
  let pair = "unavailable";
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 1000);
  try {
    const context = await captureAnalyticsContext(controller.signal);
    if (context && await syncAnalyticsContextAttempt(headers, controller.signal, context) === "synced") {
      pair = `${context.clientId}/${context.sessionId}`;
    }
  } catch { /* Measurement is best effort. */ }
  finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
  return { ...headers, [ANALYTICS_SESSION_HEADER]: pair };
}
