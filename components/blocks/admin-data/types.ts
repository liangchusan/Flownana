import type { getDashboardData } from "@/lib/admin-data/query";
export type DashboardData = Awaited<ReturnType<typeof getDashboardData>>;
