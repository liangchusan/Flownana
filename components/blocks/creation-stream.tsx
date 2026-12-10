"use client";

import { useLocale, useTranslation } from "@/components/layout/locale-provider";
import { InputMedia } from "@/components/creation/input-media";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AtSign,
  Download,
  Ellipsis,
  Image as ImageIcon,
  Pause,
  Play,
  RefreshCw,
  Settings2,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { Modal } from "@/components/ui/modal";
import { MediaPreviewModal } from "@/components/ui/media-preview-modal";
import { ResilientMedia, type MediaLoadState } from "@/components/ui/resilient-media";
import { IMAGE_DISPLAY_WIDTHS } from "@/lib/media-retry";
import { useToast } from "@/components/blocks/app-toast-provider";
import { translateGenerationMessage, type Translate } from "@/lib/locale-format";
import { creationIdentity, formatConversationTimestamp, formatProcessingDuration, getCreationRunRemovalTarget, shouldShowConversationTimestamp, type CreationHistoryItem } from "@/lib/creation-history";
import { getCreationParameters } from "@/lib/creation-details";
import { buildCreationDownloadPath } from "@/lib/creation-download";
import { useAccountOperation } from "@/lib/use-account-operation";
import { isAccountOperationCancelled } from "@/lib/account-operation";

const ACTIVE_STATUSES = new Set(["pending", "generating", "processing"]);

export interface WorkspaceRun {
  id: string;
  type: CreationHistoryItem["type"];
  prompt: string;
  createdAt: string;
  creations: CreationHistoryItem[];
}

export function groupWorkspaceRuns(creations: CreationHistoryItem[]): WorkspaceRun[] {
  const grouped = new Map<string, CreationHistoryItem[]>();
  for (const creation of creations) {
    if (creation.parameters?.hiddenFromRecent) continue;
    const key = creation.parameters?.runId || creationIdentity(creation);
    const current = grouped.get(key) || [];
    current.push(creation);
    grouped.set(key, current);
  }

  return Array.from(grouped.entries())
    .map(([id, items]) => {
      const ordered = [...items].sort(
        (a, b) =>
          (a.parameters?.outputIndex ?? 0) - (b.parameters?.outputIndex ?? 0)
      );
      const first = ordered[0];
      return {
        id,
        type: first.type,
        prompt: first.parameters?.templateBrief || first.prompt,
        createdAt: first.createdAt,
        creations: ordered,
      };
    })
    .sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
}

function formatMediaTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const totalSeconds = Math.floor(value);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function VideoResult({
  creationId,
  url,
  prompt,
  audioDisabled,
  priority = false,
  onOpen,
}: {
  creationId: string;
  url: string;
  prompt: string;
  audioDisabled: boolean;
  priority?: boolean;
  onOpen: () => void;
}) {
  const t = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const [shouldPreload, setShouldPreload] = useState(priority);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    if (priority) setShouldPreload(true);
  }, [priority]);

  useEffect(() => {
    if (shouldPreload) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setShouldPreload(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldPreload(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldPreload]);

  const updateDuration = (video: HTMLVideoElement) => {
    setDuration(Number.isFinite(video.duration) ? video.duration : 0);
  };

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const syncDuration = () => {
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    };
    syncDuration();
    video.addEventListener("loadedmetadata", syncDuration);
    video.addEventListener("durationchange", syncDuration);
    video.addEventListener("canplay", syncDuration);
    return () => {
      video.removeEventListener("loadedmetadata", syncDuration);
      video.removeEventListener("durationchange", syncDuration);
      video.removeEventListener("canplay", syncDuration);
    };
  }, [url]);

  const play = () => {
    setShouldPreload(true);
    ref.current?.play().catch(() => undefined);
  };

  const reset = () => {
    if (!ref.current) return;
    ref.current.pause();
    ref.current.currentTime = 0;
    setCurrentTime(0);
  };

  const togglePlayback = () => {
    setShouldPreload(true);
    const video = ref.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  };

  const toggleMuted = () => {
    if (audioDisabled) return;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (ref.current) ref.current.muted = nextMuted;
  };

  return (
    <ResilientMedia creationId={creationId} url={url} label={t("Video")} className="max-w-lg rounded-ui-lg">
      {({ src, onError, onReady }) => (
        <div ref={containerRef} onMouseEnter={play} onMouseLeave={reset} className="group/video relative inline-flex max-w-full overflow-hidden rounded-ui-lg bg-surface-dark focus-within:ring-2 focus-within:ring-primary">
          <video
            ref={ref}
            src={src}
            muted={muted || audioDisabled}
            playsInline
            preload={shouldPreload ? "metadata" : "none"}
            onError={onError}
            onLoadedData={(event) => {
              onReady();
              updateDuration(event.currentTarget);
            }}
            onLoadedMetadata={(event) => updateDuration(event.currentTarget)}
            onDurationChange={(event) => updateDuration(event.currentTarget)}
            onCanPlay={(event) => updateDuration(event.currentTarget)}
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            aria-label={prompt}
            className="pointer-events-none h-auto max-h-[30rem] w-auto max-w-full object-contain"
          />
          <button type="button" onClick={onOpen} className="absolute inset-0 z-10 focus-visible:outline-none" aria-label={t("Open video preview: {name}", { name: prompt })} />
          <div className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 bg-gradient-to-t from-stone-950/90 via-stone-950/65 to-transparent px-2 pb-2 pt-8 text-white opacity-100 transition-all duration-300 sm:translate-y-1 sm:opacity-0 sm:group-hover/video:translate-y-0 sm:group-hover/video:opacity-100 sm:group-focus-within/video:translate-y-0 sm:group-focus-within/video:opacity-100">
            <button type="button" onClick={togglePlayback} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 transition-all duration-300 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={playing ? t("Pause video") : t("Play video")}>
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            <span className="shrink-0 text-[11px] font-medium tabular-nums">{formatMediaTime(currentTime)} / {formatMediaTime(duration)}</span>
            <input
              type="range"
              min="0"
              max={Math.max(duration, 0.01)}
              step="0.01"
              value={Math.min(currentTime, Math.max(duration, 0.01))}
              onChange={(event) => {
                const nextTime = Number(event.currentTarget.value);
                setCurrentTime(nextTime);
                if (ref.current) ref.current.currentTime = nextTime;
              }}
              className="creation-video-progress min-w-16 flex-1"
              aria-label={t("Video progress")}
            />
            <button type="button" onClick={toggleMuted} disabled={audioDisabled} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 transition-all duration-300 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-white/10" aria-label={audioDisabled ? t("This video has no audio") : muted ? t("Turn sound on") : t("Mute video")} title={audioDisabled ? t("No audio") : muted ? t("Turn sound on") : t("Mute video")}>
              {muted || audioDisabled ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}
    </ResilientMedia>
  );
}

export function ResultOverlayActions({
  showReference = true,
  onReference,
  onDownload,
  onDelete,
}: {
  showReference?: boolean;
  onReference: () => void;
  onDownload: () => void;
  onDelete: () => void;
}) {
  const t = useTranslation();
  const actions = [
    ...(showReference ? [{ label: t("Reference"), icon: AtSign, action: onReference }] : []),
    { label: t("Download"), icon: Download, action: onDownload },
    { label: t("Delete"), icon: Trash2, action: onDelete },
  ];
  return (
    <div className="absolute right-2 top-2 z-20 flex items-center gap-1 opacity-100 transition-all duration-300 sm:translate-y-1 sm:opacity-0 sm:group-hover/result:translate-y-0 sm:group-hover/result:opacity-100 sm:group-focus-within/result:translate-y-0 sm:group-focus-within/result:opacity-100">
      {actions.map((item) => {
        const Icon = item.icon;
        return <button key={item.label} type="button" onClick={(event) => { event.stopPropagation(); item.action(); }} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-stone-950/80 text-white shadow-soft transition-all duration-300 hover:bg-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={item.label} title={item.label}><Icon className="h-4 w-4" /></button>;
      })}
    </div>
  );
}

function ResultActions({
  creation,
  url,
  onReference,
  onDelete,
}: {
  creation: CreationHistoryItem;
  url: string;
  onReference: () => void;
  onDelete: () => void;
}) {
  const download = () => {

    const link = document.createElement("a");
    link.href = buildCreationDownloadPath(creation.taskId || creation.id, url);
    link.download = "";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  return <ResultOverlayActions onReference={onReference} onDownload={download} onDelete={onDelete} />;
}

function RunStatus({ run }: { run: WorkspaceRun }) {
  const t = useTranslation();
  const uncertain = run.creations.some((creation) => creation.statusUncertain);
  const isProcessing = run.creations.some((creation) => ACTIVE_STATUSES.has(creation.status));
  const hasFailed = run.creations.some((creation) => creation.status === "failed");
  const [now, setNow] = useState(() => new Date(run.createdAt).getTime());

  useEffect(() => {
    if (!isProcessing) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [isProcessing]);

  const savedDurations = run.creations
    .map((creation) => creation.parameters?.processingDurationMs)
    .filter((duration): duration is number => typeof duration === "number");
  const savedDuration = savedDurations.length > 0 ? Math.max(...savedDurations) : undefined;
  const startedAt = new Date(run.createdAt).getTime();
  const liveDuration = Number.isFinite(startedAt) ? Math.max(0, now - startedAt) : undefined;
  const duration = isProcessing ? liveDuration : savedDuration;
  const label = uncertain ? t("Status unavailable") : isProcessing ? t("Processing") : hasFailed ? t("Failed") : t("Processed");
  const statusClassName = isProcessing
    ? "text-sm font-medium text-muted-foreground"
    : hasFailed
      ? "text-xs font-normal text-destructive/70"
      : "text-xs font-normal text-stone-400";

  return (
    <div className="border-b border-border pb-3">
      <p className={statusClassName}>
        {uncertain || duration === undefined ? label : isProcessing ? `${label} ${formatProcessingDuration(duration)}` : t(hasFailed ? "Failed after {time}" : "Processed in {time}", { time: formatProcessingDuration(duration) })}
      </p>
    </div>
  );
}

function PendingResult({
  creation,
  compactPortrait = false,
}: {
  creation: CreationHistoryItem;
  compactPortrait?: boolean;
}) {
  const t = useTranslation();
  if (creation.type === "music") {
    return (
      <div className="creation-loading-sea relative flex min-h-32 w-full max-w-lg items-center justify-center overflow-hidden rounded-ui-lg">
        <span className="creation-loading-vessel" aria-hidden="true"><Logo size="lg" showText={false} /></span>
        <span className="sr-only">{t("Creating audio")}</span>
      </div>
    );
  }

  const layoutClassName = getResultFrameLayoutClassName(creation, compactPortrait);

  return (
    <div className={`creation-loading-sea relative flex items-center justify-center overflow-hidden rounded-ui-lg ${layoutClassName}`}>
      <span className="creation-loading-vessel" aria-hidden="true"><Logo size="lg" showText={false} /></span>
      <span className="sr-only">{t("Creating")} {t(creation.type === "image" ? "Image" : "Video")}</span>
    </div>
  );
}

function DeletedResult({
  creation,
  compactPortrait = false,
}: {
  creation: CreationHistoryItem;
  compactPortrait?: boolean;
}) {
  const t = useTranslation();
  return (
    <div
      className={`flex items-center justify-center rounded-ui-lg border border-dashed border-border bg-surface-soft px-4 text-center text-muted-foreground ${getResultFrameLayoutClassName(creation, compactPortrait)}`}
    >
      <div className="flex flex-col items-center gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-background">
          <Trash2 className="h-4 w-4" />
        </span>
        <span className="text-xs font-medium">{t("Media deleted")}</span>
      </div>
    </div>
  );
}

function getResultFrameLayoutClassName(
  creation: CreationHistoryItem,
  compactPortrait = false
) {
  const aspectRatio = creation.parameters?.aspectRatio;
  return aspectRatio === "9:16"
    ? compactPortrait
      ? "aspect-[9/16] w-full"
      : "aspect-[9/16] h-[min(30rem,70vh)] max-w-full"
    : aspectRatio === "3:4"
      ? "aspect-[3/4] h-[min(30rem,70vh)] max-w-full"
      : aspectRatio === "16:9" ||
          (creation.type === "video" &&
            (!aspectRatio || aspectRatio === "Auto" || aspectRatio === "auto"))
        ? "aspect-video w-full max-w-lg"
        : aspectRatio === "21:9"
          ? "aspect-[21/9] w-full max-w-lg"
          : aspectRatio === "4:3"
            ? "aspect-[4/3] w-full max-w-lg"
            : "aspect-square w-full max-w-lg";
}

function CreationImageResult({
  creation,
  url,
  isFourPortraits,
  priority = false,
  onOpen,
  onReference,
  onDelete,
  onReprompt,
}: {
  creation: CreationHistoryItem;
  url: string;
  isFourPortraits: boolean;
  priority?: boolean;
  onOpen: () => void;
  onReference: () => void;
  onDelete: () => void;
  onReprompt: () => void;
}) {
  const t = useTranslation();
  const [loadState, setLoadState] = useState<MediaLoadState>("loading");
  const showPlaceholderFrame = loadState !== "ready" && loadState !== "failed";
  const frameClassName = showPlaceholderFrame
    ? getResultFrameLayoutClassName(creation, isFourPortraits)
    : "";

  return (
    <div
      className={`group/result relative min-w-0 ${
        isFourPortraits || loadState !== "ready" ? "w-full" : "w-fit max-w-full"
      }`}
    >
      {creation.parameters?.templateDirection && (
        <p className="mb-2 text-sm font-medium">
          {creation.parameters.templateDirection}
        </p>
      )}
      {creation.parameters?.templateId && creation.status === "success" && (
        <button
          type="button"
          onClick={onReprompt}
          className="mb-2 min-h-11 rounded-ui border border-border px-3 text-sm transition-all duration-300 hover:bg-surface-soft focus-visible:ring-2 focus-visible:ring-primary"
        >
          {t("Continue editing")}
        </button>
      )}
      <div className={`relative ${frameClassName}`}>
        <ResilientMedia
          creationId={creation.taskId || creation.id}
          url={url}
          label={t("Image")}
          imageDisplayWidth={IMAGE_DISPLAY_WIDTHS.card}
          showLoadingState
          onLoadStateChange={setLoadState}
          className="max-w-lg rounded-ui-lg"
        >
          {({ src, onError, onReady, imgRef }) => (
            <button
              type="button"
              onClick={onOpen}
              className={`inline-flex max-w-full overflow-hidden rounded-ui-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isFourPortraits || loadState !== "ready" ? "h-full w-full" : ""
              }`}
            >
              <img
                ref={imgRef}
                src={src}
                alt={creation.prompt}
                loading={priority ? "eager" : "lazy"}
                fetchPriority={priority ? "high" : "low"}
                decoding="async"
                onError={onError}
                onLoad={onReady}
                className={
                  loadState !== "ready"
                    ? "h-full w-full object-contain opacity-0"
                    : `h-auto max-h-[30rem] max-w-full object-contain opacity-100 transition-opacity duration-300 ${
                        isFourPortraits ? "w-full" : "w-auto"
                      }`
                }
              />
            </button>
          )}
        </ResilientMedia>
      </div>
      <ResultActions
        creation={creation}
        url={url}
        onReference={onReference}
        onDelete={onDelete}
      />
    </div>
  );
}

function getRunMetadata(run: WorkspaceRun, t: Translate) {
  const parameters = getCreationParameters(run.creations[0]);
  if (!parameters) return [];
  const values: string[] = [];
  if (parameters.model) values.push(parameters.model);
  if (run.type === "image") {
    if (parameters.aspectRatio) values.push(t(parameters.aspectRatio));
    if (parameters.resolution) values.push(parameters.resolution);
    const outputCount = Math.max(...run.creations.map((creation) => creation.parameters?.outputCount || 1));
    if (outputCount > 1) values.push(t("{count} outputs", { count: outputCount }));
  } else if (run.type === "video") {
    if (parameters.aspectRatio) values.push(t(parameters.aspectRatio));
    if (parameters.resolution) values.push(parameters.resolution);
    if (parameters.duration !== undefined) values.push(t("{count} seconds", { count: parameters.duration }));
    if (parameters.audio) values.push(t("Sound {state}", { state: t(parameters.audio) }));
  } else if (parameters.mode) {
    values.push(parameters.mode);
  }
  return values;
}

export function CreationStream({
  creations,
  onReprompt,
  onReference,
  onDetails,
  onChange,
}: {
  creations: CreationHistoryItem[];
  onReprompt: (creation: CreationHistoryItem) => void;
  onReference: (creation: CreationHistoryItem, url: string) => void;
  onDetails: (run: WorkspaceRun) => void;
  onChange: (identity: string, patch: Partial<CreationHistoryItem>) => void;
}) {
  const locale = useLocale();
  const t = useTranslation();
  const { showToast } = useToast();
  const { capture } = useAccountOperation();
  const [mutating, setMutating] = useState(false);
  const runs = useMemo(() => groupWorkspaceRuns(creations), [creations]);
  const [viewer, setViewer] = useState<{ creation: CreationHistoryItem; url: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ creation: CreationHistoryItem; url: string } | null>(null);
  const [pendingRemove, setPendingRemove] = useState<WorkspaceRun | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const removeActionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (removeActionRef.current?.contains(event.target as Node)) return;
      setOpenMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openMenu]);

  const deleteMedia = async () => {
    if (!pendingDelete || mutating) return;
    const { creation, url } = pendingDelete;
    setMutating(true);
    try {
      const operation = capture();
      const response = await fetch("/api/creations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...operation.headers },
        signal: operation.signal,
        body: JSON.stringify({ id: creation.taskId || creation.id, action: "delete-media", url }),
      });
      const data = await response.json();
      operation.assertCurrent();
      if (!response.ok || !Array.isArray(data.urls)) throw new Error(data.error || "Please try again.");
      onChange(creationIdentity(creation), { urls: data.urls, status: data.urls.length ? "success" : "deleted" });
      setPendingDelete(null);
      setViewer(null);
    } catch (error) {
      if (!isAccountOperationCancelled(error)) showToast({ title: t("Could not delete media"), message: error instanceof Error ? t(error.message) : t("Please try again."), variant: "error" });
    } finally { setMutating(false); }
  };
  const removeRun = async () => {
    if (!pendingRemove || mutating) return;
    setMutating(true);
    try {
    const operation = capture();
    const target = getCreationRunRemovalTarget(pendingRemove.creations[0]);
    const response = await fetch("/api/creations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...operation.headers },
      signal: operation.signal,
      body: JSON.stringify({ ...target, action: "hide-from-recent" }),
    });
    operation.assertCurrent();
    if (!response.ok) {
      showToast({ title: t("Could not remove record"), message: t("Please try again."), variant: "error" });
      return;
    }
    pendingRemove.creations.forEach((creation) => onChange(creationIdentity(creation), { parameters: { ...creation.parameters, hiddenFromRecent: true } }));
    setPendingRemove(null);
    } catch (error) {
      if (!isAccountOperationCancelled(error)) showToast({ title: t("Could not remove record"), message: t("Please try again."), variant: "error" });
    } finally { setMutating(false); }
  };

  if (runs.length === 0) {
    return (
      <div className="flex min-h-[45vh] flex-col items-center justify-center px-6 pb-72 text-center sm:pb-64">
        <div className="flex h-14 w-14 items-center justify-center rounded-ui-xl bg-surface-soft text-muted-foreground"><ImageIcon className="h-6 w-6" /></div>
        <h2 className="mt-5 font-display text-2xl font-medium text-foreground">{t("Create your first piece")}</h2>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{t("Describe an image, video, or sound below. Every request stays paired with its result.")}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-12 px-4 pb-96 pt-8 sm:px-6 sm:pb-80 lg:px-8 lg:pb-72">
      {runs.map((run, runIndex) => {
        const isRecentRun = runIndex >= runs.length - 3;
        const cells = [...run.creations];
        const metadata = getRunMetadata(run, t);
        const firstCreation = run.creations[0];
        const isFourPortraits =
          run.type === "image" &&
          cells.length === 4 &&
          firstCreation.parameters?.aspectRatio === "9:16";
        const resultLayoutClassName = cells.length === 1
          ? "w-full max-w-lg"
          : isFourPortraits
            ? (run.creations[0]?.parameters?.templateId ? "grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2" : "grid w-full max-w-5xl grid-cols-2 gap-3 sm:grid-cols-4")
            : "grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2";
        const showTimestamp = shouldShowConversationTimestamp(
          run.createdAt,
          runs[runIndex - 1]?.createdAt
        );
        return (
          <div key={run.id} className="space-y-8">
          {showTimestamp && (
            <p className="text-center text-xs font-normal text-stone-400">
              {formatConversationTimestamp(run.createdAt, undefined, locale)}
            </p>
          )}
          <article className="space-y-6">
            <div className="flex justify-end">
              <div className="flex max-w-[88%] flex-col items-end gap-2 sm:max-w-2xl">
                {firstCreation.inputUrls.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-2">
                    {firstCreation.inputUrls.map((url, index) => (
                      <div key={`${url}-${index}`} className="relative inline-flex max-h-36 max-w-48 overflow-hidden rounded-ui-lg bg-surface-soft">
                        <InputMedia creationId={firstCreation.taskId || firstCreation.id} url={url} index={index} kind={firstCreation.parameters?.inputKinds?.[index]} priority={isRecentRun} />
                      </div>
                    ))}
                  </div>
                )}
                <div className="rounded-ui-xl rounded-br-sm bg-surface-strong px-4 py-3 text-sm leading-relaxed text-foreground">{run.prompt}</div>
              </div>
            </div>

            <section className="space-y-4">
              <RunStatus run={run} />
              {metadata.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {metadata.map((value, index) => <span key={`${value}-${index}`} className="after:ml-2 after:text-border after:content-['·'] last:after:content-none">{value}</span>)}
                </div>
              )}

              <div className={resultLayoutClassName}>
                {cells.map((creation, index) => {
                  const url = creation.urls[0];
                  const key = `${creationIdentity(creation)}-${index}`;
                  if (creation.status === "deleted") {
                    return (
                      <DeletedResult
                        key={key}
                        creation={creation}
                        compactPortrait={isFourPortraits}
                      />
                    );
                  }
                  if (creation.statusUncertain) {
                    return <div key={key} role="status" className="max-w-lg rounded-ui-lg bg-surface-soft px-4 py-3"><p className="text-sm font-medium">{t("Status unavailable")}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{creation.error && t(creation.error)}</p></div>;
                  }
                  if (ACTIVE_STATUSES.has(creation.status)) {
                    return <PendingResult key={key} creation={creation} compactPortrait={isFourPortraits} />;
                  }
                  if (creation.status === "failed") {
                    return <div key={key} className="max-w-lg rounded-ui-lg bg-destructive/5 px-4 py-3"><p className="text-sm font-medium text-destructive">{t("Generation failed")}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{translateGenerationMessage(t, creation.error || "Please reprompt and try again.")}</p>{creation.parameters?.templateId && <button type="button" onClick={() => onReprompt(creation)} className="mt-3 min-h-11 rounded-ui border border-border px-3 text-sm transition-all duration-300 hover:bg-surface-soft">{t("Review paid retry")}</button>}</div>;
                  }
                  if (!url) return null;
                  if (creation.type === "image") {
                    return (
                      <CreationImageResult
                        key={key}
                        creation={creation}
                        url={url}
                        isFourPortraits={isFourPortraits}
                        priority={isRecentRun}
                        onOpen={() => setViewer({ creation, url })}
                        onReference={() => onReference(creation, url)}
                        onDelete={() => setPendingDelete({ creation, url })}
                        onReprompt={() => onReprompt(creation)}
                      />
                    );
                  }
                  return (
                    <div key={key} className={`group/result relative min-w-0 ${creation.type === "music" ? "w-full max-w-lg" : "w-fit max-w-full"}`}>
                      {creation.parameters?.templateDirection && <p className="mb-2 text-sm font-medium">{creation.parameters.templateDirection}</p>}
                      {creation.parameters?.templateId && creation.status === "success" && <button type="button" onClick={() => onReprompt(creation)} className="mb-2 min-h-11 rounded-ui border border-border px-3 text-sm transition-all duration-300 hover:bg-surface-soft focus-visible:ring-2 focus-visible:ring-primary">{t("Continue editing")}</button>}
                      {creation.type === "video" ? <VideoResult creationId={creation.taskId || creation.id} url={url} prompt={creation.prompt} audioDisabled={getCreationParameters(creation)?.audio?.toLowerCase() === "off"} priority={isRecentRun} onOpen={() => setViewer({ creation, url })} /> : <div className="relative w-full max-w-lg"><ResilientMedia creationId={creation.taskId || creation.id} url={url} label={t("Audio")} className="min-h-0 rounded-ui-lg py-4">{({ src, onError, onReady }) => <audio src={src} controls onError={onError} onCanPlay={onReady} className="w-full" />}</ResilientMedia></div>}
                      <ResultActions creation={creation} url={url} onReference={() => onReference(creation, url)} onDelete={() => setPendingDelete({ creation, url })} />
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button type="button" onClick={() => onReprompt(run.creations[0])} className="flex h-9 items-center gap-1.5 rounded-ui px-2.5 text-xs font-medium text-muted-foreground transition-all duration-300 hover:bg-surface-soft hover:text-foreground"><RefreshCw className="h-4 w-4" />{t("Reprompt")}</button>
                <button type="button" onClick={() => onDetails(run)} className="flex h-9 items-center gap-1.5 rounded-ui px-2.5 text-xs font-medium text-muted-foreground transition-all duration-300 hover:bg-surface-soft hover:text-foreground"><Settings2 className="h-4 w-4" />{t("Details")}</button>
                <div className="relative">
                  <button type="button" onClick={() => setOpenMenu(openMenu === run.id ? null : run.id)} className="flex h-9 w-9 items-center justify-center rounded-ui text-muted-foreground transition-all duration-300 hover:bg-surface-soft hover:text-foreground" aria-label={t("More actions")} aria-haspopup="menu" aria-expanded={openMenu === run.id}><Ellipsis className="h-4 w-4" /></button>
                  {openMenu === run.id && <div role="menu" className="absolute bottom-11 right-0 z-20 w-48 rounded-ui-lg border border-border bg-background p-1 shadow-float"><button ref={removeActionRef} role="menuitem" type="button" onClick={() => { setOpenMenu(null); setPendingRemove(run); }} className="flex w-full items-center gap-2 rounded-ui px-3 py-2 text-left text-xs text-destructive transition-all duration-300 hover:bg-destructive/5"><Trash2 className="h-4 w-4" />{t("Remove from recent")}</button></div>}
                </div>
              </div>
            </section>
          </article>
          </div>
        );
      })}

      {viewer && <MediaPreviewModal creationId={viewer.creation.taskId || viewer.creation.id} url={viewer.url} type={viewer.creation.type === "music" ? "audio" : viewer.creation.type} alt={viewer.creation.prompt || t("Generated media")} prompt={viewer.creation.prompt} onClose={() => setViewer(null)} />}
      {(pendingDelete || pendingRemove) && (
        <Modal onClose={() => { setPendingDelete(null); setPendingRemove(null); }} className="fixed inset-0 z-[80] flex items-center justify-center bg-foreground/25 p-4" aria-label={pendingDelete ? t("Delete this media?") : t("Remove this record from recent?")}>
          <div className="w-full max-w-md rounded-ui-xl border border-border bg-background p-6 shadow-float">
            <h2 className="text-lg font-medium text-foreground">{pendingDelete ? t("Delete this media?") : t("Remove this record from recent?")}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{pendingDelete ? t("The media will disappear from Create and Assets. A compact deleted placeholder will remain in this record.") : t("The Prompt and Result record will leave Create. Successful media remains available in Assets.")}</p>
            <div className="mt-6 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => { setPendingDelete(null); setPendingRemove(null); }}>{t("Cancel")}</Button><Button type="button" onClick={pendingDelete ? deleteMedia : removeRun} className="bg-destructive text-white hover:bg-destructive/90">{t("Confirm")}</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
