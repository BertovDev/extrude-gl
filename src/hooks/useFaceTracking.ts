import { useEffect, useState } from "react";

import {
  FACE_MODEL_URL,
  INITIAL_TRACKING_STATE,
  VISION_WASM_URL,
  toErrorMessage,
  type TrackingState,
} from "../lib/tracking";

export function useFaceTracking(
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
    let faceLandmarker:
      | {
          detectForVideo: (
            videoFrame: TexImageSource,
            timestamp: number,
          ) => { faceLandmarks?: Array<Array<{ x: number; y: number; z: number }>> };
          close: () => void;
        }
      | null = null;

    const start = async () => {
      const { FaceLandmarker, FilesetResolver } = await import(
        "@mediapipe/tasks-vision"
      );

      const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);
      const nextFaceLandmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: FACE_MODEL_URL,
        },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });

      if (isCancelled) {
        nextFaceLandmarker.close();
        return;
      }

      faceLandmarker = nextFaceLandmarker;

      setState({
        ready: true,
        landmarks: [],
        error: null,
      });

      const loop = () => {
        if (isCancelled || !faceLandmarker) {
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

        const result = faceLandmarker.detectForVideo(
          videoElement,
          performance.now(),
        ) as { faceLandmarks?: Array<Array<{ x: number; y: number; z: number }>> };

        setState({
          ready: true,
          landmarks: result.faceLandmarks ?? [],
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
      faceLandmarker?.close();
    };
  }, [videoElement]);

  return state;
}
