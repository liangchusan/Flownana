import type { DashboardData } from "./types";
import { Card } from "@/components/ui/card";

type Day = DashboardData["daily"][number];
type Metric = "cost" | "clicks" | "sessions" | "signups" | "creators";

function Panel({
  title,
  data,
  keys,
  description,
}: {
  title: string;
  data: Day[];
  keys: Metric[];
  description: string;
}) {
  const max = Math.max(
    1,
    ...data.flatMap((day) => keys.map((key) => day[key] ?? 0)),
  );
  const x = (index: number) =>
    10 + (index * 380) / Math.max(1, data.length - 1);
  const y = (value: number) => 125 - (value / max) * 110;

  return (
    <div className="min-w-0 space-y-2">
      <h3 className="font-medium">{title}</h3>
      <p className="text-xs text-muted-foreground">
        {description} · 缺数处断开
      </p>
      <svg
        viewBox="0 0 400 140"
        className="h-40 w-full"
        role="img"
        aria-label={title}
      >
        <title>{title}</title>
        <desc>横轴为日期，纵轴为每日数值；缺失数据不绘制。</desc>
        <line x1="10" y1="125" x2="390" y2="125" className="stroke-border" />
        {keys.map((key, series) => (
          <g
            key={key}
            className={
              series === 0
                ? "stroke-primary fill-primary"
                : "stroke-foreground fill-foreground"
            }
          >
            {data.slice(1).map((day, index) => {
              const previous = data[index][key];
              const current = day[key];
              if (previous === null || current === null) return null;
              return (
                <line
                  key={day.date}
                  x1={x(index)}
                  y1={y(previous)}
                  x2={x(index + 1)}
                  y2={y(current)}
                  strokeWidth="2"
                />
              );
            })}
            {data.map((day, index) =>
              day[key] === null ? null : (
                <circle key={day.date} cx={x(index)} cy={y(day[key]!)} r="2" />
              ),
            )}
          </g>
        ))}
      </svg>
      <p className="flex justify-between text-xs text-muted-foreground">
        <span>{data[0]?.date}</span>
        <span>最高 {max}</span>
        <span>{data.at(-1)?.date}</span>
      </p>
    </div>
  );
}

export function DailyTrendChart({ data }: { data: DashboardData }) {
  return (
    <Card className="space-y-4 p-4">
      <h2 className="text-xl font-semibold">每日趋势</h2>
      {data.daily.length ? (
        <div className="grid gap-6 md:grid-cols-2">
          <Panel
            title="广告花费"
            data={data.daily}
            keys={["cost"]}
            description={
              data.mixedCostCurrency
                ? "混合币种，无法合计"
                : (data.costCurrency ?? "暂无币种数据")
            }
          />
          <Panel
            title="点击与会话"
            data={data.daily}
            keys={["clicks", "sessions"]}
            description="广告点击 / GA4 会话"
          />
          <Panel
            title="注册与创作"
            data={data.daily}
            keys={["signups", "creators"]}
            description="新注册 / 创作人数"
          />
        </div>
      ) : (
        <p>暂无数据</p>
      )}
    </Card>
  );
}
