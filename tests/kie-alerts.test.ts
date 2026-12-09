import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { createSourceLoader } from "./helpers/load-source.ts";

test("isKieInsufficientBalanceError detects HTTP 402, provider code 402, and balance messages", async () => {
  const { isKieInsufficientBalanceError, detectWebhookType, formatWebhookBody } = createSourceLoader({
    "@/lib/prisma": { prisma: {} },
    "next/server": { after() {} },
  })<typeof import("../lib/kie-alerts")>("lib/kie-alerts.ts");

  assert.equal(isKieInsufficientBalanceError({ status: 402, message: "Payment Required" }), true);
  assert.equal(isKieInsufficientBalanceError({ status: 200, providerCode: 402, message: "credits insufficient" }), true);
  assert.equal(isKieInsufficientBalanceError({ message: "Your current balance isn't enough, please top up to continue." }), true);
  assert.equal(isKieInsufficientBalanceError({ status: 500, providerCode: 500, message: "Internal error" }), false);
  assert.equal(isKieInsufficientBalanceError({ status: 400, message: "This generation needs 5 credits, but you have 2." }), false);

  assert.equal(detectWebhookType("https://open.feishu.cn/open-apis/bot/v2/hook/abc"), "feishu");
  assert.equal(detectWebhookType("https://oapi.dingtalk.com/robot/send?access_token=abc"), "dingtalk");
  assert.equal(detectWebhookType("https://discord.com/api/webhooks/123/abc"), "discord");
  assert.equal(detectWebhookType("https://hooks.slack.com/services/a/b/c"), "slack");
  assert.equal(detectWebhookType("https://example.com/hook", "feishu"), "feishu");

  assert.deepEqual(formatWebhookBody("feishu", "Title", "Body"), { msg_type: "text", content: { text: "Title\nBody" } });
  assert.deepEqual(formatWebhookBody("dingtalk", "Title", "Body"), { msgtype: "text", text: { content: "Title\nBody" } });
  assert.deepEqual(formatWebhookBody("discord", "Title", "Body"), { content: "**Title**\nBody" });
});

test("checkKieBalanceAndAlert and notifyKieAlert enforce cooldown and send recovery once", async t => {
  const prev = { ...process.env };
  Object.assign(process.env, {
    KIE_API_KEY: "kie_fixture_key",
    OPS_ALERT_WEBHOOK_URL: "https://open.feishu.cn/open-apis/bot/v2/hook/fixture",
    KIE_LOW_BALANCE_THRESHOLD: "1000",
    KIE_ALERT_COOLDOWN_MINUTES: "30",
    VERCEL_ENV: "production",
  });
  t.after(() => {
    for (const k of ["KIE_API_KEY", "OPS_ALERT_WEBHOOK_URL", "KIE_LOW_BALANCE_THRESHOLD", "KIE_ALERT_COOLDOWN_MINUTES", "VERCEL_ENV"]) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  });

  const monitor = new Map<string, any>();
  const db = {
    analyticsMonitorState: {
      upsert: async ({ where, create }: any) => {
        if (!monitor.has(where.id)) monitor.set(where.id, { ...create, notifiedSignature: null, notificationKey: null, notificationPayload: null, notificationSignature: null, notificationLease: null, nextNotificationAt: null });
        return { ...monitor.get(where.id) };
      },
      updateMany: async ({ where, data }: any) => {
        const row = monitor.get(where.id);
        if (!row) return { count: 0 };
        if (where.notificationKey !== undefined && row.notificationKey !== where.notificationKey) return { count: 0 };
        if (where.notifiedSignature !== undefined && row.notifiedSignature !== where.notifiedSignature) return { count: 0 };
        Object.assign(
          row,
          Object.fromEntries(
            Object.entries(data).map(([k, v]) => [k, v === Prisma.DbNull || v === Prisma.JsonNull ? null : v])
          )
        );
        return { count: 1 };
      },
    },
  };

  const { checkKieBalanceAndAlert } = createSourceLoader({
    "@/lib/prisma": { prisma: db },
    "next/server": { after() {} },
  })<typeof import("../lib/kie-alerts")>("lib/kie-alerts.ts");

  let mockBalance = 500;
  const webhooks: Array<{ url: string; body: any }> = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    if (url.includes("/api/v1/chat/credit")) {
      return Response.json({ code: 200, msg: "success", data: mockBalance });
    }
    webhooks.push({ url, body: JSON.parse(String(init?.body)) });
    return Response.json({ ok: true });
  }) as typeof fetch;

  const first = await checkKieBalanceAndAlert(fetcher);
  assert.equal(first.ok, true);
  assert.equal(first.notification.status, "sent");
  assert.equal(webhooks.length, 1);
  assert.match(webhooks[0].body.content.text, /Balance Low/);
  assert.match(webhooks[0].body.content.text, /500 credits/);

  // Same state inside cooldown must not spam
  const second = await checkKieBalanceAndAlert(fetcher);
  assert.equal(second.notification.status, "cooldown");
  assert.equal(webhooks.length, 1);

  // Recovery above threshold notifies immediately
  mockBalance = 1500;
  const third = await checkKieBalanceAndAlert(fetcher);
  assert.equal(third.notification.status, "sent");
  assert.equal(webhooks.length, 2);
  assert.match(webhooks[1].body.content.text, /Balance Restored/);

  // Healthy repeat does nothing
  const fourth = await checkKieBalanceAndAlert(fetcher);
  assert.equal(fourth.notification.status, "healthy");
  assert.equal(webhooks.length, 2);
});
