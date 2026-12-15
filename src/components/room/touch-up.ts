import type { TrackProcessor, Track } from "livekit-client";

/**
 * "Touch up": a soft background blur, then a light grade over the whole picture (a touch
 * brighter and warmer, a gentle soft focus). It runs on this device before the video is sent,
 * so everyone in the call sees it. Everything it needs is served from this site.
 */

/** Cheap check, without loading the effect: the browser features it relies on. */
export function touchUpSupported(): boolean {
  if (typeof OffscreenCanvas === "undefined" || typeof VideoFrame === "undefined") return false;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/** Loaded on first use, so the call screen does not carry the effect's code. */
export async function createTouchUp(): Promise<TrackProcessor<Track.Kind.Video>> {
  const { BackgroundTransformer, ProcessorWrapper } = await import("@livekit/track-processors");

  class TouchUpTransformer extends BackgroundTransformer {
    private grade?: OffscreenCanvas;
    private ctx?: OffscreenCanvasRenderingContext2D | null;

    async transform(frame: VideoFrame, controller: TransformStreamDefaultController<VideoFrame>) {
      // The blur step hands each finished frame to this controller; the grade is applied on the way out.
      const graded = {
        enqueue: (f: VideoFrame) => controller.enqueue(this.touchUp(f)),
        error: (e: unknown) => controller.error(e),
        terminate: () => controller.terminate(),
        get desiredSize() {
          return controller.desiredSize;
        },
      } as TransformStreamDefaultController<VideoFrame>;
      return super.transform(frame, graded);
    }

    private touchUp(src: VideoFrame): VideoFrame {
      const w = src.displayWidth;
      const h = src.displayHeight;
      if (!w || !h) return src;
      if (!this.grade) {
        this.grade = new OffscreenCanvas(w, h);
        this.ctx = this.grade.getContext("2d", { alpha: false });
      }
      const ctx = this.ctx;
      // Browsers without canvas filters send the blurred frame as it is.
      if (!ctx || !("filter" in ctx)) return src;
      if (this.grade.width !== w || this.grade.height !== h) {
        this.grade.width = w;
        this.grade.height = h;
      }
      // Base: a little brighter and warmer, slightly lower contrast (softer shadows under the eyes).
      ctx.globalAlpha = 1;
      ctx.filter = "brightness(1.05) contrast(0.96) saturate(1.06) sepia(0.05)";
      ctx.drawImage(src, 0, 0, w, h);
      // Soft focus: a faint, blurred, lighter copy on top evens out skin without hiding detail.
      ctx.globalAlpha = 0.22;
      ctx.filter = `blur(${Math.max(1, Math.round(h / 360))}px) brightness(1.06)`;
      ctx.drawImage(src, 0, 0, w, h);
      const out = new VideoFrame(this.grade, { timestamp: src.timestamp });
      src.close();
      return out;
    }

    async destroy(options?: Parameters<InstanceType<typeof BackgroundTransformer>["destroy"]>[0]) {
      this.grade = undefined;
      this.ctx = undefined;
      await super.destroy(options);
    }
  }

  const transformer = new TouchUpTransformer({
    blurRadius: 8,
    assetPaths: {
      tasksVisionFileSet: "/mediapipe/wasm",
      modelAssetPath: "/mediapipe/selfie_segmenter.tflite",
    },
  });
  return new ProcessorWrapper(transformer, "touch-up") as unknown as TrackProcessor<Track.Kind.Video>;
}
