export type VideoModelOptionId = string;

type VideoModelFamily =
  | "kling"
  | "veo"
  | "happyhorse"
  | "grok"
  | "minimax"
  | "seedance"
  | "gemini"
  | "wan"
  | "happywan";
export type VideoProvider = "kie" | "volcengine";
export type VideoAspectRatio =
  | "Auto"
  | "16:9"
  | "9:16"
  | "1:1"
  | "4:3"
  | "3:4"
  | "21:9"
  | "3:2"
  | "2:3";
export type VideoResolutionOption = "Auto" | "480P" | "720P" | "1080P" | "2K" | "4K";
export type VideoSoundOption = "Auto" | "On" | "Off";
export const KIE_VIDEO_CREDIT_MULTIPLIER = 0.2;

export type VideoModelOption = {
  id: VideoModelOptionId;
  label: string;
  family: VideoModelFamily;
  provider: VideoProvider;
  providerModel: string;
  imageToVideoProviderModel?: string;
  requiresImageInput?: boolean;
  resolution: "480P" | "720P" | "1080P" | "2K" | "4K" | "/";
  duration: number;
  hasAudio?: boolean;
  audioConfigurable?: boolean;
  aspectRatios?: VideoAspectRatio[];
  credits: number;
};

export function getVideoModelName(option: VideoModelOption): string {
  if (option.family === "seedance") return option.providerModel === "bytedance/seedance-2-5-flash" ? "Seedance 2.5 Flash" : "Seedance 2.0 Mini";
  if (option.family === "gemini") return option.providerModel === "google/gemini-omni-flash-1-2" ? "Gemini Omni 1.2 Flash" : option.providerModel === "google/gemini-omni-flash-1-1" ? "Gemini Omni 1.1 Flash" : "Gemini Omni Video";
  if (option.family === "wan") return "Wan 3.0 Video";
  if (option.family === "happywan") return "HappyWan";
  if (option.providerModel.startsWith("happyhorse-1-1/")) return "HappyHorse 1.1";
  if (option.family === "grok") return "Grok Imagine Video 1.5";
  if (option.family === "minimax") return "MiniMax H3 (Hailuo-03)";
  return option.label.split(" · ")[0] || option.label;
}

const platformVideoCredits = (
  apiCreditsPerSecond: number,
  duration: VideoModelOption["duration"]
) => Math.round(apiCreditsPerSecond * duration * KIE_VIDEO_CREDIT_MULTIPLIER);

const platformVideoTaskCredits = (apiCredits: number) =>
  Math.round(apiCredits * KIE_VIDEO_CREDIT_MULTIPLIER);

const HAPPYHORSE_DURATIONS = Array.from({ length: 13 }, (_, index) => index + 3);
const GROK_DURATIONS = Array.from({ length: 15 }, (_, index) => index + 1);
const MINIMAX_H3_DURATIONS = Array.from({ length: 12 }, (_, index) => index + 4);
const SEEDANCE_MINI_DURATIONS = Array.from({ length: 12 }, (_, index) => index + 4);
const SEEDANCE_25_FLASH_DURATIONS = Array.from({ length: 27 }, (_, index) => index + 4);
const GEMINI_OMNI_DURATIONS = [4, 6, 8, 10];
const GEMINI_OMNI_12_DURATIONS = Array.from({ length: 13 }, (_, index) => index + 3);
const WAN_30_DURATIONS = Array.from({ length: 29 }, (_, index) => index + 2);
const HAPPYWAN_DURATIONS = Array.from({ length: 44 }, (_, index) => index + 2);
export const DEFAULT_VIDEO_ASPECT_RATIOS: VideoAspectRatio[] = ["Auto", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
export const DEFAULT_VIDEO_RESOLUTIONS: VideoResolutionOption[] = ["480P", "720P", "1080P", "4K"];
export function videoFollowsInputRatio(modelName: string, imageCount: number) {
  return imageCount > 0 && ["MiniMax H3 (Hailuo-03)", "MiniMax H3", "HappyHorse 1.1", "Grok Imagine Video 1.5"].includes(modelName);
}
export const DEFAULT_VIDEO_SOUND_OPTIONS: VideoSoundOption[] = ["Auto", "On", "Off"];

function unique<T>(items: T[]) {
  return Array.from(new Set(items));
}

export function formatVideoResolution(
  resolution: VideoModelOption["resolution"]
): VideoResolutionOption {
  return resolution === "/" ? "Auto" : resolution;
}

export function getDisplayAspectRatios(options: VideoModelOption[]): VideoAspectRatio[] {
  const supported = unique(
    options.flatMap((option) => option.aspectRatios || DEFAULT_VIDEO_ASPECT_RATIOS)
  );
  return DEFAULT_VIDEO_ASPECT_RATIOS.filter((ratio) => supported.includes(ratio));
}

export function getDisplayResolutions(options: VideoModelOption[]): VideoResolutionOption[] {
  const supported = unique(options.map((option) => formatVideoResolution(option.resolution)));
  return DEFAULT_VIDEO_RESOLUTIONS.filter((resolution) => supported.includes(resolution));
}

export function getDisplaySoundOptions(options: VideoModelOption[]): VideoSoundOption[] {
  if (options.length > 0 && options.every((option) => option.audioConfigurable)) {
    return ["On", "Off"];
  }
  const supportsAudioOn = options.some((option) => option.hasAudio);
  const supportsAudioOff = options.some((option) => !option.hasAudio || option.audioConfigurable);

  if (supportsAudioOn && supportsAudioOff) {
    return DEFAULT_VIDEO_SOUND_OPTIONS;
  }
  if (supportsAudioOn) {
    return ["On"];
  }
  return [];
}

function createHappyHorse11Options(): VideoModelOption[] {
  const priceByResolution: Partial<Record<VideoModelOption["resolution"], number>> = {
    "720P": 22,
    "1080P": 34,
  };

  return Object.entries(priceByResolution).flatMap(
    ([resolution, apiCreditsPerSecond]) =>
      HAPPYHORSE_DURATIONS.map((duration) => ({
        id: `happyhorse11_${resolution.toLowerCase().replace("p", "")}_${duration}`,
        label: `HappyHorse 1.1 · ${resolution} · ${duration}s`,
        family: "happyhorse",
        provider: "kie",
        providerModel: "happyhorse-1-1/text-to-video",
        imageToVideoProviderModel: "happyhorse-1-1/image-to-video",
        resolution: resolution as VideoModelOption["resolution"],
        duration,
        aspectRatios: DEFAULT_VIDEO_ASPECT_RATIOS,
        credits: platformVideoCredits(apiCreditsPerSecond, duration),
      }))
  );
}

function createGrokImagineVideo15Options(): VideoModelOption[] {
  const priceByResolution: Partial<Record<VideoModelOption["resolution"], number>> = {
    "480P": 2.4,
    "720P": 4.5,
  };

  return Object.entries(priceByResolution).flatMap(
    ([resolution, apiCreditsPerSecond]) =>
      GROK_DURATIONS.map((duration) => ({
        id: `grok15_${resolution.toLowerCase().replace("p", "")}_${duration}`,
        label: `Grok Imagine Video 1.5 · ${resolution} · ${duration}s`,
        family: "grok",
        provider: "kie",
        providerModel: "grok-imagine-video-1-5-preview",
        imageToVideoProviderModel: "grok-imagine-video-1-5-preview",
        requiresImageInput: true,
        hasAudio: true,
        audioConfigurable: true,
        resolution: resolution as VideoModelOption["resolution"],
        duration,
        aspectRatios: ["Auto"],
        credits: Math.max(1, platformVideoCredits(apiCreditsPerSecond, duration)),
      }))
  );
}

function createMiniMaxH3Options(): VideoModelOption[] {
  const priceByResolution: Partial<Record<VideoModelOption["resolution"], number>> = {
    "720P": 8,
    "2K": 13,
  };

  return Object.entries(priceByResolution).flatMap(
    ([resolution, apiCreditsPerSecond]) =>
      MINIMAX_H3_DURATIONS.map((duration) => ({
        id: `minimaxh3_${resolution.toLowerCase().replace("p", "")}_${duration}`,
        label: `MiniMax H3 (Hailuo-03) · ${resolution} · ${duration}s`,
        family: "minimax",
        provider: "kie",
        providerModel: "minimax-h3/text-to-video",
        imageToVideoProviderModel: "minimax-h3/image-to-video",
        // Native stereo audio; this provider route has no mute parameter.
        hasAudio: true,
        resolution: resolution as VideoModelOption["resolution"],
        duration,
        aspectRatios: DEFAULT_VIDEO_ASPECT_RATIOS.filter(ratio => ratio !== "Auto"),
        credits: platformVideoCredits(apiCreditsPerSecond, duration),
      }))
  );
}

function createSeedanceMiniOptions(): VideoModelOption[] {
  // Official no-video rates. Reference-video pricing uses verified input duration below.
  const apiCreditsPerSecond: Record<"480P" | "720P", number> = {
    "480P": 3.8,
    "720P": 8.2,
  };

  return (["480P", "720P"] as const).flatMap((resolution) =>
    SEEDANCE_MINI_DURATIONS.map((duration) => ({
      id: `seedance2mini_${resolution.toLowerCase().replace("p", "")}_${duration}`,
      label: `Seedance 2.0 Mini · ${resolution} · ${duration}s`,
      family: "seedance" as const,
      provider: "kie" as const,
      providerModel: "bytedance/seedance-2-mini",
      resolution,
      duration,
      hasAudio: true,
      audioConfigurable: true,
      aspectRatios: DEFAULT_VIDEO_ASPECT_RATIOS,
      credits: platformVideoCredits(apiCreditsPerSecond[resolution], duration),
    }))
  );
}

function createSeedance25FlashOptions(): VideoModelOption[] {
  // KIE model page screenshot verified 2026-12-09: 480P 18.5, 720P 41 credits/s (no video).
  const apiCreditsPerSecond: Record<"480P" | "720P", number> = {
    "480P": 18.5,
    "720P": 41,
  };

  return (["480P", "720P"] as const).flatMap((resolution) =>
    SEEDANCE_25_FLASH_DURATIONS.map((duration) => ({
      id: `seedance25flash_${resolution.toLowerCase().replace("p", "")}_${duration}`,
      label: `Seedance 2.5 Flash · ${resolution} · ${duration}s`,
      family: "seedance" as const,
      provider: "kie" as const,
      providerModel: "bytedance/seedance-2-5-flash",
      resolution,
      duration,
      hasAudio: true,
      audioConfigurable: true,
      aspectRatios: DEFAULT_VIDEO_ASPECT_RATIOS,
      credits: platformVideoCredits(apiCreditsPerSecond[resolution], duration),
    }))
  );
}

function createGeminiOmniVideoOptions(): VideoModelOption[] {
  // KIE bills text/image-reference tasks at a flat rate by duration and resolution.
  const apiCreditsByResolutionAndDuration: Record<
    "720P" | "1080P" | "4K",
    Record<number, number>
  > = {
    "720P": { 4: 63, 6: 84, 8: 105, 10: 126 },
    "1080P": { 4: 63, 6: 84, 8: 105, 10: 126 },
    "4K": { 4: 147, 6: 168, 8: 189, 10: 210 },
  };

  return (["720P", "1080P", "4K"] as const).flatMap((resolution) =>
    GEMINI_OMNI_DURATIONS.map((duration) => ({
      id: `geminiomni11_${resolution.toLowerCase().replace("p", "")}_${duration}`,
      label: `Gemini Omni 1.1 Flash · ${resolution} · ${duration}s`,
      family: "gemini" as const,
      provider: "kie" as const,
      providerModel: "google/gemini-omni-flash-1-1",
      resolution,
      duration,
      hasAudio: true,
      aspectRatios: ["16:9", "9:16"] as VideoAspectRatio[],
      credits: platformVideoTaskCredits(
        apiCreditsByResolutionAndDuration[resolution][duration]
      ),
    }))
  );
}

function createGeminiOmni12VideoOptions(): VideoModelOption[] {
  // KIE model page screenshot verified 2026-12-09: 720P 9, 1080P 10, 4K 22 credits/s.
  const apiCreditsPerSecond: Record<"720P" | "1080P" | "4K", number> = {
    "720P": 9,
    "1080P": 10,
    "4K": 22,
  };

  return (["720P", "1080P", "4K"] as const).flatMap((resolution) =>
    GEMINI_OMNI_12_DURATIONS.map((duration) => ({
      id: `geminiomni12_${resolution.toLowerCase().replace("p", "")}_${duration}`,
      label: `Gemini Omni 1.2 Flash · ${resolution} · ${duration}s`,
      family: "gemini" as const,
      provider: "kie" as const,
      providerModel: "google/gemini-omni-flash-1-2",
      resolution,
      duration,
      hasAudio: true,
      aspectRatios: ["Auto", "16:9", "9:16"] as VideoAspectRatio[],
      credits: platformVideoCredits(apiCreditsPerSecond[resolution], duration),
    }))
  );
}

function createWan30VideoOptions(): VideoModelOption[] {
  const apiCreditsPerSecond: Record<"480P" | "720P" | "1080P", number> = {
    "480P": 8,
    "720P": 16,
    "1080P": 32,
  };

  return (["480P", "720P", "1080P"] as const).flatMap((resolution) =>
    WAN_30_DURATIONS.map((duration) => ({
      id: `wan30_${resolution.toLowerCase().replace("p", "")}_${duration}`,
      label: `Wan 3.0 Video · ${resolution} · ${duration}s`,
      family: "wan" as const,
      provider: "kie" as const,
      providerModel: "wan/3-0-video",
      resolution,
      duration,
      hasAudio: true,
      audioConfigurable: true,
      aspectRatios: ["Auto", "16:9", "9:16", "1:1", "4:3", "3:4"] as VideoAspectRatio[],
      credits: platformVideoCredits(apiCreditsPerSecond[resolution], duration),
    }))
  );
}

function createHappyWanVideoOptions(): VideoModelOption[] {
  // KIE model page screenshot verified 2026-12-09: 480P 10, 720P 20, 1080P 40 credits/s.
  const apiCreditsPerSecond: Record<"480P" | "720P" | "1080P", number> = {
    "480P": 10,
    "720P": 20,
    "1080P": 40,
  };

  return (["480P", "720P", "1080P"] as const).flatMap((resolution) =>
    HAPPYWAN_DURATIONS.map((duration) => ({
      id: `happywan_${resolution.toLowerCase().replace("p", "")}_${duration}`,
      label: `HappyWan · ${resolution} · ${duration}s`,
      family: "happywan" as const,
      provider: "kie" as const,
      providerModel: "happywan/video",
      resolution,
      duration,
      hasAudio: true,
      audioConfigurable: true,
      aspectRatios: DEFAULT_VIDEO_ASPECT_RATIOS,
      credits: platformVideoCredits(apiCreditsPerSecond[resolution], duration),
    }))
  );
}

function createKling40Options(): VideoModelOption[] {
  return (["720P", "1080P"] as const).flatMap(resolution =>
    Array.from({ length: 28 }, (_, index) => {
      const duration = index + 3;
      return {
        id: `kling40_${resolution === "720P" ? "720" : "1080"}_${duration}`,
        label: `Kling 4.0 · ${resolution} · ${duration}s`,
        family: "kling" as const, provider: "kie" as const,
        providerModel: "kling-4.0/reference-to-video",
        resolution, duration, hasAudio: true,
        aspectRatios: ["Auto", "21:9", "16:9", "1:1", "9:16"] as VideoAspectRatio[],
        credits: platformVideoCredits(resolution === "720P" ? 28.5 : 42.5, duration),
      };
    })
  );
}

function createKling40FlashOptions(): VideoModelOption[] {
  // KIE model page screenshot verified 2026-12-09: 720P 17 credits/s (no video).
  return Array.from({ length: 18 }, (_, index) => {
    const duration = index + 3;
    return {
      id: `kling40flash_720_${duration}`,
      label: `Kling 4.0 Flash · 720P · ${duration}s`,
      family: "kling" as const,
      provider: "kie" as const,
      providerModel: "kling-4.0/flash-reference-to-video",
      resolution: "720P" as const,
      duration,
      hasAudio: true,
      aspectRatios: DEFAULT_VIDEO_ASPECT_RATIOS,
      credits: platformVideoCredits(17, duration),
    };
  });
}

export const VIDEO_MODEL_OPTIONS: VideoModelOption[] = [
  ...createSeedance25FlashOptions(),
  ...createGeminiOmni12VideoOptions(),
  ...createHappyWanVideoOptions(),
  ...createMiniMaxH3Options().filter(option => option.resolution === "720P"),
  ...createGrokImagineVideo15Options(),
  ...createKling40Options(),
  ...createKling40FlashOptions(),
];

// Retired options exist solely for paid-task polling and historical parameter display.
export const LEGACY_VIDEO_MODEL_OPTIONS: VideoModelOption[] = [
  ...createSeedanceMiniOptions(),
  ...createGeminiOmniVideoOptions(),
  ...createWan30VideoOptions(),
  ...createHappyHorse11Options(),
  ...createMiniMaxH3Options().filter(option => option.resolution === "2K").map(option => ({ ...option,
    credits: platformVideoCredits(29, option.duration),
  })),
  ...createGeminiOmniVideoOptions().map(option => ({ ...option,
    id: option.id.replace("geminiomni11_", "geminiomni_"),
    label: option.label.replace("Gemini Omni 1.1 Flash", "Gemini Omni Video"),
    providerModel: "gemini-omni-video",
    credits: platformVideoTaskCredits((option.resolution === "4K"
      ? { 4: 210, 6: 240, 8: 270, 10: 300 }
      : { 4: 90, 6: 120, 8: 150, 10: 180 })[option.duration as 4 | 6 | 8 | 10]),
  })),
];
export const AVAILABLE_VIDEO_MODEL_IDS = new Set(VIDEO_MODEL_OPTIONS.map(option => option.id));
export function canonicalVideoModelName(name: string) {
  return name === "MiniMax H3" ? "MiniMax H3 (Hailuo-03)" : name;
}

export const VIDEO_MODEL_OPTION_MAP: Record<VideoModelOptionId, VideoModelOption> =
  [...LEGACY_VIDEO_MODEL_OPTIONS, ...VIDEO_MODEL_OPTIONS].reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<VideoModelOptionId, VideoModelOption>);

export type ImageResolutionKey = "1K" | "2K" | "4K";
export type ImageModelOptionId = "gpt-image-2-6-flare" | "gpt-image-2-6-sunburst" | "gpt-image-2-5-flare" | "gpt-image-2-5-sunburst" | "gpt-image-2" | "nano-banana-2" | "qwen-image-3-pro" | "grok-imagine-image-2-0" | "seedream-5-pro" | "nano-banana-2-1" | "nano-banana-3" | "kling-image-4-0";

export type ImageModelOption = {
  id: ImageModelOptionId;
  label: string;
  textToImageModel: string;
  imageToImageModel: string;
  credits: Partial<Record<ImageResolutionKey, number>>;
  resolutions?: ImageResolutionKey[];
  // An empty resolution list means the provider has no resolution control.
  flatCredits?: number;
  imageToImagePricing?: {
    kieCredits: Partial<Record<ImageResolutionKey, number>>;
    extraInputKieCredits: number;
    freeInputs: number;
    maxInputs: number;
  };
};

const ALL_IMAGE_MODEL_OPTIONS: ImageModelOption[] = [
  {
    id: "gpt-image-2",
    label: "GPT Image 2",
    textToImageModel: "gpt-image-2-text-to-image",
    imageToImageModel: "gpt-image-2-image-to-image",
    credits: {
      "1K": 2,
      "2K": 3,
      "4K": 5,
    },
  },
  {
    id: "nano-banana-2",
    label: "Nano Banana 2",
    textToImageModel: "nano-banana-2",
    imageToImageModel: "nano-banana-2",
    credits: {
      "1K": 2,
      "2K": 4,
      "4K": 5,
    },
  },
  {
    id: "qwen-image-3-pro",
    label: "Qwen Image 3.0 Pro",
    textToImageModel: "qwen3/pro-text-to-image",
    imageToImageModel: "qwen3/pro-image-to-image",
    resolutions: ["1K", "2K"],
    credits: {
      "1K": Math.round(6.4 * 0.3),
      "2K": Math.round(12 * 0.3),
    },
  },
  {
    id: "grok-imagine-image-2-0",
    label: "Grok Imagine Image 2.0",
    textToImageModel: "grok-imagine-image-2-0/text-to-image",
    imageToImageModel: "grok-imagine-image-2-0/image-edit",
    // Kie pricing page: both modes cost 4 credits/image (verified 2026-09-05).
    flatCredits: Math.round(4 * 0.3),
    resolutions: [],
    credits: {},
  },
  {
    id: "seedream-5-pro",
    label: "Seedream 5.0 Pro",
    textToImageModel: "seedream/5-pro-text-to-image",
    imageToImageModel: "seedream/5-pro-image-to-image",
    resolutions: ["1K", "2K"],
    // Kie pricing page verified 2026-09-07: text/edit 7/14, first input free.
    imageToImagePricing: {
      kieCredits: { "1K": 7, "2K": 14 },
      extraInputKieCredits: 0.5,
      freeInputs: 1,
      maxInputs: 10,
    },
    credits: { "1K": Math.round(7 * 0.3), "2K": Math.round(14 * 0.3) },
  },
  {
    id: "gpt-image-2-5-flare",
    label: "GPT Image 2.5 Flare",
    textToImageModel: "gpt-image-2-5-flare-text-to-image",
    imageToImageModel: "gpt-image-2-5-flare-image-to-image",
    resolutions: ["1K", "2K", "4K"],
    credits: { "1K": 2, "2K": 3, "4K": 5 },
  },
  {
    id: "gpt-image-2-5-sunburst",
    label: "GPT Image 2.5 Sunburst",
    textToImageModel: "gpt-image-2-5-sunburst-text-to-image",
    imageToImageModel: "gpt-image-2-5-sunburst-image-to-image",
    resolutions: ["1K", "2K", "4K"],
    credits: { "1K": 2, "2K": 3, "4K": 5 },
  },
  {
    id: "nano-banana-2-1",
    label: "Nano Banana 2.1",
    textToImageModel: "nano-banana-2-1",
    imageToImageModel: "nano-banana-2-1",
    resolutions: ["1K", "2K", "4K"],
    credits: { "1K": 1, "2K": 2, "4K": 3 },
  },
];

export const DEFAULT_IMAGE_MODEL_ID: ImageModelOptionId = "nano-banana-3";
export const IMAGE_MODEL_OPTIONS: ImageModelOption[] = [
  { id: "nano-banana-3", label: "Nano Banana 3",
    textToImageModel: "nano-banana-3", imageToImageModel: "nano-banana-3",
    resolutions: ["1K", "2K", "4K"], credits: { "1K": 1, "2K": 2, "4K": 3 } },
  ...ALL_IMAGE_MODEL_OPTIONS.filter(option => option.id === "grok-imagine-image-2-0"),
  ...(["flare", "sunburst"] as const).map(version => ({
    id: `gpt-image-2-6-${version}` as ImageModelOptionId,
    label: `GPT Image 2.6 ${version === "flare" ? "Flare" : "Sunburst"}`,
    textToImageModel: `gpt-image-2-6/${version}-text-to-image`,
    imageToImageModel: `gpt-image-2-6/${version}-image-to-image`,
    resolutions: ["1K", "2K", "4K"] as ImageResolutionKey[],
    // User approved retaining 2.5 prices on 2026-11-06; upstream is token-billed.
    credits: { "1K": 2, "2K": 3, "4K": 5 },
  })),
  {
    id: "kling-image-4-0",
    label: "Kling Image 4.0",
    textToImageModel: "kling-4-0/image",
    imageToImageModel: "kling-4-0/image",
    resolutions: ["2K", "4K"],
    // KIE model page screenshot verified 2026-12-09: 2K 11.3, 4K 17, +0.5 per reference image.
    imageToImagePricing: {
      kieCredits: { "2K": 11.3, "4K": 17 },
      extraInputKieCredits: 0.5,
      freeInputs: 0,
      maxInputs: 10,
    },
    credits: { "2K": Math.round(11.3 * 0.3), "4K": Math.round(17 * 0.3) },
  },
];
export const AVAILABLE_IMAGE_MODEL_IDS = new Set<string>(IMAGE_MODEL_OPTIONS.map(option => option.id));
export function findAvailableImageModel(value: string) {
  const canonical = value.replace("GPT-Image-2.6", "GPT Image 2.6");
  return IMAGE_MODEL_OPTIONS.find(option => option.id === value || option.label === canonical);
}

export const IMAGE_MODEL_OPTION_MAP: Record<ImageModelOptionId, ImageModelOption> =
  [...ALL_IMAGE_MODEL_OPTIONS, ...IMAGE_MODEL_OPTIONS].reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<ImageModelOptionId, ImageModelOption>);

export const IMAGE_RESOLUTION_CREDITS: Record<ImageResolutionKey, number> = {
  "1K": 1,
  "2K": 2,
  "4K": 3,
};

export function getImageGenerationCredits(
  modelId: string | undefined,
  resolution: ImageResolutionKey,
  inputCount = 0
) {
  if (!modelId || !AVAILABLE_IMAGE_MODEL_IDS.has(modelId)) return undefined;
  const option = IMAGE_MODEL_OPTION_MAP[modelId as ImageModelOptionId];
  if (!Number.isInteger(inputCount) || inputCount < 0) return undefined;
  if (inputCount > 0 && option.imageToImagePricing) {
    const pricing = option.imageToImagePricing;
    const base = pricing.kieCredits[resolution];
    if (base === undefined || inputCount > pricing.maxInputs) return undefined;
    return Math.round((base + Math.max(0, inputCount - pricing.freeInputs) * pricing.extraInputKieCredits) * 0.3);
  }
  return option.resolutions?.length === 0 ? option.flatCredits : option.credits[resolution];
}

/** Shared quote calculation. Durations must be inspected by the server before charging. */
export function getVideoGenerationCredits(option: VideoModelOption, inputs: Array<{ kind: string; durationSeconds?: number }> = []): number | undefined {
  if (!AVAILABLE_VIDEO_MODEL_IDS.has(option.id)) return undefined;
  const videos = inputs.filter(input => input.kind === "video");
  if (!videos.length) return Number.isSafeInteger(option.credits) && option.credits > 0 ? option.credits : undefined;
  if (videos.some(input => input.durationSeconds == null || !Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0)) return undefined;
  const inputDuration = videos.reduce((sum, input) => sum + input.durationSeconds!, 0);
  if (option.providerModel === "kling-4.0/reference-to-video") {
    if (videos.length > 5 || videos.some(input => input.durationSeconds! < 2 || input.durationSeconds! > 30) || inputDuration > 30) return undefined;
    const rate = option.resolution === "720P" ? 17 : option.resolution === "1080P" ? 25.5 : undefined;
    return rate == null ? undefined : platformVideoCredits(rate, option.duration + Math.max(inputDuration, option.duration));
  }
  if (option.providerModel === "kling-4.0/flash-reference-to-video") {
    if (videos.length > 5 || videos.some(input => input.durationSeconds! < 2 || input.durationSeconds! > 20) || inputDuration > 20) return undefined;
    return option.resolution === "720P" ? platformVideoCredits(11.3, option.duration + Math.max(inputDuration, option.duration)) : undefined;
  }
  if (option.family === "seedance") {
    const rate = option.providerModel === "bytedance/seedance-2-5-flash"
      ? (option.resolution === "480P" ? 11.5 : option.resolution === "720P" ? 25.5 : undefined)
      : (option.resolution === "480P" ? 2.4 : option.resolution === "720P" ? 5 : undefined);
    return rate == null ? undefined : platformVideoCredits(rate, option.duration + inputDuration);
  }
  if (option.family === "happywan") {
    const rate = { "480P": 10, "720P": 20, "1080P": 40 }[option.resolution as "480P" | "720P" | "1080P"];
    return rate == null || option.duration + inputDuration > 90 ? undefined : platformVideoCredits(rate, option.duration + inputDuration);
  }
  if (option.family === "wan") {
    const rate = { "480P": 8, "720P": 16, "1080P": 32 }[option.resolution as "480P" | "720P" | "1080P"];
    return rate == null || option.duration + inputDuration > 30 ? undefined : platformVideoCredits(rate, option.duration + inputDuration);
  }
  return undefined;
}

function normalizeModelQueryToken(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, "");
}

/** Resolve an allowlisted `?model=` query parameter into initial composer parameters. */
export function resolveInitialModelParameters(
  type: "image" | "video",
  rawModel?: string
): { model: string; resolution?: string; duration?: number } | undefined {
  if (typeof rawModel !== "string") return undefined;
  const token = normalizeModelQueryToken(rawModel);
  if (!token) return undefined;

  if (type === "image") {
    const matched = IMAGE_MODEL_OPTIONS.find(
      (option) =>
        normalizeModelQueryToken(option.id) === token ||
        normalizeModelQueryToken(option.label) === token
    );
    return matched ? { model: matched.id } : undefined;
  }

  const matched = VIDEO_MODEL_OPTIONS.find(
    (option) =>
      normalizeModelQueryToken(getVideoModelName(option)) === token ||
      normalizeModelQueryToken(option.family) === token ||
      normalizeModelQueryToken(option.id) === token
  );
  if (!matched) return undefined;
  return {
    model: getVideoModelName(matched),
    resolution: formatVideoResolution(matched.resolution),
    duration: matched.duration,
  };
}
