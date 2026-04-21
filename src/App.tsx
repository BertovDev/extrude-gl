import "./App.css";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CanvasTexture } from "three";

import { WebGPUCanvas } from "./components/WebGPUCanvas";
import { useDepthEstimation } from "./hooks/useDepthEstimation";
import {
  DEFAULT_EXPERIENCE_CONTROLS,
  type ExperienceControls,
} from "./lib/experienceControls";
import { useWebcamVideo } from "./hooks/useWebcamVideo";

type SliderControlProps = {
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  step: number;
  value: number;
};

type ToggleControlProps = {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
};

type DepthPreviewProps = {
  depthTexture: CanvasTexture | null;
  loading: boolean;
  ready: boolean;
};

function SliderControl({
  label,
  max,
  min,
  onChange,
  step,
  value,
}: SliderControlProps) {
  return (
    <label className="control-field">
      <span className="control-label">
        <span>{label}</span>
        <span>{value.toFixed(step >= 1 ? 0 : 2)}</span>
      </span>
      <input
        className="control-range"
        max={max}
        min={min}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
        step={step}
        type="range"
        value={value}
      />
    </label>
  );
}

function ToggleControl({ checked, label, onChange }: ToggleControlProps) {
  return (
    <label className="control-toggle">
      <span>{label}</span>
      <input
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        type="checkbox"
      />
    </label>
  );
}

function DepthPreview({ depthTexture, loading, ready }: DepthPreviewProps) {
  const previewRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const previewCanvas = previewRef.current;
    const sourceCanvas = depthTexture?.image;

    if (!(previewCanvas instanceof HTMLCanvasElement)) {
      return;
    }

    const context = previewCanvas.getContext("2d");

    if (!context) {
      return;
    }

    let rafId = 0;

    const render = () => {
      const nextSource = depthTexture?.image;

      if (nextSource instanceof HTMLCanvasElement) {
        if (
          previewCanvas.width !== nextSource.width ||
          previewCanvas.height !== nextSource.height
        ) {
          previewCanvas.width = nextSource.width;
          previewCanvas.height = nextSource.height;
        }

        context.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
        context.drawImage(nextSource, 0, 0);
      } else if (!sourceCanvas) {
        context.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      }

      rafId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [depthTexture]);

  return (
    <section className="depth-preview">
      <header className="depth-preview__header">
        <span>Depth map</span>
        <strong>{loading ? "loading" : ready ? "live" : "idle"}</strong>
      </header>
      <canvas className="depth-preview__canvas" ref={previewRef} />
    </section>
  );
}

function updateControls<T extends keyof ExperienceControls>(
  previous: ExperienceControls,
  key: T,
  value: ExperienceControls[T],
) {
  return {
    ...previous,
    [key]: value,
  };
}

export default function App() {
  const [controls, setControls] = useState(DEFAULT_EXPERIENCE_CONTROLS);
  const [panelOpen, setPanelOpen] = useState(true);
  const webcam = useWebcamVideo();
  const depth = useDepthEstimation(webcam.videoElement, controls);
  const fallbackMessage = webcam.error ?? depth.error ?? null;
  const diagnostics = useMemo(
    () => [
      ["Activation", depth.activation.toFixed(2)],
      ["Coverage", depth.coverage.toFixed(3)],
      ["Contrast", depth.contrast.toFixed(3)],
      ["Depth", depth.loading ? "loading" : depth.ready ? "ready" : "idle"],
    ],
    [depth.activation, depth.contrast, depth.coverage, depth.loading, depth.ready],
  );

  return (
    <main className="app-shell">
      <WebGPUCanvas
        videoTexture={webcam.videoTexture}
        depthTexture={depth.depthTexture}
        activation={depth.activation}
        controls={controls}
        fallbackMessage={fallbackMessage}
      />
      <DepthPreview
        depthTexture={depth.depthTexture}
        loading={depth.loading}
        ready={depth.ready}
      />
      <aside className={`control-panel${panelOpen ? " is-open" : ""}`}>
        <button
          className="control-panel__toggle"
          onClick={() => {
            setPanelOpen((previous) => !previous);
          }}
          type="button"
        >
          {panelOpen ? "Hide controls" : "Show controls"}
        </button>

        {panelOpen ? (
          <div className="control-panel__body">
            <section className="control-section">
              <header className="control-section__header">Particles</header>
              <label className="control-field">
                <span className="control-label">
                  <span>Color</span>
                  <span>{controls.particleColor}</span>
                </span>
                <input
                  className="control-color"
                  onChange={(event) => {
                    setControls((previous) =>
                      updateControls(previous, "particleColor", event.target.value),
                    );
                  }}
                  type="color"
                  value={controls.particleColor}
                />
              </label>
              <SliderControl
                label="Brightness"
                max={2}
                min={0.1}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "particleBrightness", value),
                  );
                }}
                step={0.01}
                value={controls.particleBrightness}
              />
              <SliderControl
                label="Opacity"
                max={1}
                min={0.1}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "particleOpacity", value),
                  );
                }}
                step={0.01}
                value={controls.particleOpacity}
              />
              <SliderControl
                label="Particle scale"
                max={0.7}
                min={0.08}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "particleScale", value),
                  );
                }}
                step={0.01}
                value={controls.particleScale}
              />
              <SliderControl
                label="Extrude strength"
                max={1}
                min={0.05}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "extrudeStrength", value),
                  );
                }}
                step={0.01}
                value={controls.extrudeStrength}
              />
            </section>

            <section className="control-section">
              <header className="control-section__header">Idle Motion</header>
              <SliderControl
                label="Idle amplitude"
                max={0.08}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "idleAmplitude", value),
                  );
                }}
                step={0.001}
                value={controls.idleAmplitude}
              />
              <SliderControl
                label="Idle speed"
                max={3}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "idleSpeed", value),
                  );
                }}
                step={0.01}
                value={controls.idleSpeed}
              />
              <SliderControl
                label="Idle freq X"
                max={20}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "idleFrequencyX", value),
                  );
                }}
                step={0.1}
                value={controls.idleFrequencyX}
              />
              <SliderControl
                label="Idle freq Y"
                max={20}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "idleFrequencyY", value),
                  );
                }}
                step={0.1}
                value={controls.idleFrequencyY}
              />
            </section>

            <section className="control-section">
              <header className="control-section__header">Depth Mask</header>
              <ToggleControl
                checked={controls.nearIsBright}
                label="Near is bright"
                onChange={(checked) => {
                  setControls((previous) =>
                    updateControls(previous, "nearIsBright", checked),
                  );
                }}
              />
              <SliderControl
                label="Depth floor"
                max={0.9}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "depthFloor", value),
                  );
                }}
                step={0.01}
                value={controls.depthFloor}
              />
              <SliderControl
                label="Depth ceil"
                max={1}
                min={0.1}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "depthCeil", value),
                  );
                }}
                step={0.01}
                value={controls.depthCeil}
              />
              <SliderControl
                label="Foreground bias"
                max={2}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "foregroundBias", value),
                  );
                }}
                step={0.01}
                value={controls.foregroundBias}
              />
              <SliderControl
                label="Blur px"
                max={32}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "blurPx", value),
                  );
                }}
                step={1}
                value={controls.blurPx}
              />
              <SliderControl
                label="Blur mix"
                max={1}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "blurMix", value),
                  );
                }}
                step={0.01}
                value={controls.blurMix}
              />
            </section>

            <section className="control-section">
              <header className="control-section__header">Activation</header>
              <SliderControl
                label="Coverage floor"
                max={0.12}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "coverageFloor", value),
                  );
                }}
                step={0.001}
                value={controls.coverageFloor}
              />
              <SliderControl
                label="Coverage range"
                max={0.4}
                min={0.01}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "coverageRange", value),
                  );
                }}
                step={0.001}
                value={controls.coverageRange}
              />
              <SliderControl
                label="Contrast floor"
                max={0.5}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "contrastFloor", value),
                  );
                }}
                step={0.001}
                value={controls.contrastFloor}
              />
              <SliderControl
                label="Contrast range"
                max={0.5}
                min={0.01}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "contrastRange", value),
                  );
                }}
                step={0.001}
                value={controls.contrastRange}
              />
              <SliderControl
                label="Intensity floor"
                max={0.2}
                min={0}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "intensityFloor", value),
                  );
                }}
                step={0.001}
                value={controls.intensityFloor}
              />
              <SliderControl
                label="Intensity range"
                max={0.5}
                min={0.01}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "intensityRange", value),
                  );
                }}
                step={0.001}
                value={controls.intensityRange}
              />
              <SliderControl
                label="Activation smoothing"
                max={0.8}
                min={0.01}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "activationSmoothing", value),
                  );
                }}
                step={0.01}
                value={controls.activationSmoothing}
              />
              <SliderControl
                label="Inference ms"
                max={500}
                min={40}
                onChange={(value) => {
                  setControls((previous) =>
                    updateControls(previous, "inferenceIntervalMs", value),
                  );
                }}
                step={5}
                value={controls.inferenceIntervalMs}
              />
            </section>

            <section className="control-section">
              <header className="control-section__header">Diagnostics</header>
              <div className="diagnostic-grid">
                {diagnostics.map(([label, value]) => (
                  <div className="diagnostic-row" key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : null}
      </aside>
    </main>
  );
}
