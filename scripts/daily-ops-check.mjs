#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

function loadMergedEnv() {
  const base = loadEnvFile(path.join(repoDir, ".env"));
  const prod = loadEnvFile(path.join(repoDir, ".env.production"));
  const local = loadEnvFile(path.join(repoDir, ".env.local"));
  return {
    kieApiKey: process.env.KIE_API_KEY?.trim() || local.KIE_API_KEY?.trim() || prod.KIE_API_KEY?.trim() || base.KIE_API_KEY?.trim() || "",
    threshold: (() => {
      const raw = Number(process.env.KIE_LOW_BALANCE_THRESHOLD ?? local.KIE_LOW_BALANCE_THRESHOLD ?? prod.KIE_LOW_BALANCE_THRESHOLD ?? 1000);
      return Number.isFinite(raw) && raw > 0 ? raw : 1000;
    })(),
    databaseUrl: prod.DATABASE_URL?.trim() || local.DATABASE_URL?.trim() || base.DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim() || "",
  };
}

async function checkKieBalance(apiKey, threshold) {
  if (!apiKey) {
    return {
      configured: false,
      ok: false,
      threshold,
      reason: "KIE_API_KEY not set in local .env.local/.env.production",
    };
  }
  try {
    const res = await fetch("https://api.kie.ai/api/v1/chat/credit", {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(5_000),
      redirect: "error",
    });
    if (!res.ok) {
      return { configured: true, ok: false, threshold, error: `http_${res.status}` };
    }
    const json = await res.json().catch(() => null);
    const balance =
      typeof json?.data === "number"
        ? json.data
        : typeof json?.data === "string" && json.data.trim() !== ""
          ? Number(json.data)
          : NaN;
    if (json?.code !== 200 || !Number.isFinite(balance)) {
      return {
        configured: true,
        ok: false,
        threshold,
        error: json?.msg || "invalid_balance_response",
      };
    }
    return {
      configured: true,
      ok: true,
      balance,
      threshold,
      low: balance < threshold,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      threshold,
      error: err instanceof Error ? err.message : "network_error",
    };
  }
}

async function checkDatabase24h(databaseUrl) {
  if (!databaseUrl) {
    return { ok: false, error: "DATABASE_URL not configured" };
  }
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const now = new Date();
  const since24h = new Date(now.getTime() - 24 * 3600 * 1000);
  const imageCutoff = new Date(now.getTime() - 5 * 60_000);
  const videoCutoff = new Date(now.getTime() - 45 * 60_000);

  try {
    const newUsers24h = await prisma.user.count({ where: { createdAt: { gte: since24h } } });

    const baseSelect = {
      id: true,
      createdAt: true,
      type: true,
      status: true,
      modelOptionId: true,
      taskId: true,
      error: true,
    };

    let gens24h;
    let diagnosticsAvailable = true;
    try {
      gens24h = await prisma.generation.findMany({
        where: { createdAt: { gte: since24h } },
        orderBy: { createdAt: "desc" },
        select: {
          ...baseSelect,
          errorCode: true,
          providerHttpStatus: true,
          providerErrorCode: true,
          rawError: true,
        },
      });
    } catch (err) {
      if (err?.code === "P2022") {
        diagnosticsAvailable = false;
        gens24h = await prisma.generation.findMany({
          where: { createdAt: { gte: since24h } },
          orderBy: { createdAt: "desc" },
          select: baseSelect,
        });
      } else {
        throw err;
      }
    }

    const stuckActive = await prisma.generation.findMany({
      where: {
        status: { in: ["pending", "generating"] },
        OR: [
          { type: "image", createdAt: { lte: imageCutoff } },
          { type: "video", createdAt: { lte: videoCutoff } },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: 20,
      select: { id: true, type: true, status: true, modelOptionId: true, taskId: true, createdAt: true },
    });

    let successCount = 0;
    let failedWithTaskId = 0;
    let failedWithoutTaskId = 0;
    let activeCount = 0;
    const recentFailures = [];

    for (const g of gens24h) {
      if (g.status === "success" || g.status === "deleted") {
        successCount++;
      } else if (g.status === "failed") {
        if (g.taskId) failedWithTaskId++;
        else failedWithoutTaskId++;
        if (recentFailures.length < 10) {
          recentFailures.push({
            createdAt: g.createdAt.toISOString(),
            type: g.type,
            modelOptionId: g.modelOptionId,
            hasTaskId: Boolean(g.taskId),
            errorCode: g.errorCode ?? null,
            providerHttpStatus: g.providerHttpStatus ?? null,
            providerErrorCode: g.providerErrorCode ?? null,
            error: g.error ? String(g.error).slice(0, 160) : null,
            rawError: g.rawError ? String(g.rawError).slice(0, 240) : null,
          });
        }
      } else if (g.status === "pending" || g.status === "generating") {
        activeCount++;
      }
    }

    const total24h = gens24h.length;
    const settled24h = successCount + failedWithTaskId + failedWithoutTaskId;

    return {
      ok: true,
      diagnosticsAvailable,
      windowStart: since24h.toISOString(),
      windowEnd: now.toISOString(),
      newUsers24h,
      generations24h: {
        total: total24h,
        success: successCount,
        failedTotal: failedWithTaskId + failedWithoutTaskId,
        failedWithTaskId,
        failedWithoutTaskId,
        active: activeCount,
        successRateSettledPct: settled24h > 0 ? Number(((successCount / settled24h) * 100).toFixed(1)) : null,
      },
      stuckActiveCount: stuckActive.length,
      stuckActive: stuckActive.map((g) => ({
        createdAt: g.createdAt.toISOString(),
        type: g.type,
        status: g.status,
        modelOptionId: g.modelOptionId,
        hasTaskId: Boolean(g.taskId),
      })),
      recentFailures,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "database_error",
    };
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const { kieApiKey, threshold, databaseUrl } = loadMergedEnv();
  const [kie, database] = await Promise.all([
    checkKieBalance(kieApiKey, threshold),
    checkDatabase24h(databaseUrl),
  ]);
  console.log(
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        kie,
        database,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
