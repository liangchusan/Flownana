import { SEARCH_CAMPAIGNS } from "../signup-campaign.ts";

export const UNATTRIBUTED_CAMPAIGN_KEY = "__unattributed__";
export const MISSING_CAMPAIGN_ID_KEY = "__missing_campaign_id__";

export function resolveCampaign(campaignId: string, syncedNames: Readonly<Record<string, string>> = {}) {
  const name = syncedNames[campaignId] || SEARCH_CAMPAIGNS[campaignId] || null;
  const market = name?.match(/^FN_(US|JP|KR|TW)_/i)?.[1]?.toUpperCase() ?? null;
  return { campaignId, name, market };
}
