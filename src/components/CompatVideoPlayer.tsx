import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Film,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  formatAudioTrackLabel,
  looksLikeIncompatibleAudioMedia,
  MediaProbeResult,
} from '../core/mediaProbeUtils';

interface CompatVideoPlayerProps {
  sourceKey: string;
  fileName: string;
  contentType?: string;
  durationHintSeconds?: number;
  posterUrl?: string;
  nativeSrc: string;
  compatSrcBase: string;
  probeFn: () => Promise<MediaProbeResult>;
  autoPlay?: boolean;
  maxHeightClass?: string;
  fallbackNote?: string;
  onEnded?: () => void;
  cinemaMode?: boolean;
  cinemaTitle?: string;
  cinemaSubtitle?: string;
  onBack?: () => void;
  onNextEpisode?: () => void;
  nextEpisodeLabel?: string;
  onToggleEpisodes?: () => void;
  episodesCount?: number;
  drawerOpen?: boolean;
  onEdit?: () => void;
}

function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function CompatVideoPlayer({
  sourceKey,
  fileName,
  contentType,
  durationHintSeconds = 0,
  posterUrl,
  nativeSrc,
  compatSrcBase,
  probeFn,
  autoPlay = true,
  maxHeightClass = 'max-h-[68vh]',
  fallbackNote,
  onEnded,
  cinemaMode = false,
  cinemaTitle,
  cinemaSubtitle,
  onBack,
  onNextEpisode,
  nextEpisodeLabel,
  onToggleEpisodes,
  episodesCount = 0,
  drawerOpen = false,
  onEdit,
}: CompatVideoPlayerProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const probeFnRef = useRef(probeFn);
  probeFnRef.current = probeFn;
  const wantPlayRef = useRef(autoPlay);
  const nativeFailedBeforeProbeRef = useRef(false);
  const nativeAutoFallbackTriedRef = useRef(false);
  const hideHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const likelyIncompatible = useMemo(
    () => looksLikeIncompatibleAudioMedia(fileName, contentType),
    [fileName, contentType]
  );

  const [probingInitial, setProbingInitial] = useState(likelyIncompatible);
  const [probe, setProbe] = useState<MediaProbeResult | null>(null);
  const [compatMode, setCompatMode] = useState(false);
  const [forceVideoTranscode, setForceVideoTranscode] = useState(false);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(0);
  const [seekStartSeconds, setSeekStartSeconds] = useState(0);
  const [localVideoTime, setLocalVideoTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [buffering, setBuffering] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [playerError, setPlayerError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const likely = looksLikeIncompatibleAudioMedia(fileName, contentType);
    wantPlayRef.current = autoPlay;
    nativeFailedBeforeProbeRef.current = false;
    nativeAutoFallbackTriedRef.current = false;
    setProbingInitial(likely);
    setProbe(null);
    setCompatMode(false);
    setForceVideoTranscode(false);
    setSelectedAudioTrack(0);
    setSeekStartSeconds(0);
    setLocalVideoTime(0);
    setMediaDuration(0);
    setIsPlaying(false);
    setHudVisible(true);
    setBuffering(false);
    setAutoplayBlocked(false);
    setScrubValue(null);
    setRetryNonce(0);
    setPlayerError(null);

    const runProbe = async () => {
      try {
        const result = await probeFnRef.current();
        if (!active) return;
        setProbe(result);
        const shouldUseCompat =
          result.ffmpegAvailable &&
          (result.needsAudioTranscode ||
            Boolean(result.needsVideoTranscode) ||
            nativeFailedBeforeProbeRef.current);
        if (shouldUseCompat) {
          if (nativeFailedBeforeProbeRef.current && !result.needsVideoTranscode) {
            setForceVideoTranscode(true);
            nativeAutoFallbackTriedRef.current = true;
          }
          setPlayerError(null);
          setBuffering(wantPlayRef.current);
          setCompatMode(true);
        } else if (nativeFailedBeforeProbeRef.current) {
          setPlayerError(
            'Formato não suportado pelo navegador ou falha ao ler o fluxo do canal.'
          );
        }
      } catch {
        if (active && nativeFailedBeforeProbeRef.current) {
          setPlayerError(
            'Formato não suportado pelo navegador ou falha ao ler o fluxo do canal.'
          );
        }
      } finally {
        if (active) {
          setProbingInitial(false);
        }
      }
    };

    void runProbe();
    return () => {
      active = false;
    };
  }, [sourceKey, fileName, contentType, autoPlay]);

  const totalDuration =
    (probe?.durationSeconds && probe.durationSeconds > 0
      ? probe.durationSeconds
      : mediaDuration > 0
      ? mediaDuration
      : durationHintSeconds) || 0;
  const currentDisplayTime =
    scrubValue !== null
      ? scrubValue
      : Math.min(totalDuration > 0 ? totalDuration : Number.MAX_SAFE_INTEGER, seekStartSeconds + localVideoTime);
  const progressPct =
    totalDuration > 0 ? Math.max(0, Math.min(100, (currentDisplayTime / totalDuration) * 100)) : 0;

  const compatSrc = useMemo(() => {
    const sep = compatSrcBase.includes('?') ? '&' : '?';
    const transcodeParam = forceVideoTranscode ? '&transcodeVideo=1' : '';
    return `${compatSrcBase}${sep}audioTrack=${selectedAudioTrack}&start=${Math.max(0, Math.floor(seekStartSeconds))}${transcodeParam}`;
  }, [compatSrcBase, selectedAudioTrack, seekStartSeconds, forceVideoTranscode]);

  const activeSrc = compatMode ? compatSrc : nativeSrc;

  const bumpHudVisibility = useCallback(() => {
    setHudVisible(true);
    if (hideHudTimerRef.current) {
      clearTimeout(hideHudTimerRef.current);
      hideHudTimerRef.current = null;
    }
    if (cinemaMode && isPlaying && !drawerOpen && scrubValue === null) {
      hideHudTimerRef.current = setTimeout(() => {
        setHudVisible(false);
      }, 2800);
    }
  }, [cinemaMode, isPlaying, drawerOpen, scrubValue]);

  useEffect(() => {
    if (!cinemaMode) return;
    bumpHudVisibility();
    return () => {
      if (hideHudTimerRef.current) {
        clearTimeout(hideHudTimerRef.current);
        hideHudTimerRef.current = null;
      }
    };
  }, [cinemaMode, isPlaying, drawerOpen, scrubValue, bumpHudVisibility]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const activateCompatAt = (
    targetSeconds: number,
    trackIdx = selectedAudioTrack,
    transcodeVideo = forceVideoTranscode
  ) => {
    wantPlayRef.current = true;
    setPlayerError(null);
    setAutoplayBlocked(false);
    setBuffering(true);
    setLocalVideoTime(0);
    setForceVideoTranscode(transcodeVideo);
    setSeekStartSeconds(Math.max(0, Math.floor(targetSeconds)));
    setSelectedAudioTrack(trackIdx);
    setCompatMode(true);
    setRetryNonce((n) => n + 1);
  };

  const handleTogglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      wantPlayRef.current = true;
      setAutoplayBlocked(false);
      if (vid.readyState < 2) {
        setBuffering(true);
      }
      void vid.play().catch((err) => {
        if ((err as { name?: string })?.name === 'NotAllowedError') {
          setAutoplayBlocked(true);
        }
      });
    } else {
      wantPlayRef.current = false;
      vid.pause();
    }
  }, []);

  const handleSeekCommit = useCallback(
    (targetSec: number) => {
      const clamped =
        totalDuration > 0
          ? Math.max(0, Math.min(Math.floor(totalDuration - 1), Math.floor(targetSec)))
          : Math.max(0, Math.floor(targetSec));
      setScrubValue(null);
      if (compatMode) {
        wantPlayRef.current = true;
        setAutoplayBlocked(false);
        setBuffering(true);
        setLocalVideoTime(0);
        setSeekStartSeconds(clamped);
      } else if (videoRef.current) {
        videoRef.current.currentTime = clamped;
      }
    },
    [compatMode, totalDuration]
  );

  const handleSkip = useCallback(
    (deltaSeconds: number) => {
      const target = Math.max(0, Math.floor(currentDisplayTime + deltaSeconds));
      handleSeekCommit(target);
    },
    [currentDisplayTime, handleSeekCommit]
  );

  const handleToggleMute = useCallback(() => {
    const vid = videoRef.current;
    const next = !muted;
    setMuted(next);
    if (vid) vid.muted = next;
  }, [muted]);

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    setMuted(val === 0);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
    }
  };

  const handleFullscreen = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!cinemaMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleTogglePlay();
        bumpHudVisibility();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSkip(-10);
        bumpHudVisibility();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSkip(10);
        bumpHudVisibility();
      } else if (e.key.toLowerCase() === 'm') {
        handleToggleMute();
        bumpHudVisibility();
      } else if (e.key.toLowerCase() === 'f') {
        handleFullscreen();
        bumpHudVisibility();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cinemaMode, handleTogglePlay, handleSkip, handleToggleMute, handleFullscreen, bumpHudVisibility]);

  const audioTracks = probe?.audioTracks ?? [];
  const activeTrack = audioTracks[selectedAudioTrack] ?? audioTracks[0] ?? null;
  const showOverlayHud = cinemaMode && (hudVisible || !isPlaying || buffering || drawerOpen || Boolean(playerError));

  return (
    <div
      ref={wrapperRef}
      onMouseMove={cinemaMode ? bumpHudVisibility : undefined}
      onTouchStart={cinemaMode ? bumpHudVisibility : undefined}
      className={
        cinemaMode
          ? 'relative flex h-full w-full items-center justify-center overflow-hidden bg-black select-none'
          : 'overflow-hidden rounded-2xl border border-white/15 bg-[#050507]'
      }
    >
      {cinemaMode && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 bg-gradient-to-b from-black/90 via-black/45 to-transparent px-5 py-4 transition-opacity duration-300 sm:px-8 ${
            showOverlayHud ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="pointer-events-auto flex min-w-0 items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Voltar ao catálogo"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-white/20"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div className="min-w-0">
              {cinemaTitle && (
                <h2 className="truncate text-[16px] font-semibold tracking-tight text-white sm:text-[18px]">
                  {cinemaTitle}
                </h2>
              )}
              {cinemaSubtitle && (
                <p className="truncate text-[12px] text-[#B3B3B3]">{cinemaSubtitle}</p>
              )}
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {onNextEpisode && nextEpisodeLabel && (
              <button
                type="button"
                onClick={onNextEpisode}
                className="inline-flex items-center gap-1.5 rounded bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-black transition-colors hover:bg-[#E5E5E5] whitespace-nowrap"
              >
                <span>{nextEpisodeLabel}</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
            {onToggleEpisodes && episodesCount > 1 && (
              <button
                type="button"
                onClick={onToggleEpisodes}
                aria-expanded={drawerOpen}
                className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                  drawerOpen
                    ? 'border-white bg-white text-black'
                    : 'border-white/25 bg-black/55 text-white hover:border-white/60'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Episódios</span>
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                aria-label="Editar título e detalhes"
                title="Editar título e detalhes"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/55 text-[#E5E5E5] transition-colors hover:border-white/60 hover:text-white"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}
      {probingInitial ? (
        <div className="flex aspect-video max-h-[68vh] w-full flex-col items-center justify-center bg-black p-8 text-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/25 border-t-white" />
          <p className="mt-3 text-[13.5px] font-medium text-white">
            Preparando áudio compatível...
          </p>
          <p className="mt-1 text-[12px] text-[#8E8E93]">
            Analisando faixas de áudio de {fileName}
          </p>
        </div>
      ) : playerError ? (
        <div className="flex min-h-[340px] flex-col items-center justify-center p-8 text-center">
          <Film className="h-10 w-10 text-[#F43F5E]" />
          <p className="mt-3 text-[15px] font-semibold text-white">
            Não foi possível reproduzir este vídeo
          </p>
          <p className="mt-1 max-w-md text-[13px] text-[#A1A1AA]">{playerError}</p>
          {fallbackNote && (
            <p className="mt-2 max-w-md text-[12px] text-[#8E8E93]">{fallbackNote}</p>
          )}
          {compatMode ? (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => activateCompatAt(seekStartSeconds, selectedAudioTrack, forceVideoTranscode)}
                className="rounded-lg bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-black hover:bg-[#E4E4E7]"
              >
                Tentar novamente
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlayerError(null);
                  setBuffering(false);
                  setCompatMode(false);
                }}
                className="rounded-lg border border-white/15 bg-black px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:border-white/35"
              >
                Tentar fluxo original
              </button>
            </div>
          ) : (
            probe?.ffmpegAvailable && (
              <button
                type="button"
                onClick={() => activateCompatAt(0, selectedAudioTrack, true)}
                className="mt-4 rounded-lg bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-black hover:bg-[#E4E4E7]"
              >
                Converter vídeo e áudio (Compatível)
              </button>
            )
          )}
        </div>
      ) : (
        <div className={cinemaMode ? 'relative flex h-full w-full items-center justify-center bg-black' : 'relative bg-black'}>
          <video
            key={`${sourceKey}:${compatMode ? `compat-${selectedAudioTrack}-${seekStartSeconds}-${retryNonce}` : 'native'}`}
            ref={videoRef}
            controls={!cinemaMode && !compatMode}
            autoPlay={autoPlay}
            playsInline
            preload={compatMode ? 'auto' : 'metadata'}
            poster={posterUrl}
            src={activeSrc}
            onClick={cinemaMode || compatMode ? handleTogglePlay : undefined}
            onDoubleClick={cinemaMode || compatMode ? handleFullscreen : undefined}
            onLoadStart={() => {
              if (compatMode && wantPlayRef.current) setBuffering(true);
            }}
            onLoadedMetadata={(e) => {
              e.currentTarget.volume = volume;
              e.currentTarget.muted = muted;
              if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                setMediaDuration(e.currentTarget.duration);
              }
            }}
            onDurationChange={(e) => {
              if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                setMediaDuration(e.currentTarget.duration);
              }
            }}
            onPlay={() => {
              setIsPlaying(true);
              setAutoplayBlocked(false);
            }}
            onPlaying={() => {
              setBuffering(false);
              setAutoplayBlocked(false);
              setIsPlaying(true);
            }}
            onPause={() => setIsPlaying(false)}
            onEnded={() => {
              wantPlayRef.current = false;
              setIsPlaying(false);
              setBuffering(false);
              onEnded?.();
            }}
            onWaiting={() => setBuffering(true)}
            onStalled={() => {
              if (compatMode && wantPlayRef.current) setBuffering(true);
            }}
            onCanPlay={(e) => {
              setBuffering(false);
              const vid = e.currentTarget;
              vid.volume = volume;
              vid.muted = muted;
              if (Number.isFinite(vid.duration) && vid.duration > 0) {
                setMediaDuration(vid.duration);
              }
              if ((cinemaMode || compatMode) && wantPlayRef.current && vid.paused) {
                void vid.play().catch((err) => {
                  if ((err as { name?: string })?.name === 'NotAllowedError') {
                    setAutoplayBlocked(true);
                  }
                });
              }
            }}
            onTimeUpdate={(e) => {
              setLocalVideoTime(e.currentTarget.currentTime || 0);
            }}
            onError={() => {
              if (!compatMode && !nativeAutoFallbackTriedRef.current) {
                if (probe?.ffmpegAvailable) {
                  nativeAutoFallbackTriedRef.current = true;
                  activateCompatAt(0, selectedAudioTrack, true);
                  return;
                }
                if (probe === null) {
                  nativeFailedBeforeProbeRef.current = true;
                  setBuffering(true);
                  return;
                }
              }
              setBuffering(false);
              setPlayerError(
                'Formato não suportado pelo navegador ou falha ao ler o fluxo do canal.'
              );
            }}
            className={
              cinemaMode
                ? 'h-full w-full bg-black object-contain'
                : `aspect-video w-full bg-black ${maxHeightClass}`
            }
          />

          {(cinemaMode || compatMode) && buffering && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45"
            >
              <div className="flex items-center gap-2.5 rounded-full bg-black/85 px-4 py-2 text-[12.5px] font-medium text-white backdrop-blur-sm">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-[#E50914]" />
                <span>Carregando...</span>
              </div>
            </div>
          )}

          {(cinemaMode || compatMode) && !buffering && (autoplayBlocked || (cinemaMode && !isPlaying)) && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label="Reproduzir vídeo"
                className="pointer-events-auto inline-flex h-16 w-16 items-center justify-center rounded-full border border-white/30 bg-black/65 text-white shadow-2xl backdrop-blur-sm transition-transform hover:scale-110 hover:bg-black/85"
              >
                <Play className="ml-1 h-7 w-7 fill-white" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Unified Netflix Cinema Bottom Controls */}
      {cinemaMode && !probingInitial && !playerError && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-5 pt-14 pb-4 transition-opacity duration-300 sm:px-8 sm:pb-6 ${
            showOverlayHud ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="pointer-events-auto space-y-3">
            {/* Netflix Red Scrubber */}
            <div className="flex items-center gap-3">
              <div className="group relative flex h-5 flex-1 items-center">
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover:h-1.5">
                  <div
                    className="h-full bg-[#E50914]"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Linha do tempo do vídeo"
                  min={0}
                  max={Math.max(1, Math.floor(totalDuration || currentDisplayTime + 60))}
                  value={Math.floor(currentDisplayTime)}
                  onChange={(e) => setScrubValue(Number(e.target.value))}
                  onMouseUp={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                  onKeyUp={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Enter') {
                      handleSeekCommit(Number((e.target as HTMLInputElement).value));
                    }
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[#E50914] shadow transition-transform group-hover:scale-110"
                  style={{ left: `${progressPct}%` }}
                />
              </div>
              <span className="shrink-0 font-mono text-[12px] tabular-nums text-[#E5E5E5]">
                {formatClock(currentDisplayTime)}
                {totalDuration > 0 ? ` / ${formatClock(totalDuration)}` : ''}
              </span>
            </div>

            {/* Unified Bottom Transport Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white transition-transform hover:scale-110 hover:bg-white/10"
                >
                  {isPlaying ? <Pause className="h-5 w-5 fill-white" /> : <Play className="ml-0.5 h-5 w-5 fill-white" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleSkip(-10)}
                  aria-label="Voltar 10 segundos"
                  title="Voltar 10s"
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-medium text-[#E5E5E5] hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>10</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSkip(10)}
                  aria-label="Avançar 10 segundos"
                  title="Avançar 10s"
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-medium text-[#E5E5E5] hover:bg-white/10 hover:text-white"
                >
                  <RotateCw className="h-4 w-4" />
                  <span>10</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? 'Ativar som' : 'Silenciar'}
                    className="rounded-full p-1.5 text-white hover:bg-white/10"
                  >
                    {muted || volume === 0 ? (
                      <VolumeX className="h-4 w-4 text-[#E50914]" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className="hidden w-20 cursor-pointer accent-[#E50914] sm:block"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {audioTracks.length > 0 && (
                  <div className="flex items-center gap-1.5 rounded bg-white/10 px-2.5 py-1 backdrop-blur-xs">
                    <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#E5E5E5]" />
                    <select
                      aria-label="Faixa de áudio"
                      value={selectedAudioTrack}
                      onChange={(e) => {
                        const nextIdx = Number(e.target.value);
                        const atSec = compatMode ? currentDisplayTime : videoRef.current?.currentTime || 0;
                        activateCompatAt(atSec, nextIdx);
                      }}
                      className="max-w-[180px] bg-transparent text-[12px] font-medium text-white focus:outline-none sm:max-w-[240px]"
                    >
                      {audioTracks.map((t) => (
                        <option key={t.audioIndex} value={t.audioIndex} className="bg-[#141414] text-white">
                          {formatAudioTrackLabel(t)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {probe?.ffmpegAvailable && (
                  <button
                    type="button"
                    onClick={() => {
                      if (compatMode) {
                        setBuffering(false);
                        setCompatMode(false);
                        setSeekStartSeconds(0);
                        setLocalVideoTime(0);
                      } else {
                        activateCompatAt(videoRef.current?.currentTime || 0, selectedAudioTrack);
                      }
                    }}
                    title={compatMode ? 'Voltar para fluxo original' : 'Sem som? Ativar áudio compatível (AAC)'}
                    className={`rounded border px-2.5 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                      compatMode
                        ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#34D399]'
                        : 'border-white/20 bg-black/50 text-[#D4D4D8] hover:border-white/50 hover:text-white'
                    }`}
                  >
                    {compatMode ? 'AAC ativo' : 'Áudio AAC'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleFullscreen}
                  aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white transition-transform hover:scale-110 hover:bg-white/10"
                >
                  {isFullscreen ? <Minimize2 className="h-4.5 w-4.5" /> : <Maximize2 className="h-4.5 w-4.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Standard Non-Cinema Compat Transport + Audio Track Bar (FilePreviewModal) */}
      {!cinemaMode && !probingInitial && !playerError && (compatMode || (probe?.ffmpegAvailable && (audioTracks.length > 0 || likelyIncompatible))) && (
        <div className="border-t border-white/10 bg-[#0A0A0C] px-4 py-2.5">
          {compatMode && (
            <div className="mb-2.5 flex items-center gap-3">
              <input
                type="range"
                aria-label="Linha do tempo do vídeo"
                min={0}
                max={Math.max(1, Math.floor(totalDuration || currentDisplayTime + 60))}
                value={Math.floor(currentDisplayTime)}
                onChange={(e) => setScrubValue(Number(e.target.value))}
                onMouseUp={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                onTouchEnd={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                onKeyUp={(e) => {
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Enter') {
                    handleSeekCommit(Number((e.target as HTMLInputElement).value));
                  }
                }}
                className="h-1.5 flex-1 cursor-pointer accent-white"
              />
              <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-[#D4D4D8]">
                {formatClock(currentDisplayTime)}
                {totalDuration > 0 ? ` / ${formatClock(totalDuration)}` : ''}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {compatMode && (
                <>
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-black hover:bg-[#E4E4E7]"
                  >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4 fill-black" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSkip(-15)}
                    aria-label="Voltar 15 segundos"
                    title="Voltar 15s"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black px-2 py-1 text-[11.5px] text-[#E4E4E7] hover:border-white/35 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>15s</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSkip(30)}
                    aria-label="Avançar 30 segundos"
                    title="Avançar 30s"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black px-2 py-1 text-[11.5px] text-[#E4E4E7] hover:border-white/35 hover:text-white"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>30s</span>
                  </button>

                  <div className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-black px-2 py-1">
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      aria-label={muted ? 'Ativar som' : 'Silenciar'}
                      className="text-white hover:text-[#D4D4D8]"
                    >
                      {muted || volume === 0 ? (
                        <VolumeX className="h-3.5 w-3.5 text-[#F43F5E]" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <input
                      type="range"
                      aria-label="Volume"
                      min={0}
                      max={1}
                      step={0.05}
                      value={muted ? 0 : volume}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      className="w-16 cursor-pointer accent-white"
                    />
                  </div>
                </>
              )}

              {audioTracks.length > 0 && (
                <div className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-black px-2.5 py-1">
                  <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                  <label htmlFor="compat-audio-track" className="sr-only">
                    Faixa de áudio
                  </label>
                  <select
                    id="compat-audio-track"
                    aria-label="Faixa de áudio"
                    value={selectedAudioTrack}
                    onChange={(e) => {
                      const nextIdx = Number(e.target.value);
                      const atSec = compatMode
                        ? currentDisplayTime
                        : videoRef.current?.currentTime || 0;
                      activateCompatAt(atSec, nextIdx);
                    }}
                    className="max-w-[320px] bg-transparent text-[12px] font-medium text-white focus:outline-none"
                  >
                    {audioTracks.map((t) => (
                      <option key={t.audioIndex} value={t.audioIndex} className="bg-black text-white">
                        {formatAudioTrackLabel(t)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {compatMode ? (
                <>
                  <span className="text-[11.5px] text-[#34D399]">
                    Áudio convertido para AAC{activeTrack ? ` (${activeTrack.codec.toUpperCase()} → AAC)` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBuffering(false);
                      setCompatMode(false);
                      setSeekStartSeconds(0);
                      setLocalVideoTime(0);
                    }}
                    className="rounded-lg border border-white/15 bg-black px-2.5 py-1 text-[11.5px] text-[#A1A1AA] hover:border-white/35 hover:text-white"
                  >
                    Fluxo original
                  </button>
                  <button
                    type="button"
                    onClick={handleFullscreen}
                    aria-label="Tela cheia"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-black text-[#D4D4D8] hover:border-white/35 hover:text-white"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                probe?.ffmpegAvailable && (
                  <button
                    type="button"
                    onClick={() => activateCompatAt(videoRef.current?.currentTime || 0, selectedAudioTrack)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black px-2.5 py-1 text-[11.5px] font-medium text-[#D4D4D8] hover:border-white/35 hover:text-white"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-[#34D399]" />
                    <span>Sem som? Ativar áudio compatível (AAC)</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
