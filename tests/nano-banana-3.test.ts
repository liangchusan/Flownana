import assert from "node:assert/strict";
import test from "node:test";
import { createSourceLoader } from "./helpers/load-source.ts";
import { getImageInputCapabilities } from "../lib/generation-input-capabilities.ts";
import { getImageAspectRatios } from "../lib/image-model-capabilities.ts";

const load = createSourceLoader({});
const { buildQuote, modelCatalog } = load<typeof import("../lib/agent/contract")>("lib/agent/contract.ts");
const image = { kind: "image" as const, url: "https://media.test/image.png", contentType: "image/png", sizeBytes: 1024, role: "reference" as const };
const proposal = { type: "image", prompt: "A coastal town at golden hour", summary: "Coastal map", exactText: [] };

test("Agent catalog and quotes expose Nano Banana 3 and reject retired Nano Banana 2.1", () => {
  const catalog = modelCatalog();
  assert.equal(catalog.images[0].id, "nano-banana-3");
  assert.equal(catalog.images[0].name, "Nano Banana 3");
  assert.equal(catalog.images[0].maxImages, 14);
  assert.deepEqual(catalog.images[0].resolutions, ["1K", "2K", "4K"]);
  assert.deepEqual(catalog.images[0].aspectRatios, ["auto", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"]);
  assert.equal(catalog.images.some(model => model.id === "nano-banana-2-1"), false);

  for (const [resolution, unitCredits] of Object.entries({ "1K": 1, "2K": 2, "4K": 3 })) {
    for (const count of [1, 4]) {
      const quote = buildQuote({ ...proposal, model: "Nano Banana 3", resolution, aspectRatio: "21:9", count }, Array(14).fill(image), { userText: "" });
      assert.equal(quote.modelId, "nano-banana-3");
      assert.equal(quote.model, "Nano Banana 3");
      assert.equal(quote.unitCredits, unitCredits);
      assert.equal(quote.credits, unitCredits * count);
    }
  }

  for (const model of ["nano-banana-2-1", "Nano Banana 2.1"]) {
    assert.throws(() => buildQuote({ ...proposal, model }, [], { userText: "" }), /available/);
  }
  assert.throws(() => buildQuote({ ...proposal, model: "nano-banana-3", resolution: "8K" }, [], { userText: "" }), /resolution/);
  assert.throws(() => buildQuote({ ...proposal, model: "nano-banana-3" }, Array(15).fill(image), { userText: "" }), /references/);
  assert.equal(getImageInputCapabilities("nano-banana-2-1").maxImages, 10);
  assert.deepEqual(getImageAspectRatios("nano-banana-3", "4K", 14), ["auto", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"]);
});

test("already accepted legacy Nano Banana 2.1 outputs continue dispatching their saved provider ID", async () => {
  const calls: string[] = [];
  const worker = createSourceLoader({
    "@/lib/image-generation-provider": { createImageTask: async ({ modelId }: { modelId: string }) => { calls.push(modelId); throw new Error("Stop before external I/O"); } },
    "@/lib/generation-lifecycle": { failGeneration: async () => undefined },
  })<typeof import("../lib/image-templates/worker")>("lib/image-templates/worker.ts");
  await worker.executeTemplateOutput(
    { id: "owner", accountCreatedAt: "2026-01-01T00:00:00Z" },
    { id: "accepted-21", modelOptionId: "nano-banana-2-1", parameters: { agentImageModel: "nano-banana-2-1" }, inputUrls: [], prompt: "Original" } as never
  );
  assert.equal(calls.at(-1), "nano-banana-2-1");
});
