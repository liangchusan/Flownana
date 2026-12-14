import { getStripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import { getExcludedAccountFilter } from "./auth.ts";
import { enumerateDays, formatLosAngelesDate, losAngelesDayRangeToUtc } from "./dates.ts";
import { UNATTRIBUTED_CAMPAIGN_KEY } from "./campaigns.ts";

async function syncStripeInternal({ startDate, endDate }: { startDate: string; endDate: string }) {
  const dates = enumerateDays(startDate, endDate), range = losAngelesDayRangeToUtc(startDate, endDate);
  if (!/^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY?.trim() ?? "")) throw new Error("Stripe live credentials required");
  const stripe = getStripe();
  let accountId = process.env.STRIPE_ACCOUNT_ID?.trim() || "live";
  try {
    const account = await stripe.accounts.retrieve();
    if (account?.id) accountId = account.id;
  } catch { /* Restricted keys without Account:Read fall back to configured/default accountId. */ }
  const created = { gte: Math.floor(range.startUtc.getTime() / 1000), lt: Math.floor(range.endUtc.getTime() / 1000) };
  const charges: Awaited<ReturnType<typeof stripe.charges.list>>["data"] = [];
  await stripe.charges.list({ created, limit: 100 }).autoPagingEach(charge => { charges.push(charge); });
  const refunds: Awaited<ReturnType<typeof stripe.refunds.list>>["data"] = [];
  await stripe.refunds.list({ created, limit: 100, expand: ["data.charge"] }).autoPagingEach(refund => { refunds.push(refund); });
  const chargeById = new Map(charges.map(charge => [charge.id, charge]));
  for (const refund of refunds) {
    if (typeof refund.charge === "object" && refund.charge && !chargeById.has(refund.charge.id)) chargeById.set(refund.charge.id, refund.charge);
    else if (typeof refund.charge === "string" && !chargeById.has(refund.charge)) chargeById.set(refund.charge, await stripe.charges.retrieve(refund.charge));
  }
  const customerIds = [...new Set([...chargeById.values()].map(charge => typeof charge.customer === "string" ? charge.customer : charge.customer?.id).filter((id): id is string => !!id))];
  const [users, excluded] = await Promise.all([
    prisma.user.findMany({ where: { stripeCustomerId: { in: customerIds } }, select: { id: true, stripeCustomerId: true, signupCampaign: { select: { environment: true, campaignId: true } } } }),
    getExcludedAccountFilter(),
  ]);
  const userByCustomer = new Map(users.map(user => [user.stripeCustomerId, user]));
  const excludedSet = new Set(excluded);
  type Row = { accountId: string; reportDate: string; currency: string; campaignKey: string; excludedAccount: boolean; succeededCount: number; succeededAmountMinor: bigint; refundCount: number; refundAmountMinor: bigint; syncedAt: Date };
  const groups = new Map<string, Row>(); const syncedAt = new Date();
  function group(createdAt: number, currency: string, customer: string | null | undefined) {
    const user = userByCustomer.get(customer ?? null);
    const campaignKey = user?.signupCampaign?.environment === "production" ? user.signupCampaign.campaignId || UNATTRIBUTED_CAMPAIGN_KEY : UNATTRIBUTED_CAMPAIGN_KEY;
    const excludedAccount = !!user && excludedSet.has(user.id), reportDate = formatLosAngelesDate(new Date(createdAt * 1000));
    const key = JSON.stringify([reportDate, currency, campaignKey, excludedAccount]);
    let row = groups.get(key);
    if (!row) { row = { accountId, reportDate, currency, campaignKey, excludedAccount, succeededCount: 0, succeededAmountMinor: 0n, refundCount: 0, refundAmountMinor: 0n, syncedAt }; groups.set(key, row); }
    return row;
  }
  for (const charge of charges) if (charge.status === "succeeded" && charge.paid) {
    const row = group(charge.created, charge.currency, typeof charge.customer === "string" ? charge.customer : charge.customer?.id);
    row.succeededCount++; row.succeededAmountMinor += BigInt(charge.amount);
  }
  for (const refund of refunds) if (refund.status === "succeeded") {
    const charge = typeof refund.charge === "string" ? chargeById.get(refund.charge) : refund.charge;
    if (!charge) throw new Error("Stripe refund charge unavailable");
    const row = group(refund.created, refund.currency, typeof charge.customer === "string" ? charge.customer : charge.customer?.id);
    row.refundCount++; row.refundAmountMinor += BigInt(refund.amount);
  }
  const rows = [...groups.values()];
  await prisma.$transaction(async tx => {
    await tx.marketingStripePaymentDaily.deleteMany({ where: { accountId, reportDate: { gte: startDate, lte: endDate } } });
    if (rows.length) await tx.marketingStripePaymentDaily.createMany({ data: rows });
  });
  return { rowCount: rows.length, coveredDates: dates };
}

export async function syncStripe(range: { startDate: string; endDate: string }) {
  try { return await syncStripeInternal(range); } catch { throw new Error("Stripe sync failed"); }
}
