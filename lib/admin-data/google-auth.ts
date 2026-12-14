import { createSign } from "node:crypto";

const tokenUrl = "https://oauth2.googleapis.com/token";
export async function exchangeGoogleRefreshToken(clientId: string, clientSecret: string, refreshToken: string, fetcher: typeof fetch = fetch) {
  return exchange(new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }), fetcher);
}
async function exchange(body: URLSearchParams, fetcher: typeof fetch) {
  try {
    const response = await fetcher(tokenUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
    if (!response.ok) throw new Error("exchange failed");
    const data: unknown = await response.json();
    if (!data || typeof data !== "object" || !("access_token" in data) || typeof data.access_token !== "string" || !data.access_token) throw new Error("missing token");
    return data.access_token;
  } catch { throw new Error("Google token exchange failed"); }
}
export async function getGa4AccessToken(fetcher: typeof fetch = fetch) {
  try {
    const json = process.env.GA4_SERVICE_ACCOUNT_JSON ? JSON.parse(process.env.GA4_SERVICE_ACCOUNT_JSON) as { client_email?: string; private_key?: string } : {};
    const email = json.client_email || process.env.GA4_SERVICE_ACCOUNT_EMAIL;
    const key = (json.private_key || process.env.GA4_SERVICE_ACCOUNT_PRIVATE_KEY)?.replace(/\\n/g, "\n");
    if (email && key) {
      const now = Math.floor(Date.now() / 1000);
      const encode = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
      const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iss: email, scope: "https://www.googleapis.com/auth/analytics.readonly", aud: tokenUrl, iat: now, exp: now + 3600 })}`;
      const signer = createSign("RSA-SHA256"); signer.update(unsigned); signer.end();
      const assertion = `${unsigned}.${signer.sign(key).toString("base64url")}`;
      return await exchange(new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), fetcher);
    }
    const clientId = process.env.GA4_CLIENT_ID || process.env.GOOGLE_ADS_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GA4_CLIENT_SECRET || process.env.GOOGLE_ADS_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET;
    if (process.env.GA4_REFRESH_TOKEN && clientId && clientSecret) return await exchangeGoogleRefreshToken(clientId, clientSecret, process.env.GA4_REFRESH_TOKEN, fetcher);
    throw new Error("unconfigured");
  } catch { throw new Error("GA4 authentication unavailable or unconfigured"); }
}
