import { getStripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import { getExcludedAccountFilter } from "./auth.ts";
import { enumerateDays, formatLosAngelesDate, losAngelesDayRangeToUtc } from "./dates.ts";
import { UNATTRIBUTED_CAMPAIGN_KEY } from "./campaigns.ts";
import { getPriceKeyFromStripePriceId } from "../plans.ts";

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
  const warnings: string[] = [];
  const charges: Awaited<ReturnType<typeof stripe.charges.list>>["data"] = [];
  try { await stripe.charges.list({ created, limit: 100, expand: ["data.invoice"] }).autoPagingEach(charge => { charges.push(charge); }); }
  catch { charges.length = 0; warnings.push("Stripe invoice expansion unavailable; using application billing records"); await stripe.charges.list({ created, limit: 100 }).autoPagingEach(charge => { charges.push(charge); }); }
  const refunds: Awaited<ReturnType<typeof stripe.refunds.list>>["data"] = [];
  await stripe.refunds.list({ created, limit: 100, expand: ["data.charge"] }).autoPagingEach(refund => { refunds.push(refund); });
  const chargeById = new Map(charges.map(charge => [charge.id, charge]));
  for (const refund of refunds) {
    if (typeof refund.charge === "object" && refund.charge && !chargeById.has(refund.charge.id)) chargeById.set(refund.charge.id, refund.charge);
    else if (typeof refund.charge === "string" && !chargeById.has(refund.charge)) chargeById.set(refund.charge, await stripe.charges.retrieve(refund.charge));
  }
  const customerIds = [...new Set([...chargeById.values()].map(charge => typeof charge.customer === "string" ? charge.customer : charge.customer?.id).filter((id): id is string => !!id))];
  const [users, excluded, subscriptions, reservations] = await Promise.all([
    prisma.user.findMany({ where: { stripeCustomerId: { in: customerIds } }, select: { id: true, stripeCustomerId: true, signupCampaign: { select: { environment: true, campaignId: true } } } }),
    getExcludedAccountFilter(),
    prisma.subscription.findMany({ where: { user: { stripeCustomerId: { in: customerIds } } }, select: { userId: true, stripePriceId: true, planType: true, billingCycle: true, createdAt: true } }),
    prisma.checkoutReservation.findMany({ where: { user: { stripeCustomerId: { in: customerIds } } }, select: { userId: true, stripePriceId: true, priceKey: true, createdAt: true } }),
  ]);
  const userByCustomer = new Map(users.map(user => [user.stripeCustomerId, user]));
  const excludedSet = new Set(excluded);
  type Row = { accountId: string; reportDate: string; currency: string; campaignKey: string; excludedAccount: boolean; succeededCount: number; succeededAmountMinor: bigint; refundCount: number; refundAmountMinor: bigint; syncedAt: Date };
  const groups = new Map<string, Row>(); const syncedAt = new Date();
  const transactions: Array<{ accountId: string; stripeObjectId: string; kind: string; reportDate: string; occurredAt: Date; currency: string; amountMinor: bigint; customerId: string | null; userId: string | null; campaignKey: string; excludedAccount: boolean; planType: string | null; billingCycle: string | null; billingReason: string | null; failureCode?: string | null; failureMessage?: string | null; syncedAt: Date }> = [];
  function billing(userId: string | undefined, when: number, charge: (typeof charges)[number]) {
    const invoice = typeof charge.invoice === "object" && charge.invoice ? charge.invoice : null;
    const invoicePrice = invoice?.lines?.data?.[0]?.price?.id;
    const direct = invoicePrice ? getPriceKeyFromStripePriceId(invoicePrice) : null;
    const candidates = [...subscriptions.filter(row => row.userId === userId).map(row => ({ createdAt: row.createdAt, stripePriceId: row.stripePriceId, planType: row.planType, billingCycle: row.billingCycle })), ...reservations.filter(row => row.userId === userId).map(row => ({ createdAt: row.createdAt, stripePriceId: row.stripePriceId, planType: null, billingCycle: null }))].sort((a, b) => Math.abs(a.createdAt.getTime() - when * 1000) - Math.abs(b.createdAt.getTime() - when * 1000));
    const match = candidates[0], mapped = direct ?? (match ? getPriceKeyFromStripePriceId(match.stripePriceId) : null);
    return { planType: mapped?.plan ?? (match as { planType?: string } | undefined)?.planType ?? null, billingCycle: mapped?.billing ?? (match as { billingCycle?: string } | undefined)?.billingCycle ?? null, billingReason: invoice?.billing_reason ?? null };
  }
  function group(createdAt: number, currency: string, customer: string | null | undefined) {
    const user = userByCustomer.get(customer ?? null);
    const campaignKey = user?.signupCampaign?.environment === "production" ? user.signupCampaign.campaignId || UNATTRIBUTED_CAMPAIGN_KEY : UNATTRIBUTED_CAMPAIGN_KEY;
    const excludedAccount = !!user && excludedSet.has(user.id), reportDate = formatLosAngelesDate(new Date(createdAt * 1000));
    const key = JSON.stringify([reportDate, currency, campaignKey, excludedAccount]);
    let row = groups.get(key);
    if (!row) { row = { accountId, reportDate, currency, campaignKey, excludedAccount, succeededCount: 0, succeededAmountMinor: 0n, refundCount: 0, refundAmountMinor: 0n, syncedAt }; groups.set(key, row); }
    return row;
  }
  for (const charge of charges) {
    const customerId = typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
    const user = userByCustomer.get(customerId ?? null), campaignKey = user?.signupCampaign?.environment === "production" ? user.signupCampaign.campaignId || UNATTRIBUTED_CAMPAIGN_KEY : UNATTRIBUTED_CAMPAIGN_KEY;
    const common = { accountId, stripeObjectId: charge.id, reportDate: formatLosAngelesDate(new Date(charge.created * 1000)), occurredAt: new Date(charge.created * 1000), currency: charge.currency, customerId: customerId ?? null, userId: user?.id ?? null, campaignKey, excludedAccount: !!user && excludedSet.has(user.id), ...billing(user?.id, charge.created, charge), syncedAt };
    if (charge.status === "succeeded" && charge.paid) {
      transactions.push({ ...common, kind: "charge_succeeded", amountMinor: BigInt(charge.amount) });
      const row = group(charge.created, charge.currency, customerId);
      row.succeededCount++; row.succeededAmountMinor += BigInt(charge.amount);
    } else if (charge.status === "failed") {
      transactions.push({ ...common, kind: "charge_failed", amountMinor: BigInt(charge.amount), failureCode: charge.failure_code, failureMessage: charge.failure_message });
    }
  }
  for (const refund of refunds) if (refund.status === "succeeded") {
    const charge = typeof refund.charge === "string" ? chargeById.get(refund.charge) : refund.charge;
    if (!charge) throw new Error("Stripe refund charge unavailable");
    const row = group(refund.created, refund.currency, typeof charge.customer === "string" ? charge.customer : charge.customer?.id);
    row.refundCount++; row.refundAmountMinor += BigInt(refund.amount);
    const customerId = typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
    const user = userByCustomer.get(customerId ?? null);
    transactions.push({ accountId, stripeObjectId: refund.id, kind: "refund", reportDate: formatLosAngelesDate(new Date(refund.created * 1000)), occurredAt: new Date(refund.created * 1000), currency: refund.currency, amountMinor: BigInt(refund.amount), customerId: customerId ?? null, userId: user?.id ?? null, campaignKey: user?.signupCampaign?.environment === "production" ? user.signupCampaign.campaignId || UNATTRIBUTED_CAMPAIGN_KEY : UNATTRIBUTED_CAMPAIGN_KEY, excludedAccount: !!user && excludedSet.has(user.id), planType: null, billingCycle: null, billingReason: null, syncedAt });
  }
  const rows = [...groups.values()];
  await prisma.$transaction(async tx => {
    await tx.marketingStripePaymentDaily.deleteMany({ where: { accountId, reportDate: { gte: startDate, lte: endDate } } });
    if (rows.length) await tx.marketingStripePaymentDaily.createMany({ data: rows });
    await tx.marketingStripeTransaction.deleteMany({ where: { accountId, reportDate: { gte: startDate, lte: endDate } } });
    if (transactions.length) await tx.marketingStripeTransaction.createMany({ data: transactions });
  });
  return { rowCount: rows.length + transactions.length, coveredDates: dates, warnings: warnings.length ? warnings : undefined };
}

export async function syncStripe(range: { startDate: string; endDate: string }) {
  try { return await syncStripeInternal(range); } catch { throw new Error("Stripe sync failed"); }
}
