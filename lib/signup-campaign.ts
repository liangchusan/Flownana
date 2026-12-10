import { localizedRoute } from "./locales.ts";
import { safeCampaignQuery } from "./analytics-policy.ts";

export const SEARCH_CAMPAIGNS: Readonly<Record<string, string>> = {
  "24532813097": "FN_US_Search_ImageToVideo_01",
  "24541091479": "FN_US_Search_Art_Storyboard_01",
  "24534838985": "FN_JP_Search_ImageToVideo_01",
  "24541079704": "FN_KR_Search_ImageToVideo_01",
  "24534842366": "FN_TW_Search_ImageToVideo_01",
  "24616214861": "FN_TW_Search_ImageToVideo_02",
  "24616246481": "FN_JP_Search_ImageToVideo_02",
  "24611596788": "FN_TW_Search_NanoBanana3_01",
  "24623550898": "FN_JP_Search_NanoBanana3_01",
};
export const CAMPAIGN_COOKIE = "flownana_signup_campaign";
export const CAMPAIGN_RECEIPT = "flownana_campaign_withdrawal";
export const CAMPAIGN_TTL = 72 * 3600;
export type CampaignBasis = "explicit" | "regional_default";
export type CampaignTouch = { campaignId: string; nonce: string; at: number; basis: CampaignBasis; country: string | null };

export function landingCampaign(url: URL) {
  const path = localizedRoute(url.pathname)?.path ?? url.pathname;
  if (!["/", "/video", "/image", "/pricing", "/agent"].includes(path)) return null;
  const { query, rejected } = safeCampaignQuery(url.searchParams);
  if (rejected.conflicting_values || rejected.invalid_google_parameter) return null;
  const source = query.get("utm_source"), medium = query.get("utm_medium");
  if ((url.searchParams.has("utm_source") && source !== "google") ||
      (url.searchParams.has("utm_medium") && medium !== "cpc")) return null;
  const auto = query.get("gad_campaignid");
  if (auto && !Object.hasOwn(SEARCH_CAMPAIGNS, auto)) return null;
  const manual = query.get("utm_campaign");
  if (!url.searchParams.has("utm_campaign")) return auto;
  if (!manual || source !== "google" || medium !== "cpc") return null;
  const id = Object.hasOwn(SEARCH_CAMPAIGNS, manual) ? manual :
    Object.keys(SEARCH_CAMPAIGNS).find(key => SEARCH_CAMPAIGNS[key] === manual);
  return id && (!auto || auto === id) ? id : null;
}
export function readCampaignTouch(raw?: string, now = Date.now()): CampaignTouch | null {
  if (!raw || raw.length > 512) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw));
    if (!v || typeof v.campaignId !== "string" || !Object.hasOwn(SEARCH_CAMPAIGNS, v.campaignId) ||
      typeof v.nonce !== "string" || !/^[a-f0-9-]{36}$/.test(v.nonce) || !Number.isSafeInteger(v.at) ||
      v.at > now || now - v.at >= CAMPAIGN_TTL * 1000) return null;
    if (v.basis !== "explicit" && v.basis !== "regional_default") return null;
    const country = typeof v.country === "string" && /^[A-Z]{2}$/.test(v.country) ? v.country : null;
    return { campaignId: v.campaignId, at: v.at, nonce: v.nonce, basis: v.basis, country: v.basis === "regional_default" ? country : null };
  } catch { return null; }
}
