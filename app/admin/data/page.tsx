import type { Metadata } from "next";
import { requireAdminDataSession } from "@/lib/admin-data/auth";
import { lastNCompleteDaysInLA } from "@/lib/admin-data/dates";
import { getDashboardData } from "@/lib/admin-data/query";
import { AdminDataDashboard } from "@/components/blocks/admin-data/admin-data-dashboard";
import { AdminSignIn } from "@/components/blocks/admin-data/admin-sign-in";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Flownana Admin Data", robots: { index: false, follow: false } };
export default async function AdminDataPage() {
  const session = await requireAdminDataSession();
  if (!session.ok) return <main className="mx-auto flex min-h-screen max-w-md items-center px-4"><Card className="w-full space-y-4 p-6"><h1 className="text-xl font-semibold">{session.status === 401 ? "登录查看数据" : "无权访问"}</h1><p className="text-sm text-muted-foreground">{session.status === 401 ? "请使用获授权的 Google 账号登录。" : "当前账号没有查看此页面的权限。"}</p>{session.status === 401 && <AdminSignIn />}</Card></main>;
  try {
    const data = await getDashboardData({ ...lastNCompleteDaysInLA(7), excludeTestAccounts: true });
    return <AdminDataDashboard initialData={data} />;
  } catch {
    return <main className="mx-auto max-w-3xl p-6"><Card className="space-y-3 p-6"><h1 className="text-xl font-semibold">数据暂时无法加载</h1><p>请检查数据库连接后刷新页面重试。</p></Card></main>;
  }
}
