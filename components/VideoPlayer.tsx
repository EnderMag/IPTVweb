"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Hls from "hls.js";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Star,
  Radio,
  Tv,
  Globe,
  Server,
  Activity,
  Copy,
  Check,
  AudioLines,
  Settings2,
  Download,
} from "lucide-react";
import type { Channel, StreamFormat, StreamMode } from "@/lib/iptv/types";
import { getHttpStatusDetail } from "@/lib/iptv/http-status";
import { sanitizeFilename, triggerDirectProxyDownload } from "@/lib/iptv/download";
import { useIPTVStore } from "@/store/use-iptv-store";

interface StreamStats {
  width: number;
  height: number;
  fps: number | null;
  bitrateMbps: number | null;
  codec: string | null;
}

function getQualityLabel(height: number): {
  label: string;
  badgeClass: string;
} {
  if (height >= 2160) {
    return {
      label: "4K UHD",
      badgeClass: "bg-amber-500/20 text-amber-300 border-amber-400/40",
    };
  }
  if (height >= 1440) {
    return {
      label: "1440p QHD",
      badgeClass: "bg-violet-500/20 text-violet-300 border-violet-400/40",
    };
  }
  if (height >= 1080) {
    return {
      label: "1080p FHD",
      badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
    };
  }
  if (height >= 720) {
    return {
      label: "720p HD",
      badgeClass: "bg-sky-500/20 text-sky-300 border-sky-400/40",
    };
  }
  if (height > 0) {
    return {
      label: `${height}p SD`,
      badgeClass: "bg-zinc-500/20 text-zinc-300 border-zinc-400/30",
    };
  }
  return {
    label: "LIVE",
    badgeClass: "bg-indigo-500/20 text-indigo-300 border-indigo-400/30",
  };
}

function formatCodecLabel(codec?: string | null): string | null {
  if (!codec) return null;
  const lower = codec.toLowerCase();
  if (lower.includes("avc1") || lower.includes("h264")) return "H.264";
  if (lower.includes("hev1") || lower.includes("hvc1") || lower.includes("hevc"))
    return "HEVC";
  if (lower.includes("vp9")) return "VP9";
  if (lower.includes("av01")) return "AV1";
  return codec.split(".")[0]?.toUpperCase() || null;
}

function isUnsupportedBrowserAudioCodec(codec?: string | null): boolean {
  if (!codec) return false;
  const lower = codec.toLowerCase();
  return (
    lower.includes("ac-3") ||
    lower.includes("ec-3") ||
    lower.includes("ac3") ||
    lower.includes("eac3") ||
    lower.includes("dts") ||
    lower.includes("mp4a.a5") ||
    lower.includes("mp4a.a6")
  );
}

async function checkBrowserAudioCodecSupport(codec?: string | null): Promise<boolean> {
  if (!codec) return true;
  if (isUnsupportedBrowserAudioCodec(codec)) {
    if (
      typeof MediaSource !== "undefined" &&
      MediaSource.isTypeSupported(`video/mp4; codecs="${codec}"`)
    ) {
      return true;
    }
    if (
      typeof window !== "undefined" &&
      "AudioDecoder" in window &&
      typeof (window as unknown as { AudioDecoder?: { isConfigSupported?: (cfg: { codec: string; sampleRate: number; numberOfChannels: number }) => Promise<{ supported: boolean }> } }).AudioDecoder?.isConfigSupported === "function"
    ) {
      try {
        const res = await (window as unknown as { AudioDecoder: { isConfigSupported: (cfg: { codec: string; sampleRate: number; numberOfChannels: number }) => Promise<{ supported: boolean }> } }).AudioDecoder.isConfigSupported({
          codec,
          sampleRate: 48000,
          numberOfChannels: 2,
        });
        return Boolean(res?.supported);
      } catch {
        return false;
      }
    }
    return false;
  }
  return true;
}

function formatDurationSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

interface VideoPlayerProps {
  channel: Channel | null;
  title?: string;
  subtitle?: string;
  isLive?: boolean;
  isNativeVideo?: boolean;
  isResolving?: boolean;
  externalError?: string | null;
  streamUrl: string | null;
  directUrl?: string | null;
  streamMode: StreamMode;
  streamFormat: StreamFormat;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onChangeStreamMode: (mode: StreamMode) => void;
  onChangeStreamFormat: (format: StreamFormat) => void;
}

export function VideoPlayer({
  channel,
  title,
  subtitle,
  isLive = true,
  isNativeVideo = false,
  isResolving = false,
  externalError = null,
  streamUrl,
  directUrl,
  streamMode,
  streamFormat,
  isFavorite,
  onToggleFavorite,
  onChangeStreamMode,
  onChangeStreamFormat,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [audioWarning, setAudioWarning] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [useTranscodeAudio, setUseTranscodeAudio] = useState(false);
  const [transcoderAvailable, setTranscoderAvailable] = useState(false);
  const [showWorkerSettings, setShowWorkerSettings] = useState(false);
  const [stats, setStats] = useState<StreamStats>({
    width: 0,
    height: 0,
    fps: null,
    bitrateMbps: null,
    codec: null,
  });
  const [reloadKey, setReloadKey] = useState(0);

  const { autoTranscodeAudio, ffmpegWorkerUrl, setFfmpegWorkerUrl } =
    useIPTVStore();

  // Reset transcode override when changing channel/stream
  useEffect(() => {
    setUseTranscodeAudio(false);
  }, [streamUrl]);

  // Check if FFmpeg transcoder (env worker or local binary) is available
  useEffect(() => {
    let active = true;
    const workerParam = ffmpegWorkerUrl.trim()
      ? `&worker=${encodeURIComponent(ffmpegWorkerUrl.trim())}`
      : "";
    fetch(`/api/transcode?status=1${workerParam}`)
      .then((r) => r.json())
      .then((data: { available?: boolean }) => {
        if (active) setTranscoderAvailable(Boolean(data?.available));
      })
      .catch(() => {
        if (active) setTranscoderAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [ffmpegWorkerUrl]);

  const effectiveTranscodeUrl =
    useTranscodeAudio && directUrl
      ? ffmpegWorkerUrl.trim()
        ? `${ffmpegWorkerUrl.trim().replace(/\/+$/, "")}/transcode?url=${encodeURIComponent(directUrl)}`
        : `/api/transcode?url=${encodeURIComponent(directUrl)}`
      : null;

  const activePlaybackUrl = effectiveTranscodeUrl || streamUrl;
  const activeIsNativeVideo = Boolean(effectiveTranscodeUrl) || isNativeVideo;

  const handleRetry = useCallback(() => {
    setError(null);
    setErrorCode(null);
    setReloadKey((k) => k + 1);
  }, []);

  const displayTitle = title || channel?.name || "";
  const hasMedia = Boolean(activePlaybackUrl && (channel?.id || title));

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activePlaybackUrl || !hasMedia) return;

    let hls: Hls | null = null;
    let mpegtsPlayer: {
      attachMediaElement: (el: HTMLMediaElement) => void;
      load: () => void;
      play: () => Promise<void> | void;
      destroy: () => void;
      on: (event: string, cb: (...args: unknown[]) => void) => void;
    } | null = null;
    let cancelled = false;

    setError(null);
    setErrorCode(null);
    setAudioWarning(null);
    setIsBuffering(true);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setStats({ width: 0, height: 0, fps: null, bitrateMbps: null, codec: null });

    const startPlayback = async () => {
      try {
        if (activeIsNativeVideo) {
          video.src = activePlaybackUrl;
          video.play().catch(() => {});
          return;
        }

        if (streamFormat === "ts") {
          const mpegtsModule = await import("mpegts.js");
          const mpegts = mpegtsModule.default;

          if (cancelled) return;

          if (!mpegts.isSupported()) {
            setError(
              "La lecture MPEG-TS (.ts) n'est pas supportée par ce navigateur. Essayez le format HLS (.m3u8)."
            );
            setIsBuffering(false);
            return;
          }

          const absoluteStreamUrl = new URL(
            activePlaybackUrl,
            window.location.origin
          ).toString();

          mpegtsPlayer = mpegts.createPlayer(
            {
              type: "mpegts",
              isLive: true,
              url: absoluteStreamUrl,
            },
            {
              enableWorker: true,
              enableStashBuffer: true,
              stashInitialSize: 1024 * 1024,
              liveBufferLatencyChasing: false,
            }
          );

          mpegtsPlayer.attachMediaElement(video);
          mpegtsPlayer.on(
            mpegts.Events.MEDIA_INFO,
            (info: unknown) => {
              if (cancelled || !info || typeof info !== "object") return;
              const mediaInfo = info as {
                width?: number;
                height?: number;
                fps?: number;
                videoCodec?: string;
                audioCodec?: string;
              };
              if (mediaInfo.audioCodec) {
                checkBrowserAudioCodecSupport(mediaInfo.audioCodec).then(
                  (supported) => {
                    if (cancelled || supported) return;
                    if (autoTranscodeAudio && transcoderAvailable && directUrl) {
                      setUseTranscodeAudio(true);
                    } else {
                      setAudioWarning(
                        `Codec audio (${mediaInfo.audioCodec}) non décodé par ce navigateur.`
                      );
                    }
                  }
                );
              }
              setStats((prev) => ({
                ...prev,
                width: mediaInfo.width || prev.width,
                height: mediaInfo.height || prev.height,
                fps: mediaInfo.fps ? Math.round(mediaInfo.fps) : prev.fps,
                codec: formatCodecLabel(mediaInfo.videoCodec) || prev.codec,
              }));
            }
          );
          mpegtsPlayer.on(
            mpegts.Events.ERROR,
            (_type: unknown, _detail: unknown, info: unknown) => {
              if (cancelled) return;
              const errInfo = info as { code?: number; msg?: string } | undefined;
              const code =
                errInfo?.code && errInfo.code >= 100 ? errInfo.code : null;
              setErrorCode(code);
              setError(
                errInfo?.msg ||
                  "Impossible de lire le flux MPEG-TS. Le serveur ne répond pas ou bloque le format."
              );
              setIsBuffering(false);
            }
          );
          mpegtsPlayer.load();
          await Promise.resolve(mpegtsPlayer.play()).catch(() => {});
          return;
        }

        // HLS (.m3u8)
        if (Hls.isSupported()) {
          hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            backBufferLength: 30,
            maxBufferLength: 45,
            maxMaxBufferLength: 90,
            maxBufferSize: 120 * 1000 * 1000,
            fragLoadingTimeOut: 45000,
            manifestLoadingTimeOut: 20000,
            fragLoadingMaxRetry: 4,
            levelLoadingMaxRetry: 4,
            abrEwmaDefaultEstimate: 5_000_000,
          });

          const syncHlsLevelStats = (levelIndex: number) => {
            if (!hls || cancelled) return;
            const level = hls.levels?.[levelIndex];
            if (!level) return;
            if (level.audioCodec) {
              checkBrowserAudioCodecSupport(level.audioCodec).then(
                (supported) => {
                  if (cancelled || supported) return;
                  if (autoTranscodeAudio && transcoderAvailable && directUrl) {
                    setUseTranscodeAudio(true);
                  } else {
                    setAudioWarning(
                      `Audio Dolby (${level.audioCodec}) non supporté par le navigateur.`
                    );
                  }
                }
              );
            }
            const frameRateAttr = level.attrs?.["FRAME-RATE"];
            const parsedFps = frameRateAttr ? Math.round(Number(frameRateAttr)) : null;
            setStats((prev) => ({
              width: level.width || prev.width,
              height: level.height || prev.height,
              fps: parsedFps && !Number.isNaN(parsedFps) ? parsedFps : prev.fps,
              bitrateMbps: level.bitrate
                ? Math.round((level.bitrate / 1_000_000) * 10) / 10
                : prev.bitrateMbps,
              codec: formatCodecLabel(level.videoCodec) || prev.codec,
            }));
          };

          hls.loadSource(activePlaybackUrl);
          hls.attachMedia(video);

          hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
            if (!cancelled) {
              if (data.levels?.length) {
                const idx =
                  hls && hls.currentLevel >= 0 ? hls.currentLevel : 0;
                syncHlsLevelStats(idx);
              }
              video.play().catch(() => {});
            }
          });

          hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
            syncHlsLevelStats(data.level);
          });

          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (cancelled) return;

            const httpCode =
              typeof data.response?.code === "number" && data.response.code > 0
                ? data.response.code
                : null;

            if (
              data.details === Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR ||
              data.details === Hls.ErrorDetails.BUFFER_INCOMPATIBLE_CODECS_ERROR
            ) {
              setErrorCode(httpCode);
              setError(
                "Codec vidéo/audio non supporté par ce navigateur (souvent H.265/HEVC ou AC3 sur les chaînes > 720p). Essayez le format MPEG-TS (.ts) ou un autre navigateur."
              );
              setIsBuffering(false);
              return;
            }

            if (!data.fatal) return;

            if (
              data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR &&
              streamFormat === "m3u8"
            ) {
              onChangeStreamFormat("ts");
              return;
            }

            if (httpCode) {
              setErrorCode(httpCode);
            }

            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                setError(
                  streamMode === "direct"
                    ? "Erreur réseau (CORS ou Mixed Content HTTP/HTTPS). Essayez de passer en mode Proxy API."
                    : "Le flux ne répond pas ou a été refusé par le serveur."
                );
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                hls?.recoverMediaError();
                return;
              default:
                setError("Format de flux non supporté ou flux corrompu.");
                break;
            }
            setIsBuffering(false);
          });
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          // Native HLS (Safari / iOS)
          video.src = activePlaybackUrl;
          video.play().catch(() => {});
        } else {
          setError("Votre navigateur ne supporte pas la lecture HLS.");
          setIsBuffering(false);
        }
      } catch {
        if (!cancelled) {
          setError("Erreur lors de l'initialisation du lecteur vidéo.");
          setIsBuffering(false);
        }
      }
    };

    startPlayback();

    return () => {
      cancelled = true;
      video.pause();
      if (hls) {
        hls.detachMedia();
        hls.destroy();
      }
      if (mpegtsPlayer) {
        try {
          mpegtsPlayer.destroy();
        } catch {
          // Ignore cleanup errors
        }
      }
      video.removeAttribute("src");
      video.load();
    };
  }, [
    activePlaybackUrl,
    hasMedia,
    activeIsNativeVideo,
    streamFormat,
    streamMode,
    reloadKey,
  ]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  // Measure live resolution & FPS from video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isPlaying) return;

    let lastFrames = video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
    let lastTime = performance.now();

    const interval = setInterval(() => {
      const now = performance.now();
      const elapsedSec = (now - lastTime) / 1000;
      const quality = video.getVideoPlaybackQuality?.();

      let measuredFps: number | null = null;
      if (quality && elapsedSec > 0.3) {
        const deltaFrames = quality.totalVideoFrames - lastFrames;
        if (deltaFrames >= 0) {
          measuredFps = Math.round(deltaFrames / elapsedSec);
        }
        lastFrames = quality.totalVideoFrames;
        lastTime = now;
      }

      setStats((prev) => ({
        ...prev,
        width: video.videoWidth || prev.width,
        height: video.videoHeight || prev.height,
        fps:
          measuredFps && measuredFps > 0
            ? measuredFps
            : prev.fps,
      }));
    }, 1000);

    const audioCheckTimer = setTimeout(() => {
      const vid = video as HTMLVideoElement & {
        mozHasAudio?: boolean;
        webkitAudioDecodedByteCount?: number;
        audioTracks?: { length: number };
      };
      const noMozAudio = vid.mozHasAudio === false;
      const noWebkitAudio =
        typeof vid.webkitAudioDecodedByteCount === "number" &&
        vid.webkitAudioDecodedByteCount === 0;
      const noAudioTracks =
        vid.audioTracks !== undefined && vid.audioTracks.length === 0;

      if (noMozAudio || noWebkitAudio || noAudioTracks) {
        if (
          autoTranscodeAudio &&
          transcoderAvailable &&
          directUrl &&
          !useTranscodeAudio
        ) {
          setUseTranscodeAudio(true);
        } else {
          setAudioWarning(
            "Aucune piste audio décodée (souvent Dolby E-AC-3 / AC-3 sur les chaînes 4K, non supporté par ce navigateur)."
          );
        }
      }
    }, 3000);

    return () => {
      clearInterval(interval);
      clearTimeout(audioCheckTimer);
    };
  }, [isPlaying, autoTranscodeAudio, transcoderAvailable, directUrl, useTranscodeAudio]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    setIsMuted((prev) => !prev);
  };

  const toggleFullscreen = async () => {
    const container = containerRef.current;
    if (!container) return;
    if (!document.fullscreenElement) {
      await container.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  };

  if (isResolving) {
    return (
      <div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-8 text-center">
        <Loader2 className="mb-3 h-10 w-10 animate-spin text-indigo-400" />
        <h2 className="text-base font-semibold text-zinc-200">
          {displayTitle || "Connexion au flux..."}
        </h2>
        <p className="mt-1 text-xs text-zinc-500">
          Récupération du lien de lecture auprès du portail...
        </p>
      </div>
    );
  }

  if (externalError) {
    return (
      <div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-8 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-500/15 text-red-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold text-zinc-200">
          Impossible de lancer la lecture
        </h2>
        <p className="mt-1.5 max-w-md text-xs text-red-300">{externalError}</p>
      </div>
    );
  }

  if (!hasMedia) {
    return (
      <div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-8 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-800/80 text-zinc-400">
          <Tv className="h-8 w-8" />
        </div>
        <h2 className="text-lg font-semibold text-zinc-200">
          Sélectionnez une chaîne
        </h2>
        <p className="mt-1.5 max-w-sm text-sm text-zinc-500">
          Choisissez une catégorie puis cliquez sur une chaîne dans la liste
          pour démarrer la lecture en direct.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Video Container */}
      <div
        ref={containerRef}
        className="group relative flex aspect-video w-full flex-1 items-center justify-center overflow-hidden rounded-2xl border border-zinc-800/80 bg-black shadow-2xl"
      >
        <video
          ref={videoRef}
          playsInline
          onClick={togglePlay}
          onPlay={() => {
            setIsPlaying(true);
            setIsBuffering(false);
          }}
          onPause={() => setIsPlaying(false)}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => {
            setIsBuffering(false);
            setError(null);
          }}
          onCanPlay={() => setIsBuffering(false)}
          onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime ?? 0)}
          onLoadedMetadata={() =>
            setDuration(videoRef.current?.duration ?? 0)
          }
          onDurationChange={() =>
            setDuration(videoRef.current?.duration ?? 0)
          }
          onError={() => {
            if (!error) {
              setError("Erreur de lecture vidéo sur ce flux.");
              setIsBuffering(false);
            }
          }}
          className="h-full w-full cursor-pointer object-contain"
        />

        {/* Top overlay bar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 bg-gradient-to-b from-black/85 via-black/40 to-transparent p-3.5 sm:p-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white shadow-sm ${
                isLive ? "bg-red-600/90" : "bg-indigo-600/90"
              }`}
            >
              <Radio className={`h-3 w-3 ${isLive ? "animate-pulse" : ""}`} />
              {isLive ? "Direct" : "VOD / Replay"}
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-white drop-shadow sm:text-base">
                {displayTitle}
              </h3>
              {subtitle && (
                <p className="truncate text-[11px] text-zinc-300/90">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Top-Right Telemetry HUD + Favorite */}
          <div className="flex shrink-0 items-center gap-2">
            {(stats.height > 0 || stats.fps) && !error && (
              <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950/75 px-2.5 py-1 text-[11px] font-medium text-zinc-200 shadow-lg backdrop-blur-md">
                {(() => {
                  const q = getQualityLabel(stats.height);
                  return (
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${q.badgeClass}`}
                    >
                      {q.label}
                    </span>
                  );
                })()}
                {stats.width > 0 && stats.height > 0 && (
                  <span className="hidden font-mono text-zinc-300 md:inline">
                    {stats.width}×{stats.height}
                  </span>
                )}
                {stats.fps && (
                  <span className="inline-flex items-center gap-1 font-mono text-emerald-300">
                    <Activity className="h-3 w-3 text-emerald-400" />
                    {stats.fps} fps
                  </span>
                )}
                {stats.bitrateMbps && (
                  <span className="hidden font-mono text-zinc-400 lg:inline">
                    • {stats.bitrateMbps} Mbps
                  </span>
                )}
                {stats.codec && (
                  <span className="hidden rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300 xl:inline">
                    {stats.codec}
                  </span>
                )}
                {useTranscodeAudio && (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <AudioLines className="h-3 w-3" />
                    AAC 2.0
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onToggleFavorite}
              className="pointer-events-auto rounded-xl border border-white/10 bg-zinc-950/75 p-2 text-zinc-300 backdrop-blur-md transition hover:bg-zinc-800 hover:text-amber-400"
              title={isFavorite ? "Retirer des favoris" : "Ajouter aux favoris"}
            >
              <Star
                className={`h-4 w-4 ${
                  isFavorite ? "fill-amber-400 text-amber-400" : ""
                }`}
              />
            </button>
          </div>
        </div>

        {/* Buffering indicator */}
        {isBuffering && !error && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/40 backdrop-blur-[1px]">
            <Loader2 className="h-10 w-10 animate-spin text-indigo-400" />
            <span className="mt-2.5 text-xs font-medium text-zinc-300">
              Chargement du flux...
            </span>
          </div>
        )}

        {/* Error overlay */}
        {error && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-zinc-950/92 p-6 text-center backdrop-blur-sm">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-500/15 text-red-400 ring-1 ring-red-500/30">
              <AlertTriangle className="h-6 w-6" />
            </div>

            {(() => {
              const httpDetail = getHttpStatusDetail(errorCode);
              if (!httpDetail) return null;
              return (
                <div className="mb-3 flex flex-col items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-3 py-1 font-mono text-xs font-bold text-red-300">
                    HTTP {httpDetail.code} — {httpDetail.title}
                  </span>
                  <p className="max-w-md text-xs text-zinc-300">
                    {httpDetail.description}
                  </p>
                </div>
              );
            })()}

            <p className="max-w-md text-sm font-medium text-zinc-200">
              {error}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Réessayer
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeStreamMode(
                    streamMode === "proxy" ? "direct" : "proxy"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
              >
                Basculer en mode{" "}
                {streamMode === "proxy" ? "Direct" : "Proxy API"}
              </button>
            </div>
          </div>
        )}

        {/* Bottom controls bar */}
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-black/95 via-black/60 to-transparent px-4 py-3 opacity-100 transition-opacity duration-200 sm:opacity-0 sm:group-hover:opacity-100">
          {!isLive && duration > 0 && Number.isFinite(duration) && (
            <div className="flex items-center gap-2.5 text-[11px] font-mono text-zinc-300">
              <span>{formatDurationSec(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration}
                step={1}
                value={currentTime}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (videoRef.current) {
                    videoRef.current.currentTime = val;
                  }
                  setCurrentTime(val);
                }}
                className="h-1.5 flex-1 cursor-pointer accent-indigo-500"
                aria-label="Progression"
              />
              <span>{formatDurationSec(duration)}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white backdrop-blur transition hover:bg-white/20"
              aria-label={isPlaying ? "Pause" : "Lecture"}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4 translate-x-0.5" />
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
                aria-label={isMuted ? "Activer le son" : "Couper le son"}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  if (val > 0 && isMuted) setIsMuted(false);
                }}
                className="h-1.5 w-20 cursor-pointer accent-indigo-500"
                aria-label="Volume"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
            aria-label={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
          >
            {isFullscreen ? (
              <Minimize className="h-4 w-4" />
            ) : (
              <Maximize className="h-4 w-4" />
            )}
          </button>
          </div>
        </div>
      </div>

      {/* Non-blocking 4K / Audio compatibility notice */}
      {(audioWarning || (stats.height >= 2160 && streamMode === "proxy")) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              {audioWarning
                ? `${audioWarning} Essayez MPEG-TS (.ts) ou copiez l'URL pour VLC.`
                : "Flux 4K détecté via Proxy API : passez en mode Direct si la lecture saccade."}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {audioWarning && transcoderAvailable && directUrl && !useTranscodeAudio && (
              <button
                type="button"
                onClick={() => setUseTranscodeAudio(true)}
                className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
              >
                Transcoder Audio en AAC (FFmpeg)
              </button>
            )}
            {stats.height >= 2160 && streamMode === "proxy" && !useTranscodeAudio && (
              <button
                type="button"
                onClick={() => onChangeStreamMode("direct")}
                className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/30"
              >
                Passer en Direct (4K)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Optional FFmpeg Worker URL config */}
      {showWorkerSettings && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-4 py-2.5 text-xs">
          <span className="font-medium text-zinc-300">
            Worker FFmpeg (optionnel) :
          </span>
          <input
            type="text"
            value={ffmpegWorkerUrl}
            onChange={(e) => setFfmpegWorkerUrl(e.target.value)}
            placeholder="https://mon-worker-ffmpeg.exemple.com"
            className="min-w-[240px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-indigo-500"
          />
          <span className="text-[11px] text-zinc-400">
            {transcoderAvailable
              ? "Worker actif (prêt pour AC-3 / E-AC-3 → AAC 2.0)"
              : "Aucun worker détecté (FFmpeg local ou FFMPEG_WORKER_URL requis)"}
          </span>
        </div>
      )}

      {/* Stream options bar (Direct vs Proxy & Format) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/60 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-zinc-400">
          <span className="font-medium text-zinc-200">{displayTitle}</span>
          {channel?.id && (
            <>
              <span className="text-zinc-600">•</span>
              <span>ID #{channel.id}</span>
            </>
          )}
          {directUrl && (
            <>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(directUrl).catch(() => {});
                  setCopiedUrl(true);
                  setTimeout(() => setCopiedUrl(false), 2000);
                }}
                className="ml-1 inline-flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-800/80 px-2 py-0.5 text-[11px] text-zinc-300 transition hover:bg-zinc-700"
                title="Copier l'URL directe pour ouvrir dans VLC"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copié !
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    URL VLC
                  </>
                )}
              </button>
              {!isLive && (
                <button
                  type="button"
                  onClick={() => {
                    const extMatch = directUrl.match(/\.([a-z0-9]{2,5})(?:$|\?)/i);
                    const ext = extMatch?.[1] || "mp4";
                    triggerDirectProxyDownload(
                      directUrl,
                      sanitizeFilename(displayTitle || "video", ext)
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-600/20 px-2 py-0.5 text-[11px] font-medium text-indigo-300 transition hover:bg-indigo-600/30"
                  title="Télécharger la vidéo"
                >
                  <Download className="h-3 w-3" />
                  Télécharger
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Audio AAC FFmpeg Transcode Toggle */}
          {directUrl && (
            <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
              <button
                type="button"
                disabled={!transcoderAvailable && !useTranscodeAudio}
                onClick={() => setUseTranscodeAudio((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  useTranscodeAudio
                    ? "bg-emerald-600 text-white"
                    : transcoderAvailable
                    ? "text-zinc-400 hover:text-zinc-200"
                    : "cursor-not-allowed text-zinc-600"
                }`}
                title={
                  transcoderAvailable
                    ? "Forcer le transcodage audio FFmpeg (AC-3/E-AC-3 → AAC 2.0 192k, vidéo intacte)"
                    : "Configurez un Worker FFmpeg pour transcoder l'audio E-AC-3"
                }
              >
                <AudioLines className="h-3 w-3" />
                Audio AAC
              </button>
              <button
                type="button"
                onClick={() => setShowWorkerSettings((prev) => !prev)}
                className={`rounded-md p-1 transition ${
                  showWorkerSettings
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
                title="Configurer l'URL du Worker FFmpeg"
              >
                <Settings2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Stream Mode Toggle */}
          <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
            <button
              type="button"
              onClick={() => onChangeStreamMode("proxy")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                streamMode === "proxy"
                  ? "bg-indigo-600 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Relayer le flux via /api/stream (évite CORS et Mixed Content)"
            >
              <Server className="h-3 w-3" />
              Proxy API
            </button>
            <button
              type="button"
              onClick={() => onChangeStreamMode("direct")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                streamMode === "direct"
                  ? "bg-indigo-600 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Lecture directe depuis le navigateur (économise la bande passante Vercel)"
            >
              <Globe className="h-3 w-3" />
              Direct
            </button>
          </div>

          {/* Stream Format Toggle */}
          <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
            <button
              type="button"
              onClick={() => onChangeStreamFormat("m3u8")}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                streamFormat === "m3u8"
                  ? "bg-zinc-800 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              HLS (.m3u8)
            </button>
            <button
              type="button"
              onClick={() => onChangeStreamFormat("ts")}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                streamFormat === "ts"
                  ? "bg-zinc-800 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              MPEG-TS (.ts)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
