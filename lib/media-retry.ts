const VERCEL_BLOB_HOST_SUFFIX = ".public.blob.vercel-storage.com";

export const IMAGE_DISPLAY_WIDTHS = {
  thumbnail: 384,
  card: 1080,
  preview: 1920,
} as const;

export type ImageDisplayWidth =
  (typeof IMAGE_DISPLAY_WIDTHS)[keyof typeof IMAGE_DISPLAY_WIDTHS];

export const IMAGE_DISPLAY_QUALITY = 75;

export function isVercelBlobUrl(url: string) {
  try {
    return new URL(url).hostname.endsWith(VERCEL_BLOB_HOST_SUFFIX);
  } catch {
    return false;
  }
}

export function getOptimizedImageUrl(
  url: string,
  width: ImageDisplayWidth,
  quality = IMAGE_DISPLAY_QUALITY
) {
  if (!isVercelBlobUrl(url)) return url;
  return `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=${quality}`;
}

export function resolveInitialMediaSource(
  url: string,
  imageDisplayWidth?: ImageDisplayWidth
): { src: string; usingOptimized: boolean } {
  if (imageDisplayWidth && isVercelBlobUrl(url)) {
    return {
      src: getOptimizedImageUrl(url, imageDisplayWidth),
      usingOptimized: true,
    };
  }
  return { src: url, usingOptimized: false };
}

export function addMediaRetryParam(url: string, retryToken: string | number) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("flownana_retry", String(retryToken));
    return parsed.toString();
  } catch {
    return url;
  }
}
