import { describe, expect, it } from "bun:test";
import {
  DEFAULT_STICKER_FRAME_DURATION_MS,
  computeSpriteFrameStep,
  computeSpriteStripStyle,
  hasStickerSpriteMetadata,
  parseStickerSpriteMeta,
} from "./sticker-sprite";

describe("parseStickerSpriteMeta", () => {
  it("parses snake_case IPC metadata and computes FPS", () => {
    const meta = parseStickerSpriteMeta({
      sprite_url: "http://stc-stick.zdn.vn/sprites/101001.png",
      thumb_url: "http://stc-stick.zdn.vn/webp/101001.webp",
      total_frames: 10,
      duration_ms: 100,
      fkey: 2,
      ext: 1,
    });

    expect(meta.spriteUrl).toBe("https://stc-stick.zdn.vn/sprites/101001.png");
    expect(meta.thumbUrl).toBe("https://stc-stick.zdn.vn/webp/101001.webp");
    expect(meta.totalFrames).toBe(10);
    expect(meta.durationMs).toBe(100);
    expect(meta.fps).toBe(10);
    expect(meta.fkey).toBe(2);
    expect(meta.isSpriteStrip).toBe(true);
    expect(meta.isNativeAnimatedWebp).toBe(false);
    expect(meta.isAnimated).toBe(true);
  });

  it("classifies multi-frame WebP sprite strips as sprite strips rather than native animated WebP", () => {
    const webpStrip = parseStickerSpriteMeta({
      sprite_url: "https://stc-stick.zdn.vn/sprites/202002.webp",
      total_frames: 8,
      duration_ms: 0,
      fkey: 99,
      ext: 2,
    });

    expect(webpStrip.durationMs).toBe(DEFAULT_STICKER_FRAME_DURATION_MS);
    expect(webpStrip.fps).toBe(4);
    expect(webpStrip.fkey).toBe(7);
    expect(webpStrip.isSpriteStrip).toBe(true);
    expect(webpStrip.isNativeAnimatedWebp).toBe(false);
    expect(webpStrip.isAnimated).toBe(true);

    const nativeWebp = parseStickerSpriteMeta({
      sprite_url: "https://stc-stick.zdn.vn/webp/202003.webp",
      total_frames: 1,
      ext: 2,
    });
    expect(nativeWebp.isSpriteStrip).toBe(false);
    expect(nativeWebp.isNativeAnimatedWebp).toBe(true);
    expect(nativeWebp.isAnimated).toBe(true);
  });

  it("rejects non-HTTPS schemes and CSS-breaking characters in sprite URLs", () => {
    const unsafe = parseStickerSpriteMeta({
      sprite_url: 'javascript:alert("xss")',
      thumb_url: 'https://stc-stick.zdn.vn/a") evil',
      total_frames: 6,
      ext: 1,
    });
    expect(unsafe.spriteUrl).toBeNull();
    expect(unsafe.thumbUrl).toBeNull();
    expect(unsafe.isAnimated).toBe(false);
  });

  it("treats single-frame non-webp sticker without sprite animation as static", () => {
    const meta = parseStickerSpriteMeta({
      sprite_url: null,
      thumb_url: "https://stc-stick.zdn.vn/png/1.png",
      total_frames: 1,
      duration_ms: 0,
      ext: 1,
    });

    expect(meta.isAnimated).toBe(false);
    expect(meta.isSpriteStrip).toBe(false);
    expect(meta.isNativeAnimatedWebp).toBe(false);
    expect(hasStickerSpriteMetadata({ total_frames: 1, ext: 1 })).toBe(false);
    expect(hasStickerSpriteMetadata({ total_frames: 4, ext: 1 })).toBe(true);
  });
});

describe("computeSpriteFrameStep", () => {
  it("steps through frames at durationMs cadence and wraps around", () => {
    expect(
      computeSpriteFrameStep({ totalFrames: 4, durationMs: 100, elapsedMs: 0 }).frameIndex,
    ).toBe(0);
    expect(
      computeSpriteFrameStep({ totalFrames: 4, durationMs: 100, elapsedMs: 250 }).frameIndex,
    ).toBe(2);
    expect(computeSpriteFrameStep({ totalFrames: 4, durationMs: 100, elapsedMs: 450 })).toEqual({
      frameIndex: 0,
      completedLoops: 1,
      stopped: false,
    });
  });

  it("stops on resting fkey when maxLoops is reached", () => {
    expect(
      computeSpriteFrameStep({
        totalFrames: 6,
        durationMs: 100,
        elapsedMs: 1200,
        fkey: 3,
        maxLoops: 2,
      }),
    ).toEqual({
      frameIndex: 3,
      completedLoops: 2,
      stopped: true,
    });
  });
});

describe("computeSpriteStripStyle", () => {
  it("computes horizontal sprite-sheet background size and negative X offset", () => {
    const style = computeSpriteStripStyle({
      frameIndex: 3,
      totalFrames: 10,
      viewportSize: 128,
      spriteUrl: "https://stc-stick.zdn.vn/sprites/101001.png",
    });

    expect(style).toEqual({
      backgroundImage: 'url("https://stc-stick.zdn.vn/sprites/101001.png")',
      backgroundSize: "1280px 128px",
      backgroundPosition: "-384px 0px",
      backgroundRepeat: "no-repeat",
    });
  });

  it("slices multi-row sprite sheets using naturalWidth and naturalHeight", () => {
    const style = computeSpriteStripStyle({
      frameIndex: 5,
      totalFrames: 8,
      viewportSize: 100,
      spriteUrl: "https://stc-stick.zdn.vn/sprites/grid.png",
      naturalWidth: 400,
      naturalHeight: 200,
    });

    expect(style).toEqual({
      backgroundImage: 'url("https://stc-stick.zdn.vn/sprites/grid.png")',
      backgroundSize: "400px 200px",
      backgroundPosition: "-100px -100px",
      backgroundRepeat: "no-repeat",
    });
  });
});
