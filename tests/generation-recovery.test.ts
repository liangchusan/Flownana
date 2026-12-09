import assert from "node:assert/strict";
import test from "node:test";
import { createSourceLoader } from "./helpers/load-source.ts";

test("recoverAllStaleGenerations settles stale videos, times out expired images/videos, and refunds unrefunded failures", async () => {
  const now = Date.parse("2026-12-09T06:00:00Z");
  const staleActiveRows = [
    { id: "img_expired", userId: "u1", type: "image", taskId: "t_img", createdAt: new Date(now - 6 * 60_000) },
    { id: "vid_with_task", userId: "u2", type: "video", taskId: "t_vid", createdAt: new Date(now - 20 * 60_000) },
    { id: "vid_no_task_expired", userId: "u3", type: "video", taskId: null, createdAt: new Date(now - 46 * 60_000) },
  ];
  const unrefundedFailedRows = [
    { id: "failed_unrefunded", userId: "u4", error: "Temporary failure" },
  ];

  const db = {
    generation: {
      findMany: async ({ where }: any) => {
        if (where.status === "failed") return unrefundedFailedRows;
        return staleActiveRows;
      },
    },
  };

  const { recoverAllStaleGenerations } = createSourceLoader({
    "@/lib/prisma": { prisma: db },
    "@/lib/video-generation-service": { settleVideoTask: async () => Response.json({ status: "success" }) },
    "@/lib/generation-lifecycle": {
      IMAGE_TASK_TIMEOUT_MS: 5 * 60_000,
      VIDEO_TASK_TIMEOUT_MS: 45 * 60_000,
      failGeneration: async () => ({ generation: {}, creditsRefunded: true, refundPending: false }),
      recoverGenerationOutputCleanup: async () => {},
    },
  })<typeof import("../lib/generation-recovery")>("lib/generation-recovery.ts");

  const settledCalls: string[] = [];
  const failedCalls: Array<{ id: string; userId: string }> = [];
  const cleanedUsers: string[] = [];

  const result = await recoverAllStaleGenerations({
    now,
    settleVideo: async (account, id) => {
      settledCalls.push(`${account.id}:${id}`);
      return Response.json({ status: "success" });
    },
    fail: async ({ account, id }) => {
      failedCalls.push({ id, userId: account.id });
      return { generation: {} as any, creditsRefunded: true, refundPending: false };
    },
    cleanupOutput: async (account) => {
      cleanedUsers.push(account.id);
    },
  });

  assert.deepEqual(settledCalls, ["u2:vid_with_task"]);
  assert.deepEqual(failedCalls, [
    { id: "img_expired", userId: "u1" },
    { id: "vid_no_task_expired", userId: "u3" },
    { id: "failed_unrefunded", userId: "u4" },
  ]);
  assert.deepEqual(cleanedUsers.sort(), ["u1", "u2", "u3", "u4"]);
  assert.deepEqual(result, {
    checkedActive: 3,
    settledOrTimedOut: 3,
    refundedFailed: 1,
    cleanedUsers: 4,
    errors: 0,
  });
});
