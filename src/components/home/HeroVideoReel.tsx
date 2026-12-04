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
    durationSec: 4,
  },
  {
    id: 'coffee',
    label: 'بن طازج',
    videoSrc: '/videos/hero/02-coffee.mp4',
    posterSrc: '/images/products/espresso-beans.webp',
    durationSec: 4,
  },
  {
    id: 'honey',
    label: 'عسل طبيعي',
    videoSrc: '/videos/hero/03-honey.mp4',
    posterSrc: '/images/products/sidr-honey.webp',
    durationSec: 4,
  },
  {
    id: 'boxes',
    label: 'بوكسات السهرة',
    videoSrc: '/videos/hero/04-boxes.mp4',
    posterSrc: '/images/products/gift-box.webp',
    durationSec: 4,
  },
];

interface HeroVideoReelProps {
  clips?: HeroReelClip[];
  fallbackPoster?: string;
  altText: string;
}

/**
 * Sequential auto-playing cinematic video reel for the Hero backdrop
 * with an interactive segmented Royal Gold progress rail.
 */
export default function HeroVideoReel({
  clips = DEFAULT_HERO_REEL_CLIPS,
  fallbackPoster = '/images/products/royal-mix.webp',
  altText,
}: HeroVideoReelProps) {
  const safeClips = clips.length > 0 ? clips : DEFAULT_HERO_REEL_CLIPS;
  const [activeIdx, setActiveIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [failedVideos, setFailedVideos] = useState<Record<string, boolean>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const activeClip = safeClips[activeIdx] || safeClips[0];
  const isCurrentVideoFailed = Boolean(failedVideos[activeClip.id]);

  const advanceToNext = useCallback(() => {
    setProgress(0);
    setActiveIdx((prev) => (prev + 1) % safeClips.length);
  }, [safeClips.length]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || isCurrentVideoFailed) return;
    if (isPaused) {
      el.pause();
      return;
    }
    el.currentTime = 0;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Fallback timer handles progress if browser blocks autoplay
      });
    }
  }, [activeIdx, isPaused, isCurrentVideoFailed]);

  // Smooth progress fallback timer (keeps sequential rail moving even on low-power mode)
  useEffect(() => {
    if (isPaused) return;
    const durationMs = Math.max(2500, (activeClip.durationSec || 4) * 1000);
    const startTs = Date.now();
    const intervalId = window.setInterval(() => {
      const el = videoRef.current;
      if (
        el &&
        !isCurrentVideoFailed &&
        !el.paused &&
        Number.isFinite(el.duration) &&
        el.duration > 0
      ) {
        setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
        return;
      }
      const elapsed = Date.now() - startTs;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);
      if (elapsed >= durationMs) {
        advanceToNext();
      }
    }, 60);

    return () => window.clearInterval(intervalId);
  }, [activeIdx, activeClip.durationSec, isPaused, isCurrentVideoFailed, advanceToNext]);

  // Client-only prefetch for next clip (avoids React 19 SSR <link> hoisting hydration mismatch #418)
  useEffect(() => {
    if (safeClips.length <= 1) return;
    const nextHref = safeClips[(activeIdx + 1) % safeClips.length]?.videoSrc;
    if (!nextHref) return;
    const linkEl = document.createElement('link');
    linkEl.rel = 'prefetch';
    linkEl.as = 'video';
    linkEl.href = nextHref;
    document.head.appendChild(linkEl);
    return () => {
      linkEl.remove();
    };
  }, [activeIdx, safeClips]);

  const handleSelectClip = (idx: number) => {
    setActiveIdx(idx);
    setProgress(0);
  };

  return (
    <>
      {/* Poster Base Layer (instant first paint / LCP) */}
      <img
        src={activeClip.posterSrc || fallbackPoster}
        alt={altText}
        width={1200}
        height={640}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-500"
      />

      {/* Sequential Auto-Playing Video Layer */}
      {!isCurrentVideoFailed && (
        <video
          key={activeClip.id}
          ref={videoRef}
          src={activeClip.videoSrc}
          poster={activeClip.posterSrc || fallbackPoster}
          autoPlay
          muted
          playsInline
          preload="metadata"
          onEnded={advanceToNext}
          onError={() =>
            setFailedVideos((prev) => ({ ...prev, [activeClip.id]: true }))
          }
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
      )}

      {/* Deep Cinematic Espresso Scrim + Bottom Rail Contrast Scrim */}
      <div className="absolute inset-0 bg-gradient-to-l from-[#170E09]/92 via-[#231710]/75 to-[#170E09]/35 pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-16 sm:h-20 bg-gradient-to-t from-[#120A06]/90 via-[#120A06]/45 to-transparent pointer-events-none" />

      {/* Sequential Video Timeline Rail (خط الفيديو المتتابع) */}
      <div className="absolute bottom-2.5 sm:bottom-3.5 inset-x-3 sm:inset-x-8 lg:inset-x-12 z-20 flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => setIsPaused((p) => !p)}
          aria-label={isPaused ? 'تشغيل الفيديو' : 'إيقاف الفيديو مؤقتاً'}
          className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#231710]/80 hover:bg-[#231710] border border-[#D4AF37]/50 text-[#F4D393] flex items-center justify-center shrink-0 transition cursor-pointer"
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
            const fillWidth = isPast ? 100 : isCurrent ? progress : 0;
            return (
              <button
                key={clip.id}
                type="button"
                onClick={() => handleSelectClip(idx)}
                aria-label={clip.label}
                className="group flex flex-col gap-1 text-right cursor-pointer py-1"
              >
                <span className="w-full h-1 sm:h-1.5 rounded-full bg-white/25 overflow-hidden block">
                  <span
                    style={{ width: `${fillWidth}%` }}
                    className="h-full bg-[#D4AF37] rounded-full block transition-[width] duration-75 ease-linear"
                  />
                </span>
                <span
                  className={`font-cairo text-[10px] sm:text-[11px] font-bold truncate transition-colors ${
                    isCurrent
                      ? 'text-[#F4D393]'
                      : 'text-white/70 group-hover:text-white'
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
