import { CAMPAIGN_COOKIE, CAMPAIGN_TTL, landingCampaign, readCampaignTouch, type CampaignBasis } from "./signup-campaign";

function writeCookie(value: string, maxAge: number) {
  document.cookie = `${CAMPAIGN_COOKIE}=${value}; Path=/; SameSite=Lax; Max-Age=${maxAge}${window.location.protocol === "https:" ? "; Secure" : ""}`;
}
export function clearSignupCampaign() {
  try {
    if (typeof document !== "undefined" && document.cookie?.includes(CAMPAIGN_COOKIE + "=")) writeCookie("", 0);
  } catch { /* The login handoff also checks current permission. */ }
}
export async function rememberSignupCampaign(permission: () => { basis: CampaignBasis; country: string | null } | null) {
  const id = landingCampaign(new URL(window.location.href));
  if (!id || !permission()) return;
  const capture = () => {
    const grant = permission();
    if (!grant) return;
    const current = document.cookie.split("; ").find(c => c.startsWith(CAMPAIGN_COOKIE + "="))?.slice(CAMPAIGN_COOKIE.length + 1);
    if (current === `used.${id}` || readCampaignTouch(current)) return;
    const touch = { campaignId: id, nonce: crypto.randomUUID(), at: Date.now(), ...grant };
    writeCookie(encodeURIComponent(JSON.stringify(touch)), CAMPAIGN_TTL);
  };
  try {
    if (navigator.locks) await navigator.locks.request(CAMPAIGN_COOKIE, { signal: AbortSignal.timeout(400) }, capture);
    else capture();
  } catch { /* A cancelled capture or unavailable storage must not block registration. */ }
}
