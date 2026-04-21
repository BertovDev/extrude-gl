import { useEffect, useRef, useState } from "react";
import {
  CanvasTexture,
  LinearFilter,
  NoColorSpace,
  ClampToEdgeWrapping,
} from "three";

import type { TrackingLandmark } from "../lib/tracking";

const MASK_SIZE = 256;
const PALM_INDICES = [0, 1, 5, 9, 13, 17] as const;
const HAND_CONNECTIONS = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
] as const;

type TextureResources = {
  brushCanvas: HTMLCanvasElement;
  brushContext: CanvasRenderingContext2D;
  maskCanvas: HTMLCanvasElement;
  maskContext: CanvasRenderingContext2D;
  texture: CanvasTexture;
};

function clamp(value: number, min = 0, max = 1) {
  return Math.min(Math.max(value, min), max);
}

function getHandProximity(z: number) {
  return clamp((-z - 0.02) / 0.18);
}

function drawSoftPoint(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  intensity: number,
) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `rgba(255, 255, 255, ${intensity})`);
  gradient.addColorStop(0.55, `rgba(255, 255, 255, ${intensity * 0.45})`);
  gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

function drawHandShape(
  context: CanvasRenderingContext2D,
  hand: TrackingLandmark[],
) {
  if (hand.length === 0) {
    return;
  }

  const averageDepth =
    hand.reduce((total, landmark) => total + getHandProximity(landmark.z), 0) /
    hand.length;
  const palmAlpha = 0.16 + averageDepth * 0.22;
  const jointRadius = 5 + averageDepth * 10;
  const strokeWidth = 8 + averageDepth * 14;

  context.fillStyle = `rgba(255, 255, 255, ${palmAlpha})`;
  context.beginPath();

  PALM_INDICES.forEach((index, pointIndex) => {
    const point = hand[index];
    const x = point.x * MASK_SIZE;
    const y = point.y * MASK_SIZE;

    if (pointIndex === 0) {
      context.moveTo(x, y);
      return;
    }

    context.lineTo(x, y);
  });

  context.closePath();
  context.fill();

  context.lineCap = "round";
  context.lineJoin = "round";

  for (const [startIndex, endIndex] of HAND_CONNECTIONS) {
    const start = hand[startIndex];
    const end = hand[endIndex];
    const proximity =
      (getHandProximity(start.z) + getHandProximity(end.z)) * 0.5;

    context.strokeStyle = `rgba(255, 255, 255, ${0.18 + proximity * 0.3})`;
    context.lineWidth = strokeWidth * (0.72 + proximity * 0.28);
    context.beginPath();
    context.moveTo(start.x * MASK_SIZE, start.y * MASK_SIZE);
    context.lineTo(end.x * MASK_SIZE, end.y * MASK_SIZE);
    context.stroke();
  }

  hand.forEach((landmark, index) => {
    const proximity = getHandProximity(landmark.z);
    const radius = jointRadius * (index === 0 ? 1.4 : 0.88 + proximity * 0.28);
    const alpha = 0.18 + proximity * 0.42;

    drawSoftPoint(
      context,
      landmark.x * MASK_SIZE,
      landmark.y * MASK_SIZE,
      radius,
      alpha,
    );
  });
}

export function useHandInfluenceTexture(landmarks: TrackingLandmark[][]) {
  const [texture, setTexture] = useState<CanvasTexture | null>(null);
  const resourcesRef = useRef<TextureResources | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const brushCanvas = document.createElement("canvas");
    brushCanvas.width = MASK_SIZE;
    brushCanvas.height = MASK_SIZE;

    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = MASK_SIZE;
    maskCanvas.height = MASK_SIZE;

    const brushContext = brushCanvas.getContext("2d");
    const maskContext = maskCanvas.getContext("2d");

    if (!brushContext || !maskContext) {
      return;
    }

    const nextTexture = new CanvasTexture(maskCanvas);
    nextTexture.colorSpace = NoColorSpace;
    nextTexture.minFilter = LinearFilter;
    nextTexture.magFilter = LinearFilter;
    nextTexture.wrapS = ClampToEdgeWrapping;
    nextTexture.wrapT = ClampToEdgeWrapping;
    nextTexture.generateMipmaps = false;
    nextTexture.needsUpdate = true;

    resourcesRef.current = {
      brushCanvas,
      brushContext,
      maskCanvas,
      maskContext,
      texture: nextTexture,
    };

    setTexture(nextTexture);

    return () => {
      resourcesRef.current = null;
      nextTexture.dispose();
    };
  }, []);

  useEffect(() => {
    const resources = resourcesRef.current;

    if (!resources) {
      return;
    }

    const { brushCanvas, brushContext, maskCanvas, maskContext, texture } =
      resources;

    brushContext.clearRect(0, 0, brushCanvas.width, brushCanvas.height);
    maskContext.clearRect(0, 0, maskCanvas.width, maskCanvas.height);

    brushContext.globalCompositeOperation = "lighter";

    landmarks.forEach((hand) => {
      drawHandShape(brushContext, hand);
    });

    maskContext.filter = "blur(18px)";
    maskContext.globalAlpha = 1;
    maskContext.drawImage(brushCanvas, 0, 0);
    maskContext.filter = "none";
    maskContext.globalAlpha = 0.82;
    maskContext.drawImage(brushCanvas, 0, 0);
    maskContext.globalAlpha = 1;

    texture.needsUpdate = true;
  }, [landmarks]);

  return texture;
}
