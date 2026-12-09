import test from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createSourceLoader } from "./helpers/load-source.ts";

test("a failed entitlement read preserves the paid draft until a successful account-scoped retry", async t => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const listeners = new Map<string, () => void>();
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    addEventListener: (name: string, run: () => void) => listeners.set(name, run),
    removeEventListener: (name: string) => listeners.delete(name),
  } });
  t.after(() => { previousWindow ? Object.defineProperty(globalThis, "window", previousWindow) : Reflect.deleteProperty(globalThis, "window"); });
  const hooks: any[] = [];
  let cursor = 0, changed = false, effects: Array<() => void> = [];
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const react = { ...React,
    useState: (initial: any) => {
      const i = cursor++;
      if (!hooks[i]) hooks[i] = { value: typeof initial === "function" ? initial() : initial };
      return [hooks[i].value, (next: any) => {
        const value = typeof next === "function" ? next(hooks[i].value) : next;
        if (!Object.is(value, hooks[i].value)) { hooks[i].value = value; changed = true; }
      }];
    },
    useRef: (initial: any) => { const i = cursor++; return hooks[i] ??= { current: initial }; },
    useMemo: (run: () => any, deps: unknown[]) => {
      const i = cursor++; if (!same(hooks[i]?.deps, deps)) hooks[i] = { deps, value: run() }; return hooks[i].value;
    },
    useEffect: (run: () => void | (() => void), deps: unknown[]) => {
      const i = cursor++;
      if (!same(hooks[i]?.deps, deps)) effects.push(() => { hooks[i]?.cleanup?.(); hooks[i] = { deps, cleanup: run() }; });
    },
  };
  let summary: any = null;
  const parameters: any[] = [];
  const load = createSourceLoader({ react,
    "react-dropzone": { useDropzone: () => ({ getRootProps: () => ({}), getInputProps: () => ({}), isDragActive: false }) },
    "next-auth/react": { useSession: () => ({ data: { user: { id: "fixture" } }, status: "authenticated" }) },
    "@/lib/use-account-operation": { useAccountOperation: () => ({ accountScope: "fixture", capture() {} }) },
    "@/lib/billing-summary-client": { getCachedBillingSummary: () => null, fetchBillingSummary: async () => summary },
    "@/components/blocks/app-toast-provider": { useToast: () => ({ showToast() {} }) },
  });
  const form = load<any>("components/creation/video-creation-form.tsx").VideoCreationForm;
  const onParametersChange = (value: any) => parameters.push(value);
  const render = async () => {
    for (let i = 0; i < 10; i++) {
      cursor = 0; changed = false; effects = [];
      form({ initialPrompt: "Preserve this draft", initialParameters: { model: "Gemini Omni 1.1 Flash", resolution: "1080P", duration: 4, aspectRatio: "16:9" },
        variant: "composer", onGenerate() {}, onParametersChange });
      for (const effect of effects) effect();
      await Promise.resolve();
      if (!changed) return;
    }
    assert.fail("form state did not settle");
  };
  await render();
  assert.equal(parameters.at(-1).resolution, "1080P", "a failed read is not a confirmed free plan");
  summary = { subscription: { planType: "pro", status: "active", currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString() } };
  listeners.get("focus")!(); await Promise.resolve(); await render();
  assert.equal(parameters.at(-1).resolution, "1080P");
  for (const hook of hooks) hook?.cleanup?.();
});
