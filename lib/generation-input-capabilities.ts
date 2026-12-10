import type { ImageModelOptionId } from "./generation-pricing";
import { getImageInputTypes } from "./image-model-capabilities.ts";

export type ComposerAttachmentKind = "image" | "video" | "audio";

export interface GenerationInputCapabilities {
  imageGeometry?: { minSide: number; maxSide: number; minRatio: number; maxRatio: number; exclusive?: boolean };
  requiresOpaqueImages?: boolean;
  videoGeometry?: { minSide: number; maxSide: number; minRatio: number; maxRatio: number; minPixels?: number; maxPixels?: number; minFrameRate?: number; maxFrameRate?: number };
  maxReferences?: number;
  referenceDurationLimits?: boolean;
  videoDuration?: { min: number; max: number; maxTotal: number };
  numberedReferences?: boolean;
  maxImages: number;
  imageContentTypes?: string[];
  videoContentTypes?: string[];
  maxImageBytes: number;
  imageRequired: boolean;
  imageRoles: string[];
  acceptsVideo: boolean;
  acceptsAudio: boolean;
  maxVideos: number;
  maxVideoBytes: number;
  maxAudios: number;
  maxAudioBytes: number;
}

const DEFAULT_MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const QWEN_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const DEFAULT_MAX_AUDIO_BYTES = 15 * 1024 * 1024;

export function getImageInputCapabilities(
  modelId: ImageModelOptionId
): GenerationInputCapabilities {
  if (modelId === "qwen-image-3-pro") {
    return {
      maxImages: 3,
      imageContentTypes: getImageInputTypes(modelId),
      maxImageBytes: QWEN_MAX_IMAGE_BYTES,
      imageRequired: false,
      imageRoles: ["Reference 1", "Reference 2", "Reference 3"],
      acceptsVideo: false,
      acceptsAudio: false,
      maxVideos: 0,
      maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
      maxAudios: 0,
      maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }

  if (modelId === "kling-image-4-0") {
    return {
      maxImages: 10,
      imageContentTypes: getImageInputTypes(modelId),
      maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
      imageRequired: false,
      imageRoles: Array.from({ length: 10 }, (_, i) => `@image_${i + 1}`),
      numberedReferences: true,
      acceptsVideo: false,
      acceptsAudio: false,
      maxVideos: 0,
      maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
      maxAudios: 0,
      maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }

  const maxImages = modelId === "grok-imagine-image-2-0" ? 5 : (modelId === "seedream-5-pro" || modelId === "nano-banana-2-1") ? 10 : modelId === "nano-banana-3" ? 14 : modelId.startsWith("gpt-image-2-5-") || modelId.startsWith("gpt-image-2-6-") ? 16 : 1;
  return {
    maxImages,
    imageContentTypes: getImageInputTypes(modelId),
    maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
    imageRequired: false,
    imageRoles: Array.from({ length: maxImages }, (_, i) => `Reference ${i + 1}`),
    acceptsVideo: false,
    acceptsAudio: false,
    maxVideos: 0,
    maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
    maxAudios: 0,
    maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
  };
}

export function getVideoInputCapabilities(
  modelName: string
): GenerationInputCapabilities {
  if (modelName === "Kling 4.0" || modelName === "Kling 4.0 Flash") {
    return {
      imageContentTypes: ["image/jpeg", "image/png", "image/webp"],
      videoContentTypes: ["video/mp4"],
      imageGeometry: { minSide: 300, maxSide: 8000, minRatio: 0.4, maxRatio: 2.5 },
      maxImages: 10, maxImageBytes: 10 * 1024 * 1024, imageRequired: false,
      imageRoles: Array.from({ length: 10 }, (_, i) => `@image_${i + 1}`),
      acceptsVideo: true, maxVideos: 5, maxVideoBytes: 10 * 1024 * 1024,
      videoDuration: modelName === "Kling 4.0 Flash" ? { min: 2, max: 20, maxTotal: 20 } : { min: 2, max: 30, maxTotal: 30 }, maxReferences: 15,
      numberedReferences: true,
      acceptsAudio: false, maxAudios: 0, maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }
  if (modelName === "Gemini Omni 1.2 Flash") {
    return {
      imageContentTypes: ["image/jpeg", "image/png", "image/webp"],
      maxImages: 6,
      maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
      imageRequired: false,
      imageRoles: Array.from({ length: 6 }, (_, index) => `Reference ${index + 1}`),
      acceptsVideo: false,
      acceptsAudio: false,
      maxVideos: 0,
      maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
      maxAudios: 0,
      maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }
  if (["Gemini Omni Video", "Gemini Omni 1.1 Flash"].includes(modelName)) {
    return {
      imageContentTypes: ["image/jpeg", "image/png", "image/webp"],
      maxImages: 7,
      maxImageBytes: 10 * 1024 * 1024,
      imageRequired: false,
      imageRoles: Array.from({ length: 7 }, (_, index) => `Reference ${index + 1}`),
      acceptsVideo: false,
      acceptsAudio: false,
      maxVideos: 0,
      maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
      maxAudios: 0,
      maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }
  if (modelName === "HappyWan") {
    return {
      imageContentTypes: ["image/jpeg", "image/png", "image/webp"],
      imageGeometry: { minSide: 240, maxSide: 8000, minRatio: 1 / 8, maxRatio: 8 },
      maxImages: 10,
      maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
      imageRequired: false,
      imageRoles: Array.from({ length: 10 }, (_, index) =>
        index === 0 ? "First frame / Reference 1" : index === 1 ? "Last frame / Reference 2" : `Reference ${index + 1}`
      ),
      acceptsVideo: true,
      acceptsAudio: true,
      maxVideos: 1,
      maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
      maxAudios: 1,
      maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }
  if (modelName === "Wan 3.0 Video") {
    return {
      requiresOpaqueImages: true,
      imageContentTypes: ["image/jpeg", "image/png", "image/webp"],
      imageGeometry: { minSide: 240, maxSide: 8000, minRatio: 1 / 8, maxRatio: 8 },
      videoGeometry: { minSide: 240, maxSide: 4096, minRatio: 1 / 8, maxRatio: 8 },
      maxImages: 10,
      maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
      imageRequired: false,
      imageRoles: Array.from({ length: 10 }, (_, index) =>
        index === 0 ? "First frame / Reference 1" : index === 1 ? "Last frame / Reference 2" : `Reference ${index + 1}`
      ),
      acceptsVideo: true,
      acceptsAudio: true,
      // Conservative P0 limits keep total reference duration within KIE's 15s cap.
      maxVideos: 1,
      maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
      maxAudios: 1,
      maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }
  if (modelName === "Seedance 2.0 Mini" || modelName === "Seedance 2.5 Flash") {
    const maxImages = modelName === "Seedance 2.5 Flash" ? 10 : 9;
    return {
      imageContentTypes: ["image/jpeg", "image/png", "image/webp"],
      imageGeometry: { minSide: 300, maxSide: 6000, minRatio: 0.4, maxRatio: 2.5, exclusive: true },
      videoGeometry: { minSide: 300, maxSide: 6000, minRatio: 0.4, maxRatio: 2.5, minPixels: 409600, maxPixels: 927408, minFrameRate: 24, maxFrameRate: 60 },
      maxImages,
      maxImageBytes: 30 * 1024 * 1024,
      imageRequired: false,
      imageRoles: Array.from({ length: maxImages }, (_, index) => `Reference ${index + 1}`),
      acceptsVideo: true,
      acceptsAudio: true,
      maxVideos: 3,
      maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
      maxAudios: 3,
      maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }
  if (["MiniMax H3", "MiniMax H3 (Hailuo-03)"].includes(modelName)) {
    return {
      imageContentTypes: ["image/jpeg", "image/png", "image/webp"],
      imageGeometry: { minSide: 256, maxSide: 5760, minRatio: 0.4, maxRatio: 2.5 },
      maxImages: 2,
      maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
      imageRequired: false,
      imageRoles: ["First frame", "Last frame"],
      acceptsVideo: false,
      acceptsAudio: false,
      maxVideos: 0,
      maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
      maxAudios: 0,
      maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
    };
  }

  return {
      imageContentTypes: ["image/jpeg", "image/png", "image/webp"],
    maxImages: 1,
    maxImageBytes: DEFAULT_MAX_IMAGE_BYTES,
    imageRequired: modelName === "Grok Imagine Video 1.5",
    imageRoles: ["Opening reference"],
    acceptsVideo: false,
    acceptsAudio: false,
    maxVideos: 0,
    maxVideoBytes: DEFAULT_MAX_VIDEO_BYTES,
    maxAudios: 0,
    maxAudioBytes: DEFAULT_MAX_AUDIO_BYTES,
  };
}

export function getAttachmentLimit(
  capabilities: GenerationInputCapabilities,
  kind: ComposerAttachmentKind
) {
  if (kind === "image") return capabilities.maxImages;
  if (kind === "video") return capabilities.maxVideos;
  return capabilities.maxAudios;
}

export function hasTooManyImageInputs(
  capabilities: GenerationInputCapabilities,
  imageCount: number
) {
  return imageCount > capabilities.maxImages;
}

// Unknown legacy metadata is verified by the server before charging.
export function isCompatibleImageMetadata(capabilities: GenerationInputCapabilities, media: { contentType?: string; sizeBytes?: number }) {
  return (media.sizeBytes == null || media.sizeBytes <= capabilities.maxImageBytes) &&
    (!media.contentType || !capabilities.imageContentTypes || capabilities.imageContentTypes.includes(media.contentType.toLowerCase()));
}
