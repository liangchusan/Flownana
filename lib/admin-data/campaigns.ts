import { SEARCH_CAMPAIGNS } from "../signup-campaign.ts";

export const UNATTRIBUTED_CAMPAIGN_KEY = "__unattributed__";
export const MISSING_CAMPAIGN_ID_KEY = "__missing_campaign_id__";
export const MARKETS = ["TW", "JP", "US", "KR", "OTHER"] as const;

export function parseCampaignMeta(name: string | null | undefined) {
  const marketMatch = name?.match(/^FN_(US|JP|KR|TW)_/i) ?? name?.match(/(?:^|[_\-\s])(US|JP|KR|TW)(?:$|[_\-\s])/i);
  const themeMatch = name?.match(/^FN_(?:US|JP|KR|TW)_[^_]+_([^_]+)/i);
  return { market: marketMatch?.[1]?.toUpperCase() ?? "OTHER", theme: themeMatch?.[1] ?? "Other" };
}

export function resolveCampaign(campaignId: string, syncedNames: Readonly<Record<string, string>> = {}) {
  const name = syncedNames[campaignId] || SEARCH_CAMPAIGNS[campaignId] || null;
  return { campaignId, name, ...parseCampaignMeta(name) };
}
