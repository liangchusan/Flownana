import assert from "node:assert/strict";
import test from "node:test";
import { KIE_VIDEO_CREDIT_MULTIPLIER, VIDEO_MODEL_OPTION_MAP, VIDEO_MODEL_OPTIONS, getVideoModelName, getVideoGenerationCredits, getDisplayAspectRatios, getDisplayResolutions, getDisplaySoundOptions } from "../lib/generation-pricing.ts";

test("only six officially named video models can be selected", () => {
  assert.deepEqual([...new Set(VIDEO_MODEL_OPTIONS.map(getVideoModelName))], ["Seedance 2.5 Flash", "Gemini Omni 1.2 Flash", "HappyWan", "MiniMax H3 (Hailuo-03)", "Grok Imagine Video 1.5", "Kling 4.0", "Kling 4.0 Flash"]);
  assert.equal(KIE_VIDEO_CREDIT_MULTIPLIER, 0.2);
  assert.equal(VIDEO_MODEL_OPTIONS[0].id, "seedance25flash_480_4");
  for (const option of VIDEO_MODEL_OPTIONS) assert.equal(option.provider, "kie");
});
test("Grok 480P one second keeps the approved minimum one-credit price", () => {
  assert.equal(VIDEO_MODEL_OPTION_MAP.grok15_480_1.credits, 1);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.grok15_480_1), 1);
});
test("all no-video rates match the verified KIE price table", () => {
  for (const option of VIDEO_MODEL_OPTIONS) {
    const rates: Record<string, Record<string, number>> = { seedance: { "480P": 18.5, "720P": 41 }, gemini: { "720P": 9, "1080P": 10, "4K": 22 }, happywan: { "480P": 10, "720P": 20, "1080P": 40 }, minimax: { "720P": 8 }, grok: { "480P": 2.4, "720P": 4.5 }, kling: { "720P": 28.5, "1080P": 42.5 } };
    if (option.providerModel === "kling-4.0/flash-reference-to-video") {
      assert.equal(option.credits, Math.round(17 * option.duration * 0.2));
    } else {
      const rounded = Math.round(rates[option.family][option.resolution] * option.duration * 0.2);
      assert.equal(option.credits, option.family === "grok" ? Math.max(1, rounded) : rounded);
    }
  }
});
test("Seedance 2.5 Flash reference-video price includes actual input seconds at its separate rate", () => {
  const inputs = [{ kind: "video", durationSeconds: 4.5 }, { kind: "video", durationSeconds: 2 }];
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.seedance25flash_720_5, inputs), 59);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.seedance25flash_480_5, inputs), 26);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.seedance25flash_720_5), 41);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.seedance25flash_720_5, [{ kind: "video" }]), undefined);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.seedance25flash_720_5, [{ kind: "video", durationSeconds: NaN }]), undefined);
});
test("HappyWan video input contributes billable time up to 90s total and retired Wan 3.0 cannot be quoted", () => {
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.happywan_480_10, [{ kind: "video", durationSeconds: 5 }]), 30);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.happywan_720_45, [{ kind: "video", durationSeconds: 15 }]), 240);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.happywan_1080_45, [{ kind: "video", durationSeconds: 15 }]), 480);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.happywan_720_45, [{ kind: "video", durationSeconds: 46 }]), undefined);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.wan30_720_10, [{ kind: "video", durationSeconds: 5 }]), undefined);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.wan30_1080_15, [{ kind: "video", durationSeconds: 15 }]), undefined);
});
test("retired video IDs retain metadata solely for paid-task polling", () => {
  assert.equal(VIDEO_MODEL_OPTION_MAP.happyhorse11_720_3.credits, 13);
  assert.equal(VIDEO_MODEL_OPTION_MAP.geminiomni_720_4.credits, 18);
  assert.equal(VIDEO_MODEL_OPTION_MAP.minimaxh3_2k_4.credits, 23);
  assert.equal(VIDEO_MODEL_OPTION_MAP.wan30_720_10.credits, 32);
  assert.equal(VIDEO_MODEL_OPTION_MAP.seedance2mini_720_5.credits, 8);
  assert.equal(VIDEO_MODEL_OPTION_MAP.geminiomni11_720_4.credits, 13);
  for (const id of ["geminiomni_720_4", "geminiomni11_720_4", "happyhorse11_720_3", "minimaxh3_2k_4", "wan30_720_10", "seedance2mini_720_5"]) {
    assert.ok(VIDEO_MODEL_OPTION_MAP[id]);
    assert.equal(VIDEO_MODEL_OPTIONS.some(option => option.id === id), false);
    assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP[id]), undefined);
  }
});
test("model parameter displays remain genuine whitelist intersections", () => {
  const options = (family: string) => VIDEO_MODEL_OPTIONS.filter(option => option.family === family);
  assert.deepEqual(getDisplayResolutions(options("grok")), ["480P", "720P"]);
  assert.deepEqual(getDisplayResolutions(options("minimax")), ["720P"]);
  assert.deepEqual(getDisplayResolutions(options("gemini")), ["720P", "1080P", "4K"]);
  assert.deepEqual(getDisplayResolutions(options("happywan")), ["480P", "720P", "1080P"]);
  assert.deepEqual(getDisplayAspectRatios(options("happywan")), ["Auto", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"]);
  assert.deepEqual(getDisplaySoundOptions(options("happywan")), ["On", "Off"]);
  assert.deepEqual(getDisplayAspectRatios(options("grok")), ["Auto"]);
  assert.deepEqual(getDisplaySoundOptions(options("grok")), ["On", "Off"]);
  assert.deepEqual(getDisplaySoundOptions(options("gemini")), ["On"]);
});
