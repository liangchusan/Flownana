import type { GenerationInputCapabilities, ComposerAttachmentKind } from "./generation-input-capabilities.ts";
import { MEDIA_UPLOAD_RULES } from "./media-upload-policy.ts";
import { interpolateMessage, type Translate } from "./locale-format.ts";

export type ReferenceMetadata = { kind: ComposerAttachmentKind; contentType?: string; sizeBytes?: number; durationSeconds?: number; name?: string; width?: number; height?: number; frameRate?: number; codec?: string; hasTransparency?: boolean };
export function referenceLimit(caps: GenerationInputCapabilities, kind: ComposerAttachmentKind) {
  return kind === "image" ? caps.maxImages : kind === "video" ? caps.maxVideos : caps.maxAudios;
}
export function referenceMaxBytes(caps: GenerationInputCapabilities, kind: ComposerAttachmentKind, upload = false) {
  const model = kind === "image" ? caps.maxImageBytes : kind === "video" ? caps.maxVideoBytes : caps.maxAudioBytes;
  return upload ? Math.min(model, MEDIA_UPLOAD_RULES[kind].max) : model;
}
export function referenceIssue(caps: GenerationInputCapabilities, ref: ReferenceMetadata, options: { upload?: boolean; requireMetadata?: boolean } = {}, t: Translate = interpolateMessage) {
  const kind = t(ref.kind);
  if (!referenceLimit(caps, ref.kind)) return t("This model does not support {kind} references.", { kind });
  const allowed = ref.kind === "image" ? caps.imageContentTypes ?? MEDIA_UPLOAD_RULES.image.types : ref.kind === "video" ? caps.videoContentTypes ?? MEDIA_UPLOAD_RULES.video.types : MEDIA_UPLOAD_RULES.audio.types;
  if (ref.contentType && !allowed.includes(ref.contentType.toLowerCase() as never)) return t("Unsupported {kind} format. Choose {formats}.", { kind, formats: allowed.map(type => type.split("/")[1]).join(", ") });
  if (options.upload && ref.contentType && !MEDIA_UPLOAD_RULES[ref.kind].types.includes(ref.contentType as never)) return t("This file format is not supported for upload.");
  const max = referenceMaxBytes(caps, ref.kind, options.upload);
  if (ref.sizeBytes != null && (!Number.isFinite(ref.sizeBytes) || ref.sizeBytes <= 0 || ref.sizeBytes > max)) return t("File is {size} MB. Maximum: {max} MB per {kind}.", { size: (ref.sizeBytes / 1024 ** 2).toFixed(1), max: max / 1024 ** 2, kind });
  if (options.requireMetadata && (!ref.contentType || ref.sizeBytes == null)) return t("Check this file before adding it.");
  if (ref.kind === "image" && caps.requiresOpaqueImages && ref.hasTransparency) return t("This model does not accept transparent images. Export an opaque image and try again.");
  const geometry = ref.kind === "image" ? caps.imageGeometry : ref.kind === "video" ? caps.videoGeometry : undefined;
  if (geometry && (ref.width != null || ref.height != null)) {
    const w = ref.width ?? 0, h = ref.height ?? 0, ratio = w / h;
    const exclusive = "exclusive" in geometry && geometry.exclusive;
    if (!Number.isFinite(w * h) || w <= 0 || h <= 0 ||
      (exclusive ? Math.min(w, h) <= geometry.minSide || Math.max(w, h) >= geometry.maxSide || ratio <= geometry.minRatio || ratio >= geometry.maxRatio
        : Math.min(w, h) < geometry.minSide || Math.max(w, h) > geometry.maxSide || ratio < geometry.minRatio || ratio > geometry.maxRatio)) {
      return t(exclusive ? "Reference {kind} dimensions must be inside {min}–{max}px per side, with width/height {minRatio}–{maxRatio}." : "Reference {kind} dimensions must be within {min}–{max}px per side, with width/height {minRatio}–{maxRatio}.", {
        kind, min: geometry.minSide, max: geometry.maxSide, minRatio: geometry.minRatio, maxRatio: geometry.maxRatio,
      });
    }
    if ("minPixels" in geometry && ((geometry.minPixels != null && w * h < geometry.minPixels) || (geometry.maxPixels != null && w * h > geometry.maxPixels))) return t("Reference video pixel count must be {min}–{max}.", { min: String(geometry.minPixels), max: String(geometry.maxPixels) });
    if ("minFrameRate" in geometry && geometry.minFrameRate != null && (!ref.frameRate || ref.frameRate < geometry.minFrameRate || ref.frameRate > (geometry.maxFrameRate ?? Infinity))) return t("Reference video frame rate must be {min}–{max} FPS.", { min: geometry.minFrameRate, max: String(geometry.maxFrameRate) });
  }
  if (ref.kind !== "image") {
    if (options.requireMetadata && ref.durationSeconds == null) return t("Could not read the duration. Retry or choose another file.");
    const d = ref.durationSeconds;
    if (d != null && (!Number.isFinite(d) || d <= 0)) return t("Could not read the duration. Choose another file.");
    // Agent accepts references before selecting a generation model.
    const limits = ref.kind === "video" ? caps.videoDuration : undefined;
    if (caps.referenceDurationLimits !== false && d != null && (d < (limits?.min ?? 2) || d > (limits?.max ?? 15))) return t("File is {duration}s. Reference {kind} must be {min}–{max} seconds.", { duration: d.toFixed(2), kind, min: limits?.min ?? 2, max: limits?.max ?? 15 });
  }
  return undefined;
}
export function referenceBatchIssue(caps: GenerationInputCapabilities, refs: ReferenceMetadata[], requireMetadata = false, t: Translate = interpolateMessage) {
  if (caps.maxReferences && refs.length > caps.maxReferences) return t("Keep at most {count} references.", { count: caps.maxReferences });
  for (const kind of ["image", "video", "audio"] as const) {
    const items = refs.filter(r => r.kind === kind);
    if (items.length > referenceLimit(caps, kind)) return t("This model accepts at most {max} {kind} references; {count} selected.", { max: referenceLimit(caps, kind), kind: t(kind), count: items.length });
    for (const ref of items) { const issue = referenceIssue(caps, ref, { requireMetadata }, t); if (issue) return `${ref.name ? `${ref.name}: ` : ""}${issue}`; }
    const totalSeconds = items.reduce((n, r) => n + (r.durationSeconds ?? 0), 0);
    const maxTotal = kind === "video" ? caps.videoDuration?.maxTotal ?? 15 : 15;
    if (kind !== "image" && caps.referenceDurationLimits !== false && totalSeconds > maxTotal) return t("Combined {kind} references are {duration}s. Maximum: {max} seconds. Remove or replace a file.", { kind: t(kind), duration: totalSeconds.toFixed(2), max: maxTotal });
  }
  return undefined;
}
export const AGENT_INPUT_CAPABILITIES: GenerationInputCapabilities = {
  maxImages: 22, maxVideos: 22, maxAudios: 22, maxReferences: 22, referenceDurationLimits: false,
  maxImageBytes: MEDIA_UPLOAD_RULES.image.max, maxVideoBytes: MEDIA_UPLOAD_RULES.video.max, maxAudioBytes: MEDIA_UPLOAD_RULES.audio.max,
  imageRequired: false, imageRoles: [], acceptsVideo: true, acceptsAudio: true,
};
