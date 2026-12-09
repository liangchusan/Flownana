"use client";

import { measurementHeaders } from "@/lib/analytics";
import { useTranslation } from "@/components/layout/locale-provider";
import { translateGenerationMessage } from "@/lib/locale-messages";

import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useDropzone } from "react-dropzone";
import { GenerationSettings } from "@/components/blocks/generation-settings";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Send, Upload, X } from "lucide-react";
import axios from "axios";
import { useSession } from "next-auth/react";
import { useAccountOperation } from "@/lib/use-account-operation";
import { isAccountOperationCancelled, type CaptureAccountOperation } from "@/lib/account-operation";
import { uploadAccountMedia } from "@/lib/account-media-upload";
import { fetchBillingSummary, getCachedBillingSummary, type ClientBillingSummary } from "@/lib/billing-summary-client";
import { isVideoResolutionAllowed, maxVideoResolutionForSubscription } from "@/lib/video-entitlements";
import {
  VIDEO_MODEL_OPTIONS,
  canonicalVideoModelName,
  getVideoGenerationCredits,
  formatVideoResolution,
  getDisplayAspectRatios,
  getDisplayResolutions,
  videoFollowsInputRatio,
  DEFAULT_VIDEO_RESOLUTIONS,
  getVideoModelName,
  type VideoAspectRatio,
  type VideoModelOption,
  type VideoResolutionOption,
} from "@/lib/generation-pricing";
import { getVideoPromptLimits, videoPromptIssue, videoInputMode, videoReferencePromptIssue } from "@/lib/video-model-capabilities";
import { useToast } from "@/components/blocks/app-toast-provider";
import { usePricingModal } from "@/components/pricing/pricing-modal-provider";
import { getSignInLabel, signInForCurrentEnvironment } from "@/lib/auth-sign-in";
import { getGenerationErrorDisplay } from "@/lib/generation-errors";
import { GENERATION_STATUS_UNAVAILABLE, isConfirmedGenerationFailure, pollGenerationResult } from "@/lib/generation-request-state";
import type { GenerationParameters } from "@/lib/creation-history";
import {
  getVideoInputCapabilities,
  type GenerationInputCapabilities,
} from "@/lib/generation-input-capabilities";

interface VideoCreationFormProps {
  onGenerationUncertain?: (data: { optimisticId: string }) => void;
  captureGeneration?: CaptureAccountOperation;
  onGenerate: (
    videoUrl: string,
    taskId?: string,
    prompt?: string,
    optimisticId?: string,
    parameters?: GenerationParameters,
    inputUrls?: string[]
  ) => void;
  onGenerationStart?: (data: {
    optimisticId: string;
    prompt: string;
    parameters: GenerationParameters;
  }) => void;
  onGenerationTaskCreated?: (data: {
    optimisticId: string;
    taskId: string;
    prompt: string;
    inputUrls?: string[];
  }) => void;
  onGenerationFailure?: (data: {
    optimisticId: string;
    prompt: string;
    error: string;
    errorCode?: string;
  }) => void;
  activeGenerationCount?: number;
  maxConcurrentGenerations?: number;
  isGenerating?: boolean;
  setIsGenerating?: (value: boolean) => void;
  onTaskIdChange?: (taskId: string) => void;
  initialPrompt?: string;
  initialImage?: string;
  initialImages?: string[];
  inputAttachments?: Array<{ url: string; kind: "image" | "video" | "audio"; durationSeconds?: number }>;
  initialParameters?: GenerationParameters;
  variant?: "panel" | "composer";
  menuPlacement?: "above" | "below";
  toolbarLeading?: ReactNode;
  submissionBlocked?: boolean;
  onPromptChange?: (prompt: string) => void;
  onInputImagesChange?: (urls: string[]) => void;
  onInputAttachmentsChange?: (attachments: Array<{ url: string; kind: "image" | "video" | "audio" }>) => void;
  onInputCapabilityChange?: (capabilities: GenerationInputCapabilities) => void;
  onParametersChange?: (parameters: GenerationParameters) => void;
}

export function VideoCreationForm({
  onGenerationUncertain,
  captureGeneration,
  onGenerate,
  onGenerationStart,
  onGenerationTaskCreated,
  onGenerationFailure,
  activeGenerationCount,
  maxConcurrentGenerations = 5,
  isGenerating = false,
  setIsGenerating,
  onTaskIdChange,
  initialPrompt,
  initialImage,
  initialImages,
  inputAttachments,
  initialParameters,
  variant = "panel",
  menuPlacement = "above",
  toolbarLeading,
  submissionBlocked = false,
  onPromptChange,
  onInputImagesChange,
  onInputAttachmentsChange,
  onInputCapabilityChange,
  onParametersChange,
}: VideoCreationFormProps) {
  const t = useTranslation();
  const { showToast } = useToast();
  const { openPricing } = usePricingModal();
  const { data: session, status } = useSession();
  const { accountScope, capture } = useAccountOperation();
  const [videoEntitlement, setVideoEntitlement] = useState<{ scope: string; subscription: ClientBillingSummary["subscription"] } | null>(() => {
    const cached = getCachedBillingSummary(accountScope);
    return accountScope && cached ? { scope: accountScope, subscription: cached.subscription } : null;
  });
  const [failedEntitlementScope, setFailedEntitlementScope] = useState<string | null>(null);
  const entitlementReady = status === "unauthenticated" || (status === "authenticated" && !!accountScope && videoEntitlement?.scope === accountScope);
  const maxVideoResolution = maxVideoResolutionForSubscription(videoEntitlement?.scope === accountScope ? videoEntitlement?.subscription : null);
  const entitlementNotice = session && !entitlementReady ? failedEntitlementScope === accountScope
    ? t("Video allowance could not be checked. Reconnect or reload to retry; your draft is saved.")
    : t("Checking your video allowance…") : "";
  useEffect(() => {
    if (!accountScope) return;
    let current = true;
    const refresh = () => { void fetchBillingSummary(accountScope).then(summary => {
      if (!current) return;
      // A failed read is not proof of free-plan rights and must not rewrite a saved paid draft.
      if (!summary) { setFailedEntitlementScope(accountScope); return; }
      setFailedEntitlementScope(null);
      setVideoEntitlement({ scope: accountScope, subscription: summary.subscription });
    }); };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => { current = false; window.removeEventListener("focus", refresh); window.removeEventListener("online", refresh); };
  }, [accountScope]);
  const defaultOption = VIDEO_MODEL_OPTIONS[0];
  const [settingsAdjustment, setSettingsAdjustment] = useState<{ resolution?: string; duration?: number; ratio?: string } | null>(null);
  const changes = settingsAdjustment ? [
    settingsAdjustment.resolution && t("resolution to {value}", { value: settingsAdjustment.resolution }),
    settingsAdjustment.duration && t("duration to {value}", { value: t("{count} seconds", { count: settingsAdjustment.duration }) }),
    settingsAdjustment.ratio && t("aspect ratio to {value}", { value: t(settingsAdjustment.ratio) }),
  ].filter(Boolean) : [];
  const settingsNotice = changes.length ? t("Adjusted {changes} to match this model, its inputs and your plan.", { changes: changes.join(", ") }) : "";
  const [prompt, setPrompt] = useState(initialPrompt || "");
  const [uploadedImages, setUploadedImages] = useState<string[]>(
    initialImages || (initialImage ? [initialImage] : [])
  );
  const requestInputs = inputAttachments || uploadedImages.map((url) => ({ url, kind: "image" as const }));
  const inputImageCount = requestInputs.filter((input) => input.kind === "image").length;
  const hasVideoInput = requestInputs.some((input) => input.kind === "video");
  const [selectedModelName, setSelectedModelName] = useState<string>(
    canonicalVideoModelName(initialParameters?.model || getVideoModelName(defaultOption))
  );
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>(
    (initialParameters?.aspectRatio as VideoAspectRatio) || "Auto"
  );
  const [resolution, setResolution] = useState<VideoResolutionOption>(
    (initialParameters?.resolution as VideoResolutionOption) ||
      formatVideoResolution(defaultOption.resolution)
  );
  const [duration, setDuration] = useState<VideoModelOption["duration"]>(
    initialParameters?.duration || defaultOption.duration
  );


  const localActiveGenerationCountRef = useRef(activeGenerationCount ?? 0);

  const capabilityChangeRef = useRef(onInputCapabilityChange);
  const parametersChangeRef = useRef(onParametersChange);
  const initialImagesKey = initialImages?.join("\u0000");

  const updatePrompt = (value: string) => {
    setPrompt(value);
    onPromptChange?.(value);
  };

  const updateImages = (urls: string[]) => {
    setUploadedImages(urls);
    onInputImagesChange?.(urls);
  };

  const modelNameOptions = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const option of VIDEO_MODEL_OPTIONS) {

      const name = getVideoModelName(option);
      if (!seen.has(name)) { seen.add(name); names.push(name); }
    }
    return names;
  }, []);

  const optionsForModel = useMemo(
    () =>
      VIDEO_MODEL_OPTIONS.filter(
        (o) =>
          getVideoModelName(o) === selectedModelName &&
          DEFAULT_VIDEO_RESOLUTIONS.includes(formatVideoResolution(o.resolution)) &&
          (!entitlementReady || isVideoResolutionAllowed(o.resolution, maxVideoResolution)) &&
          !(o.family === "wan" && hasVideoInput && o.duration > 15)
      ),
    [selectedModelName, hasVideoInput, entitlementReady, maxVideoResolution]
  );

  const followsImage = videoFollowsInputRatio(selectedModelName, inputImageCount);
  const aspectRatioOptions = useMemo(() => followsImage ? ["Auto" as VideoAspectRatio] : getDisplayAspectRatios(optionsForModel), [optionsForModel, followsImage]);
  const resolutionOptions = useMemo(
    () => getDisplayResolutions(optionsForModel),
    [optionsForModel]
  );
  const durationOptions = useMemo(
    () => [...new Set(optionsForModel.map((o) => o.duration))].sort((a, b) => a - b),
    [optionsForModel]
  );
  const inputCapabilities = useMemo(
    () => getVideoInputCapabilities(selectedModelName),
    [selectedModelName]
  );
  const imagesOverLimit = inputImageCount > inputCapabilities.maxImages || (inputCapabilities.imageRequired && inputImageCount === 0);

  const selectedOption = optionsForModel.find(o => formatVideoResolution(o.resolution) === resolution && o.duration === duration);
  const creditsCost = selectedOption ? getVideoGenerationCredits(selectedOption, requestInputs) : undefined;
  const promptLimits = getVideoPromptLimits(selectedModelName);
  const referencePromptIssue = videoReferencePromptIssue(selectedModelName, prompt, requestInputs);
  const promptInvalid = !!videoPromptIssue(selectedModelName, prompt) || !!referencePromptIssue;
  const unavailableModel = !modelNameOptions.includes(selectedModelName);
  const showSound = !!selectedOption?.hasAudio;
  const sound = showSound ? "On" : "Off";
  const usesConcurrentGenerationLimit = activeGenerationCount !== undefined;
  const generationLimitReached = usesConcurrentGenerationLimit
    ? activeGenerationCount >= maxConcurrentGenerations
    : isGenerating;

  useEffect(() => {
    const adjustment: NonNullable<typeof settingsAdjustment> = {};
    if (resolutionOptions.length && !resolutionOptions.includes(resolution)) {
      setResolution(resolutionOptions[0]);
      adjustment.resolution = resolutionOptions[0];
    }
    if (durationOptions.length && !durationOptions.includes(duration)) {
      setDuration(durationOptions[0]);
      adjustment.duration = durationOptions[0];
    }
    if (aspectRatioOptions.length && !aspectRatioOptions.includes(aspectRatio)) {
      setAspectRatio(aspectRatioOptions[0]);
      adjustment.ratio = followsImage ? "follow the input image" : aspectRatioOptions[0];
    }
    if (adjustment.resolution || adjustment.duration || adjustment.ratio) setSettingsAdjustment(adjustment);
  }, [resolutionOptions, resolution, durationOptions, duration, aspectRatioOptions, aspectRatio, followsImage]);
  useEffect(() => {
    if (activeGenerationCount !== undefined) {
      localActiveGenerationCountRef.current = activeGenerationCount;
    }
  }, [activeGenerationCount]);
  useEffect(() => { if (initialPrompt !== undefined) setPrompt(initialPrompt); }, [initialPrompt]);
  useEffect(() => {
    if (initialImagesKey !== undefined) {
      setUploadedImages(initialImagesKey ? initialImagesKey.split("\u0000") : []);
    } else if (initialImage !== undefined) {
      setUploadedImages(initialImage ? [initialImage] : []);
    }
  }, [initialImage, initialImagesKey]);
  useEffect(() => { capabilityChangeRef.current = onInputCapabilityChange; }, [onInputCapabilityChange]);
  useEffect(() => { parametersChangeRef.current = onParametersChange; }, [onParametersChange]);
  useEffect(() => {
    capabilityChangeRef.current?.(inputCapabilities);
  }, [inputCapabilities]);
  useEffect(() => {
    parametersChangeRef.current?.({
      model: selectedModelName,
      resolution,
      aspectRatio,
      duration,
      audio: showSound ? sound : undefined,
    });
  }, [aspectRatio, duration, resolution, selectedModelName, showSound, sound]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { "image/*": [".png", ".jpg", ".jpeg", ".webp"] },
    maxFiles: inputCapabilities.maxImages,
    maxSize: inputCapabilities.maxImageBytes,
    onDrop: async (files) => {
      if (files.length === 0) return;
      try {
        const operation = capture();
        const blobs = await Promise.all(files.map((file) => uploadAccountMedia(file, "image", operation)));
        operation.assertCurrent();
        updateImages(blobs.map((blob) => blob.url));
      } catch (error) {
        if (!isAccountOperationCancelled(error)) showToast({ title: t("Upload failed"), message: t("Sign in and try uploading again."), variant: "warning" });
      }
    },
    onDropRejected: (rejections) => {
      const code = rejections.some((rejection) =>
        rejection.errors.some((error) => error.code === "file-too-large")
      )
        ? "file_too_large"
        : "unsupported_file_type";
      const display = getGenerationErrorDisplay(
        { errorCode: code },
        { mediaType: "video" }
      );
      showToast({
        title: t(display.title),
        message: `${t(display.message)} ${t(display.action)}`,
        variant: "warning",
      });
    },
  });

  const pollGenerationStatus = async (params: {
    taskId: string;
    modelOptionId: string;
    prompt: string;
    optimisticId: string;
    creditsCost: number;
    parameters: GenerationParameters;
  }) => {
    const operation = (captureGeneration || capture)();
    const data = await pollGenerationResult({
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      assertCurrent: operation.assertCurrent,
      read: () => axios.get("/api/veo/generate", {
        headers: operation.headers,
        signal: operation.signal,
        params: {
          taskId: params.taskId,
          modelOptionId: params.modelOptionId,
        },
      }),
    });

        onGenerate(
          data.videoUrl,
          data.taskId || params.taskId,
          data.prompt || params.prompt,
          params.optimisticId,
          data.parameters || params.parameters,
          data.inputUrls
        );
  };

  const handleGenerate = async () => {
    if (status === "loading") {
      return;
    }
    if (!session?.user) {

      await signInForCurrentEnvironment();
      return;
    }
    if (!entitlementReady || unavailableModel || submissionBlocked || imagesOverLimit || creditsCost == null || promptInvalid) return;
    if (!prompt.trim()) {
      const display = getGenerationErrorDisplay(
        { errorCode: "prompt_required" },
        { mediaType: "video" }
      );
      showToast({
        title: t(display.title),
        message: `${t(display.message)} ${t(display.action)}`,
        variant: "warning",
      });
      return;
    }
    if (!selectedOption) {
      showToast({
        title: t("Invalid settings"),
        message: t("Invalid model settings, please adjust and try again."),
        variant: "warning",
      });
      return;
    }
    if (
      generationLimitReached ||
      (usesConcurrentGenerationLimit &&
        localActiveGenerationCountRef.current >= maxConcurrentGenerations)
    ) {
      showToast({
        title: t("Generation limit reached"),
        message: t("You can run up to {count} video generations at once.", { count: maxConcurrentGenerations }),
        variant: "warning",
      });
      return;
    }
    if (usesConcurrentGenerationLimit) {
      localActiveGenerationCountRef.current += 1;
    }
    const requestPrompt = prompt.trim();
    // Generate an identifier only after the user submits this request.
    const optimisticId = `local-video-${crypto.randomUUID()}`;
    const generationParameters: GenerationParameters = {
      model: getVideoModelName(selectedOption),
      resolution,
      aspectRatio,
      duration,
      audio: showSound ? (sound === "Off" ? "Off" : "On") : undefined,
      inputKinds: requestInputs.map((input) => input.kind),
      mode: videoInputMode(selectedOption, requestInputs),
    };
    onGenerationStart?.({
      optimisticId,
      prompt: requestPrompt,
      parameters: generationParameters,
    });
    updatePrompt("");
    updateImages([]);
    onInputAttachmentsChange?.([]);
    setIsGenerating?.(true);
    const requestAspectRatio = aspectRatio === "Auto" ? undefined : aspectRatio;

    let accepted = false;
    try {
      const operation = (captureGeneration || capture)();
      const headers = await measurementHeaders(operation.headers, operation.signal);
      operation.assertCurrent();
      const response = await axios.post("/api/veo/generate", {
        prompt: requestPrompt,
        inputs: requestInputs.length > 0 ? requestInputs : undefined,
        modelOptionId: selectedOption.id,
        quotedCredits: creditsCost,
        aspectRatio: requestAspectRatio,
        generateAudio: showSound ? sound !== "Off" : false,
        runId: optimisticId,
      }, { headers, signal: operation.signal });
      operation.assertCurrent();
      if (response.data.success) {
        const taskId = response.data.taskId;
        const responsePrompt = response.data.prompt || prompt;
        if (taskId && onTaskIdChange) onTaskIdChange(taskId);
        if (response.data.pending && taskId) {
          accepted = true;
          onGenerationTaskCreated?.({
            optimisticId,
            taskId,
            prompt: responsePrompt,
            inputUrls: response.data.inputUrls,
          });
          await pollGenerationStatus({
            taskId,
            modelOptionId: response.data.modelOptionId || selectedOption.id,
            prompt: responsePrompt,
            optimisticId,
            creditsCost: response.data.creditsCost ?? creditsCost,
            parameters: response.data.parameters || generationParameters,
          });
          return;
        }

        if (response.data.videoUrl) {

          onGenerate(
            response.data.videoUrl,
            taskId,
            responsePrompt,
            optimisticId,
            response.data.parameters || generationParameters,
            response.data.inputUrls
          );
          return;
        }

        throw new Error("Generation did not return a video URL.");
      } else throw { response };
    } catch (error: any) {
      if (isAccountOperationCancelled(error)) return;
      if (!isConfirmedGenerationFailure(error, accepted)) {
        onGenerationUncertain?.({ optimisticId });
        showToast({ title: t("Status unavailable"), message: t(GENERATION_STATUS_UNAVAILABLE), variant: "warning" });
        return;
      }
      const errorDisplay = getGenerationErrorDisplay(
        error.response?.data || error,
        { mediaType: "video", status: error.response?.status }
      );
      const message = errorDisplay.message;
      if (error.response?.status === 402 || errorDisplay.code === "insufficient_credits") {
        openPricing();
      }

      onGenerationFailure?.({
        optimisticId,
        prompt: requestPrompt,
        error: message,
        errorCode: errorDisplay.code,
      });
      showToast({
        title: t(errorDisplay.title),
        message: `${translateGenerationMessage(t, errorDisplay.message)} ${t(errorDisplay.action)}`,
        variant: errorDisplay.retryable ? "error" : "warning",
      });
    } finally {
      if (usesConcurrentGenerationLimit) {
        localActiveGenerationCountRef.current = Math.max(
          0,
          localActiveGenerationCountRef.current - 1
        );
      }
      setIsGenerating?.(false);
    }
  };

  // ── Trigger button shared class ──────────────────────────────────────────
  const settingsControl = <GenerationSettings placement={menuPlacement} models={modelNameOptions.map(name => ({ id: name, label: name }))} model={selectedModelName} onModel={name => { setSelectedModelName(name); if (name === "Kling 4.0" && name !== selectedModelName) { setResolution("720P"); setDuration(5); setAspectRatio("Auto"); } }} ratios={aspectRatioOptions} ratio={aspectRatio} onRatio={v => setAspectRatio(v as VideoAspectRatio)} resolutions={resolutionOptions} resolution={resolution} onResolution={v => setResolution(v as VideoResolutionOption)} durations={durationOptions} duration={duration} onDuration={setDuration} followsImage={followsImage} notice={[entitlementNotice, referencePromptIssue && t(referencePromptIssue), selectedModelName === "Kling 4.0" ? t("Use @image_1 and @video_1 to refer to numbered attachments. Source video audio is not retained.") : "", unavailableModel ? t("{model} is no longer available. Choose an available model to recheck settings and price.", { model: selectedModelName }) : settingsNotice, hasVideoInput && creditsCost == null ? t("Check reference video durations to calculate the price.") : "", hasVideoInput && selectedModelName === "Wan 3.0 Video" ? t("With a reference video, output is limited to 15 seconds.") : ""].filter(Boolean).join(" ")} />;

  if (variant === "composer") {
    return (
      <div className="mt-2 space-y-2">
        <div className="relative h-20">
          <Textarea
            value={prompt}
            onChange={(event) => updatePrompt(event.target.value)}
            placeholder={t("Describe the video you want to create...")}
            className="h-20 min-h-20 resize-none border-0 bg-transparent px-1 pb-1 pt-1 shadow-none focus-visible:ring-0"
            maxLength={promptLimits.max}
          />
        </div>
        <div className="flex min-h-12 items-start gap-1 border-t border-border pt-2">
          {toolbarLeading}
          {settingsControl}
          <Button type="button" onClick={handleGenerate} disabled={status === "loading" || (!!session && (!entitlementReady || generationLimitReached || promptInvalid || creditsCost == null || unavailableModel || !selectedOption || submissionBlocked || imagesOverLimit))} className="ml-auto h-10 gap-2 px-4">
            <span>{t("{count} credits", { count: creditsCost ?? "—" })}</span><Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Image Upload */}
      <div className="space-y-2">
        <label className="block text-sm font-medium text-foreground">{t("Image")}</label>
        {uploadedImages.length > 0 ? (
          <div className="relative w-full aspect-video overflow-hidden rounded-2xl border border-border/50 bg-surface-soft shadow-sm">
            <img src={uploadedImages[0]} alt={t("Uploaded")} className="w-full h-full object-contain" />
            <button
              onClick={() => updateImages([])}
              className="absolute right-2 top-2 rounded-full border border-border/50 bg-background p-1.5 text-muted-foreground shadow-sm transition-all duration-300 hover:text-foreground hover:shadow-md active:scale-[0.98]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div
            {...getRootProps()}
            className={`aspect-video flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-input bg-surface-soft/70 transition-all duration-300 ${
              isDragActive ? "border-muted-foreground bg-surface-strong" : "hover:border-muted-foreground hover:bg-surface-strong/60"
            }`}
          >
            <input {...getInputProps()} />
            <Upload className="mb-3 h-9 w-9 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {isDragActive ? t("Drop image file") : t("Click or drop an image to upload")}
            </p>
          </div>
        )}
      </div>

      {/* Prompt */}
      <div className="space-y-2">
        <label className="block text-sm font-medium text-foreground">{t("Prompt")}</label>
        <textarea
          value={prompt}
          onChange={(e) => updatePrompt(e.target.value)}
          placeholder={t("Describe the video you want to create...")}
          className="h-36 w-full resize-none rounded-2xl border border-border/50 bg-background px-4 py-3 text-sm text-foreground shadow-sm transition-all duration-300 placeholder:text-muted-foreground focus:border-input focus:outline-none focus:ring-2 focus:ring-input"
          maxLength={promptLimits.max}
        />
      </div>

      <div className="space-y-4">
        <div className="flex">{settingsControl}</div>

        <Button
          onClick={handleGenerate}
          disabled={
            status === "loading" ||
            (!!session && (!entitlementReady || generationLimitReached || promptInvalid || creditsCost == null || unavailableModel || !selectedOption || imagesOverLimit))
          }
          className="w-full rounded-xl border-0 bg-primary text-primary-foreground shadow-sm transition-all duration-300 hover:bg-primary/90 active:scale-[0.98] disabled:opacity-50"
          size="lg"
        >
          {status === "loading" ? (
            <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t("Checking session...")}</>
          ) : !session ? (
            t(getSignInLabel())
          ) : usesConcurrentGenerationLimit && generationLimitReached ? (
            t("Generating {current}/{total}", { current: maxConcurrentGenerations, total: maxConcurrentGenerations })
          ) : isGenerating ? (
            <><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t("Generating...")}</>
          ) : t("Generate")}
        </Button>

        <p className="text-xs text-muted-foreground">
          {t("This generation will cost {count} credits.", { count: creditsCost ?? "—" })}
        </p>
      </div>
    </div>
  );
}
