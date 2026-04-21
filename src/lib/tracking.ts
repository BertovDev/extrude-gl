export type TrackingLandmark = {
  x: number;
  y: number;
  z: number;
};

export type TrackingState = {
  ready: boolean;
  landmarks: TrackingLandmark[][];
  error: string | null;
};

export const VISION_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.34/wasm";

export const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export const INITIAL_TRACKING_STATE: TrackingState = {
  ready: false,
  landmarks: [],
  error: null,
};

export function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "MediaPipe could not start.";
}
