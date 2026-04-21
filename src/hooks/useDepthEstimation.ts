import { useEffect, useRef, useState } from "react";
import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  NoColorSpace,
} from "three";

import type {
  DepthEstimationOutput,
} from "@huggingface/transformers";

import type { ExperienceControls } from "../lib/experienceControls";

type DepthState = {
  activation: number;
  active: boolean;
  contrast: number;
  coverage: number;
  depthTexture: CanvasTexture | null;
  error: string | null;
  loading: boolean;
  ready: boolean;
};

type TextureResources = {
  captureCanvas: HTMLCanvasElement;
  captureContext: CanvasRenderingContext2D;
  maskCanvas: HTMLCanvasElement;
  maskContext: CanvasRenderingContext2D;
  texture: CanvasTexture;
};

type DepthEstimator = {
  (input: HTMLCanvasElement): Promise<DepthEstimationOutput>;
  dispose: () => Promise<void>;
};

const MODEL_ID = "onnx-community/depth-anything-v2-small";
const CAPTURE_WIDTH = 320;

const INITIAL_STATE: DepthState = {
  activation: 0,
  active: false,
  contrast: 0,
  coverage: 0,
  depthTexture: null,
  error: null,
  loading: false,
  ready: false,
};

function clamp(value: number, min = 0, max = 1) {
  return Math.min(Math.max(value, min), max);
}

function smoothstep(edge0: number, edge1: number, value: number) {
  if (edge0 === edge1) {
    return value < edge0 ? 0 : 1;
  }

  const t = clamp((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Depth estimation could not start.";
}

function createTextureResources(
  width: number,
  height: number,
): TextureResources | null {
  const captureCanvas = document.createElement("canvas");
  captureCanvas.width = width;
  captureCanvas.height = height;

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = width;
  maskCanvas.height = height;

  const captureContext = captureCanvas.getContext("2d", {
    willReadFrequently: true,
  });
  const maskContext = maskCanvas.getContext("2d");

  if (!captureContext || !maskContext) {
    return null;
  }

  const texture = new CanvasTexture(maskCanvas);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return {
    captureCanvas,
    captureContext,
    maskCanvas,
    maskContext,
    texture,
  };
}

function renderDepthMask(
  resources: TextureResources,
  output: DepthEstimationOutput,
  controls: ExperienceControls,
) {
  const source = output.depth.data;
  const width = output.depth.width;
  const height = output.depth.height;
  const pixelCount = width * height;
  let sum = 0;
  let sumSquares = 0;

  for (let index = 0; index < pixelCount; index += 1) {
    const normalized = source[index] / 255;
    const depthValue = controls.nearIsBright ? normalized : 1 - normalized;

    sum += depthValue;
    sumSquares += depthValue * depthValue;
  }

  const mean = sum / pixelCount;
  const variance = Math.max(sumSquares / pixelCount - mean * mean, 0);
  const contrast = Math.sqrt(variance);
  const threshold = clamp(
    mean + contrast * controls.foregroundBias,
    controls.depthFloor,
    controls.depthCeil,
  );
  const imageData = resources.captureContext.createImageData(width, height);
  let coverageCount = 0;
  let intensitySum = 0;

  for (let index = 0; index < pixelCount; index += 1) {
    const normalized = source[index] / 255;
    const depthValue = controls.nearIsBright ? normalized : 1 - normalized;
    const foreground = smoothstep(threshold, 1, depthValue);
    const shaped = foreground * Math.pow(depthValue, 1.35);
    const color = Math.round(shaped * 255);
    const offset = index * 4;

    if (shaped > 0.08) {
      coverageCount += 1;
    }

    intensitySum += shaped;
    imageData.data[offset] = color;
    imageData.data[offset + 1] = color;
    imageData.data[offset + 2] = color;
    imageData.data[offset + 3] = 255;
  }

  resources.captureContext.putImageData(imageData, 0, 0);
  resources.maskContext.clearRect(0, 0, width, height);
  resources.maskContext.filter = `blur(${controls.blurPx}px)`;
  resources.maskContext.globalAlpha = 1;
  resources.maskContext.drawImage(resources.captureCanvas, 0, 0);
  resources.maskContext.filter = "none";
  resources.maskContext.globalAlpha = controls.blurMix;
  resources.maskContext.drawImage(resources.captureCanvas, 0, 0);
  resources.maskContext.globalAlpha = 1;
  resources.texture.needsUpdate = true;

  const coverage = coverageCount / pixelCount;
  const intensity = intensitySum / pixelCount;
  const activationTarget =
    clamp((coverage - controls.coverageFloor) / controls.coverageRange) *
    clamp((contrast - controls.contrastFloor) / controls.contrastRange) *
    clamp((intensity - controls.intensityFloor) / controls.intensityRange);

  return {
    activationTarget,
    contrast,
    coverage,
  };
}

export function useDepthEstimation(
  videoElement: HTMLVideoElement | null,
  controls: ExperienceControls,
): DepthState {
  const [state, setState] = useState<DepthState>(INITIAL_STATE);
  const controlsRef = useRef(controls);

  useEffect(() => {
    controlsRef.current = controls;
  }, [controls]);

  useEffect(() => {
    if (!videoElement) {
      setState(INITIAL_STATE);
      return;
    }

    const aspect =
      videoElement.videoWidth > 0 && videoElement.videoHeight > 0
        ? videoElement.videoWidth / videoElement.videoHeight
        : 16 / 9;
    const captureHeight = Math.max(180, Math.round(CAPTURE_WIDTH / aspect));
    const resources = createTextureResources(CAPTURE_WIDTH, captureHeight);

    if (!resources) {
      setState({
        ...INITIAL_STATE,
        error: "Could not allocate the depth-processing canvas.",
      });
      return;
    }

    let activation = 0;
    let depthEstimator: DepthEstimator | null = null;
    let isCancelled = false;
    let isInferencing = false;
    let lastInferenceAt = 0;
    let lastVideoTime = -1;
    let rafId = 0;

    setState({
      activation: 0,
      active: false,
      contrast: 0,
      coverage: 0,
      depthTexture: resources.texture,
      error: null,
      loading: true,
      ready: false,
    });

    const loop = () => {
      if (isCancelled) {
        return;
      }

      rafId = requestAnimationFrame(loop);

      if (!depthEstimator || isInferencing) {
        return;
      }

      if (videoElement.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        return;
      }

      if (videoElement.currentTime === lastVideoTime) {
        return;
      }

      const now = performance.now();

      if (now - lastInferenceAt < controlsRef.current.inferenceIntervalMs) {
        return;
      }

      lastVideoTime = videoElement.currentTime;
      lastInferenceAt = now;
      isInferencing = true;

      resources.captureContext.drawImage(
        videoElement,
        0,
        0,
        resources.captureCanvas.width,
        resources.captureCanvas.height,
      );

      void depthEstimator(resources.captureCanvas)
        .then((output: DepthEstimationOutput) => {
          if (isCancelled) {
            return;
          }

          const nextOutput = Array.isArray(output) ? output[0] : output;
          const metrics = renderDepthMask(
            resources,
            nextOutput,
            controlsRef.current,
          );

          activation +=
            (metrics.activationTarget - activation) *
            controlsRef.current.activationSmoothing;

          setState((previousState) => ({
            ...previousState,
            activation,
            active: activation > 0.06,
            contrast: metrics.contrast,
            coverage: metrics.coverage,
            depthTexture: resources.texture,
            error: null,
            loading: false,
            ready: true,
          }));
        })
        .catch((error: unknown) => {
          if (isCancelled) {
            return;
          }

          setState((previousState) => ({
            ...previousState,
            error: toErrorMessage(error),
            loading: false,
          }));
        })
        .finally(() => {
          isInferencing = false;
        });
    };

    const start = async () => {
      try {
        const { pipeline } = await import("@huggingface/transformers");
        const nextDepthEstimator = await pipeline("depth-estimation", MODEL_ID, {
          device: "webgpu",
        });

        if (isCancelled) {
          await nextDepthEstimator.dispose();
          return;
        }

        depthEstimator = nextDepthEstimator as DepthEstimator;

        setState((previousState) => ({
          ...previousState,
          depthTexture: resources.texture,
          error: null,
          loading: false,
          ready: true,
        }));

        rafId = requestAnimationFrame(loop);
      } catch (error: unknown) {
        if (isCancelled) {
          return;
        }

        setState((previousState) => ({
          ...previousState,
          depthTexture: resources.texture,
          error: toErrorMessage(error),
          loading: false,
        }));
      }
    };

    void start();

    return () => {
      isCancelled = true;
      cancelAnimationFrame(rafId);
      resources.texture.dispose();

      if (depthEstimator) {
        void depthEstimator.dispose();
      }
    };
  }, [videoElement]);

  return state;
}
