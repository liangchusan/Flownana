import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getKieApiKey } from "@/lib/kie";
import { analyticsEnvironment } from "@/lib/analytics-server";

const KIE_CREDIT_ENDPOINT = "https://api.kie.ai/api/v1/chat/credit";
const DEFAULT_LOW_BALANCE_THRESHOLD = 1000;
const DEFAULT_COOLDOWN_MINUTES = 30;

export type WebhookType = "feishu" | "dingtalk" | "slack" | "discord" | "generic";

export type KieBalanceResult =
  | { ok: true; balance: number }
  | { ok: false; error: string; status?: number; code?: number };

export type KieAlertInput =
  | {
      kind: "http_402";
      model?: string;
      endpoint?: string;
      httpStatus?: number;
      providerCode?: string | number;
      message?: string;
      balance?: number | null;
    }
  | {
      kind: "low_balance";
      balance: number;
      threshold: number;
    }
  | {
      kind: "recovered";
      balance: number;
      threshold: number;
    };

function kieMonitorId() {
  return `${analyticsEnvironment()}:kie-balance`;
}

export function getKieLowBalanceThreshold(): number {
  const raw = Number(process.env.KIE_LOW_BALANCE_THRESHOLD ?? DEFAULT_LOW_BALANCE_THRESHOLD);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_LOW_BALANCE_THRESHOLD;
}

export function getKieAlertCooldownMs(): number {
  const raw = Number(process.env.KIE_ALERT_COOLDOWN_MINUTES ?? DEFAULT_COOLDOWN_MINUTES);
  const minutes = Number.isFinite(raw) && raw >= 1 && raw <= 1440 ? raw : DEFAULT_COOLDOWN_MINUTES;
  return minutes * 60_000;
}

export function getOpsAlertWebhookUrl(): string | null {
  const raw = process.env.OPS_ALERT_WEBHOOK_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function detectWebhookType(url: string, explicitType?: string): WebhookType {
  const normalized = explicitType?.trim().toLowerCase();
  if (
    normalized === "feishu" ||
    normalized === "lark" ||
    normalized === "dingtalk" ||
    normalized === "slack" ||
    normalized === "discord" ||
    normalized === "generic"
  ) {
    return normalized === "lark" ? "feishu" : normalized;
  }
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("feishu.cn") || host.includes("larksuite.com")) return "feishu";
    if (host.includes("dingtalk.com")) return "dingtalk";
    if (host.includes("discord.com") || host.includes("discordapp.com")) return "discord";
    if (host.includes("hooks.slack.com")) return "slack";
  } catch {
    // Fall back to generic JSON payload.
  }
  return "generic";
}

export function formatWebhookBody(type: WebhookType, title: string, text: string): Record<string, unknown> {
  const fullText = `${title}\n${text}`;
  switch (type) {
    case "feishu":
      return { msg_type: "text", content: { text: fullText } };
    case "dingtalk":
      return { msgtype: "text", text: { content: fullText } };
    case "discord":
      return { content: `**${title}**\n${text}` };
    case "slack":
    case "generic":
    default:
      return { text: fullText, title, body: text };
  }
}

export function isKieInsufficientBalanceError(input: {
  status?: number;
  providerCode?: string | number | null;
  message?: string | null;
}): boolean {
  if (input.status === 402) return true;
  const codeNum =
    typeof input.providerCode === "number"
      ? input.providerCode
      : typeof input.providerCode === "string" && /^\d+$/.test(input.providerCode.trim())
        ? Number(input.providerCode.trim())
        : null;
  if (codeNum === 402) return true;
  const msg = (input.message || "").trim();
  if (!msg) return false;
  return /(?:insufficient[\s_-]*credit|credit[\s_-]*insufficient|balance[\s_-]*(?:isn't|is not|too low|insufficient)|not enough credit|please top up|payment required|\b402\b)/i.test(
    msg
  );
}

export async function fetchKieCreditBalance(fetcher: typeof fetch = fetch): Promise<KieBalanceResult> {
  const apiKey = getKieApiKey();
  if (!apiKey) return { ok: false, error: "missing_api_key" };
  try {
    const res = await fetcher(KIE_CREDIT_ENDPOINT, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(5_000),
      redirect: "error",
    });
    if (!res.ok) {
      return { ok: false, error: `http_${res.status}`, status: res.status };
    }
    const json = (await res.json().catch(() => null)) as { code?: number; msg?: string; data?: unknown } | null;
    const balance =
      typeof json?.data === "number"
        ? json.data
        : typeof json?.data === "string" && json.data.trim() !== ""
          ? Number(json.data)
          : NaN;
    if (json?.code !== 200 || !Number.isFinite(balance)) {
      return {
        ok: false,
        error: json?.msg || "invalid_balance_response",
        code: typeof json?.code === "number" ? json.code : undefined,
      };
    }
    return { ok: true, balance };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "network_error" };
  }
}

function buildKieAlertMessage(input: KieAlertInput, env: string): {
  signature: string;
  title: string;
  text: string;
} {
  const timestamp = new Date().toISOString();
  if (input.kind === "http_402") {
    const lines = [
      `Env: ${env}`,
      `Time: ${timestamp}`,
      ...(input.model ? [`Model: ${input.model}`] : []),
      ...(input.endpoint ? [`Endpoint: ${input.endpoint}`] : []),
      ...(input.httpStatus ? [`HTTP Status: ${input.httpStatus}`] : []),
      ...(input.providerCode !== undefined && input.providerCode !== null ? [`Provider Code: ${input.providerCode}`] : []),
      ...(typeof input.balance === "number" ? [`Current KIE Balance: ${input.balance}`] : []),
      ...(input.message ? [`Detail: ${input.message.slice(0, 300)}`] : []),
      `Action: Top up KIE credits immediately (https://kie.ai/billing).`,
    ];
    return {
      signature: "kie_insufficient_balance",
      title: `[URGENT] Flownana KIE 402 / Insufficient Balance (${env})`,
      text: lines.join("\n"),
    };
  }
  if (input.kind === "low_balance") {
    return {
      signature: "kie_low_balance",
      title: `[ALERT] Flownana KIE Balance Low (${env})`,
      text: [
        `Env: ${env}`,
        `Time: ${timestamp}`,
        `Current KIE Balance: ${input.balance} credits`,
        `Threshold: ${input.threshold} credits`,
        `Action: Top up KIE credits soon (https://kie.ai/billing).`,
      ].join("\n"),
    };
  }
  return {
    signature: "",
    title: `[RECOVERED] Flownana KIE Balance Restored (${env})`,
    text: [
      `Env: ${env}`,
      `Time: ${timestamp}`,
      `Current KIE Balance: ${input.balance} credits (threshold: ${input.threshold})`,
    ].join("\n"),
  };
}

export async function notifyKieAlert(
  input: KieAlertInput,
  fetcher: typeof fetch = fetch
): Promise<{ status: string; balance?: number }> {
  const webhookUrl = getOpsAlertWebhookUrl();
  if (!webhookUrl) return { status: "not_configured" };

  const env = analyticsEnvironment();
  const id = kieMonitorId();
  const now = new Date();
  const { signature, title, text } = buildKieAlertMessage(input, env);
  const state = await prisma.analyticsMonitorState.upsert({
    where: { id },
    create: { id },
    update: {},
  });

  if (!signature && !state.notifiedSignature && !state.notificationKey) {
    return { status: "healthy" };
  }

  // Allow immediate state transitions (healthy -> alert or alert -> recovered);
  // enforce cooldown only when repeating the same active alert state.
  const sameState = signature !== "" && state.notifiedSignature === signature;
  if (sameState && state.nextNotificationAt && state.nextNotificationAt > now && !state.notificationKey) {
    return { status: "cooldown" };
  }

  const key = state.notificationKey || randomUUID();
  const messageSignature = state.notificationKey ? state.notificationSignature || signature : signature;
  const webhookType = detectWebhookType(webhookUrl, process.env.OPS_ALERT_WEBHOOK_TYPE);
  const body = (state.notificationPayload as Record<string, unknown> | null) || formatWebhookBody(webhookType, title, text);

  const lease = new Date(now.getTime() + 60_000);
  const claimed = await prisma.analyticsMonitorState.updateMany({
    where: {
      id,
      notificationKey: state.notificationKey,
      notifiedSignature: state.notifiedSignature,
      OR: [{ notificationLease: null }, { notificationLease: { lt: now } }],
    },
    data: {
      notificationKey: key,
      notificationPayload: body as Prisma.InputJsonValue,
      notificationSignature: messageSignature,
      notificationLease: lease,
    },
  });
  if (!claimed.count) return { status: "busy" };

  try {
    const response = await fetcher(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
      redirect: "error",
    });
    if (!response.ok) throw new Error(`webhook_http_${response.status}`);
    await prisma.analyticsMonitorState.updateMany({
      where: { id, notificationKey: key, notificationLease: lease },
      data: {
        notifiedSignature: messageSignature || null,
        notificationKey: null,
        notificationPayload: Prisma.DbNull,
        notificationSignature: null,
        notificationLease: null,
        lastSuccessfulRunAt: new Date(),
        nextNotificationAt: messageSignature ? new Date(Date.now() + getKieAlertCooldownMs()) : null,
      },
    });
    return { status: "sent" };
  } catch {
    await prisma.analyticsMonitorState.updateMany({
      where: { id, notificationKey: key, notificationLease: lease },
      data: { notificationLease: null },
    });
    return { status: "delivery_failed" };
  }
}

export async function checkKieBalanceAndAlert(fetcher: typeof fetch = fetch) {
  const result = await fetchKieCreditBalance(fetcher);
  if (!result.ok) {
    return { ok: false as const, error: result.error, notification: { status: "skipped" } };
  }
  const threshold = getKieLowBalanceThreshold();
  if (result.balance < threshold) {
    const notification = await notifyKieAlert(
      { kind: "low_balance", balance: result.balance, threshold },
      fetcher
    );
    return { ok: true as const, balance: result.balance, threshold, notification };
  }
  const notification = await notifyKieAlert(
    { kind: "recovered", balance: result.balance, threshold },
    fetcher
  );
  return { ok: true as const, balance: result.balance, threshold, notification };
}

export function scheduleKie402Alert(detail: {
  model?: string;
  endpoint?: string;
  httpStatus?: number;
  providerCode?: string | number;
  message?: string;
}) {
  const run = async () => {
    try {
      const balanceResult = await fetchKieCreditBalance();
      await notifyKieAlert({
        kind: "http_402",
        ...detail,
        balance: balanceResult.ok ? balanceResult.balance : null,
      });
    } catch {
      // Alerting must never disrupt generation request handling.
    }
  };
  try {
    if (typeof after === "function") {
      after(run);
      return;
    }
  } catch {
    // No Next request context (scripts/tests).
  }
  void run();
}
