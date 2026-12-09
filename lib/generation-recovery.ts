import { Prisma } from "@prisma/client";
import { ACTIVE_GENERATION_STATUSES } from "@/lib/account-profile";
import {
  failGeneration,
  IMAGE_TASK_TIMEOUT_MS,
  recoverGenerationOutputCleanup,
  VIDEO_TASK_TIMEOUT_MS,
  type GenerationAccount,
} from "@/lib/generation-lifecycle";
import { prisma } from "@/lib/prisma";
import { settleVideoTask } from "@/lib/video-generation-service";

export const VIDEO_SETTLE_CHECK_AGE_MS = 15 * 60_000;

export interface GenerationRecoveryResult {
  checkedActive: number;
  settledOrTimedOut: number;
  refundedFailed: number;
  cleanedUsers: number;
  errors: number;
}

export async function recoverAllStaleGenerations(options?: {
  limit?: number;
  budgetMs?: number;
  now?: number;
  settleVideo?: (account: GenerationAccount, identifier: string) => Promise<Response>;
  fail?: typeof failGeneration;
  cleanupOutput?: typeof recoverGenerationOutputCleanup;
}): Promise<GenerationRecoveryResult> {
  const limit = Math.max(1, Math.min(options?.limit ?? 30, 100));
  const budgetMs = Math.max(1_000, options?.budgetMs ?? 25_000);
  const startedAt = Date.now();
  const now = options?.now ?? startedAt;
  const settleVideo = options?.settleVideo ?? settleVideoTask;
  const fail = options?.fail ?? failGeneration;
  const cleanupOutput = options?.cleanupOutput ?? recoverGenerationOutputCleanup;

  const staleActive = await prisma.generation.findMany({
    where: {
      status: { in: [...ACTIVE_GENERATION_STATUSES] },
      OR: [
        { type: "image", createdAt: { lte: new Date(now - IMAGE_TASK_TIMEOUT_MS) } },
        { type: "video", taskId: { not: null }, createdAt: { lte: new Date(now - VIDEO_SETTLE_CHECK_AGE_MS) } },
        { type: "video", taskId: null, createdAt: { lte: new Date(now - VIDEO_TASK_TIMEOUT_MS) } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true, userId: true, type: true, taskId: true, createdAt: true },
  });

  let settledOrTimedOut = 0;
  let refundedFailed = 0;
  let errors = 0;
  const touchedUsers = new Set<string>();

  for (const gen of staleActive) {
    if (Date.now() - startedAt >= budgetMs) break;
    touchedUsers.add(gen.userId);
    try {
      if (gen.type === "video" && gen.taskId) {
        const res = await settleVideo({ id: gen.userId }, gen.id);
        const body = (await res.clone().json().catch(() => null)) as { status?: string } | null;
        if (body?.status === "success" || body?.status === "failed") {
          settledOrTimedOut++;
        }
      } else {
        await fail({
          account: { id: gen.userId },
          id: gen.id,
          error: { errorCode: "timeout" },
        });
        settledOrTimedOut++;
      }
    } catch (error) {
      errors++;
      console.error("Background active generation recovery failed:", gen.id, error);
    }
  }

  const unrefundedFailed = await prisma.generation.findMany({
    where: {
      status: "failed",
      creditConsumption: { not: Prisma.AnyNull },
    },
    orderBy: { updatedAt: "asc" },
    take: limit,
    select: { id: true, userId: true, error: true },
  });

  for (const gen of unrefundedFailed) {
    if (Date.now() - startedAt >= budgetMs) break;
    touchedUsers.add(gen.userId);
    try {
      const result = await fail({
        account: { id: gen.userId },
        id: gen.id,
        error: gen.error || { errorCode: "generation_failed" },
      });
      if (result.creditsRefunded) refundedFailed++;
    } catch (error) {
      errors++;
      console.error("Background failed generation refund failed:", gen.id, error);
    }
  }

  let cleanedUsers = 0;
  for (const userId of touchedUsers) {
    if (Date.now() - startedAt >= budgetMs) break;
    try {
      await cleanupOutput({ id: userId });
      cleanedUsers++;
    } catch (error) {
      errors++;
      console.error("Background output cleanup failed:", userId, error);
    }
  }

  return {
    checkedActive: staleActive.length,
    settledOrTimedOut,
    refundedFailed,
    cleanedUsers,
    errors,
  };
}
