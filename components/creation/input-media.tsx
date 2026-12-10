"use client";

import { useState } from "react";
import { ResilientMedia, type MediaLoadState } from "@/components/ui/resilient-media";
import { IMAGE_DISPLAY_WIDTHS } from "@/lib/media-retry";

export function InputMedia({ creationId, url, kind = "image", index, priority = false }: {
  creationId: string; url: string; kind?: "image" | "video" | "audio"; index: number; priority?: boolean;
}) {
  const label = `Original input ${kind} ${index + 1}`;
  const [loadState, setLoadState] = useState<MediaLoadState>("loading");
  const isImage = kind === "image";

  return (
    <ResilientMedia
      creationId={creationId}
      url={url}
      label={label}
      imageDisplayWidth={isImage ? IMAGE_DISPLAY_WIDTHS.thumbnail : undefined}
      showLoadingState={isImage}
      onLoadStateChange={isImage ? setLoadState : undefined}
      className="min-h-0 w-48 rounded-ui-lg py-4"
    >
      {({ src, onError, onReady, imgRef }) => kind === "video"
        ? <video src={src} aria-label={label} controls playsInline preload={priority ? "metadata" : "none"} onError={onError} onLoadedData={onReady} className="h-auto max-h-36 max-w-48 object-contain" />
        : kind === "audio"
          ? <audio src={src} aria-label={label} controls preload={priority ? "metadata" : "none"} onError={onError} onCanPlay={onReady} className="w-48 max-w-full" />
          : <img ref={imgRef} src={src} alt={label} loading={priority ? "eager" : "lazy"} decoding="async" onError={onError} onLoad={onReady} className={loadState !== "ready" ? "h-24 w-24 object-contain opacity-0" : "h-auto max-h-36 w-auto max-w-48 object-contain opacity-100 transition-opacity duration-300"} />}
    </ResilientMedia>
  );
}
