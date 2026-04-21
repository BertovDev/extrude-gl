import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AdditiveBlending,
  CanvasTexture,
  ClampToEdgeWrapping,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  LinearFilter,
  Matrix4,
  NoColorSpace,
  PlaneGeometry,
  type InstancedMesh,
  type VideoTexture,
} from "three";
import { MeshBasicNodeMaterial, WebGPURenderer } from "three/webgpu";
import {
  attribute,
  color,
  float,
  positionLocal,
  shapeCircle,
  smoothstep,
  texture,
  time,
  uniform,
  vec2,
  vec3,
} from "three/tsl";

import type { ExperienceControls } from "../lib/experienceControls";

type WebGPUCanvasProps = {
  videoTexture: VideoTexture | null;
  depthTexture: CanvasTexture | null;
  activation: number;
  controls: ExperienceControls;
  fallbackMessage: string | null;
};

const GRID_COLUMNS = 164;

function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "WebGPU could not initialize.";
}

function getCoverDimensions(
  videoTexture: VideoTexture,
  viewportWidth: number,
  viewportHeight: number,
) {
  const image = videoTexture.image as HTMLVideoElement | undefined;
  const videoWidth = image?.videoWidth ?? 1280;
  const videoHeight = image?.videoHeight ?? 720;
  const videoAspect = videoWidth / videoHeight;
  const viewportAspect = viewportWidth / viewportHeight;

  if (videoAspect > viewportAspect) {
    return {
      width: viewportHeight * videoAspect,
      height: viewportHeight,
    };
  }

  return {
    width: viewportWidth,
    height: viewportWidth / videoAspect,
  };
}

function createBlankDepthTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 4;

  const context = canvas.getContext("2d");

  if (!context) {
    return null;
  }

  context.fillStyle = "#000";
  context.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;

  return texture;
}

function ExtrudedParticleField({
  videoTexture,
  depthTexture,
  activation,
  controls,
}: {
  videoTexture: VideoTexture;
  depthTexture: CanvasTexture;
  activation: number;
  controls: ExperienceControls;
}) {
  const { viewport } = useThree();
  const meshRef = useRef<InstancedMesh | null>(null);
  const activationNode = useMemo(() => uniform(activation) as any, []);
  const dimensions = useMemo(
    () => getCoverDimensions(videoTexture, viewport.width, viewport.height),
    [videoTexture, viewport.height, viewport.width],
  );
  const rows = useMemo(
    () =>
      Math.max(
        92,
        Math.round(GRID_COLUMNS * (dimensions.height / dimensions.width)),
      ),
    [dimensions.height, dimensions.width],
  );
  const particleSize = Math.min(
    dimensions.width / GRID_COLUMNS,
    dimensions.height / rows,
  ) * controls.particleScale;
  const idleAmplitude =
    Math.min(dimensions.width, dimensions.height) * controls.idleAmplitude;
  const extrudeStrength =
    Math.min(dimensions.width, dimensions.height) * controls.extrudeStrength;
  const geometry = useMemo(() => {
    const plane = new PlaneGeometry(particleSize, particleSize, 1, 1);
    const count = GRID_COLUMNS * rows;
    const offsets = new Float32Array(count * 3);
    const particleUvs = new Float32Array(count * 2);
    let offsetIndex = 0;
    let uvIndex = 0;

    for (let row = 0; row < rows; row += 1) {
      const v = rows === 1 ? 0.5 : row / (rows - 1);

      for (let column = 0; column < GRID_COLUMNS; column += 1) {
        const u = column / (GRID_COLUMNS - 1);

        offsets[offsetIndex] = (0.5 - u) * dimensions.width;
        offsets[offsetIndex + 1] = (0.5 - v) * dimensions.height;
        offsets[offsetIndex + 2] = (Math.sin(column * 12.73 + row * 3.91) + 1) * 0.5;
        offsetIndex += 3;

        particleUvs[uvIndex] = u;
        particleUvs[uvIndex + 1] = v;
        uvIndex += 2;
      }
    }

    plane.setAttribute(
      "instanceOffset",
      new InstancedBufferAttribute(offsets, 3),
    );
    plane.setAttribute(
      "particleUv",
      new InstancedBufferAttribute(particleUvs, 2),
    );
    plane.setAttribute(
      "uv",
      new Float32BufferAttribute(plane.attributes.uv.array.slice(0), 2),
    );

    return plane;
  }, [dimensions.height, dimensions.width, particleSize, rows]);

  useEffect(() => {
    activationNode.value = activation;
  }, [activation, activationNode]);

  const material = useMemo(() => {
    const instanceOffset = attribute("instanceOffset", "vec3") as any;
    const particleUv = attribute("particleUv", "vec2") as any;
    const sampleUv = vec2(particleUv.x, float(1).sub(particleUv.y)) as any;
    const depthSignal = smoothstep(
      controls.depthFloor,
      controls.depthCeil,
      texture(depthTexture, sampleUv).r,
    ) as any;
    const accent = color(controls.particleColor) as any;
    const idleWave = (time as any)
      .mul(controls.idleSpeed)
      .add(particleUv.x.mul(controls.idleFrequencyX))
      .add(particleUv.y.mul(controls.idleFrequencyY))
      .sin()
      .mul(idleAmplitude)
      .add(instanceOffset.z.mul(idleAmplitude * 0.55));
    const activeDisplacement = depthSignal
      .pow(1.3)
      .mul(extrudeStrength)
      .mul(activationNode);
    const zOffset = idleWave
      .mul(float(1).sub(activationNode.mul(0.82)))
      .add(activeDisplacement) as any;
    const glow = depthSignal
      .mul(activationNode)
      .mul(0.95)
      .add(controls.particleBrightness) as any;
    const nextMaterial = new MeshBasicNodeMaterial({
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    nextMaterial.colorNode = accent.mul(glow);
    nextMaterial.opacityNode = (shapeCircle() as any)
      .mul(controls.particleOpacity)
      .mul(
        smoothstep(
          0.04,
          0.92,
          float(0.24).add(depthSignal.mul(activationNode).mul(0.72)),
        ),
      );
    nextMaterial.positionNode = positionLocal.add(
      vec3(instanceOffset.x, instanceOffset.y, zOffset),
    );

    return nextMaterial;
  }, [
    activationNode,
    controls.depthCeil,
    controls.depthFloor,
    controls.idleFrequencyX,
    controls.idleFrequencyY,
    controls.idleSpeed,
    controls.particleBrightness,
    controls.particleColor,
    controls.particleOpacity,
    depthTexture,
    extrudeStrength,
    idleAmplitude,
  ]);
  const count = GRID_COLUMNS * rows;

  useEffect(() => {
    if (!meshRef.current) {
      return;
    }

    const identityMatrix = new Matrix4();

    for (let index = 0; index < count; index += 1) {
      meshRef.current.setMatrixAt(index, identityMatrix);
    }

    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, count]}
      frustumCulled={false}
      position={[0, 0, -0.32]}
    />
  );
}

async function createRenderer(
  props: ConstructorParameters<typeof WebGPURenderer>[0],
) {
  const renderer = new WebGPURenderer({
    ...props,
    antialias: true,
    alpha: true,
  });
  renderer.outputColorSpace = "srgb";
  await renderer.init();
  return renderer;
}

export function WebGPUCanvas({
  videoTexture,
  depthTexture,
  activation,
  controls,
  fallbackMessage,
}: WebGPUCanvasProps) {
  const [rendererError, setRendererError] = useState<string | null>(null);
  const hasWebGPU = typeof navigator !== "undefined" && "gpu" in navigator;
  const blankDepthTexture = useMemo(() => {
    if (typeof document === "undefined") {
      return null;
    }

    return createBlankDepthTexture();
  }, []);

  useEffect(() => {
    return () => {
      blankDepthTexture?.dispose();
    };
  }, [blankDepthTexture]);

  if (!hasWebGPU) {
    return (
      <div className="webgpu-fallback">
        <strong>WebGPU is unavailable in this browser. Try a recent Chromium-based browser with WebGPU enabled.</strong>
      </div>
    );
  }

  if (rendererError || fallbackMessage) {
    return (
      <div className="webgpu-fallback">
        <strong>{rendererError ?? fallbackMessage}</strong>
      </div>
    );
  }

  return (
    <div className="webgpu-shell">
      <Canvas
        camera={{ position: [0, 0, 1], fov: 40 }}
        dpr={[1, 2]}
        gl={async (props) => {
          try {
            return await createRenderer(
              props as ConstructorParameters<typeof WebGPURenderer>[0],
            );
          } catch (error: unknown) {
            const message = toErrorMessage(error);
            setRendererError(message);
            throw error;
          }
        }}
      >
        {videoTexture && blankDepthTexture ? (
          <ExtrudedParticleField
            videoTexture={videoTexture}
            depthTexture={depthTexture ?? blankDepthTexture}
            activation={activation}
            controls={controls}
          />
        ) : null}
      </Canvas>
    </div>
  );
}
