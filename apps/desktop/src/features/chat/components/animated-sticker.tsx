import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { stickerThumbnailUrl } from "@/shared/domain/messages";
import {
  computeSpriteFrameStep,
  computeSpriteStripStyle,
  parseStickerSpriteMeta,
} from "@/shared/domain/sticker-sprite";
import type { StickerItem } from "@/shared/types/ipc.generated";

interface ClockEntry {
  startTime: number;
  timerId: number | null;
  listeners: Set<(frameIndex: number) => void>;
  totalFrames: number;
  durationMs: number;
  currentFrame: number;
}

const sharedClocks = new Map<string, ClockEntry>();

function subscribeSharedStickerClock(
  key: string,
  totalFrames: number,
  durationMs: number,
  onFrame: (frameIndex: number) => void,
): () => void {
  let entry = sharedClocks.get(key);
  if (!entry) {
    entry = {
      startTime: typeof performance !== "undefined" ? performance.now() : Date.now(),
      timerId: null,
      listeners: new Set(),
      totalFrames,
      durationMs,
      currentFrame: 0,
    };
    sharedClocks.set(key, entry);
  }

  entry.listeners.add(onFrame);

  if (entry.timerId === null && typeof window !== "undefined") {
    entry.timerId = window.setInterval(() => {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      const step = computeSpriteFrameStep({
        totalFrames: entry.totalFrames,
        durationMs: entry.durationMs,
        elapsedMs: now - entry.startTime,
      });
      if (step.frameIndex !== entry.currentFrame) {
        entry.currentFrame = step.frameIndex;
        for (const listener of entry.listeners) {
          listener(step.frameIndex);
        }
      }
    }, entry.durationMs);
  }

  return () => {
    const active = sharedClocks.get(key);
    if (!active) return;
    active.listeners.delete(onFrame);
    if (active.listeners.size === 0) {
      if (active.timerId !== null && typeof window !== "undefined") {
        window.clearInterval(active.timerId);
      }
      sharedClocks.delete(key);
    }
  };
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

export interface AnimatedStickerProps {
  stickerId: number;
  cateId: number;
  item?: Partial<StickerItem> | null;
  alt: string;
  size: number;
  className?: string;
}

export function AnimatedSticker({
  stickerId,
  cateId,
  item,
  alt,
  size,
  className,
}: AnimatedStickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const meta = useMemo(() => parseStickerSpriteMeta(item), [item]);
  const reducedMotion = usePrefersReducedMotion();
  const fallbackUrl =
    meta.thumbUrl ?? stickerThumbnailUrl({ sticker_id: stickerId, cate_id: cateId });

  const [isVisible, setIsVisible] = useState(true);
  const [loadedSprite, setLoadedSprite] = useState<{
    url: string;
    naturalWidth: number;
    naturalHeight: number;
  } | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [frameIndex, setFrameIndex] = useState(meta.fkey);

  const spriteReady = Boolean(meta.spriteUrl && loadedSprite?.url === meta.spriteUrl);
  const spriteError = Boolean(meta.spriteUrl && failedUrl === meta.spriteUrl);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const spriteUrl = meta.spriteUrl;
    if (!meta.isSpriteStrip || !spriteUrl) {
      return;
    }
    let cancelled = false;
    const img = new Image();
    const onLoad = () => {
      if (!cancelled) {
        setLoadedSprite({
          url: spriteUrl,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
        });
      }
    };
    const onError = () => {
      if (!cancelled) {
        setFailedUrl(spriteUrl);
      }
    };
    img.addEventListener("load", onLoad);
    img.addEventListener("error", onError);
    img.src = spriteUrl;

    return () => {
      cancelled = true;
      img.removeEventListener("load", onLoad);
      img.removeEventListener("error", onError);
      img.src = "";
    };
  }, [meta.isSpriteStrip, meta.spriteUrl]);

  const shouldStepSprite =
    meta.isSpriteStrip &&
    Boolean(meta.spriteUrl) &&
    spriteReady &&
    !spriteError &&
    isVisible &&
    !reducedMotion;

  useEffect(() => {
    if (!shouldStepSprite) return;
    const clockKey = `${cateId}:${stickerId}:${meta.totalFrames}:${meta.durationMs}`;
    return subscribeSharedStickerClock(clockKey, meta.totalFrames, meta.durationMs, setFrameIndex);
  }, [shouldStepSprite, cateId, stickerId, meta.totalFrames, meta.durationMs]);

  const boxStyle = { width: `${size}px`, height: `${size}px` };

  if (meta.isNativeAnimatedWebp && meta.spriteUrl && !spriteError && !reducedMotion) {
    return (
      <div
        ref={containerRef}
        style={boxStyle}
        className={cn("inline-flex shrink-0 items-center justify-center select-none", className)}
      >
        <img
          src={meta.spriteUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(meta.spriteUrl)}
          className="h-full w-full object-contain select-none"
        />
      </div>
    );
  }

  if (meta.isSpriteStrip && meta.spriteUrl && spriteReady && !spriteError) {
    const activeFrame = reducedMotion ? meta.fkey : frameIndex;
    const stripStyle = computeSpriteStripStyle({
      frameIndex: activeFrame,
      totalFrames: meta.totalFrames,
      viewportSize: size,
      spriteUrl: meta.spriteUrl,
      naturalWidth: loadedSprite?.naturalWidth,
      naturalHeight: loadedSprite?.naturalHeight,
    });
    return (
      <div
        ref={containerRef}
        role="img"
        aria-label={alt}
        style={{ ...boxStyle, ...stripStyle }}
        className={cn("inline-block shrink-0 select-none", className)}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      style={boxStyle}
      className={cn("inline-flex shrink-0 items-center justify-center select-none", className)}
    >
      <img
        src={fallbackUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-contain select-none"
      />
    </div>
  );
}
