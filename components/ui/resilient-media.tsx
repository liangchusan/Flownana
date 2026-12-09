"use client";
import { useAccountOperation } from "@/lib/use-account-operation";
import { useTranslation } from "@/components/layout/locale-provider";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FileWarning, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  IMAGE_DISPLAY_WIDTHS,
  addMediaRetryParam,
  isVercelBlobUrl,
  resolveInitialMediaSource,
  type ImageDisplayWidth,
} from "@/lib/media-retry";
import { cn } from "@/lib/utils";

const MAX_BLOB_RETRIES = 3;
const RETRY_DELAY_MS = 1_500;

export type MediaLoadState = "loading" | "ready" | "retrying" | "failed";

export function ResilientMedia({
  creationId,
  url,
  label = "Media",
  className,
  imageDisplayWidth,
  showLoadingState = false,
  loadingSurface = "light",
  placeholderClassName,
  onLoadStateChange,
  children,
}: {
  creationId: string;
  url: string;
  label?: string;
  className?: string;
  imageDisplayWidth?: ImageDisplayWidth;
  showLoadingState?: boolean;
  loadingSurface?: "light" | "dark";
  placeholderClassName?: string;
  onLoadStateChange?: (state: MediaLoadState) => void;
  children: (props: {
    src: string;
    onError: () => void;
    onReady: () => void;
    loadState: MediaLoadState;
    imgRef: (node: HTMLImageElement | null) => void;
  }) => ReactNode;
}) {
  const t = useTranslation();
  const initialSource = resolveInitialMediaSource(url, imageDisplayWidth);
  const [source, setSource] = useState(initialSource.src);
  const [loadState, setLoadState] = useState<MediaLoadState>(
    showLoadingState ? "loading" : "ready"
  );
  const usingOptimized = useRef(initialSource.usingOptimized);
  const blobRetryCount = useRef(0);
  const providerRefreshAttempted = useRef(false);
  const { capture } = useAccountOperation();
  const handlingError = useRef(false);
  const retryTimer = useRef<number | null>(null);
  const refreshController = useRef<AbortController | null>(null);
  const imgElementRef = useRef<HTMLImageElement | null>(null);

  const clearPendingWork = useCallback(() => {
    if (retryTimer.current !== null) {
      window.clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    refreshController.current?.abort();
    refreshController.current = null;
  }, []);

  useEffect(() => {
    clearPendingWork();
    const next = resolveInitialMediaSource(url, imageDisplayWidth);
    usingOptimized.current = next.usingOptimized;
    setSource(next.src);
    setLoadState(showLoadingState ? "loading" : "ready");
    blobRetryCount.current = 0;
    providerRefreshAttempted.current = false;
    handlingError.current = false;

    return clearPendingWork;
  }, [clearPendingWork, creationId, imageDisplayWidth, showLoadingState, url]);

  useEffect(() => {
    onLoadStateChange?.(loadState);
  }, [loadState, onLoadStateChange]);

  const markReady = useCallback(() => {
    handlingError.current = false;
    setLoadState("ready");
  }, []);

  const imgRef = useCallback(
    (node: HTMLImageElement | null) => {
      imgElementRef.current = node;
      if (node && node.complete && node.naturalWidth > 0) {
        markReady();
      }
    },
    [markReady]
  );

  useEffect(() => {
    const node = imgElementRef.current;
    if (node && node.complete && node.naturalWidth > 0) {
      markReady();
    }
  }, [markReady, source]);

  const refreshProviderUrl = useCallback(async () => {
    providerRefreshAttempted.current = true;
    handlingError.current = true;
    setLoadState("retrying");

    const controller = new AbortController();
    refreshController.current?.abort();
    refreshController.current = controller;

    try {
      const operation = capture();
      const response = await fetch("/api/creations/media-url", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...operation.headers },
        body: JSON.stringify({ creationId, url }),
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => null)) as {
        url?: string;
      } | null;
      operation.assertCurrent();
      if (controller.signal.aborted) return;
      if (!response.ok || !data?.url?.trim()) {
        throw new Error("Media refresh failed");
      }
      setSource(data.url);
      handlingError.current = false;
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      handlingError.current = false;
      setLoadState("failed");
    } finally {
      if (refreshController.current === controller) {
        refreshController.current = null;
      }
    }
  }, [capture, creationId, url]);

  const retryBlob = useCallback(() => {
    blobRetryCount.current += 1;
    handlingError.current = true;
    setLoadState("retrying");
    retryTimer.current = window.setTimeout(() => {
      retryTimer.current = null;
      setSource(addMediaRetryParam(url, Date.now()));
      handlingError.current = false;
    }, RETRY_DELAY_MS);
  }, [url]);

  const handleError = useCallback(() => {
    if (handlingError.current) return;

    if (usingOptimized.current) {
      usingOptimized.current = false;
      setSource(url);
      setLoadState(showLoadingState ? "loading" : "retrying");
      return;
    }

    if (isVercelBlobUrl(url)) {
      if (blobRetryCount.current < MAX_BLOB_RETRIES) {
        retryBlob();
      } else {
        setLoadState("failed");
      }
      return;
    }

    if (!providerRefreshAttempted.current) {
      void refreshProviderUrl();
      return;
    }

    setLoadState("failed");
  }, [refreshProviderUrl, retryBlob, showLoadingState, url]);

  const retryManually = useCallback(() => {
    clearPendingWork();
    usingOptimized.current = false;
    blobRetryCount.current = 0;
    providerRefreshAttempted.current = false;
    handlingError.current = false;

    if (isVercelBlobUrl(url)) {
      setSource(addMediaRetryParam(url, Date.now()));
      setLoadState("retrying");
      return;
    }

    void refreshProviderUrl();
  }, [clearPendingWork, refreshProviderUrl, url]);

  if (loadState === "failed") {
    return (
      <div
        className={cn(
          "flex min-h-48 w-full flex-col items-center justify-center bg-surface-soft px-5 text-center",
          className
        )}
        role="status"
      >
        <FileWarning className="h-6 w-6 text-muted-foreground" />
        <p className="mt-3 text-sm font-medium text-foreground">
          {t("{label} could not load", { label })}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("Check your connection and try again.")}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={retryManually}
          className="mt-4 gap-1.5"
        >
          <RefreshCw className="h-4 w-4" />
          {t("Retry")}
        </Button>
      </div>
    );
  }

  return (
    <>
      {children({
        src: source,
        onError: handleError,
        onReady: markReady,
        loadState,
        imgRef,
      })}
      {showLoadingState && loadState === "loading" && (
        <div
          className={cn(
            "pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-ui-lg",
            loadingSurface === "dark" ? "bg-surface-dark" : "bg-surface-soft",
            placeholderClassName
          )}
          role="status"
          aria-label={t("Loading {label}…", { label: label.toLowerCase() })}
        >
          <div
            className={cn(
              "absolute inset-0 rounded-ui-lg animate-pulse motion-reduce:animate-none",
              loadingSurface === "dark" ? "bg-surface-elevated/60" : "bg-surface-strong/60"
            )}
          />
          <Loader2
            className={cn(
              "relative h-5 w-5 animate-spin motion-reduce:animate-none",
              loadingSurface === "dark" ? "text-background/70" : "text-muted-foreground"
            )}
          />
        </div>
      )}
      {loadState === "retrying" && (
        <div
          className={cn(
            "absolute inset-0 z-10 flex items-center justify-center rounded-ui-lg bg-surface-dark/75",
            placeholderClassName
          )}
          role="status"
          aria-label={t("Retrying {label}", { label: label.toLowerCase() })}
        >
          <div className="flex items-center gap-2 rounded-full bg-surface-dark/90 px-3 py-2 text-xs font-medium text-background">
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            {t("Reconnecting…")}
          </div>
        </div>
      )}
    </>
  );
}

export function OptimizedThumbImg({
  url,
  alt,
  className,
  loading,
  width = IMAGE_DISPLAY_WIDTHS.thumbnail,
}: {
  url: string;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
  width?: ImageDisplayWidth;
}) {
  const initial = resolveInitialMediaSource(url, width);
  const [source, setSource] = useState(initial.src);
  const [ready, setReady] = useState(false);
  const usingOptimized = useRef(initial.usingOptimized);
  const imgElementRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const next = resolveInitialMediaSource(url, width);
    usingOptimized.current = next.usingOptimized;
    setSource(next.src);
    setReady(false);
  }, [url, width]);

  const setImgRef = useCallback((node: HTMLImageElement | null) => {
    imgElementRef.current = node;
    if (node && node.complete && node.naturalWidth > 0) {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    const node = imgElementRef.current;
    if (node && node.complete && node.naturalWidth > 0) {
      setReady(true);
    }
  }, [source]);

  return (
    <img
      ref={setImgRef}
      src={source}
      alt={alt}
      loading={loading}
      decoding="async"
      onLoad={() => setReady(true)}
      onError={() => {
        if (usingOptimized.current) {
          usingOptimized.current = false;
          setSource(url);
          return;
        }
        setReady(true);
      }}
      className={cn(
        "transition-opacity duration-300",
        ready ? "opacity-100" : "animate-pulse bg-surface-soft opacity-70 motion-reduce:animate-none",
        className
      )}
    />
  );
}
