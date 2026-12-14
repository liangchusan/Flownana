import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import { authorizedAnalyticsOperator } from "@/lib/analytics-recovery-policy";
import { prisma } from "@/lib/prisma";

const split = (value?: string) => [...new Set((value ?? "").split(",").map(s => s.trim()).filter(Boolean))];
export function getAdminEmails() { return split(process.env.ADMIN_ANALYTICS_EMAILS).map(s => s.toLowerCase()); }
export function isAdminEmail(email?: string | null) { return !!email && getAdminEmails().includes(email.trim().toLowerCase()); }
export async function requireAdminDataSession() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return { ok: false as const, status: 401 as const };
  if (session.user.emailVerified !== true || !isAdminEmail(session.user.email)) return { ok: false as const, status: 403 as const };
  return { ok: true as const, user: session.user };
}
export async function authorizedAdminDataSync(request: Request) {
  return authorizedAnalyticsOperator(request) || (await requireAdminDataSession()).ok;
}
export async function getExcludedAccountFilter() {
  const ids = split(process.env.ANALYTICS_EXCLUDED_USER_IDS);
  const emails = split(process.env.ANALYTICS_EXCLUDED_EMAILS).map(s => s.toLowerCase());
  const users = emails.length ? await prisma.user.findMany({ where: { OR: emails.map(email => ({ email: { equals: email, mode: "insensitive" as const } })) }, select: { id: true } }) : [];
  return [...new Set([...ids, ...users.map(user => user.id)])];
}
