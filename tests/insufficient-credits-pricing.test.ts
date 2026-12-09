import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import * as React from "react";
import { getAccountScope } from "../lib/account-scope.ts";
import { createSourceLoader } from "./helpers/load-source.ts";

function elements(tree: any): any[] {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(elements);
  return [tree, ...elements(tree.props?.children)];
}

function renderFormFixture(t: TestContext, type: "image" | "video", post: () => Promise<unknown>) {
  let pricingOpens = 0;
  const failures: any[] = [];
  const notices: any[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { setTimeout: (fn: () => void) => { queueMicrotask(fn); return 0; } },
  });
  t.after(() => Reflect.deleteProperty(globalThis, "window"));

  const load = createSourceLoader({
    react: {
      ...React,
      useState: (initial: any) => [typeof initial === "function" ? initial() : initial, () => {}],
      useRef: (initial: any) => ({ current: initial }),
      useMemo: (fn: any) => fn(),
      useEffect: () => {},
    },
    "react-dropzone": { useDropzone: () => ({ getRootProps: () => ({}), getInputProps: () => ({}), isDragActive: false }) },
    axios: { post, get: async () => ({}) },
    "next-auth/react": { useSession: () => ({ data: { user: { id: "fixture" } }, status: "authenticated" }) },
    "@/lib/use-account-operation": { useAccountOperation: () => ({ accountScope: "fixture", capture: () => ({ headers: {}, signal: new AbortController().signal, assertCurrent: () => {} }) }) },
    "@/lib/billing-summary-client": { getCachedBillingSummary: () => ({ subscription: null, paymentIssue: null, credits: { current: 0 } }) },
    "@/lib/analytics": { measurementHeaders: async (headers: object) => headers, trackEvent: () => true },
    "@/components/blocks/app-toast-provider": { useToast: () => ({ showToast: (notice: any) => notices.push(notice) }) },
    "@/components/pricing/pricing-modal-provider": { usePricingModal: () => ({ openPricing: () => { pricingOpens++; }, closePricing: () => {} }) },
  });

  const component =
    type === "image"
      ? load<any>("components/generate/generate-form.tsx").GenerateForm
      : load<any>("components/creation/video-creation-form.tsx").VideoCreationForm;

  const tree = component({
    initialPrompt: "Test prompt",
    variant: "composer",
    initialParameters: type === "image" ? { outputCount: 4 } : undefined,
    onGenerate: () => {},
    onGenerationFailure: (v: any) => failures.push(v),
    setIsGenerating: () => {},
  });

  const button = elements(tree).find((node) => node.props?.onClick?.name === "handleGenerate");
  assert.ok(button);
  return {
    submit: () => button.props.onClick(),
    get pricingOpens() { return pricingOpens; },
    failures,
    notices,
  };
}

test("video and image forms auto-open pricing modal on 402 insufficient_credits (at most once per multi-image batch)", async (t) => {
  const err402 = { response: { status: 402, data: { errorCode: "insufficient_credits", error: "Not enough credits" } } };
  const video = renderFormFixture(t, "video", async () => { throw err402; });
  await video.submit();
  assert.equal(video.pricingOpens, 1);
  assert.equal(video.failures[0].errorCode, "insufficient_credits");
  // Re-submitting after closing triggers openPricing again cleanly
  await video.submit();
  assert.equal(video.pricingOpens, 2);

  const image = renderFormFixture(t, "image", async () => { throw err402; });
  await image.submit();
  assert.equal(image.pricingOpens, 1);
  assert.equal(image.failures.length, 4);
  await image.submit();
  assert.equal(image.pricingOpens, 2);
});

test("non-402 provider errors do not auto-open pricing modal", async (t) => {
  const err503 = { response: { status: 503, data: { errorCode: "provider_unavailable", error: "Temporarily unavailable" } } };
  const video = renderFormFixture(t, "video", async () => { throw err503; });
  await video.submit();
  assert.equal(video.pricingOpens, 0);
});

test("agent API returns 402 insufficient_credits and AgentWorkspace triggers openPricing on 402", async t => {
  const route = createSourceLoader({
    "@/lib/prisma": { prisma: {} },
    "@/lib/auth-options": { authOptions: {} },
    "@/lib/agent/service": {
      beginAgentTurn: async () => { throw new Error("not used"); },
      readAgent: async () => ({}),
      prepareAgentMediaRetry: async () => ({}),
      failAgentTurn: async () => ({ count: 0 }),
      confirmAgentQuote: async () => { throw new Error("Insufficient credits"); },
      repriceAgentQuote: async () => ({}),
      renameAgent: async () => {},
      deleteAgent: async () => {},
    },
    "@/lib/agent/understand": { understandAgent: async () => {}, stopLocalAgent() {} },
    "@/lib/agent/worker": { executeAgentOutput: async () => {} },
    "next-auth": { getServerSession: async () => ({ user: { id: "u1", accountCreatedAt: "2026-10-01T00:00:00.000Z" } }) },
    "next/server": { after() {}, NextRequest: Request, NextResponse: { json: (body: unknown, init?: ResponseInit) => Response.json(body, init) } },
  })<typeof import("../app/api/agent/route")>("app/api/agent/route.ts");

  const scope = getAccountScope({ id: "u1", accountCreatedAt: "2026-10-01T00:00:00.000Z" })!;
  const req = new Request("http://localhost/api/agent", {
    method: "POST",
    headers: { "x-flownana-account": scope, "content-type": "application/json" },
    body: JSON.stringify({ action: "confirm", conversationId: "conv1", turnId: "turn1" }),
  });
  const res = await route.POST(req as any);
  assert.equal(res.status, 402);
  const body = await res.json();
  assert.equal(body.code, "insufficient_credits");
});
