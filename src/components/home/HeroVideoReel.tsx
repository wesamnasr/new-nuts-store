'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

export interface HeroReelClip {
  id: string;
  label: string;
  videoSrc: string;
  posterSrc: string;
  durationSec: number;
}

export const DEFAULT_HERO_REEL_CLIPS: HeroReelClip[] = [
  {
    id: 'nuts',
    label: 'مكسرات محمّصة',
    videoSrc: '/videos/hero/01-nuts.mp4',
    posterSrc: '/images/products/royal-mix.webp',
    durationSec: 5.5,
  },
  {
    id: 'coffee',
    label: 'بن طازج',
    videoSrc: '/videos/hero/02-coffee.mp4',
    posterSrc: '/images/products/espresso-beans.webp',
    durationSec: 5.5,
  },
  {
    id: 'honey',
    label: 'عسل طبيعي',
    videoSrc: '/videos/hero/03-honey.mp4',
    posterSrc: '/images/products/sidr-honey.webp',
    durationSec: 5.5,
  },
  {
    id: 'boxes',
    label: 'بوكسات السهرة',
    videoSrc: '/videos/hero/04-boxes.mp4',
    posterSrc: '/images/products/gift-box.webp',
    durationSec: 5.5,
  },
];

/**
 * Legacy low-bitrate ffmpeg zoompan MP4s suffer from integer-pixel trembling/shake.
 * Render their full-resolution studio WebP photos with 60fps GPU sub-pixel glide instead,
 * while keeping full native <video> playback ready whenever genuine custom HD clips are configured.
 */
const LEGACY_SHAKY_ZOOMPAN_CLIPS = new Set([
  '/videos/hero/01-nuts.mp4',
  '/videos/hero/02-coffee.mp4',
  '/videos/hero/03-honey.mp4',
  '/videos/hero/04-boxes.mp4',
]);

interface HeroVideoReelProps {
  clips?: HeroReelClip[];
  fallbackPoster?: string;
  altText: string;
}

/**
 * Sequential luxury hero showcase with 60fps GPU-composited HD studio dissolves
 * (zero zoompan shake) + automatic native <video> playback for custom HD footage.
 */
export default function HeroVideoReel({
  clips = DEFAULT_HERO_REEL_CLIPS,
  fallbackPoster = '/images/products/royal-mix.webp',
  altText,
}: HeroVideoReelProps) {
  const safeClips = clips.length > 0 ? clips : DEFAULT_HERO_REEL_CLIPS;
  const [activeIdx, setActiveIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [videoReadyId, setVideoReadyId] = useState<string | null>(null);
  const [failedVideos, setFailedVideos] = useState<Record<string, boolean>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const activeBarRef = useRef<HTMLSpanElement | null>(null);
  const elapsedBeforePauseRef = useRef<number>(0);

  const activeClip = safeClips[activeIdx] || safeClips[0];
  const isLegacyZoompanClip =
    !activeClip.videoSrc || LEGACY_SHAKY_ZOOMPAN_CLIPS.has(activeClip.videoSrc.trim());
  const useNativeVideo = !isLegacyZoompanClip && !failedVideos[activeClip.id];

  const advanceToNext = useCallback(() => {
    elapsedBeforePauseRef.current = 0;
    if (activeBarRef.current) {
      activeBarRef.current.style.width = '0%';
    }
    setActiveIdx((prev) => {
      setPrevIdx(prev);
      return (prev + 1) % safeClips.length;
    });
  }, [safeClips.length]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !useNativeVideo) return;
    if (isPaused) {
      el.pause();
      return;
    }
    el.currentTime = 0;
    el.playbackRate = 1;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Fallback rAF progress loop handles slide timing if browser blocks autoplay
      });
    }
  }, [activeIdx, isPaused, useNativeVideo]);

  // 60fps rAF progress updater via direct DOM ref (zero React re-render jitter!)
  useEffect(() => {
    if (isPaused) return;
    const configuredSec = activeClip.durationSec || 5.5;
    const slideDurationMs = Math.max(
      4500,
      (isLegacyZoompanClip ? Math.max(configuredSec, 5.5) : configuredSec) * 1000
    );
    const startTs = performance.now() - elapsedBeforePauseRef.current;
    let rafId = 0;

    const tick = (now: number) => {
      const el = videoRef.current;
      if (
        el &&
        useNativeVideo &&
        !el.paused &&
        Number.isFinite(el.duration) &&
        el.duration > 0
      ) {
        const pct = Math.min(100, (el.currentTime / el.duration) * 100);
        if (activeBarRef.current) {
          activeBarRef.current.style.width = `${pct}%`;
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const elapsed = now - startTs;
      elapsedBeforePauseRef.current = elapsed;
      const pct = Math.min(100, (elapsed / slideDurationMs) * 100);
      if (activeBarRef.current) {
        activeBarRef.current.style.width = `${pct}%`;
      }
      if (elapsed >= slideDurationMs) {
        advanceToNext();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeIdx, activeClip.durationSec, isLegacyZoompanClip, isPaused, useNativeVideo, advanceToNext]);

  const handleSelectClip = (idx: number) => {
    if (idx === activeIdx) return;
    elapsedBeforePauseRef.current = 0;
    if (activeBarRef.current) {
      activeBarRef.current.style.width = '0%';
    }
    setPrevIdx(activeIdx);
    setActiveIdx(idx);
  };

  return (
    <>
      {/* Stacked Full-Resolution Studio Slides with Silky 700ms Dissolve + 60fps Sub-Pixel GPU Glide */}
      {safeClips.map((clip, idx) => {
        const isActive = idx === activeIdx;
        const isOutgoing = idx === prevIdx && !isActive;
        const poster = clip.posterSrc || fallbackPoster;
        return (
          <img
            key={clip.id}
            src={poster}
            alt={`${altText} — ${clip.label}`}
            width={960}
            height={600}
            loading={idx === 0 ? 'eager' : 'lazy'}
            fetchPriority={idx === 0 ? 'high' : 'auto'}
            decoding="async"
            style={{
              animationPlayState: isPaused ? 'paused' : 'running',
            }}
            className={`absolute inset-0 w-full h-full object-cover object-center contrast-[1.03] saturate-[1.06] transition-opacity duration-700 ease-in-out ${
              isActive
                ? 'opacity-100 z-[2] hero-cinematic-glide'
                : isOutgoing
                  ? 'opacity-0 z-[1] scale-[1.055] pointer-events-none'
                  : 'opacity-0 z-0 scale-100 pointer-events-none'
            }`}
          />
        );
      })}

      {/* Native HD Video Layer (activates automatically when genuine custom HD video clips are uploaded) */}
      {useNativeVideo && (
        <video
          key={activeClip.id}
          ref={videoRef}
          src={activeClip.videoSrc}
          poster={activeClip.posterSrc || fallbackPoster}
          autoPlay
          muted
          playsInline
          preload="metadata"
          onLoadedData={() => setVideoReadyId(activeClip.id)}
          onEnded={advanceToNext}
          onError={() =>
            setFailedVideos((prev) => ({ ...prev, [activeClip.id]: true }))
          }
          className={`absolute inset-0 z-[3] w-full h-full object-cover object-center transition-opacity duration-500 ${
            videoReadyId === activeClip.id ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Subtle Bottom Rail Contrast Scrim Only (keeps products razor-sharp & appetizing) */}
      <div className="absolute inset-x-0 bottom-0 z-10 h-20 sm:h-24 bg-gradient-to-t from-[#120A06]/90 via-[#120A06]/40 to-transparent pointer-events-none" />

      {/* Mobile Active Clip Pill */}
      <div className="sm:hidden absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1.5 bg-[#231710]/85 backdrop-blur-md border border-white/15 rounded-full px-2.5 py-1 pointer-events-none">
        <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
        <span className="font-cairo text-[10px] font-extrabold text-[#FAF6F0]">
          {activeClip.label}
        </span>
      </div>

      {/* Interactive Segmented Royal Gold Timeline Rail */}
      <div className="absolute bottom-2.5 sm:bottom-3.5 inset-x-3 sm:inset-x-5 z-20 flex items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={() => setIsPaused((p) => !p)}
          aria-label={isPaused ? 'تشغيل العرض' : 'إيقاف العرض مؤقتاً'}
          className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#231710]/85 hover:bg-[#231710] border border-[#D4AF37]/50 text-[#F4D393] flex items-center justify-center shrink-0 transition cursor-pointer"
        >
          {isPaused ? (
            <Play className="w-3 h-3 fill-current" />
          ) : (
            <Pause className="w-3 h-3 fill-current" />
          )}
        </button>

        <div className="flex-1 grid grid-cols-4 gap-1.5 sm:gap-2">
          {safeClips.map((clip, idx) => {
            const isPast = idx < activeIdx;
            const isCurrent = idx === activeIdx;
            return (
              <button
                key={clip.id}
                type="button"
                onClick={() => handleSelectClip(idx)}
                aria-label={clip.label}
                className="group flex flex-col gap-1 text-right cursor-pointer py-1"
              >
                <span className="w-full h-1 sm:h-1.5 rounded-full bg-white/30 overflow-hidden block">
                  <span
                    ref={isCurrent ? activeBarRef : undefined}
                    style={{ width: isPast ? '100%' : '0%' }}
                    className="h-full bg-[#D4AF37] rounded-full block"
                  />
                </span>
                <span
                  className={`hidden sm:block font-cairo text-[11px] font-bold truncate transition-colors ${
                    isCurrent
                      ? 'text-[#F4D393]'
                      : 'text-white/75 group-hover:text-white'
                  }`}
                >
                  {clip.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
