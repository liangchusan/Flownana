import assert from "node:assert/strict";
import test from "node:test";
import { createSourceLoader } from "./helpers/load-source.ts";
import { getImageGenerationCredits } from "../lib/generation-pricing.ts";
import { getImageInputCapabilities } from "../lib/generation-input-capabilities.ts";
import { getImageAspectRatios, imageReferencePromptIssue, isSupportedImageInputType } from "../lib/image-model-capabilities.ts";

const load = createSourceLoader({});
const { buildKieImageRequest } = load<typeof import("../lib/kie-image-request")>("lib/kie-image-request.ts");
const { buildQuote, modelCatalog, validateInputMetadata } = load<typeof import("../lib/agent/contract")>("lib/agent/contract.ts");
const image = { kind: "image" as const, url: "https://media.test/image.png", contentType: "image/png", sizeBytes: 1024, role: "reference" as const };
const proposal = { type: "image", prompt: "A studio portrait", summary: "Studio portrait", exactText: [] };

test("Kling Image 4.0 prices every reference count for 2K and 4K using the approved formula", () => {
  const expected2K = [3, 4, 4, 4, 4, 4, 4, 4, 5, 5, 5];
  const expected4K = [5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 7];
  for (let count = 0; count <= 10; count++) {
    assert.equal(getImageGenerationCredits("kling-image-4-0", "2K", count), expected2K[count], `2K refs=${count}`);
    assert.equal(getImageGenerationCredits("kling-image-4-0", "4K", count), expected4K[count], `4K refs=${count}`);
  }
  assert.equal(getImageGenerationCredits("kling-image-4-0", "1K", 0), undefined);
  assert.equal(getImageGenerationCredits("kling-image-4-0", "8K" as never, 0), undefined);
  assert.equal(getImageGenerationCredits("kling-image-4-0", "2K", 11), undefined);
});

test("Kling Image 4.0 sends lowercase resolution, default mode, count 1, and JPEG/PNG-only capabilities", () => {
  const caps = getImageInputCapabilities("kling-image-4-0");
  assert.equal(caps.maxImages, 10);
  assert.equal(caps.maxImageBytes, 20 * 1024 * 1024);
  assert.equal(caps.numberedReferences, true);
  assert.deepEqual(caps.imageRoles, Array.from({ length: 10 }, (_, i) => `@image_${i + 1}`));
  assert.equal(isSupportedImageInputType("kling-image-4-0", "image/jpeg"), true);
  assert.equal(isSupportedImageInputType("kling-image-4-0", "image/png"), true);
  assert.equal(isSupportedImageInputType("kling-image-4-0", "image/webp"), false);
  assert.deepEqual(getImageAspectRatios("kling-image-4-0", "2K", 0), ["auto", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"]);

  const textReq = buildKieImageRequest({ modelId: "kling-image-4-0", prompt: "A red apple", aspectRatio: "auto", resolution: "4K" });
  assert.deepEqual(textReq, { model: "kling-4-0/image", input: { prompt: "A red apple", mode: "default", resolution: "4k", aspect_ratio: "auto", count: 1 } });
  assert.equal("image_urls" in textReq.input, false);
  assert.equal("output_format" in textReq.input, false);
  assert.equal("elements" in textReq.input, false);

  const refs = ["https://example.test/1.png", "https://example.test/2.jpg"];
  const editReq = buildKieImageRequest({ modelId: "kling-image-4-0", prompt: "Place @image_1 beside @image_2", aspectRatio: "21:9", resolution: "2K", inputUrls: refs });
  assert.deepEqual(editReq, { model: "kling-4-0/image", input: { prompt: "Place @image_1 beside @image_2", mode: "default", resolution: "2k", aspect_ratio: "21:9", count: 1, image_urls: refs } });
});

test("Kling Image 4.0 validates @image_N references and rejects undeclared mentions", () => {
  for (const prompt of ["A red apple", "Combine @image_1 and @image_2.", "@image_1里的花瓶"]) {
    assert.equal(imageReferencePromptIssue("kling-image-4-0", prompt, 2), undefined, prompt);
  }
  for (const prompt of ["@image_3", "@image_1_extra", "@Hero", "@video_1", "contact@example.com"]) {
    assert.ok(imageReferencePromptIssue("kling-image-4-0", prompt, 2), prompt);
  }
  assert.equal(imageReferencePromptIssue("nano-banana-3", "contact@example.com", 0), undefined);
});

test("Agent catalog and quotes support Kling Image 4.0 default 2K, reference add-on pricing, WebP rejection and @image_N checks", () => {
  const entry = modelCatalog().images.find(model => model.id === "kling-image-4-0");
  assert.ok(entry);
  assert.equal(entry.name, "Kling Image 4.0");
  assert.deepEqual(entry.resolutions, ["2K", "4K"]);
  assert.equal(entry.maxImages, 10);
  assert.equal(entry.numberedReferences, true);

  const defaultQuote = buildQuote({ ...proposal, model: "Kling Image 4.0" }, [], { userText: "" });
  assert.equal(defaultQuote.modelId, "kling-image-4-0");
  assert.equal(defaultQuote.resolution, "2K");
  assert.equal(defaultQuote.unitCredits, 3);
  assert.equal(defaultQuote.credits, 12);

  const refQuote = buildQuote({ ...proposal, model: "kling-image-4-0", prompt: "Style @image_1 and @image_10", resolution: "4K", count: 2 }, Array(10).fill(image), { userText: "" });
  assert.equal(refQuote.unitCredits, 7);
  assert.equal(refQuote.credits, 14);

  assert.throws(() => buildQuote({ ...proposal, model: "Kling Image 4.0", resolution: "1K" }, [], { userText: "" }), /resolution/);
  assert.throws(() => buildQuote({ ...proposal, model: "Kling Image 4.0", resolution: "8K" }, [], { userText: "" }), /resolution/);
  assert.throws(() => buildQuote({ ...proposal, model: "Kling Image 4.0", prompt: "Use @image_2" }, [image], { userText: "" }), /@image_N/);
  assert.throws(() => buildQuote({ ...proposal, model: "Kling Image 4.0" }, Array(11).fill(image), { userText: "" }), /references/);
  assert.throws(() => validateInputMetadata(refQuote, [{ type: "image", sizeBytes: 1024, contentType: "image/webp" }]), /unsupported/i);
});
