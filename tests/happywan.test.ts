import assert from "node:assert/strict";
import test from "node:test";
import { createSourceLoader } from "./helpers/load-source.ts";
import { VIDEO_MODEL_OPTION_MAP, VIDEO_MODEL_OPTIONS, getVideoGenerationCredits } from "../lib/generation-pricing.ts";
import { getVideoInputCapabilities } from "../lib/generation-input-capabilities.ts";

const load = createSourceLoader({});
const { getKieMarketVideoTaskBody } = load<typeof import("../lib/kie-video-request")>("lib/kie-video-request.ts");
const { buildQuote, modelCatalog } = load<typeof import("../lib/agent/contract")>("lib/agent/contract.ts");
const { getVideoPollingTarget } = load<typeof import("../lib/video-polling-target")>("lib/video-polling-target.ts");
const { getCreationParameters } = load<typeof import("../lib/creation-details")>("lib/creation-details.ts");

const image = { kind: "image" as const, url: "https://media.test/frame.png", contentType: "image/png", sizeBytes: 1024, role: "reference" as const };
const clip = (durationSeconds: number) => ({ kind: "video" as const, url: "https://media.test/clip.mp4", contentType: "video/mp4", sizeBytes: 1024, durationSeconds, role: "reference" as const });
const audio = { kind: "audio" as const, url: "https://media.test/voice.mp3", contentType: "audio/mpeg", sizeBytes: 1024, durationSeconds: 5, role: "reference" as const };

test("HappyWan exposes 480P/720P/1080P across 2–45 seconds and builds valid KIE Market requests", () => {
  const options = VIDEO_MODEL_OPTIONS.filter(o => o.family === "happywan");
  assert.equal(options.length, 3 * 44);
  assert.equal(VIDEO_MODEL_OPTION_MAP.happywan_480_2.credits, 4);
  assert.equal(VIDEO_MODEL_OPTION_MAP.happywan_720_45.credits, 180);
  assert.equal(VIDEO_MODEL_OPTION_MAP.happywan_1080_45.credits, 360);

  const caps = getVideoInputCapabilities("HappyWan");
  assert.equal(caps.maxImages, 10);
  assert.equal(caps.maxVideos, 1);
  assert.equal(caps.maxAudios, 1);
  assert.equal(caps.requiresOpaqueImages, undefined);

  assert.deepEqual(
    getKieMarketVideoTaskBody({
      option: VIDEO_MODEL_OPTION_MAP.happywan_720_45,
      prompt: "A tram climbs a Lisbon hill",
      aspectRatio: "Auto",
      generateAudio: false,
      inputs: [image, { ...image, url: "https://media.test/end.png" }],
    }),
    {
      model: "happywan/video",
      input: {
        prompt: "A tram climbs a Lisbon hill",
        resolution: "720P",
        aspect_ratio: "adaptive",
        duration: 45,
        audio: false,
        nsfw_checker: true,
        first_frame_url: "https://media.test/frame.png",
        last_frame_url: "https://media.test/end.png",
      },
    }
  );

  assert.deepEqual(
    getKieMarketVideoTaskBody({
      option: VIDEO_MODEL_OPTION_MAP.happywan_1080_30,
      prompt: "Continue the scene with audio",
      aspectRatio: "21:9",
      generateAudio: true,
      inputs: [image, clip(10), audio],
    }),
    {
      model: "happywan/video",
      input: {
        prompt: "Continue the scene with audio",
        resolution: "1080P",
        aspect_ratio: "21:9",
        duration: 30,
        audio: true,
        nsfw_checker: true,
        reference_image_urls: ["https://media.test/frame.png"],
        reference_video_urls: ["https://media.test/clip.mp4"],
        reference_audio_urls: ["https://media.test/voice.mp3"],
      },
    }
  );
});

test("Agent catalog and quotes support HappyWan up to 45s, enforce resolution allowance, and reject retired Wan 3.0 Video", () => {
  const catalog = modelCatalog();
  const happywan = catalog.videos.find(v => v.name === "HappyWan");
  assert.ok(happywan);
  assert.equal(happywan.durations[0], 2);
  assert.equal(happywan.durations.at(-1), 45);
  assert.equal(catalog.videos.some(v => v.name === "Wan 3.0 Video"), false);

  const q = buildQuote(
    { type: "video", model: "HappyWan", prompt: "Long cinematic tracking shot", summary: "Tracking shot", exactText: [], resolution: "1080P", duration: 45, aspectRatio: "21:9", sound: false },
    [clip(10)],
    { userText: "", maxVideoResolution: "1080P" }
  );
  assert.equal(q.modelId, "happywan_1080_45");
  assert.equal(q.credits, 440);
  assert.equal(q.sound, false);

  assert.throws(
    () => buildQuote({ type: "video", model: "HappyWan", prompt: "Test", summary: "Test", exactText: [], resolution: "1080P", duration: 10 }, [], { userText: "", maxVideoResolution: "720P" }),
    /allowance/
  );
  assert.throws(
    () => buildQuote({ type: "video", model: "Wan 3.0 Video", prompt: "Test", summary: "Test", exactText: [], resolution: "720P", duration: 5 }, [], { userText: "" }),
    /does not support/
  );
  assert.equal(getVideoGenerationCredits(VIDEO_MODEL_OPTION_MAP.happywan_720_20, [{ kind: "video", durationSeconds: 7.5 }]), 110);
});

test("retired Wan 3.0 Video retains historical display metadata and polling target", () => {
  assert.deepEqual(getVideoPollingTarget("wan30_720_10", {}), { family: "wan", provider: "kie" });
  assert.deepEqual(getVideoPollingTarget("happywan_1080_45", {}), { family: "happywan", provider: "kie" });
  const params = getCreationParameters({
    id: "hist-wan", type: "video", modelOptionId: "wan30_720_10",
    prompt: "Legacy Wan", urls: [], inputUrls: [], status: "success", createdAt: "2026-11-01T00:00:00.000Z",
  });
  assert.equal(params?.model, "Wan 3.0 Video");
  assert.equal(params?.resolution, "720P");
  assert.equal(params?.duration, 10);
});
