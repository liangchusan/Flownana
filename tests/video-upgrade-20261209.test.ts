import assert from "node:assert/strict";
import test from "node:test";
import { createSourceLoader } from "./helpers/load-source.ts";
import { VIDEO_MODEL_OPTION_MAP, VIDEO_MODEL_OPTIONS, getVideoGenerationCredits } from "../lib/generation-pricing.ts";
import { getVideoInputCapabilities } from "../lib/generation-input-capabilities.ts";
import { videoReferencePromptIssue } from "../lib/video-model-capabilities.ts";

const load = createSourceLoader({});
const { getKieMarketVideoTaskBody } = load<typeof import("../lib/kie-video-request")>("lib/kie-video-request.ts");
const { buildQuote, modelCatalog } = load<typeof import("../lib/agent/contract")>("lib/agent/contract.ts");
const { getVideoPollingTarget } = load<typeof import("../lib/video-polling-target")>("lib/video-polling-target.ts");
const { resolveVideoOption } = load<typeof import("../lib/video-generation-service")>("lib/video-generation-service.ts");

const image = { kind: "image" as const, url: "https://media.test/frame.png", contentType: "image/png", sizeBytes: 1024, role: "reference" as const };
const clip = (durationSeconds: number) => ({ kind: "video" as const, url: "https://media.test/clip.mp4", contentType: "video/mp4", sizeBytes: 1024, durationSeconds, role: "reference" as const });
const audio = { kind: "audio" as const, url: "https://media.test/voice.mp3", contentType: "audio/mpeg", sizeBytes: 1024, durationSeconds: 5, role: "reference" as const };

test("Seedance 2.5 Flash supports 4–30s, 10 images, adaptive frames, omni_reference_task_type, and KIE polling", () => {
  const options = VIDEO_MODEL_OPTIONS.filter(o => o.providerModel === "bytedance/seedance-2-5-flash");
  assert.equal(options.length, 2 * 27);
  assert.equal(VIDEO_MODEL_OPTION_MAP.seedance25flash_480_4.credits, 15);
  assert.equal(VIDEO_MODEL_OPTION_MAP.seedance25flash_720_5.credits, 41);
  assert.equal(VIDEO_MODEL_OPTION_MAP.seedance25flash_720_30.credits, 246);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.seedance25flash_480_10, [clip(5)]), 35);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.seedance25flash_720_10, [clip(5)]), 77);

  const caps = getVideoInputCapabilities("Seedance 2.5 Flash");
  assert.equal(caps.maxImages, 10);
  assert.equal(caps.maxVideos, 3);
  assert.equal(caps.maxAudios, 3);

  assert.deepEqual(
    getKieMarketVideoTaskBody({
      option: VIDEO_MODEL_OPTION_MAP.seedance25flash_720_10,
      prompt: "Smooth transition",
      aspectRatio: "16:9",
      generateAudio: true,
      inputs: [image, { ...image, url: "https://media.test/last.png" }],
    }),
    {
      model: "bytedance/seedance-2-5-flash",
      input: {
        prompt: "Smooth transition",
        resolution: "720p",
        duration: 10,
        generate_audio: true,
        aspect_ratio: "adaptive",
        nsfw_checker: true,
        first_frame_url: "https://media.test/frame.png",
        last_frame_url: "https://media.test/last.png",
      },
    }
  );

  assert.deepEqual(
    getKieMarketVideoTaskBody({
      option: VIDEO_MODEL_OPTION_MAP.seedance25flash_480_30,
      prompt: "Multimodal clip",
      aspectRatio: "21:9",
      generateAudio: false,
      inputs: [image, clip(4), audio],
    }),
    {
      model: "bytedance/seedance-2-5-flash",
      input: {
        prompt: "Multimodal clip",
        resolution: "480p",
        duration: 30,
        generate_audio: false,
        aspect_ratio: "21:9",
        nsfw_checker: true,
        omni_reference_task_type: "reference",
        reference_image_urls: ["https://media.test/frame.png"],
        reference_video_urls: ["https://media.test/clip.mp4"],
        reference_audio_urls: ["https://media.test/voice.mp3"],
      },
    }
  );

  assert.deepEqual(getVideoPollingTarget("seedance25flash_720_5", null), { provider: "kie", family: "seedance" });
  assert.deepEqual(getVideoPollingTarget("seedance2mini_480_4", null), { provider: "volcengine", family: "seedance" });
});

test("Gemini Omni 1.2 Flash sends integer duration, auto ratio, 6-image limit, and per-second pricing", () => {
  const options = VIDEO_MODEL_OPTIONS.filter(o => o.providerModel === "google/gemini-omni-flash-1-2");
  assert.equal(options.length, 3 * 13);
  assert.equal(VIDEO_MODEL_OPTION_MAP.geminiomni12_720_15.credits, 27);
  assert.equal(VIDEO_MODEL_OPTION_MAP.geminiomni12_1080_10.credits, 20);
  assert.equal(VIDEO_MODEL_OPTION_MAP.geminiomni12_4k_5.credits, 22);

  const caps = getVideoInputCapabilities("Gemini Omni 1.2 Flash");
  assert.equal(caps.maxImages, 6);
  assert.equal(caps.maxImageBytes, 20 * 1024 * 1024);

  assert.deepEqual(
    getKieMarketVideoTaskBody({
      option: VIDEO_MODEL_OPTION_MAP.geminiomni12_720_15,
      prompt: "Walking through neon rain",
      aspectRatio: "Auto",
      imageUrls: ["https://media.test/frame.png"],
    }),
    {
      model: "google/gemini-omni-flash-1-2",
      input: {
        prompt: "Walking through neon rain",
        duration: 15,
        aspect_ratio: "auto",
        resolution: "720p",
        image_urls: ["https://media.test/frame.png"],
      },
    }
  );
});

test("Kling 4.0 Flash supports 720P, 3–20s, 7 ratios, 17/11.3 pricing, and @image_N/@video_N checks", () => {
  const options = VIDEO_MODEL_OPTIONS.filter(o => o.providerModel === "kling-4.0/flash-reference-to-video");
  assert.equal(options.length, 18);
  assert.equal(VIDEO_MODEL_OPTION_MAP.kling40flash_720_5.credits, 17);
  assert.equal(VIDEO_MODEL_OPTION_MAP.kling40flash_720_20.credits, 68);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.kling40flash_720_10, [clip(5)]), 45);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.kling40flash_720_10, [clip(15)]), 57);
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.kling40flash_720_10, [clip(21)]), undefined);

  const caps = getVideoInputCapabilities("Kling 4.0 Flash");
  assert.equal(caps.maxImages, 10);
  assert.equal(caps.maxVideos, 5);
  assert.deepEqual(caps.videoDuration, { min: 2, max: 20, maxTotal: 20 });
  assert.equal(videoReferencePromptIssue("Kling 4.0 Flash", "Use @image_1 and @video_1", [image, clip(5)]), undefined);
  assert.ok(videoReferencePromptIssue("Kling 4.0 Flash", "Use @video_2", [image, clip(5)]));

  assert.deepEqual(
    getKieMarketVideoTaskBody({
      option: VIDEO_MODEL_OPTION_MAP.kling40flash_720_10,
      prompt: "Use @image_1 and @video_1",
      aspectRatio: "4:3",
      inputs: [image, clip(5)],
    }),
    {
      model: "kling-4.0/flash-reference-to-video",
      input: {
        prompt: "Use @image_1 and @video_1",
        duration: 10,
        resolution: "720p",
        aspect_ratio: "4:3",
        image_urls: ["https://media.test/frame.png"],
        video_urls: ["https://media.test/clip.mp4"],
        keep_original_sound: false,
      },
    }
  );
});

test("Agent catalog and quotes use Seedance 2.5 Flash default, support Gemini 1.2 & Kling 4.0 Flash, and reject retired models", () => {
  const catalog = modelCatalog();
  assert.deepEqual(catalog.videos.map(v => v.name), [
    "Seedance 2.5 Flash",
    "Gemini Omni 1.2 Flash",
    "HappyWan",
    "MiniMax H3 (Hailuo-03)",
    "Grok Imagine Video 1.5",
    "Kling 4.0",
    "Kling 4.0 Flash",
  ]);
  for (const retired of ["Seedance 2.0 Mini", "Gemini Omni 1.1 Flash"]) {
    assert.throws(() => buildQuote({ type: "video", model: retired, prompt: "Test", summary: "Test", exactText: [] }, [], { userText: "" }), /does not support/);
  }
  assert.equal(resolveVideoOption({ modelOptionId: "seedance2mini_480_4" }), null);
  assert.equal(resolveVideoOption({ modelOptionId: "geminiomni11_720_4" }), null);
  assert.equal(resolveVideoOption({})?.id, "seedance25flash_480_4");

  const klingFlash = buildQuote({ type: "video", model: "Kling 4.0 Flash", prompt: "Use @image_1", summary: "Flash", exactText: [], duration: 5, aspectRatio: "4:3" }, [image], { userText: "" });
  assert.equal(klingFlash.modelId, "kling40flash_720_5");
  assert.equal(klingFlash.credits, 17);
});
