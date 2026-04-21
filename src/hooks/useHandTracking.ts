import { useEffect, useState } from "react";

import {
  HAND_MODEL_URL,
  INITIAL_TRACKING_STATE,
  VISION_WASM_URL,
  toErrorMessage,
  type TrackingState,
} from "../lib/tracking";

export function useHandTracking(
  videoElement: HTMLVideoElement | null,
): TrackingState {
  const [state, setState] = useState<TrackingState>(INITIAL_TRACKING_STATE);

  useEffect(() => {
    if (!videoElement) {
      setState(INITIAL_TRACKING_STATE);
      return;
    }

    let isCancelled = false;
    let rafId = 0;
    let lastVideoTime = -1;
    let handLandmarker:
      | {
          detectForVideo: (
            videoFrame: TexImageSource,
            timestamp: number,
          ) => { landmarks?: Array<Array<{ x: number; y: number; z: number }>> };
          close: () => void;
        }
      | null = null;

    const start = async () => {
      const { FilesetResolver, HandLandmarker } = await import(
        "@mediapipe/tasks-vision"
      );

      const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);
      const nextHandLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: HAND_MODEL_URL,
        },
        runningMode: "VIDEO",
        numHands: 2,
      });

      if (isCancelled) {
        nextHandLandmarker.close();
        return;
      }

      handLandmarker = nextHandLandmarker;

      setState({
        ready: true,
        landmarks: [],
        error: null,
      });

      const loop = () => {
        if (isCancelled || !handLandmarker) {
          return;
        }

        if (videoElement.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
          rafId = requestAnimationFrame(loop);
          return;
        }

        if (videoElement.currentTime === lastVideoTime) {
          rafId = requestAnimationFrame(loop);
          return;
        }

        lastVideoTime = videoElement.currentTime;

        const result = handLandmarker.detectForVideo(
          videoElement,
          performance.now(),
        ) as { landmarks?: Array<Array<{ x: number; y: number; z: number }>> };

        setState({
          ready: true,
          landmarks: result.landmarks ?? [],
          error: null,
        });

        rafId = requestAnimationFrame(loop);
      };

      rafId = requestAnimationFrame(loop);
    };

    void start().catch((error: unknown) => {
      if (isCancelled) {
        return;
      }

      setState({
        ready: false,
        landmarks: [],
        error: toErrorMessage(error),
      });
    });

    return () => {
      isCancelled = true;
      cancelAnimationFrame(rafId);
      handLandmarker?.close();
    };
  }, [videoElement]);

  return state;
}
