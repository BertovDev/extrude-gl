import { useEffect, useState } from "react";
import {
  LinearFilter,
  SRGBColorSpace,
  VideoTexture,
} from "three";

type WebcamState = {
  videoElement: HTMLVideoElement | null;
  videoTexture: VideoTexture | null;
  isReady: boolean;
  error: string | null;
};

const INITIAL_STATE: WebcamState = {
  videoElement: null,
  videoTexture: null,
  isReady: false,
  error: null,
};

function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unable to start the webcam.";
}

export function useWebcamVideo(): WebcamState {
  const [state, setState] = useState<WebcamState>(INITIAL_STATE);

  useEffect(() => {
    let isCancelled = false;
    let stream: MediaStream | null = null;
    let videoElement: HTMLVideoElement | null = null;
    let videoTexture: VideoTexture | null = null;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser does not support camera access.");
      }

      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
          frameRate: { ideal: 60, min: 24 },
        },
        audio: false,
      });

      if (isCancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      videoElement = document.createElement("video");
      videoElement.autoplay = true;
      videoElement.muted = true;
      videoElement.playsInline = true;
      videoElement.srcObject = stream;
      await videoElement.play();

      if (isCancelled) {
        return;
      }

      videoTexture = new VideoTexture(videoElement);
      videoTexture.colorSpace = SRGBColorSpace;
      videoTexture.minFilter = LinearFilter;
      videoTexture.magFilter = LinearFilter;
      videoTexture.generateMipmaps = false;

      setState({
        videoElement,
        videoTexture,
        isReady: true,
        error: null,
      });
    };

    void start().catch((error: unknown) => {
      if (isCancelled) {
        return;
      }

      setState({
        videoElement: null,
        videoTexture: null,
        isReady: false,
        error: toErrorMessage(error),
      });
    });

    return () => {
      isCancelled = true;
      videoTexture?.dispose();

      if (videoElement) {
        videoElement.pause();
        videoElement.srcObject = null;
      }

      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return state;
}
