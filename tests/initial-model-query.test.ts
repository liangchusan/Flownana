import assert from "node:assert/strict";
import test from "node:test";
import { resolveInitialModelParameters } from "../lib/generation-pricing.ts";
import { landingCampaign } from "../lib/signup-campaign.ts";

test("resolveInitialModelParameters maps allowlisted video and image ?model= values", () => {
  assert.deepEqual(resolveInitialModelParameters("video", "happywan"), {
    model: "HappyWan",
    resolution: "480P",
    duration: 2,
  });
  assert.deepEqual(resolveInitialModelParameters("video", "HappyWan"), {
    model: "HappyWan",
    resolution: "480P",
    duration: 2,
  });
  assert.deepEqual(resolveInitialModelParameters("video", "happy-wan"), {
    model: "HappyWan",
    resolution: "480P",
    duration: 2,
  });

  assert.deepEqual(resolveInitialModelParameters("image", "nano-banana-3"), {
    model: "nano-banana-3",
  });
  assert.deepEqual(resolveInitialModelParameters("image", "nanobanana3"), {
    model: "nano-banana-3",
  });
  assert.deepEqual(resolveInitialModelParameters("image", "kling-image-4-0"), {
    model: "kling-image-4-0",
  });
});

test("resolveInitialModelParameters rejects retired and unknown ?model= values", () => {
  assert.equal(resolveInitialModelParameters("video", "wan30"), undefined);
  assert.equal(resolveInitialModelParameters("video", "seedance2mini"), undefined);
  assert.equal(resolveInitialModelParameters("image", "nano-banana-2-1"), undefined);
  assert.equal(resolveInitialModelParameters("video", "invalid"), undefined);
  assert.equal(resolveInitialModelParameters("video", ""), undefined);
  assert.equal(resolveInitialModelParameters("video", undefined), undefined);
});

test("landingCampaign preserves campaign attribution alongside ?model=happywan", () => {
  const tw = new URL("https://www.flownana.com/zh-TW/video?model=happywan&gad_campaignid=24616214861");
  const jp = new URL("https://www.flownana.com/ja/video?model=happywan&gad_campaignid=24616246481");
  assert.equal(landingCampaign(tw), "24616214861");
  assert.equal(landingCampaign(jp), "24616246481");
});
