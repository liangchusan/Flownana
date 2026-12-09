import assert from "node:assert/strict";
import test from "node:test";
import {
  IMAGE_DISPLAY_QUALITY,
  IMAGE_DISPLAY_WIDTHS,
  addMediaRetryParam,
  getOptimizedImageUrl,
  isVercelBlobUrl,
  resolveInitialMediaSource,
} from "../lib/media-retry.ts";

test("recognizes only public Vercel Blob media URLs", () => {
  assert.equal(
    isVercelBlobUrl("https://store.public.blob.vercel-storage.com/generations/image.png"),
    true
  );
  assert.equal(isVercelBlobUrl("https://example.com/image.png"), false);
  assert.equal(isVercelBlobUrl("not-a-url"), false);
});

test("adds a cache-busting retry value without dropping existing query params", () => {
  const retried = addMediaRetryParam(
    "https://store.public.blob.vercel-storage.com/image.png?download=1",
    123
  );
  const parsed = new URL(retried);

  assert.equal(parsed.searchParams.get("download"), "1");
  assert.equal(parsed.searchParams.get("flownana_retry"), "123");
});

test("returns malformed URLs unchanged", () => {
  assert.equal(addMediaRetryParam("not-a-url", 123), "not-a-url");
});

test("rewrites public Vercel Blob URLs to Next.js Image Optimization URLs for display", () => {
  const blobUrl = "https://store.public.blob.vercel-storage.com/generations/user/image/out.png";

  assert.equal(
    getOptimizedImageUrl(blobUrl, IMAGE_DISPLAY_WIDTHS.thumbnail),
    `/_next/image?url=${encodeURIComponent(blobUrl)}&w=384&q=${IMAGE_DISPLAY_QUALITY}`
  );
  assert.equal(
    getOptimizedImageUrl(blobUrl, IMAGE_DISPLAY_WIDTHS.card),
    `/_next/image?url=${encodeURIComponent(blobUrl)}&w=1080&q=${IMAGE_DISPLAY_QUALITY}`
  );
  assert.equal(
    getOptimizedImageUrl(blobUrl, IMAGE_DISPLAY_WIDTHS.preview),
    `/_next/image?url=${encodeURIComponent(blobUrl)}&w=1920&q=${IMAGE_DISPLAY_QUALITY}`
  );
});

test("leaves non-Blob URLs unchanged when optimizing for display", () => {
  for (const url of [
    "https://example.com/image.png",
    "blob:https://www.flownana.com/1234",
    "data:image/png;base64,AAA",
    "not-a-url",
  ]) {
    assert.equal(getOptimizedImageUrl(url, IMAGE_DISPLAY_WIDTHS.card), url);
    assert.deepEqual(resolveInitialMediaSource(url, IMAGE_DISPLAY_WIDTHS.card), {
      src: url,
      usingOptimized: false,
    });
  }
});

test("resolveInitialMediaSource enables optimization only when width is provided for Blob URLs", () => {
  const blobUrl = "https://store.public.blob.vercel-storage.com/generations/user/image/out.png";
  assert.deepEqual(resolveInitialMediaSource(blobUrl), {
    src: blobUrl,
    usingOptimized: false,
  });
  assert.deepEqual(resolveInitialMediaSource(blobUrl, IMAGE_DISPLAY_WIDTHS.card), {
    src: getOptimizedImageUrl(blobUrl, IMAGE_DISPLAY_WIDTHS.card),
    usingOptimized: true,
  });
});
